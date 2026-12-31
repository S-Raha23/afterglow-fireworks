import type { Burst } from './types.ts'

/** Shared area of two circles divided by the smaller circle. 0 = apart, 1 = one hides inside the other. */
export function overlap(a: Burst, b: Burst, aspect: number): number {
  const d = Math.hypot(a.x - b.x, (a.y - b.y) / aspect)
  const r = Math.min(a.r, b.r)
  const R = Math.max(a.r, b.r)
  if (d >= r + R) return 0
  if (d <= R - r) return 1
  const p = r * r * Math.acos((d * d + r * r - R * R) / (2 * d * r))
  const q = R * R * Math.acos((d * d + R * R - r * r) / (2 * d * R))
  const t = 0.5 * Math.sqrt((-d + r + R) * (d + r - R) * (d - r + R) * (d + r + R))
  return (p + q - t) / (Math.PI * r * r)
}

const apart = (a: Burst, b: Burst, aspect: number) => Math.hypot(a.x - b.x, (a.y - b.y) / aspect)

/**
 * Pick the most beautiful bursts that do not bury each other. Positions are never changed.
 * If the sky is crowded the limit relaxes step by step, so there is always a photo.
 */
export function selectBursts(bursts: Burst[], aspect: number, max = 12, want = 8): Burst[] {
  const order = [...bursts].sort((a, b) => b.score - a.score)
  const picked: Burst[] = []
  for (const limit of [0.25, 0.4, 0.55, 0.7]) {
    // Heavy overlap turns to mush: accept it only when there would hardly be a photo otherwise.
    if (limit > 0.55 && picked.length >= 5) break
    for (const b of order) {
      if (picked.length >= max) break
      if (picked.includes(b) || b.score < 0.05) continue
      // Each one needs its own middle, or nobody can tell which one they touch.
      if (picked.every((p) => overlap(p, b, aspect) <= limit && apart(p, b, aspect) > 0.13)) picked.push(b)
    }
    if (picked.length >= Math.min(want, bursts.length)) break
  }
  // Too few that way: let them stand a little closer.
  for (const b of order) {
    if (picked.length >= 5) break
    if (!picked.includes(b) && b.score >= 0.05 && picked.every((p) => overlap(p, b, aspect) <= 0.7 && apart(p, b, aspect) > 0.09)) picked.push(b)
  }
  // Every firework went off in the same place: still show a few, as long as each has its own middle to touch.
  for (const b of order) {
    if (picked.length >= 3) break
    if (!picked.includes(b) && b.score >= 0.1 && picked.every((p) => apart(p, b, aspect) > 0.09)) picked.push(b)
  }
  return picked.sort((a, b) => a.start - b.start)
}
