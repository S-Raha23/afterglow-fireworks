import type { Burst, Frame, Sprite } from './types.ts'
import { dilate } from './detect.ts'

/** Clean background plate: low percentile per channel, so fireworks and flashes disappear. */
export function backgroundPlate(samples: Frame[], q = 0.25): Uint8ClampedArray {
  const n = samples[0].width * samples[0].height
  const out = new Uint8ClampedArray(n * 3)
  const col = new Uint8Array(samples.length)
  const at = Math.floor((samples.length - 1) * q)
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 3; c++) {
      for (let k = 0; k < samples.length; k++) col[k] = samples[k].data[i * 4 + c]
      col.sort()
      out[i * 3 + c] = col[at]
    }
  return out
}

/** How much of the recovered hue is used, 0..1. */
const RECOVER = 0.62

/**
 * Collects the WHOLE LIFE of each selected burst, not one frame: this is what draws full light trails.
 * Feed every frame in time order with its time in seconds.
 * Pass frames through shiftFrame() first, using analysis.steady.shifts scaled to this size.
 */
export class Extractor {
  readonly sprites: Sprite[]
  private W: number
  private H: number
  private bg: Uint8ClampedArray
  private shown: Burst[]
  private guard: Uint8Array
  private best = new Map<Sprite, Float32Array>()
  private block: number
  private vw: number
  private vh: number
  private veil: Float32Array
  private veil2: Float32Array
  constructor(width: number, height: number, bg: Uint8ClampedArray, picked: Burst[], all: Burst[], clipFrames = 14, clipScale = 0.5, /** every firework in the photo, when helpers each collect a few */ shown: Burst[] = picked) {
    this.W = width
    this.H = height
    this.bg = bg
    this.shown = all.filter((o) => shown.some((p) => p.id === o.id))
    this.block = Math.max(4, Math.round(width / 120))
    this.vw = Math.ceil(width / this.block)
    this.vh = Math.ceil(height / this.block)
    this.veil = new Float32Array(this.vw * this.vh * 3)
    this.veil2 = new Float32Array(this.veil.length)
    // Brightest background nearby: a lamp that wobbles by a few pixels must not become a spark.
    const lum = new Uint8Array(width * height)
    for (let i = 0; i < lum.length; i++) lum[i] = Math.max(bg[i * 3], bg[i * 3 + 1], bg[i * 3 + 2])
    this.guard = dilate(lum, width, height, Math.max(2, Math.round(width / 160)))
    this.sprites = picked.map((burst) => {
      const R = burst.r * width * 1.35 + 4
      const x = Math.max(0, Math.floor(burst.x * width - R))
      const y = Math.max(0, Math.floor(burst.y * height - R))
      const w = Math.min(width, Math.ceil(burst.x * width + R)) - x
      const h = Math.min(height, Math.ceil(burst.y * height + R)) - y
      const cw = Math.max(1, Math.ceil(w * clipScale))
      const ch = Math.max(1, Math.ceil(h * clipScale))
      const clip = { width: cw, height: ch, seconds: burst.end - burst.start, frames: Array.from({ length: clipFrames }, () => new Uint8ClampedArray(cw * ch * 3)) }
      return { burst, x, y, width: w, height: h, rgb: new Uint8ClampedArray(w * h * 3), clip }
    })
    for (const s of this.sprites) this.best.set(s, new Float32Array(s.width * s.height))
  }

  /**
   * Smoke and clouds lit by a burst are a smooth veil. Summed over a whole life they turn into white patches with
   * visible borders. This measures the veil of one frame: what is left in every small block once thin sparks are gone.
   */
  private measureVeil(f: Frame) {
    const { W, H, bg, block: B, vw, vh } = this
    const low = this.veil
    for (let by = 0; by < vh; by++)
      for (let bx = 0; bx < vw; bx++) {
        const x1 = Math.min(W, (bx + 1) * B), y1 = Math.min(H, (by + 1) * B)
        let r0 = 255, g0 = 255, b0 = 255, r1 = 0, g1 = 0, b1 = 0, n = 0
        for (let y = by * B; y < y1; y += 2)
          for (let x = bx * B; x < x1; x += 2) {
            const i = y * W + x
            const r = Math.max(0, f.data[i * 4] - bg[i * 3]), g = Math.max(0, f.data[i * 4 + 1] - bg[i * 3 + 1]), b = Math.max(0, f.data[i * 4 + 2] - bg[i * 3 + 2])
            if (r < r0) r0 = r
            if (g < g0) g0 = g
            if (b < b0) b0 = b
            r1 += r; g1 += g; b1 += b; n++
          }
        const o = (by * vw + bx) * 3
        low[o] = r0 * 0.5 + (r1 / n) * 0.5
        low[o + 1] = g0 * 0.5 + (g1 / n) * 0.5
        low[o + 2] = b0 * 0.5 + (b1 / n) * 0.5
      }
    const t = this.veil2
    for (let pass = 0; pass < 2; pass++) {
      const from = pass ? t : low, to = pass ? low : t, step = pass ? vw * 3 : 3
      for (let y = 0; y < vh; y++)
        for (let x = 0; x < vw; x++)
          for (let c = 0; c < 3; c++) {
            const i = (y * vw + x) * 3 + c
            const edge0 = pass ? y > 0 : x > 0, edge1 = pass ? y < vh - 1 : x < vw - 1
            to[i] = (from[i] * 2 + from[edge0 ? i - step : i] + from[edge1 ? i + step : i]) / 4
          }
    }
  }

  push(f: Frame, t: number) {
    const { W, H, bg, veil, vw, vh, block } = this
    let ready = false
    for (const s of this.sprites) {
      const b = s.burst
      if (t < b.start - 1e-6 || t > b.end) continue
      if (!ready) { this.measureVeil(f); ready = true }
      const best = this.best.get(s)!
      // Only a firework that is in the photo may claim light. Otherwise that light would vanish and leave a dark wedge.
      const rivals = this.shown.filter((o) => o.id !== b.id && t >= o.start && t <= o.end)
      const cx = b.x * W
      const cy = b.y * H
      const R = b.r * W * 1.35
      const age = Math.max(0, t - b.start)
      const c = s.clip
      const slot = c.frames[Math.min(c.frames.length - 1, Math.floor((age / Math.max(0.01, c.seconds)) * c.frames.length))]
      const cs = c.width / s.width
      const reach = Math.min(R, W * (0.05 + 0.45 * Math.min(1, age / 0.8)))
      // The opening flash is a white blob. Hold it back so the coloured trails win.
      const calm = age < 0.07 ? 0.8 : 1
      for (let j = 0; j < s.height; j++) {
        const py = s.y + j
        const vy = Math.max(0, Math.min(vh - 1.001, (py + 0.5) / block - 0.5)), v0 = vy | 0, fy = vy - v0, below = v0 + 1 < vh ? vw * 3 : 0
        // Only the part of this row that the burst can have reached.
        const dy = py - cy, half = reach * reach - dy * dy
        if (half < 0) continue
        const wide = Math.sqrt(half), i1 = Math.min(s.width - 1, Math.floor(cx + wide - s.x))
        for (let i = Math.max(0, Math.ceil(cx - wide - s.x)); i <= i1; i++) {
          const px = s.x + i
          const q = (py * W + px) * 4
          const g = (py * W + px) * 3
          const r0 = Math.max(0, f.data[q] - bg[g])
          const g0 = Math.max(0, f.data[q + 1] - bg[g + 1])
          const b0 = Math.max(0, f.data[q + 2] - bg[g + 2])
          if (r0 < 24 && g0 < 24 && b0 < 24) continue
          const d = Math.sqrt((px - cx) * (px - cx) + dy * dy)
          const near = this.guard[py * W + px]
          if (near > 70 && Math.max(f.data[q], f.data[q + 1], f.data[q + 2]) < near + 30) continue
          const vx = Math.max(0, Math.min(vw - 1.001, (px + 0.5) / block - 0.5)), u0 = vx | 0, fx = vx - u0, right = u0 + 1 < vw ? 3 : 0
          const at = (v0 * vw + u0) * 3
          const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy
          const hr = veil[at] * w00 + veil[at + right] * w10 + veil[at + below] * w01 + veil[at + below + right] * w11
          const hg = veil[at + 1] * w00 + veil[at + right + 1] * w10 + veil[at + below + 1] * w01 + veil[at + below + right + 1] * w11
          const hb = veil[at + 2] * w00 + veil[at + right + 2] * w10 + veil[at + below + 2] * w01 + veil[at + below + right + 2] * w11
          // The veil only decides WHAT is a spark. The spark keeps the exact colour and brightness the camera saw.
          const m = Math.max(r0, g0, b0)
          const veilTop = Math.max(hr, hg, hb)
          const spark = Math.max(0, m - veilTop)
          // Highlight recovery, as in any darkroom: a spark too bright for the camera is recorded as plain white.
          // Its true hue is still there in the glow right around it, in this same frame, so use that measured hue.
          let lr = r0, lg = g0, lb = b0
          const white = Math.min(r0, g0, b0)
          if (white > 120 && veilTop > 6) {
            const veilLow = Math.min(hr, hg, hb)
            const stretch = Math.min(1, (white - 120) / 80) * RECOVER / Math.max(1, veilTop - veilLow * 0.6)
            lr = m * (1 - (veilTop - hr) * stretch)
            lg = m * (1 - (veilTop - hg) * stretch)
            lb = m * (1 - (veilTop - hb) * stretch)
          }
          // Light nearer to another live burst belongs to that one.
          let mine = 1
          for (const o of rivals) {
            const ox = px - o.x * W, oy = py - o.y * H
            const od = Math.sqrt(ox * ox + oy * oy)
            const ow = o.r * W * 1.2
            if (od > ow) continue
            // soft border, so neighbours never leave a straight cut
            const give = Math.max(0, Math.min(1, (od - d) / (W * 0.05) + 0.5))
            mine = Math.min(mine, 1 - (1 - give) * Math.min(1, (ow - od) / (ow * 0.25)))
          }
          if (mine < 0.02) continue
          const out = d / R
          // Two soft borders: the size of the burst, and how far its sparks can have flown by now. Never a hard circle.
          const edge = Math.min(1, (1 - out) / 0.3) * Math.min(1, (reach - d) / (W * 0.06))
          const k = Math.min(1, Math.max(0, spark - 12) / 46) * (spark / m) ** 0.35 * edge * calm * mine
          // A breath of the lit smoke stays, fading to nothing long before the border.
          const veiled = (1 - out) * (1 - out) * mine * Math.max(0, 1 - d / reach) ** 2
          const co = (Math.min(c.height - 1, (j * cs) | 0) * c.width + Math.min(c.width - 1, (i * cs) | 0)) * 3
          const moving = veiled * 0.4
          const mr = lr * k + hr * moving * (1 - k), mg = lg * k + hg * moving * (1 - k), mb = lb * k + hb * moving * (1 - k)
          if (Math.max(mr, mg, mb) > Math.max(slot[co], slot[co + 1], slot[co + 2])) { slot[co] = mr; slot[co + 1] = mg; slot[co + 2] = mb }
          // Keep the best moment as a whole colour, so hues never mix into white.
          // An overexposed white spark says less than the same spark a moment later in its own colour.
          const colour = 1 - Math.min(lr, lg, lb) / m
          const worth = m * k * (0.65 + 0.35 * colour)
          const n = j * s.width + i
          if (worth > best[n]) {
            best[n] = worth
            s.rgb[n * 3] = lr * k
            s.rgb[n * 3 + 1] = lg * k
            s.rgb[n * 3 + 2] = lb * k
          }
        }
      }
    }
  }
}

/**
 * Exposure for the finished photo, like a camera would choose it: as bright as possible while
 * at most a small part of the lit sky burns out. One number for every firework, so nothing is favoured.
 */
export function exposure(width: number, height: number, sprites: Sprite[], most = 1.12): number {
  const step = 3
  const w = Math.ceil(width / step), h = Math.ceil(height / step)
  let gain = most
  for (let tries = 0; tries < 8; tries++) {
    const inv = new Float32Array(w * h * 3).fill(1)
    for (const s of sprites)
      for (let j = (step - (s.y % step)) % step; j < s.height; j += step)
        for (let i = (step - (s.x % step)) % step; i < s.width; i += step) {
          const o = (j * s.width + i) * 3, p = (((s.y + j) / step) * w + (s.x + i) / step) * 3
          for (let c = 0; c < 3; c++) inv[p + c] *= 1 - Math.min(1, (s.rgb[o + c] * gain) / 255)
        }
    let lit = 0, burnt = 0
    for (let i = 0; i < inv.length; i += 3) {
      if (Math.min(inv[i], inv[i + 1], inv[i + 2]) > 0.8) continue
      lit++
      if (Math.max(inv[i], inv[i + 1], inv[i + 2]) < 0.14) burnt++
    }
    if (burnt <= lit * 0.03) break
    gain *= 0.93
  }
  return gain
}

/** Part of a firework's own area that is clearly bright. A real one has far more than 1%. */
export function brightShare(s: Sprite): number {
  let n = 0
  for (let i = 0; i < s.rgb.length; i += 3) if (Math.max(s.rgb[i], s.rgb[i + 1], s.rgb[i + 2]) > 90) n++
  return n / (s.rgb.length / 3)
}

/**
 * Where fireworks overlap, the brightest one leads and the others step back a little.
 * Otherwise many trails in one place add up to plain white. Only the still photo changes, replays do not.
 */
export function settle(width: number, height: number, sprites: Sprite[]) {
  const top = new Uint8Array(width * height)
  const each = (s: Sprite, on: (o: number, p: number, m: number) => void) => {
    for (let j = 0; j < s.height; j++) for (let i = 0; i < s.width; i++) {
      const o = (j * s.width + i) * 3, m = Math.max(s.rgb[o], s.rgb[o + 1], s.rgb[o + 2])
      if (m) on(o, (s.y + j) * width + s.x + i, m)
    }
  }
  for (const s of sprites) each(s, (_, p, m) => { if (m > top[p]) top[p] = m })
  for (const s of sprites) each(s, (o, p, m) => {
    if (m >= top[p]) return
    const w = 0.1 + 0.9 * (m / top[p]) ** 3
    s.rgb[o] *= w; s.rgb[o + 1] *= w; s.rgb[o + 2] *= w
  })
}

/** Screen blend keeps colour where bursts touch and never clips to a flat white patch. */
export function compose(width: number, height: number, bg: Uint8ClampedArray, sprites: Sprite[], gain = 1.12): Uint8ClampedArray {
  const inv = new Float32Array(width * height * 3)
  for (let i = 0; i < inv.length; i++) inv[i] = 1 - bg[i] / 255
  for (const s of sprites)
    for (let j = 0; j < s.height; j++)
      for (let i = 0; i < s.width; i++) {
        const o = (j * s.width + i) * 3
        const p = ((s.y + j) * width + s.x + i) * 3
        for (let c = 0; c < 3; c++) inv[p + c] *= 1 - Math.min(1, (s.rgb[o + c] * gain) / 255)
      }
  const out = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round((1 - inv[i * 3 + c]) * 255)
    out[i * 4 + 3] = 255
  }
  return out
}
