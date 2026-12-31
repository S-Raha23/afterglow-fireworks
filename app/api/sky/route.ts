import { randomBytes } from 'node:crypto'
import { MAX_PACK, readPack, writePack } from '@/lib/pack'
import { hashKey, previewPath, remove, skyPath, store } from '@/lib/server'

export const maxDuration = 30
const no = (status: number, error: string) => Response.json({ error }, { status, headers: { 'cache-control': 'no-store' } })

/** A simple limit per visitor. Addresses are only kept in memory, for one hour. */
const seen = new Map<string, number[]>()
const HOUR = 3600_000, PER_HOUR = 12
function tooMany(who: string) {
  const now = Date.now()
  for (const [k, v] of seen) if (now - v[v.length - 1] > HOUR) seen.delete(k)
  const list = (seen.get(who) ?? []).filter((t) => now - t < HOUR)
  if (list.length >= PER_HOUR) return true
  seen.set(who, [...list, now])
  return false
}

export async function POST(req: Request) {
  const site = req.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin') return no(403, 'Skies can only be sent from Afterglow.')
  if (Number(req.headers.get('content-length') ?? 0) > MAX_PACK) return no(413, 'This sky is too big.')
  if (tooMany(req.headers.get('x-real-ip') ?? 'local')) return no(429, 'Too many skies at once. Try again in an hour.')
  let pack
  try {
    pack = readPack(new Uint8Array(await req.arrayBuffer()))
    if (pack.header.preview === null) throw new Error('no preview')
  } catch (e) { return no((e as Error).message === 'too big' ? 413 : 400, 'This does not look like a sky.') }

  const id = randomBytes(16).toString('base64url'), key = randomBytes(24).toString('base64url')
  const preview = pack.parts[pack.header.preview!]
  if (preview[0] !== 0xff) return no(400, 'This does not look like a sky.')
  // Rebuilt from checked fields only. Nothing else that was sent is stored.
  const { parts: _sizes, ...header } = pack.header
  void _sizes
  const file = writePack({ ...header, made: Date.now(), keyHash: hashKey(key) }, pack.parts)
  try {
    await store(skyPath(id), Buffer.from(file), 'application/octet-stream')
    await store(previewPath(id), Buffer.from(preview), 'image/jpeg')
  } catch (e) {
    console.error('store failed', (e as Error).name)
    await remove(id).catch(() => {})
    return no(503, 'The sky could not be stored.')
  }
  return Response.json({ id, key }, { status: 201, headers: { 'cache-control': 'no-store' } })
}
