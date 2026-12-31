import { packSky, type Sky } from './sky.ts'

export interface Sent { id: string; link: string; key: string }
const store = 'afterglow-sent'
export const sentSkies = (): Sent[] => { try { return JSON.parse(localStorage.getItem(store) ?? '[]') } catch { return [] } }
const keep = (list: Sent[]) => { try { localStorage.setItem(store, JSON.stringify(list)) } catch { /* private window: the link still works */ } }

export class SendProblem extends Error {}
export async function sendSky(sky: Sky, wish: string, removed: Set<number>): Promise<Sent> {
  const pack = await packSky(sky, { wish: wish.trim() || undefined, forShare: true, skip: removed })
  let r: Response
  try { r = await fetch('/api/sky', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: pack, signal: AbortSignal.timeout(60000) }) } catch { throw new SendProblem('network') }
  if (r.status === 429) throw new SendProblem('many')
  if (!r.ok) throw new SendProblem('server')
  const a = await r.json() as { id: string; key: string }
  const sent = { id: a.id, key: a.key, link: `${location.origin}/s/${a.id}` }
  keep([sent, ...sentSkies()].slice(0, 50))
  return sent
}
export async function takeDown(s: { id: string; key: string }): Promise<boolean> {
  try {
    const r = await fetch(`/api/sky/${s.id}`, { method: 'DELETE', headers: { 'x-delete-key': s.key } })
    if (!r.ok && r.status !== 404) return false
  } catch { return false }
  keep(sentSkies().filter((x) => x.id !== s.id))
  return true
}
export const message = (link: string, wish: boolean) => `I caught a whole firework show in one photo. Touch it: ${link}${wish ? '\nOne of them is hiding something for you.' : ''}`
