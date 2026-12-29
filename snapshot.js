import { mkdir, writeFile } from 'node:fs/promises'
import { panel, report } from './panel.js'
import { readCache } from './scraper.js'
import { readLinks } from './links.js'
import { posterId, readPosters } from './posters.js'

/** How often the scheduled GitHub Action publishes a new snapshot. */
const publishEvery = 3600_000

/** Build serializable API, CSV, and active poster metadata from local caches. */
export function createSnapshot(state, checks, posters, now = Date.now()) {
  const { links, artwork, ...listing } = panel(state, checks, now, posters)
  const checkedTimes = Object.values(state).map(s => s.checked).filter(Number.isFinite)
  const last = checkedTimes.length ? Math.max(...checkedTimes) : now
  const payload = {
    ...listing,
    last,
    next: last + publishEvery,
    refreshError: '',
    refreshing: false,
  }
  const activeIds = new Set()
  for (const event of payload.events) {
    const id = event.poster?.src?.match(/^\/posters\/([a-f0-9]{20})\.webp$/)?.[1]
    if (id) activeIds.add(id)
  }
  const byId = new Map()
  for (const url of artwork) {
    const id = posterId(url)
    if (activeIds.has(id) && !byId.has(id)) byId.set(id, url)
  }
  const posterEntries = [...byId.entries()].map(([id, url]) => ({ id, url }))
  return { payload, csv: report(links), posterEntries }
}

/** Write seed snapshot files into snapshot/ from local .cache/. */
export async function writeSnapshot(outDir = 'snapshot') {
  const [state, checks, posters] = await Promise.all([readCache(), readLinks(), readPosters()])
  const { payload, csv, posterEntries } = createSnapshot(state, checks, posters)
  await mkdir(outDir, { recursive: true })
  await Promise.all([
    writeFile(`${outDir}/events.json`, JSON.stringify(payload)),
    writeFile(`${outDir}/registration-links.csv`, csv),
    writeFile(`${outDir}/posters.json`, JSON.stringify(posterEntries)),
  ])
  console.log(`Snapshot written: ${payload.events.length} events, ${posterEntries.length} posters`)
  return { payload, posterEntries }
}

if (import.meta.main) {
  await writeSnapshot()
}
