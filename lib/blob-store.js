import { readFile } from 'node:fs/promises'
import { BlobNotFoundError, get } from '@vercel/blob'

export const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
}

/** Whether Vercel Blob credentials (token or OIDC + store ID) are configured. */
export function hasBlobAuth(env = process.env) {
  return Boolean(env.BLOB_READ_WRITE_TOKEN || (env.BLOB_STORE_ID && env.VERCEL_OIDC_TOKEN))
}

/** Read a public blob stream, returning null when absent or unconfigured. */
export async function readBlob(pathname, { useCache = true, getBlob = get } = {}) {
  if (!hasBlobAuth()) return null
  try {
    const result = await getBlob(pathname, { access: 'public', useCache })
    if (!result || result.statusCode !== 200) return null
    return result.stream
  } catch (error) {
    if (error instanceof BlobNotFoundError || error?.name === 'BlobNotFoundError') return null
    throw error
  }
}

/** Read a committed fallback snapshot file from snapshot/. */
export async function readSnapshotFile(name) {
  try {
    return await readFile(new URL('../snapshot/' + name, import.meta.url))
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

/** Serve a snapshot resource from Vercel Blob with disk fallback and uniform headers. */
export async function serveSnapshot({
  blobPath,
  fallbackName,
  contentType,
  cacheControl,
  extraHeaders = {},
  useCache = true,
  readFromBlob = readBlob,
  readFromDisk = readSnapshotFile,
}) {
  let body = null
  try {
    body = await readFromBlob(blobPath, { useCache })
  } catch (error) {
    console.error('Blob read failed for', blobPath, error?.message || error)
  }
  if (!body && fallbackName) {
    body = await readFromDisk(fallbackName)
  }
  if (!body) {
    return new Response(JSON.stringify({ error: 'Snapshot unavailable' }), {
      status: 503,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        ...securityHeaders,
      },
    })
  }
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': cacheControl,
      ...securityHeaders,
      ...extraHeaders,
    },
  })
}
