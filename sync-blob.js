import { readFile } from 'node:fs/promises'
import { BlobNotFoundError, del, head, list, put } from '@vercel/blob'
import { hasBlobAuth } from './lib/blob-store.js'
import { readImage, readLinks } from './links.js'
import { panel } from './panel.js'
import { encode, readPosters, warm } from './posters.js'
import { readCache } from './scraper.js'
import { createSnapshot } from './snapshot.js'

const posterUploadOptions = {
  access: 'public',
  addRandomSuffix: false,
  allowOverwrite: true,
  contentType: 'image/webp',
  cacheControlMaxAge: 604800,
}

/** Drop poster references whose WebP assets were not uploaded to Blob. */
export function stripMissingPosters(payload, availableIds) {
  return {
    ...payload,
    events: payload.events.map(event => {
      const id = event.poster?.src?.match(/^\/posters\/([a-f0-9]{20})\.webp$/)?.[1]
      if (!id || availableIds.has(id)) return event
      const { poster, ...rest } = event
      return rest
    }),
  }
}

async function blobExists(pathname, headFn = head) {
  try {
    await headFn(pathname)
    return true
  } catch (error) {
    if (error instanceof BlobNotFoundError || error?.name === 'BlobNotFoundError') return false
    throw error
  }
}

async function listPosterState(listFn = list) {
  const thumbs = new Set()
  const fulls = new Set()
  const allBlobs = []
  let cursor
  do {
    const page = await listFn({ prefix: 'posters/', limit: 1000, cursor })
    for (const blob of page.blobs) {
      allBlobs.push(blob)
      const fullMatch = blob.pathname.match(/^posters\/([a-f0-9]{20})-full\.webp$/)
      if (fullMatch) {
        fulls.add(fullMatch[1])
        continue
      }
      const thumbMatch = blob.pathname.match(/^posters\/([a-f0-9]{20})\.webp$/)
      if (thumbMatch) thumbs.add(thumbMatch[1])
    }
    cursor = page.hasMore ? page.cursor : undefined
  } while (cursor)

  const complete = new Set([...thumbs].filter(id => fulls.has(id)))
  return { complete, allBlobs }
}

async function uploadSnapshotFiles(payload, csv, putFn = put) {
  await Promise.all([
    putFn('snapshot/events.json', JSON.stringify(payload), {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'application/json; charset=utf-8',
      cacheControlMaxAge: 60,
    }),
    putFn('snapshot/registration-links.csv', csv, {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'text/csv; charset=utf-8',
      cacheControlMaxAge: 60,
    }),
  ])
}

async function uploadPosterPair(id, thumb, full, putFn = put) {
  await Promise.all([
    putFn(`posters/${id}.webp`, thumb, posterUploadOptions),
    putFn(`posters/${id}-full.webp`, full, posterUploadOptions),
  ])
}

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('Poster timeout')), ms)),
  ])
}

/** Seed Vercel Blob from committed snapshot/ files when Blob is still empty. */
export async function seedBlob({
  dir = 'snapshot',
  force = false,
  budgetMs = 120_000,
  concurrency = 8,
  fetchImage = readImage,
  encodeImage = encode,
  blobApi = { head, list, put },
} = {}) {
  if (!hasBlobAuth()) {
    console.log('Vercel Blob credentials not present; skipping Blob seed.')
    return { skipped: true }
  }
  if (!force && (await blobExists('snapshot/events.json', blobApi.head))) {
    console.log('Vercel Blob already contains snapshot/events.json; keeping live data.')
    return { skipped: true }
  }

  const [eventsRaw, csv, postersRaw] = await Promise.all([
    readFile(`${dir}/events.json`, 'utf8'),
    readFile(`${dir}/registration-links.csv`, 'utf8'),
    readFile(`${dir}/posters.json`, 'utf8'),
  ])
  const payload = JSON.parse(eventsRaw)
  const posterEntries = JSON.parse(postersRaw)
  const { complete: availableIds } = await listPosterState(blobApi.list)
  const missing = posterEntries.filter(({ id }) => !availableIds.has(id))
  const deadline = Date.now() + budgetMs
  let uploaded = 0
  let failed = 0
  const queue = missing.values()

  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      for (const { id, url } of queue) {
        if (Date.now() >= deadline) break
        try {
          const raw = await withTimeout(fetchImage(url), 12_000)
          const { thumb, full } = await encodeImage(raw)
          await uploadPosterPair(id, thumb, full, blobApi.put)
          availableIds.add(id)
          uploaded++
        } catch {
          failed++
        }
      }
    }),
  )

  const sanitized = stripMissingPosters(payload, availableIds)
  await uploadSnapshotFiles(sanitized, csv, blobApi.put)
  console.log(
    `Seeded Blob: ${sanitized.events.length} events, ${uploaded} posters uploaded (${availableIds.size} total available, ${failed} skipped).`,
  )
  return { skipped: false, uploaded, failed, available: availableIds.size }
}

/** Warm local cache posters if needed and push the full cache state to Vercel Blob. */
export async function syncFromCache({
  cachePostersDir = '.cache/posters',
  blobApi = { list, put, del },
} = {}) {
  if (!hasBlobAuth()) {
    throw new Error('BLOB_READ_WRITE_TOKEN is required for --from-cache sync.')
  }
  const [state, checks, posters] = await Promise.all([readCache(), readLinks(), readPosters()])
  const { artwork } = panel(state, checks, Date.now(), posters)
  await warm(artwork, posters)
  const refreshedPosters = await readPosters()
  const { payload, csv, posterEntries } = createSnapshot(state, checks, refreshedPosters)
  const { complete: availableIds, allBlobs } = await listPosterState(blobApi.list)
  const missing = posterEntries.filter(({ id }) => !availableIds.has(id))
  const queue = missing.values()
  let uploaded = 0

  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (const { id } of queue) {
        try {
          const [thumb, full] = await Promise.all([
            readFile(`${cachePostersDir}/${id}.webp`),
            readFile(`${cachePostersDir}/${id}-full.webp`),
          ])
          await uploadPosterPair(id, thumb, full, blobApi.put)
          availableIds.add(id)
          uploaded++
        } catch {
          // Leave out any poster missing on disk.
        }
      }
    }),
  )

  const activeSet = new Set(posterEntries.map(e => e.id))
  const staleUrls = allBlobs
    .filter(b => {
      const id = b.pathname.match(/^posters\/([a-f0-9]{20})(?:-full)?\.webp$/)?.[1]
      return id && !activeSet.has(id)
    })
    .map(b => b.url)

  for (let i = 0; i < staleUrls.length; i += 100) {
    await blobApi.del(staleUrls.slice(i, i + 100))
  }

  const sanitized = stripMissingPosters(payload, availableIds)
  await uploadSnapshotFiles(sanitized, csv, blobApi.put)
  console.log(
    `Synced Blob: ${sanitized.events.length} events, ${uploaded} new posters uploaded, ${staleUrls.length} stale poster files pruned.`,
  )
  return { events: sanitized.events.length, uploaded, pruned: staleUrls.length }
}

if (import.meta.main) {
  const args = new Set(process.argv.slice(2))
  if (args.has('--from-cache')) {
    await syncFromCache()
  } else {
    await seedBlob({ force: args.has('--force') })
  }
}
