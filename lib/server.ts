import 'server-only'
import { createHash, timingSafeEqual } from 'node:crypto'
import * as blob from '@vercel/blob'
import { KEEP_DAYS } from './pack.ts'

export const goodId = (id: string) => /^[A-Za-z0-9_-]{22}$/.test(id)
export const skyPath = (id: string) => `skies/${id}.sky`
export const previewPath = (id: string) => `skies/${id}.jpg`
export const hashKey = (k: string) => createHash('sha256').update(k).digest('hex')
export const sameHash = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

/** Where a sky is stored, or null when it never existed, was taken down or is older than 30 days. */
export async function findSky(id: string): Promise<{ url: string } | null> {
  if (!goodId(id)) return null
  try {
    if (testStore) return testStore.has(skyPath(id)) ? { url: `/api/sky/${id}` } : null
    const h = await blob.head(skyPath(id))
    if (Date.now() - h.uploadedAt.getTime() > KEEP_DAYS * 86400_000) return null
    return { url: h.url }
  } catch (e) {
    if ((e as Error).name === 'BlobNotFoundError' || /not exist|not found/i.test((e as Error).message)) return null
    throw e
  }
}

/** Automated tests run without the internet. They set SKY_STORE=memory, which the live site never does. */
const shared = globalThis as { __skies?: Map<string, Buffer> }
export const testStore = process.env.SKY_STORE === 'memory' ? (shared.__skies ??= new Map()) : null

export async function store(path: string, body: Buffer, contentType: string) {
  if (testStore) { testStore.set(path, body); return }
  await blob.put(path, body, { access: 'public', addRandomSuffix: false, ttlDays: KEEP_DAYS, cacheControlMaxAge: 60, contentType })
}
export async function remove(id: string) {
  if (testStore) { testStore.delete(skyPath(id)); testStore.delete(previewPath(id)); return }
  await blob.del([skyPath(id), previewPath(id)])
}
export async function load(id: string, url: string): Promise<Uint8Array | null> {
  if (testStore) return testStore.get(skyPath(id)) ?? null
  const r = await fetch(url, { cache: 'no-store' })
  if (r.status === 404) return null
  // A storage hiccup is not the same as gone. Saying "taken down" then would be false.
  if (!r.ok) throw new Error(`store answered ${r.status}`)
  return new Uint8Array(await r.arrayBuffer())
}
