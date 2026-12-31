import type { Frame } from './types.ts'

export interface Steady {
  /** dx, dy pairs per frame, in analysis pixels: content of frame f sits at (x + dx, y + dy) of the reference */
  shifts: Float32Array
  /** biggest movement as a fraction of frame width */ shake: number
  /** false when there is nothing still to hold on to (plain black sky), so no correction is applied */ tracked: boolean
  /** true when movement is too large to correct well: show the friendly "hold still" message */ tooShaky: boolean
  /** nothing to hold on to, but the lights below keep moving: the photo will probably smear */ smeary?: boolean
}

/** Fewer still points than this is not a skyline, just leftovers of smoke. */
const MIN_GROUND = 30

/** Small camera shake only: left-right and up-down, measured on lights and edges that stay for the whole clip. */
export function measureShake(frames: Uint8Array[], W: number, H: number, range = Math.round(W * 0.05)): Steady {
  const F = frames.length
  const idle: Steady = { shifts: new Float32Array(F * 2), shake: 0, tracked: false, tooShaky: false }
  if (F < 8) return idle
  const cap = 110
  const ref = frames[F >> 1]
  const probe: Uint8Array[] = []
  for (let k = 0; k < 13; k++) probe.push(frames[Math.floor((k * (F - 1)) / 12)])
  const pts: number[] = []
  const m = range + 2
  for (let y = m; y < H - m; y++)
    for (let x = m; x < W - m; x++) {
      const i = y * W + x
      const g = Math.abs(ref[i + 1] - ref[i - 1]) + Math.abs(ref[i + W] - ref[i - W])
      if (g < 22) continue
      const lum = Math.max(ref[i - 1], ref[i + 1], ref[i - W], ref[i + W], ref[i])
      let seen = 0
      for (const p of probe) {
        let hit = false
        for (let dy = -range; dy <= range && !hit; dy += 2)
          for (let dx = -range; dx <= range; dx += 2)
            if (p[i + dy * W + dx] > lum * 0.55) { hit = true; break }
        if (hit) seen++
      }
      if (seen >= 12) pts.push(i)
    }
  if (pts.length < 40) return idle

  /** Follow the camera using only these points. */
  const follow = (from: number[], most = 1200) => {
    const shifts = new Float32Array(F * 2)
    const stride = Math.max(1, Math.floor(from.length / most))
    const use = from.filter((_, k) => k % stride === 0)
    /** Stops early once it is worse than `limit`, which makes wide searches cheap. */
    const cost = (fr: Uint8Array, dx: number, dy: number, limit = Infinity) => {
      let s = 0
      const off = dy * W + dx
      for (let k = 0; k < use.length; k++) {
        const i = use[k]
        s += Math.min(60, Math.abs(Math.min(cap, ref[i]) - Math.min(cap, fr[i + off])))
        if ((k & 31) === 31 && s >= limit) return s
      }
      return s
    }
    let shake = 0
    let lost = 0
    let px = 0
    let py = 0
    const walk = (f: number) => {
      const fr = frames[f]
      let bx = px, by = py, best = cost(fr, px, py)
      const scan = (r: number, cx: number, cy: number) => {
        for (let dy = cy - r; dy <= cy + r; dy++)
          for (let dx = cx - r; dx <= cx + r; dx++) {
            if (Math.abs(dx) > range || Math.abs(dy) > range) continue
            // Hands move smoothly: a far jump must be clearly better, or repeating windows fool the match.
            const drag = pull * Math.hypot(dx - px, dy - py)
              if (drag >= best) continue
              const c = cost(fr, dx, dy, best - drag) + drag
            if (c < best) { best = c; bx = dx; by = dy }
          }
      }
      const pull = use.length * 0.35
      scan(3, px, py)
      if (best / use.length > 18) {
        const [ox, oy, was] = [bx, by, best]
        scan(range, 0, 0)
        if (best > was * 0.7) { bx = ox; by = oy; best = was }
      }
      best = cost(fr, bx, by)
      // Lost: nothing matches, or the camera went further than we can look.
      if (best / use.length > 26 || Math.abs(bx) >= range || Math.abs(by) >= range) lost++
      px = bx
      py = by
      const sub = (a: number, b: number, c: number) => { const d = a - 2 * b + c; return d > 1e-6 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / d)) : 0 }
      const fx = Math.abs(bx) < range ? sub(cost(fr, bx - 1, by), best, cost(fr, bx + 1, by)) : 0
      const fy = Math.abs(by) < range ? sub(cost(fr, bx, by - 1), best, cost(fr, bx, by + 1)) : 0
      shifts[f * 2] = -(bx + fx)
      shifts[f * 2 + 1] = -(by + fy)
      shake = Math.max(shake, Math.hypot(bx, by) / W)
    }
    for (let f = F >> 1; f < F; f++) walk(f)
    px = py = 0
    for (let f = (F >> 1) - 1; f >= 0; f--) walk(f)
    return { shifts, shake, lost }
  }

  // Sparks and glowing smoke also look like edges, and they pull the match around.
  // Only points that really stay put once the movement is removed belong to the ground.
  const holding = (from: number[], by: Float32Array | null) => {
    const looks = Math.min(F, 45)
    const good = new Uint16Array(from.length)
    for (let k = 0; k < looks; k++) {
      const f = Math.floor((k * (F - 1)) / (looks - 1))
      const off = by ? Math.round(-by[f * 2 + 1]) * W + Math.round(-by[f * 2]) : 0
      const fr = frames[f]
      for (let j = 0; j < from.length; j++) {
        const i = from[j]
        const gx = Math.min(cap, ref[i + 1]) - Math.min(cap, ref[i - 1]), gy = Math.min(cap, ref[i + W]) - Math.min(cap, ref[i - W])
        if (Math.abs(gx) + Math.abs(gy) < 22) continue
        const q = i + off
        const hx = Math.min(cap, fr[q + 1]) - Math.min(cap, fr[q - 1]), hy = Math.min(cap, fr[q + W]) - Math.min(cap, fr[q - W])
        // The same edge, in the same direction, about as strong.
        if (Math.abs(gx - hx) + Math.abs(gy - hy) < 6 + 0.55 * (Math.abs(gx) + Math.abs(gy))) good[j]++
      }
    }
    return from.filter((_, j) => good[j] >= looks * 0.72)
  }
  const first = follow(pts, 400)
  const moving = holding(pts, first.shifts)
  const resting = holding(pts, null)
  const ground = moving.length > resting.length * 1.15 ? moving : resting
  // Nothing on the ground to hold on to: claim nothing, correct nothing.
  if (ground.length < MIN_GROUND) return { ...idle, tooShaky: swinging(frames, W, H), smeary: swinging(frames, W, H, true) }
  const { shifts: found, shake, lost } = follow(ground)
  return { shifts: found, shake, tracked: true, tooShaky: lost > F * 0.15 }
}

/** No fixed ground was found. Is that because the whole picture keeps jumping? Compares close pairs of frames. */
function swinging(frames: Uint8Array[], W: number, H: number, below = false): boolean {
  const reach = Math.round(W * 0.055)
  const pairs = 24
  let jumps = 0
  for (let k = 0; k < pairs; k++) {
    const f = Math.floor(((k + 0.5) * (frames.length - 4)) / pairs)
    const a = frames[f], b = frames[f + 3]
    let pts: number[] = []
    for (let y = Math.max(reach + 1, below ? Math.ceil(H * 0.6) : 0); y < H - reach - 1; y++)
      for (let x = reach + 1; x < W - reach - 1; x++) {
        const i = y * W + x
        if (a[i] < 200 && Math.abs(a[i + 1] - a[i - 1]) + Math.abs(a[i + W] - a[i - W]) > 40) pts.push(i)
      }
    if (pts.length < MIN_GROUND) continue
    const stride = Math.max(1, Math.floor(pts.length / 300))
    pts = pts.filter((_, j) => j % stride === 0)
    let still = 0, best = 0, bx = 0, by = 0
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++) {
        let hold = 0
        const off = dy * W + dx
        for (const i of pts) if (Math.abs(a[i + 1] - a[i - 1] - b[i + off + 1] + b[i + off - 1]) + Math.abs(a[i + W] - a[i - W] - b[i + off + W] + b[i + off - W]) < 22) hold++
        if (!dx && !dy) still = hold
        if (hold > best) { best = hold; bx = dx; by = dy }
      }
    if (below ? best > pts.length * 0.35 && best > still * 1.25 && Math.hypot(bx, by) > W * 0.008 : best > pts.length * 0.4 && best > still * 1.4 && Math.hypot(bx, by) > W * 0.012) jumps++
  }

  return below ? jumps >= 2 : jumps >= pairs * 0.12
}

export function shiftLuma(src: Uint8Array, W: number, H: number, dx: number, dy: number): Uint8Array {
  const ix = Math.round(dx), iy = Math.round(dy)
  if (!ix && !iy) return src
  const out = new Uint8Array(W * H)
  for (let y = 0; y < H; y++) {
    const sy = Math.max(0, Math.min(H - 1, y - iy))
    for (let x = 0; x < W; x++) out[y * W + x] = src[sy * W + Math.max(0, Math.min(W - 1, x - ix))]
  }
  return out
}

/** Apply the same correction to a full size frame. dx, dy are in that frame's own pixels. */
export function shiftFrame(f: Frame, dx: number, dy: number): Frame {
  const ix = Math.round(dx), iy = Math.round(dy)
  if (!ix && !iy) return f
  const { width: W, height: H } = f
  const src = new Uint32Array(f.data.buffer.byteLength % 4 === 0 && f.data.byteOffset % 4 === 0 ? f.data.buffer : f.data.slice().buffer, f.data.byteOffset % 4 === 0 ? f.data.byteOffset : 0, W * H)
  const out = new Uint32Array(W * H)
  for (let y = 0; y < H; y++) {
    const sy = Math.max(0, Math.min(H - 1, y - iy))
    const row = y * W, from = sy * W
    if (ix >= 0) { out.set(src.subarray(from, from + W - ix), row + ix); out.fill(src[from], row, row + ix) }
    else { out.set(src.subarray(from - ix, from + W), row); out.fill(src[from + W - 1], row + W + ix, row + W) }
  }
  return { width: W, height: H, data: new Uint8ClampedArray(out.buffer) }
}
