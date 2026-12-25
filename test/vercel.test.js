import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { GET as eventsGet } from '../api/events.js'
import { handlePosterGet } from '../api/posters.js'
import { GET as linksCsvGet } from '../api/registration-links.js'
import { POST as refreshPost } from '../api/refresh.js'
import { serveSnapshot } from '../lib/blob-store.js'
import { posterId } from '../posters.js'
import { createSnapshot } from '../snapshot.js'
import { seedBlob, stripMissingPosters } from '../sync-blob.js'

test('createSnapshot exports active poster entries and strips missing posters cleanly', () => {
  const now = Date.UTC(2026, 11, 25, 10, 0, 0)
  const posterUrl = 'https://cdn.example.org/banner.png'
  const id = posterId(posterUrl)
  const state = {
    ksum: {
      url: 'https://startupmission.kerala.gov.in/api/public/events/latest',
      checked: now - 60_000,
      success: now - 60_000,
      rows: [
        {
          id: 'ksum-1',
          title: 'Kerala Buildathon',
          org: 'KSUM',
          mode: 'In-person',
          city: 'Kochi',
          url: 'https://apply.example.org/kerala',
          platform: 'KSUM',
          poster: posterUrl,
          deadline: new Date(now + 86_400_000).toISOString(),
        },
        {
          id: 'ksum-2',
          title: 'Plain Hack',
          org: 'KSUM',
          mode: 'Online',
          city: '',
          url: 'https://apply.example.org/plain',
          platform: 'KSUM',
          deadline: new Date(now + 86_400_000).toISOString(),
        },
      ],
    },
  }
  const checks = {
    'https://apply.example.org/kerala': { state: 'action', checked: now, code: 200, reason: 'Open' },
    'https://apply.example.org/plain': { state: 'action', checked: now, code: 200, reason: 'Open' },
  }
  const posters = {
    [posterUrl]: { ok: true, checked: now, w: 800, h: 450, tone: '#112233' },
  }

  const { payload, csv, posterEntries } = createSnapshot(state, checks, posters, now)
  assert.equal(payload.events.length, 2)
  assert.equal(payload.last, now - 60_000)
  assert.equal(payload.next, now - 60_000 + 6 * 3600_000)
  assert.deepEqual(posterEntries, [{ id, url: posterUrl }])
  assert.match(csv, /Kerala Buildathon/)

  const stripped = stripMissingPosters(payload, new Set())
  assert.equal(stripped.events[0].poster, undefined)
  assert.equal(stripped.events[1].poster, undefined)
  const kept = stripMissingPosters(payload, new Set([id]))
  assert.equal(kept.events[0].poster.src, `/posters/${id}.webp`)
})

test('seedBlob skips when already seeded unless forced, and uploads posters + sanitized snapshot', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'hackhunt-seed-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const prevToken = process.env.BLOB_READ_WRITE_TOKEN
  process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_test_token'
  t.after(() => {
    if (prevToken === undefined) delete process.env.BLOB_READ_WRITE_TOKEN
    else process.env.BLOB_READ_WRITE_TOKEN = prevToken
  })

  const idOk = 'aaaaaaaaaaaaaaaaaaaa'
  const idFail = 'bbbbbbbbbbbbbbbbbbbb'
  await Promise.all([
    writeFile(
      join(dir, 'events.json'),
      JSON.stringify({
        events: [
          { id: '1', poster: { src: `/posters/${idOk}.webp`, full: `/posters/${idOk}-full.webp` } },
          { id: '2', poster: { src: `/posters/${idFail}.webp`, full: `/posters/${idFail}-full.webp` } },
        ],
      }),
    ),
    writeFile(join(dir, 'registration-links.csv'), 'Event\n1\n'),
    writeFile(
      join(dir, 'posters.json'),
      JSON.stringify([
        { id: idOk, url: 'https://cdn.example.org/ok.png' },
        { id: idFail, url: 'https://cdn.example.org/fail.png' },
      ]),
    ),
  ])

  const skipped = await seedBlob({
    dir,
    blobApi: { head: async () => ({ pathname: 'snapshot/events.json' }), list: async () => ({ blobs: [], hasMore: false }), put: async () => {} },
  })
  assert.equal(skipped.skipped, true)

  const puts = new Map()
  const result = await seedBlob({
    dir,
    fetchImage: async url => {
      if (url.endsWith('fail.png')) throw new Error('403')
      return Buffer.from('img')
    },
    encodeImage: async () => ({ thumb: Buffer.from('t'), full: Buffer.from('f') }),
    blobApi: {
      head: async () => {
        const err = new Error('not found')
        err.name = 'BlobNotFoundError'
        throw err
      },
      list: async () => ({ blobs: [], hasMore: false }),
      put: async (path, body) => puts.set(path, body),
    },
  })

  assert.equal(result.skipped, false)
  assert.equal(result.uploaded, 1)
  assert.equal(result.failed, 1)
  assert.ok(puts.has(`posters/${idOk}.webp`))
  assert.ok(puts.has(`posters/${idOk}-full.webp`))
  assert.ok(!puts.has(`posters/${idFail}.webp`))

  const uploadedEvents = JSON.parse(puts.get('snapshot/events.json'))
  assert.equal(uploadedEvents.events[0].poster.src, `/posters/${idOk}.webp`)
  assert.equal(uploadedEvents.events[1].poster, undefined)
})

test('serveSnapshot falls back cleanly and returns 503 when both Blob and disk are missing', async () => {
  const fromBlob = await serveSnapshot({
    blobPath: 'snapshot/events.json',
    fallbackName: 'events.json',
    contentType: 'application/json',
    cacheControl: 'no-store',
    readFromBlob: async () => '{"source":"blob"}',
    readFromDisk: async () => Buffer.from('{"source":"disk"}'),
  })
  assert.equal(fromBlob.status, 200)
  assert.equal(await fromBlob.text(), '{"source":"blob"}')

  const fromDisk = await serveSnapshot({
    blobPath: 'snapshot/events.json',
    fallbackName: 'events.json',
    contentType: 'application/json',
    cacheControl: 'no-store',
    readFromBlob: async () => { throw new Error('blob down') },
    readFromDisk: async () => Buffer.from('{"source":"disk"}'),
  })
  assert.equal(fromDisk.status, 200)
  assert.equal(await fromDisk.text(), '{"source":"disk"}')

  const missing = await serveSnapshot({
    blobPath: 'snapshot/events.json',
    fallbackName: 'events.json',
    contentType: 'application/json',
    cacheControl: 'no-store',
    readFromBlob: async () => null,
    readFromDisk: async () => null,
  })
  assert.equal(missing.status, 503)
})

test('poster endpoint validates filenames and streams immutable WebP responses', async () => {
  const bad = await handlePosterGet(new Request('https://hackhunt.test/api/posters?file=../secret.webp'), {
    readFromBlob: async () => Buffer.from('nope'),
  })
  assert.equal(bad.status, 404)

  const missing = await handlePosterGet(new Request('https://hackhunt.test/api/posters?file=0123456789abcdef0123.webp'), {
    readFromBlob: async () => null,
  })
  assert.equal(missing.status, 404)

  const ok = await handlePosterGet(new Request('https://hackhunt.test/api/posters?file=0123456789abcdef0123-full.webp'), {
    readFromBlob: async () => Buffer.from('RIFFWEBP'),
  })
  assert.equal(ok.status, 200)
  assert.equal(ok.headers.get('content-type'), 'image/webp')
  assert.match(ok.headers.get('cache-control'), /immutable/)
  assert.equal(ok.headers.get('x-content-type-options'), 'nosniff')
})

test('Vercel API endpoints serve snapshot JSON and CSV fallback cleanly', async t => {
  const prevToken = process.env.BLOB_READ_WRITE_TOKEN
  delete process.env.BLOB_READ_WRITE_TOKEN
  t.after(() => {
    if (prevToken !== undefined) process.env.BLOB_READ_WRITE_TOKEN = prevToken
  })

  const res = await eventsGet()
  assert.equal(res.status, 200)
  const data = await res.json()
  assert.ok(Array.isArray(data.events) && data.events.length > 0)

  const refreshed = await refreshPost()
  assert.equal(refreshed.status, 200)
  assert.equal(refreshed.headers.get('cache-control'), 'no-store')

  const csvRes = await linksCsvGet()
  assert.equal(csvRes.status, 200)
  assert.match(csvRes.headers.get('content-disposition'), /hackhunt-registration-links\.csv/)
  assert.match(await csvRes.text(), /Application page/)
})
