import type { Frame } from '../src/types.ts'
/** Synthetic show with KNOWN answers, used only for tests. Never present it to users as real footage. */
export interface Truth { t: number; x: number; y: number; s: number }
export function rng(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const PAL = [[255, 190, 80], [255, 70, 100], [90, 160, 255], [190, 100, 255], [110, 255, 160], [255, 240, 210]]

export function makeShow(o: { width: number; height: number; fps: number; seconds: number; count: number; seed?: number; spread?: number; smoke?: number; /** handheld wobble as a fraction of width */ shake?: number }) {
  const { width: W, height: H, fps } = o
  const R = rng(o.seed ?? 7)
  const F = Math.round(o.seconds * fps)
  const gauss = () => Math.sqrt(-2 * Math.log(R() + 1e-9)) * Math.cos(6.283 * R())
  const truth: Truth[] = []
  const gap = (o.seconds - 3) / o.count
  for (let i = 0; i < o.count; i++)
    truth.push({ t: 0.8 + i * gap + R() * gap * 0.45, x: Math.min(0.88, Math.max(0.12, 0.5 + gauss() * (o.spread ?? 0.2))), y: Math.min(0.5, Math.max(0.2, 0.32 + gauss() * 0.08)), s: 0.7 + R() * 0.7 })
  const bg = new Float32Array(W * H * 3)
  for (let i = 0; i < W * H; i++) { bg[i * 3] = 8; bg[i * 3 + 1] = 10; bg[i * 3 + 2] = 22 }
  const lights = new Set<string>()
  /** window cell size grows with resolution */
  const u = Math.max(4, Math.round(W / 60))
  let x0 = 0
  while (x0 < W) {
    const w = Math.round(W * (0.04 + R() * 0.06)); const h = Math.round(H * (0.1 + R() * 0.2))
    for (let a = 0; a < h / u; a++) for (let b = 0; b < w / u; b++) if (R() < 0.3) lights.add(`${x0}:${a}:${b}`)
    for (let y = H - h; y < H; y++) for (let x = x0; x < Math.min(W, x0 + w); x++) {
      const i = (y * W + x) * 3; const win = lights.has(`${x0}:${Math.floor((y - H + h) / u)}:${Math.floor((x - x0) / u)}`) && (y - H + h) % u >= u * 0.4 && (x - x0) % u >= u * 0.4
      bg[i] = win ? 225 : 14; bg[i + 1] = win ? 175 : 15; bg[i + 2] = win ? 95 : 28
    }
    x0 += w + 1
  }
  const sparks = truth.map((b, i) => {
    const n = 150; const v: number[][] = []
    for (let k = 0; k < n; k++) { const a = R() * 6.283; const z = Math.sqrt(1 - (R() * 2 - 1) ** 2); v.push([Math.cos(a) * z, Math.sin(a) * z]) }
    return { v, c: PAL[i % PAL.length] }
  })
  const drag = 3.2
  /** sparks get thicker with resolution, as they do in real footage */
  const th = Math.round(W / 480)
  const pos = (b: Truth, d: number[], age: number) => {
    const k = (b.s * W * 0.42 * (1 - Math.exp(-drag * age))) / drag
    return [b.x * W + d[0] * k, b.y * H + d[1] * k + 0.05 * W * age * age]
  }
  function frame(f: number): Frame {
    const t = f / fps
    const a = new Float32Array(bg)
    const haze = (o.smoke ?? 14) * Math.min(1, t / o.seconds)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const q = haze * Math.exp(-(((x / W - 0.5) / 0.3) ** 2 + ((y / H - 0.33) / 0.22) ** 2)); const i = (y * W + x) * 3
      a[i] += q; a[i + 1] += q; a[i + 2] += q
    }
    truth.forEach((b, bi) => {
      const age = t - b.t
      if (age < 0 || age > 1.7) return
      const br = Math.max(0, 1 - age / 1.7) ** 0.8
      const { v, c } = sparks[bi]
      for (const d of v) for (let k = 0; k <= 4; k++) {
        const [px, py] = pos(b, d, Math.max(0, age - (k / 4) * (1 / fps)))
        const ix = Math.round(px); const iy = Math.round(py)
        for (let oy = -th; oy <= th; oy++) for (let ox = -th; ox <= th; ox++) {
          const jx = ix + ox; const jy = iy + oy
          if (jx < 0 || jy < 0 || jx >= W || jy >= H) continue
          const i = (jy * W + jx) * 3; const soft = 1 / (1 + (ox * ox + oy * oy) * 0.35)
          for (let q = 0; q < 3; q++) a[i + q] = Math.max(a[i + q], c[q] * br * soft)
        }
      }
      if (age < 0.1) {
        const rr = W * 0.045
        for (let y = -rr; y <= rr; y++) for (let x = -rr; x <= rr; x++) {
          const ix = Math.round(b.x * W + x); const iy = Math.round(b.y * H + y)
          if (ix < 0 || iy < 0 || ix >= W || iy >= H) continue
          const g = 330 * Math.exp(-(x * x + y * y) / (rr * rr * 0.12)); const i = (iy * W + ix) * 3
          for (let q = 0; q < 3; q++) a[i + q] += g * (0.6 + 0.4 * c[q] / 255)
        }
      }
    })
    const data = new Uint8ClampedArray(W * H * 4)
    const amp = (o.shake ?? 0) * W
    const mx = Math.round(amp * (0.7 * Math.sin(t * 1.9) + 0.3 * Math.sin(t * 7.1)))
    const my = Math.round(amp * 0.7 * Math.sin(t * 2.7 + 1))
    if (amp) {
      const c = a.slice()
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const j = (Math.max(0, Math.min(H - 1, y - my)) * W + Math.max(0, Math.min(W - 1, x - mx))) * 3; const i = (y * W + x) * 3; a[i] = c[j]; a[i + 1] = c[j + 1]; a[i + 2] = c[j + 2] }
    }
    for (let i = 0; i < W * H; i++) { const n = (R() - 0.5) * 8; data[i * 4] = a[i * 3] + n; data[i * 4 + 1] = a[i * 3 + 1] + n; data[i * 4 + 2] = a[i * 3 + 2] + n; data[i * 4 + 3] = 255 }
    return { width: W, height: H, data }
  }
  function audio(delay: number, rate = 44100): Float32Array {
    const p = new Float32Array(Math.round(o.seconds * rate))
    for (let i = 0; i < p.length; i++) p[i] = (R() - 0.5) * 0.02
    for (const b of truth) { const s = Math.round((b.t + delay) * rate); for (let i = 0; i < rate * 0.9 && s + i < p.length; i++) { const t = i / rate; p[s + i] += 0.45 * b.s * (Math.exp(-t * 9) * Math.sin(6.283 * 58 * t) + Math.exp(-t * 22) * (R() - 0.5) * 1.6) } }
    for (let i = 0; i < p.length; i++) p[i] = Math.tanh(p[i])
    return p
  }
  return { truth, frames: F, frame, audio }
}
