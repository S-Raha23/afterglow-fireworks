import { readPack } from '@/lib/pack'
import { findSky, goodId, hashKey, load, remove, sameHash, testStore } from '@/lib/server'

const say = (status: number, body: object) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

export async function DELETE(req: Request, ctx: RouteContext<'/api/sky/[id]'>) {
  const { id } = await ctx.params
  const key = req.headers.get('x-delete-key') ?? ''
  if (!goodId(id)) return say(404, { error: 'No such sky.' })
  if (!/^[A-Za-z0-9_-]{32}$/.test(key)) return say(403, { error: 'Only the sender can take a sky down.' })
  try {
    const sky = await findSky(id)
    if (!sky) return say(404, { error: 'No such sky.' })
    const file = await load(id, sky.url)
    if (!file) return say(404, { error: 'No such sky.' })
    const { header } = readPack(file)
    if (!header.keyHash || !sameHash(header.keyHash, hashKey(key))) return say(403, { error: 'Only the sender can take a sky down.' })
    await remove(id)
    return say(200, { gone: true })
  } catch (e) {
    console.error('delete failed', (e as Error).name)
    return say(503, { error: 'Try again in a moment.' })
  }
}

/** Only answers in automated tests. On the live site skies are read straight from the store. */
export async function GET(_req: Request, ctx: RouteContext<'/api/sky/[id]'>) {
  const { id } = await ctx.params
  const file = testStore && goodId(id) ? await load(id, '') : null
  return file ? new Response(Buffer.from(file)) : say(404, { error: 'No such sky.' })
}
