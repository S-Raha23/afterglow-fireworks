import type { FromWorker } from '../engine/browser/worker.ts'
import { imageType, MAX_PACK, readPack, writePack, type PackHeader, type PackedFirework } from './pack.ts'

export type Picture = HTMLCanvasElement | ImageBitmap
export interface Firework {
  start: number; end: number; x: number; y: number; r: number
  box: { x: number; y: number; w: number; h: number }
  still: Picture
  strip: Picture
  cell: { w: number; h: number }; columns: number; frames: number; seconds: number
  sound: Float32Array<ArrayBuffer> | null
  /** its average colour, measured from its own light */ colour: [number, number, number]
}
export interface Sky {
  width: number; height: number; seconds: number
  background: Picture
  single: Picture | null
  fireworks: Firework[]
  found: number[]
  steadied: boolean
  distance: { delay: number; metres: number } | null
  soundRate: number
  wish: { text: string; at: number } | null
  soft: boolean
  smeary?: boolean
  cutShort: boolean
  /** seconds of the steadiest part, when only that part was used */
  part: number | null
}
type Done = Extract<FromWorker, { type: 'done' }>

export const SOUND_RATE = 22050
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }

export function rgbToCanvas(rgb: Uint8ClampedArray, w: number, h: number, sx = 0, sy = 0, sw = w, sh = h): HTMLCanvasElement {
  const c = canvas(sw, sh)
  const g = c.getContext('2d')!
  const img = g.createImageData(sw, sh)
  for (let y = 0; y < sh; y++)
    for (let x = 0; x < sw; x++) {
      const o = (y * sw + x) * 4, p = ((y + sy) * w + x + sx) * 3
      img.data[o] = rgb[p]; img.data[o + 1] = rgb[p + 1]; img.data[o + 2] = rgb[p + 2]; img.data[o + 3] = 255
    }
  g.putImageData(img, 0, 0)
  return c
}

function averageColour(rgb: Uint8ClampedArray): [number, number, number] {
  const sum = [0, 0, 0]
  let n = 1
  for (let i = 0; i < rgb.length; i += 12) {
    const a = rgb[i], b = rgb[i + 1], c = rgb[i + 2], top = Math.max(a, b, c)
    if (top < 60) continue
    const w = 1 + (top - Math.min(a, b, c)) / 16
    sum[0] += a * w; sum[1] += b * w; sum[2] += c * w; n += top * w
  }
  return sum.map((v) => Math.round((v / n) * 255)) as [number, number, number]
}

/** The real sound of one firework: from just before its boom, 1.4 seconds, with soft ends so it never clicks. */
function cutSound(pcm: Float32Array, rate: number, at: number): Float32Array<ArrayBuffer> | null {
  const from = Math.max(0, at - 0.05)
  const n = Math.floor(Math.min(1.4, pcm.length / rate - from) * SOUND_RATE)
  if (n < SOUND_RATE * 0.2) return null
  const out = new Float32Array(n)
  const step = rate / SOUND_RATE
  for (let i = 0; i < n; i++) {
    const a = Math.floor((from + i / SOUND_RATE) * rate), b = Math.max(a + 1, Math.floor(a + step))
    let s = 0
    for (let k = a; k < b; k++) s += pcm[k] ?? 0
    out[i] = (s / (b - a)) * Math.min(1, i / (SOUND_RATE * 0.01), (n - i) / (SOUND_RATE * 0.3))
  }
  return out
}

export function skyFromEngine(m: Done, sound: { pcm?: Float32Array; sampleRate?: number }): Sky {
  const { left, top } = m.crop
  const W = m.width - left - m.crop.right, H = m.height - top - m.crop.bottom
  const delay = m.sound?.reliable ? m.sound.delay : 0
  const fireworks = m.sprites.map((s): Firework => {
    const b = s.burst, c = s.clip
    const columns = Math.min(5, c.frames.length)
    const strip = canvas(columns * c.width, Math.ceil(c.frames.length / columns) * c.height)
    const g = strip.getContext('2d')!
    c.frames.forEach((f, i) => g.drawImage(rgbToCanvas(f, c.width, c.height), (i % columns) * c.width, Math.floor(i / columns) * c.height))
    return {
      start: b.start, end: b.end, x: (b.x * m.width - left) / W, y: (b.y * m.height - top) / H, r: (b.r * m.width) / W,
      box: { x: (s.x - left) / W, y: (s.y - top) / H, w: s.width / W, h: s.height / H },
      still: rgbToCanvas(s.rgb, s.width, s.height), strip, cell: { w: c.width, h: c.height }, columns, frames: c.frames.length, seconds: c.seconds,
      sound: sound.pcm && sound.sampleRate ? cutSound(sound.pcm, sound.sampleRate, b.start + delay) : null,
      colour: averageColour(s.rgb),
    }
  })
  // One volume change for the whole show, so loud stays louder than quiet.
  let peak = 0
  for (const f of fireworks) if (f.sound) for (const v of f.sound) peak = Math.max(peak, Math.abs(v))
  if (peak < 0.004) for (const f of fireworks) f.sound = null
  else for (const f of fireworks) if (f.sound) for (let i = 0; i < f.sound.length; i++) f.sound[i] *= 0.9 / peak
  let single: HTMLCanvasElement | null = null
  if (m.single.length) {
    const c = canvas(m.width, m.height)
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(m.single), m.width, m.height), 0, 0)
    single = canvas(W, H)
    single.getContext('2d')!.drawImage(c, -left, -top)
  }
  return {
    width: W, height: H, seconds: m.seconds, background: rgbToCanvas(m.background, m.width, m.height, left, top, W, H), single, fireworks,
    found: m.bursts.map((b) => b.start), steadied: m.shake > 0.008,
    // The engine can guess how far away the show was, but on real clips it was sometimes wrong. A wrong number is worse than none.
    distance: null,
    soundRate: SOUND_RATE, wish: null, soft: m.warning === 'ghosting', smeary: m.warning === 'smeary', cutShort: m.cutShort, part: m.part,
  }
}

/** The whole sky as one picture, exactly as it looks on screen. */
export function drawSky(sky: Sky, width = sky.width, skip: Set<number> = new Set()): HTMLCanvasElement {
  const c = canvas(width, Math.round((width * sky.height) / sky.width))
  const g = c.getContext('2d')!
  g.imageSmoothingQuality = 'high'
  g.drawImage(sky.background, 0, 0, c.width, c.height)
  g.globalCompositeOperation = 'screen'
  sky.fireworks.forEach((f, i) => { if (!skip.has(i)) g.drawImage(f.still, f.box.x * c.width, f.box.y * c.height, f.box.w * c.width, f.box.h * c.height) })
  return c
}

/** 1200x630 for chat apps: as much of the sky as fits, centred on the fireworks. */
export function previewImage(sky: Sky, skip?: Set<number>): HTMLCanvasElement {
  const all = drawSky(sky, sky.width, skip)
  const out = canvas(1200, 630)
  const g = out.getContext('2d')!
  g.fillStyle = '#05060F'
  g.fillRect(0, 0, 1200, 630)
  const list = sky.fireworks
  const cy = list.reduce((n, f) => n + f.y, 0) / list.length
  const scale = Math.max(1200 / all.width, 630 / all.height)
  const h = all.height * scale, w = all.width * scale
  const y = Math.min(0, Math.max(630 - h, 315 - cy * h))
  g.imageSmoothingQuality = 'high'
  g.drawImage(all, (1200 - w) / 2, y, w, h)
  return out
}

export const toBlob = (c: HTMLCanvasElement, type: string, quality?: number) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('picture failed'))), type, quality))
const asCanvas = (p: Picture, scale = 1) => { const c = canvas(Math.max(1, Math.round(p.width * scale)), Math.max(1, Math.round(p.height * scale))); const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(p, 0, 0, c.width, c.height); return c }
async function encode(p: Picture, quality: number, scale = 1) {
  const c = asCanvas(p, scale)
  let b = await toBlob(c, 'image/webp', quality)
  // Safari cannot write WebP and quietly returns PNG. JPEG is fine here: this is light on black.
  if (b.type !== 'image/webp') b = await toBlob(c, 'image/jpeg', quality)
  return new Uint8Array(await b.arrayBuffer())
}

export async function packSky(sky: Sky, o: { wish?: string; forShare: boolean; skip?: Set<number> }): Promise<Uint8Array<ArrayBuffer>> {
  const list = sky.fireworks.filter((_, i) => !o.skip?.has(i))
  // Too big? First lower picture quality, then drop every second replay frame, then shorten the sound.
  const steps = o.forShare
    ? [{ q: 0.8, thin: 1, rate: 22050, len: 1 }, { q: 0.62, thin: 1, rate: 22050, len: 1 }, { q: 0.5, thin: 1, rate: 11025, len: 1 }, { q: 0.5, thin: 2, rate: 11025, len: 1 }, { q: 0.4, thin: 2, rate: 11025, len: 0.6 }]
    : [{ q: 0.86, thin: 1, rate: 22050, len: 1 }]
  for (const s of steps) {
    const parts: Uint8Array[] = []
    const add = (b: Uint8Array) => parts.push(b) - 1
    const background = add(new Uint8Array(await (await toBlob(asCanvas(sky.background), 'image/jpeg', 0.88)).arrayBuffer()))
    const preview = o.forShare ? add(new Uint8Array(await (await toBlob(previewImage(sky, o.skip), 'image/jpeg', 0.84)).arrayBuffer())) : null
    const single = !o.forShare && sky.single ? add(new Uint8Array(await (await toBlob(asCanvas(sky.single), 'image/jpeg', 0.86)).arrayBuffer())) : null
    const fireworks: PackedFirework[] = []
    for (const f of list) {
      let strip: Picture = f.strip, frames = f.frames, columns = f.columns
      if (s.thin > 1) {
        frames = Math.ceil(f.frames / s.thin); columns = Math.min(5, frames)
        const c = canvas(columns * f.cell.w, Math.ceil(frames / columns) * f.cell.h), g = c.getContext('2d')!
        for (let i = 0; i < frames; i++) { const k = i * s.thin; g.drawImage(f.strip, (k % f.columns) * f.cell.w, Math.floor(k / f.columns) * f.cell.h, f.cell.w, f.cell.h, (i % columns) * f.cell.w, Math.floor(i / columns) * f.cell.h, f.cell.w, f.cell.h) }
        strip = c
      }
      fireworks.push({
        start: f.start, end: f.end, x: f.x, y: f.y, r: f.r, box: [f.box.x, f.box.y, f.box.w, f.box.h], cell: [f.cell.w, f.cell.h], columns, frames, seconds: f.seconds,
        still: add(await encode(f.still, s.q)), strip: add(await encode(strip, s.q * 0.92)), sound: f.sound ? add(soundBytes(f.sound, sky.soundRate, s.rate, s.len)) : null,
      })
    }
    const header: Omit<PackHeader, 'parts'> = {
      v: 1, width: sky.width, height: sky.height, seconds: sky.seconds, found: sky.found, steadied: sky.steadied, distance: sky.distance,
      wish: o.wish ? { text: o.wish, at: hidingPlace(list) } : null, soundRate: s.rate, background, preview, single, fireworks,
    }
    const out = writePack(header, parts)
    if (!o.forShare || out.length <= MAX_PACK * 0.98) return out
  }
  throw new Error('This sky is too big to send.')
}

/** A random firework for the wish, but never one that sits low, behind the buttons. */
function hidingPlace(list: Firework[]): number {
  const all = list.map((_, i) => i), open = all.filter((i) => list[i].y < 0.68)
  const from = open.length ? open : all
  return from[crypto.getRandomValues(new Uint32Array(1))[0] % from.length]
}

function soundBytes(f: Float32Array, from: number, to: number, len: number): Uint8Array {
  const k = Math.max(1, Math.round(from / to))
  const n = Math.floor((f.length * len) / k)
  const out = new Int16Array(n)
  for (let i = 0; i < n; i++) {
    let s = 0
    for (let j = 0; j < k; j++) s += f[i * k + j] ?? 0
    out[i] = Math.max(-1, Math.min(1, (s / k) * (len < 1 ? Math.min(1, (n - i) / (to * 0.2)) : 1))) * 32767
  }
  return new Uint8Array(out.buffer)
}

export async function unpackSky(bytes: Uint8Array): Promise<Sky> {
  const { header: h, parts } = readPack(bytes)
  const pic = (i: number) => createImageBitmap(new Blob([parts[i] as Uint8Array<ArrayBuffer>], { type: imageType(parts[i]) }))
  const [background, single, ...rest] = await Promise.all([pic(h.background), h.single == null ? null : pic(h.single), ...h.fireworks.flatMap((f) => [pic(f.still), pic(f.strip)])])
  const probe = canvas(24, 24), g = probe.getContext('2d', { willReadFrequently: true })!
  return {
    width: h.width, height: h.height, seconds: h.seconds, background: background!, single, found: h.found, steadied: h.steadied, distance: h.distance, soundRate: h.soundRate, wish: h.wish, soft: false, cutShort: false, part: null,
    fireworks: h.fireworks.map((f, i) => {
      const still = rest[i * 2]!, strip = rest[i * 2 + 1]!
      g.drawImage(still, 0, 0, 24, 24)
      const px = g.getImageData(0, 0, 24, 24).data, rgb = new Uint8ClampedArray(24 * 24 * 3)
      for (let k = 0; k < 576; k++) for (let c = 0; c < 3; c++) rgb[k * 3 + c] = Math.min(255, px[k * 4 + c] * 2.2)
      let sound: Float32Array<ArrayBuffer> | null = null
      if (f.sound != null) { const p = parts[f.sound].slice(), v = new Int16Array(p.buffer); sound = new Float32Array(v.length); for (let k = 0; k < v.length; k++) sound[k] = v[k] / 32768 }
      return { start: f.start, end: f.end, x: f.x, y: f.y, r: f.r, box: { x: f.box[0], y: f.box[1], w: f.box[2], h: f.box[3] }, still, strip, cell: { w: f.cell[0], h: f.cell[1] }, columns: f.columns, frames: f.frames, seconds: f.seconds, sound, colour: averageColour(rgb) }
    }),
  }
}
