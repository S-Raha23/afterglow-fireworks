import type { Sent } from './share.ts'
import type { Sky } from './sky.ts'

/** What a person did to a sky, kept with the sky itself, so leaving the photo and coming back changes nothing. */
interface Kept { removed: Set<number>; sent: { sent: Sent; wish: boolean; /** which fireworks were left out then */ without: string } | null }
const all = new WeakMap<Sky, Kept>()
export function keptFor(sky: Sky): Kept {
  let k = all.get(sky)
  if (!k) all.set(sky, (k = { removed: new Set(), sent: null }))
  return k
}
export const without = (removed: Set<number>) => [...removed].sort((a, b) => a - b).join()
