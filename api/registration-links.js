import { serveSnapshot } from '../lib/blob-store.js'

/** Serve the registration link audit CSV from Vercel Blob or bundled seed. */
export function GET() {
  return serveSnapshot({
    blobPath: 'snapshot/registration-links.csv',
    fallbackName: 'registration-links.csv',
    contentType: 'text/csv; charset=utf-8',
    cacheControl: 'public, max-age=0, s-maxage=60, stale-while-revalidate=300',
    extraHeaders: {
      'Content-Disposition': 'attachment; filename="hackhunt-registration-links.csv"',
    },
  })
}
