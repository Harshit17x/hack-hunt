import { serveSnapshot } from '../lib/blob-store.js'

/** Return the latest HackHunt listings snapshot from Vercel Blob or bundled seed. */
export function GET() {
  return serveSnapshot({
    blobPath: 'snapshot/events.json',
    fallbackName: 'events.json',
    contentType: 'application/json; charset=utf-8',
    cacheControl: 'public, max-age=0, s-maxage=60, stale-while-revalidate=300',
  })
}
