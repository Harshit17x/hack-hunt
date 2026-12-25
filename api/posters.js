import { readBlob, securityHeaders } from '../lib/blob-store.js'

const posterFilePattern = /^[a-f0-9]{20}(?:-full)?\.webp$/

/** Handle GET/HEAD for a validated WebP poster asset from Vercel Blob. */
export async function handlePosterGet(request, { readFromBlob = readBlob } = {}) {
  const file = new URL(request.url).searchParams.get('file') || ''
  if (!posterFilePattern.test(file)) {
    return new Response('{}', {
      status: 404,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        ...securityHeaders,
      },
    })
  }
  const stream = await readFromBlob(`posters/${file}`, { useCache: true })
  if (!stream) {
    return new Response('{}', {
      status: 404,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=60, s-maxage=60',
        ...securityHeaders,
      },
    })
  }
  return new Response(request.method === 'HEAD' ? null : stream, {
    status: 200,
    headers: {
      'Content-Type': 'image/webp',
      'Cache-Control': 'public, max-age=604800, s-maxage=604800, immutable',
      ...securityHeaders,
    },
  })
}

export function GET(request) {
  return handlePosterGet(request)
}

export function HEAD(request) {
  return handlePosterGet(request)
}
