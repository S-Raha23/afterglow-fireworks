import type { Analysis, Burst } from './types.ts'

/**
 * How much of a burst's own area really lights up, 0..1. A flash also brightens car roofs, windows and water.
 * Those are thin glints in a dark area, while a firework fills its area with sparks.
 */
export function litShare(a: Analysis, frames: Uint8Array[]): (b: Burst) => number {
  const { width: W, height: H, fps } = a
  const F = frames.length, shifts = a.steady.shifts
  const at = (f: number, x: number, y: number) => {
    const sx = Math.max(0, Math.min(W - 1, Math.round(x - shifts[f * 2]))), sy = Math.max(0, Math.min(H - 1, Math.round(y - shifts[f * 2 + 1])))
    return frames[f][sy * W + sx]
  }
  const looks = Array.from({ length: 15 }, (_, k) => Math.floor((k * (F - 1)) / 14))
  const night = new Uint8Array(W * H), row = new Uint8Array(looks.length)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    looks.forEach((f, k) => { row[k] = at(f, x, y) })
    row.sort()
    night[y * W + x] = row[4]
  }
  return (b) => {
    const from = Math.max(0, Math.ceil(b.start * fps)), to = Math.min(F - 1, Math.floor(b.end * fps)), step = Math.max(1, Math.floor((to - from) / 12))
    const cx = b.x * W, cy = b.y * H, r = b.r * W
    let all = 0, lit = 0
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(H - 1, cy + r); y++)
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, cx + r); x++) {
        if (Math.hypot(x - cx, y - cy) > r) continue
        all++
        const base = night[y * W + x]
        for (let f = from; f <= to; f += step) if (at(f, x, y) > base + 70) { lit++; break }
      }
    return all ? lit / all : 0
  }
}
