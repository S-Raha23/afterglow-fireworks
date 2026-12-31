import type { Analysis, Burst, Frame } from './types.ts'
import { measureShake, shiftLuma } from './steady.ts'

/** How much brighter than its own recent growth a flash inside a burst must be to count as a new firework. */
const JUMP = 1.6

export const luma = (r: number, g: number, b: number) => Math.max(r, g, b) * 0.6 + (r + g + b) * 0.1333

export function toLuma(f: Frame): Uint8Array {
  const n = f.width * f.height
  const out = new Uint8Array(n)
  for (let i = 0, p = 0; i < n; i++, p += 4) out[i] = luma(f.data[p], f.data[p + 1], f.data[p + 2])
  return out
}

/**
 * Streaming burst detector. Feed small frames (about 240 px wide) in time order, then call finish().
 * Memory: one byte per pixel per frame, about 30 MB for 30 s at 240x135 and 30 fps.
 */
export class Detector {
  readonly width: number
  readonly height: number
  readonly fps: number
  private frames: Uint8Array[] = []
  constructor(width: number, height: number, fps: number) {
    this.width = width
    this.height = height
    this.fps = fps
  }

  push(f: Frame) {
    if (f.width !== this.width || f.height !== this.height) throw new Error('Frame size changed')
    this.pushLuma(toLuma(f))
  }
  /** Same as push, for frames whose brightness was already measured by a helper. */
  pushLuma(l: Uint8Array) {
    if (l.length !== this.width * this.height) throw new Error('Frame size changed')
    this.frames.push(l)
  }

  finish(): Analysis {
    const { width: W, height: H, fps } = this
    const N = W * H
    const F = this.frames.length
    const flash = new Float32Array(F)
    const steady = measureShake(this.frames, W, H)
    if (F < 8) return { fps, width: W, height: H, frames: F, bursts: [], flash, steady }
    const still = this.frames.map((fr, f) => shiftLuma(fr, W, H, steady.shifts[f * 2], steady.shifts[f * 2 + 1]))
    this.frames = []

    // Widen still lights by a pixel or two, so tiny leftover movement never looks like a firework.
    const bg = dilate(lowPercentile(still, N, 0.2), W, H, 2)
    const lamp = alwaysLit(still, W, H)
    const lit: Uint8Array[] = still.map((fr) => {
      const o = new Uint8Array(N)
      for (let i = 0; i < N; i++) {
        const v = fr[i] - bg[i]
        o[i] = v > 26 && !lamp[i] ? v : 0
      }
      return o
    })

    // 1. New light: pixels that are lit now but were dark nearby a moment ago.
    const G = Math.max(4, Math.round(W / 40))
    const gw = Math.ceil(W / G)
    const gh = Math.ceil(H / G)
    const cells: Float32Array[] = []
    const back = Math.max(1, Math.round(fps * 0.07))
    for (let f = 0; f < F; f++) {
      const cell = new Float32Array(gw * gh)
      const prev = f >= back ? lit[f - back] : null
      const cur = lit[f]
      for (let y = 0; y < H; y++) {
        const gy = (y / G) | 0
        for (let x = 0; x < W; x++) {
          const i = y * W + x
          const d = cur[i] - (prev ? prev[i] : 0)
          if (d > 20) cell[gy * gw + ((x / G) | 0)] += d
        }
      }
      cells.push(boxBlur(cell, gw, gh))
      let s = 0
      for (let i = 0; i < cell.length; i++) s += cell[i]
      flash[f] = s
    }

    // 2. A birth is a compact, sudden peak in space and time.
    let peak = 0
    for (const c of cells) for (let i = 0; i < c.length; i++) if (c[i] > peak) peak = c[i]
    const floor = Math.max(peak * 0.16, G * G * 9)
    const cand: { f: number; gx: number; gy: number; v: number }[] = []
    // The clip may open mid-explosion: light already there in the first moment has no visible birth.
    for (let f = back + 1; f < F; f++) {
      const c = cells[f]
      for (let gy = 0; gy < gh; gy++) {
        for (let gx = 0; gx < gw; gx++) {
          const v = c[gy * gw + gx]
          if (v < floor) continue
          let top = true
          for (let dy = -2; dy <= 2 && top; dy++)
            for (let dx = -2; dx <= 2; dx++) {
              const nx = gx + dx
              const ny = gy + dy
              if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue
              if (c[ny * gw + nx] > v) { top = false; break }
            }
          if (top) cand.push({ f, gx, gy, v })
        }
      }
    }
    // Earliest first. Light that a running burst already explains is its own expansion, not a new burst.
    cand.sort((a, b) => a.f - b.f || b.v - a.v)
    type Raw = { f: number; x: number; y: number; v: number; seen: { f: number; v: number }[] }
    const births: Raw[] = []
    for (const k of cand) {
      const x = (k.gx + 0.5) * G
      const y = (k.gy + 0.5) * G
      let owned = false
      for (const b of births) {
        const age = (k.f - b.f) / fps
        if (age > 1.5) continue
        const reach = W * (0.055 + 0.2 * Math.min(1, age / 0.55))
        if (Math.hypot(x - b.x, y - b.y) < reach) {
          if (age < 0.09 && k.v > b.v) { b.x = x; b.y = y; b.v = k.v }
          // A fresh, very concentrated flash inside an old burst is still a new firework,
          // but only if it is a sudden jump. A burst that is still growing brightens smoothly.
          let before = 0
          for (const s of b.seen) { const ago = (k.f - s.f) / fps; if (ago >= 0.09 && ago <= 0.3 && s.v > before) before = s.v }
          const concentrated = age > 0.3 && k.v > b.v * 0.62 && k.v > before * JUMP
          if (!concentrated) { b.seen.push({ f: k.f, v: k.v }); owned = true; break }
        }
      }
      if (!owned) births.push({ f: k.f, x, y, v: k.v, seen: [{ f: k.f, v: k.v }] })
    }

    // 3. Refine centre, radius and lifetime from the light each burst owns.
    const maxLife = Math.round(fps * 2.4)
    const bursts: Burst[] = []
    for (let bi = 0; bi < births.length; bi++) {
      const b = births[bi]
      let sx = 0, sy = 0, sw = 0
      const near = W * 0.11
      for (let f = b.f; f < Math.min(F, b.f + Math.round(fps * 0.22)); f++) {
        const L = lit[f]
        const pr = b.f >= 2 ? lit[b.f - 2] : null
        for (let y = Math.max(0, b.y - near) | 0; y < Math.min(H, b.y + near); y++)
          for (let x = Math.max(0, b.x - near) | 0; x < Math.min(W, b.x + near); x++) {
            const i = y * W + x
            const v = L[i] - (pr ? pr[i] : 0)
            if (v > 0) { sx += x * v; sy += y * v; sw += v }
          }
      }
      if (sw > 0) { b.x = sx / sw; b.y = sy / sw }
    }
    for (let bi = 0; bi < births.length; bi++) {
      const b = births[bi]
      const hist = new Float32Array(Math.ceil(W * 0.4) + 1)
      const energy: number[] = []
      for (let f = b.f; f < Math.min(F, b.f + maxLife); f++) {
        const L = lit[f]
        const others = births.filter((o) => o !== b && o.f <= f && f - o.f < maxLife)
        let e = 0
        const R = hist.length - 1
        for (let y = Math.max(0, b.y - R) | 0; y < Math.min(H, b.y + R); y++)
          for (let x = Math.max(0, b.x - R) | 0; x < Math.min(W, b.x + R); x++) {
            const v = L[y * W + x]
            if (!v) continue
            const d = Math.hypot(x - b.x, y - b.y)
            if (d >= R) continue
            const reach = W * (0.05 + 0.3 * Math.min(1, (f - b.f) / fps / 0.8))
            if (d > reach || others.some((o) => Math.hypot(x - o.x, y - o.y) < d)) continue
            hist[d | 0] += v
            e += v
          }
        energy.push(e)
      }
      const total = hist.reduce((a, v) => a + v, 0)
      let acc = 0
      let rad = 0
      while (rad < hist.length - 1 && acc < total * 0.95) acc += hist[rad++]
      const top = Math.max(...energy)
      const topAt = energy.indexOf(top)
      let end = energy.length - 1
      for (let k = topAt; k < energy.length; k++) if (energy[k] < top * 0.12) { end = k; break }
      const life = end / fps
      if (life < 0.25 || rad < W * 0.02) continue
      bursts.push({
        id: 0,
        start: b.f / fps,
        end: (b.f + end) / fps,
        x: b.x / W,
        y: b.y / H,
        r: rad / W,
        score: total * Math.sqrt(rad),
      })
    }
    const best = Math.max(1e-6, ...bursts.map((b) => b.score))
    bursts.forEach((b, i) => { b.id = i; b.score = b.score / best })
    return { fps, width: W, height: H, frames: F, bursts, flash, steady }
  }
}

export function lowPercentile(frames: Uint8Array[], n: number, q: number, samples = 41): Uint8Array {
  const out = new Uint8Array(n)
  const step = Math.max(1, Math.floor(frames.length / samples))
  const pick = frames.filter((_, i) => i % step === 0)
  const col = new Uint8Array(pick.length)
  const at = Math.min(pick.length - 1, Math.floor(pick.length * q))
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < pick.length; k++) col[k] = pick[k][i]
    col.sort()
    out[i] = col[at]
  }
  return out
}

function boxBlur(a: Float32Array, w: number, h: number): Float32Array {
  const o = new Float32Array(a.length)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx
          const ny = y + dy
          if (nx >= 0 && ny >= 0 && nx < w && ny < h) s += a[ny * w + nx]
        }
      o[y * w + x] = s
    }
  return o
}

export function dilate(a: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const t = new Uint8Array(a.length)
  const o = new Uint8Array(a.length)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 0; for (let d = Math.max(0, x - r); d <= Math.min(w - 1, x + r); d++) if (a[y * w + d] > m) m = a[y * w + d]; t[y * w + x] = m }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 0; for (let d = Math.max(0, y - r); d <= Math.min(h - 1, y + r); d++) if (t[d * w + x] > m) m = t[d * w + x]; o[y * w + x] = m }
  return o
}

/** Lamps, windows and signs: bright for more than half of the clip. Returns 1 where fireworks are ignored. */
function alwaysLit(frames: Uint8Array[], w: number, h: number): Uint8Array {
  const n = w * h
  const count = new Uint16Array(n)
  const step = Math.max(1, Math.floor(frames.length / 60))
  let used = 0
  for (let f = 0; f < frames.length; f += step) { used++; const a = frames[f]; for (let i = 0; i < n; i++) if (a[i] > 90) count[i]++ }
  const o = new Uint8Array(n)
  for (let i = 0; i < n; i++) o[i] = count[i] > used * 0.55 ? 1 : 0
  return dilate(o, w, h, Math.max(2, Math.round(w / 80)))
}
