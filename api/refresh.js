import { serveSnapshot } from '../lib/blob-store.js'

/** Bypass CDN cache to pull the freshest snapshot published to Vercel Blob. */
export function POST() {
  return serveSnapshot({
    blobPath: 'snapshot/events.json',
    fallbackName: 'events.json',
    contentType: 'application/json; charset=utf-8',
    cacheControl: 'no-store',
    useCache: false,
  })
}
