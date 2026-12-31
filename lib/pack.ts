/**
 * One file per sky. Layout: "AGLOW1", header length (4 bytes), JSON header, then the parts one after another.
 * Shared by the browser and the server, so it uses no browser or Node features.
 */
export const MAX_PACK = 4 * 1024 * 1024
export const MAX_WISH = 80
export const KEEP_DAYS = 30
const MAGIC = 'AGLOW1'

export interface PackedFirework {
  start: number; end: number; x: number; y: number; r: number
  /** where the light sits, in fractions of the photo */ box: [number, number, number, number]
  /** size of one replay frame */ cell: [number, number]
  columns: number; frames: number; seconds: number
  still: number; strip: number; sound: number | null
}
export interface PackHeader {
  v: 1
  width: number; height: number
  /** length of the part of the video that was used */ seconds: number
  /** start time of every firework that was found, chosen or not */ found: number[]
  steadied: boolean
  distance: { delay: number; metres: number } | null
  wish: { text: string; at: number } | null
  soundRate: number
  background: number; preview: number | null; single: number | null
  fireworks: PackedFirework[]
  /** size in bytes of every part, in order */ parts: number[]
  made?: number; keyHash?: string
}
export interface Unpacked { header: PackHeader; parts: Uint8Array[] }

export function writePack(header: Omit<PackHeader, 'parts'>, parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const json = new TextEncoder().encode(JSON.stringify({ ...header, parts: parts.map((p) => p.length) }))
  const out = new Uint8Array(MAGIC.length + 4 + json.length + parts.reduce((n, p) => n + p.length, 0))
  out.set(new TextEncoder().encode(MAGIC))
  new DataView(out.buffer).setUint32(MAGIC.length, json.length)
  let at = MAGIC.length + 4
  out.set(json, at)
  at += json.length
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}

const num = (v: unknown, lo: number, hi: number): number => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) throw new Error('bad number')
  return v
}
const int = (v: unknown, lo: number, hi: number) => { const n = num(v, lo, hi); if (!Number.isInteger(n)) throw new Error('bad whole number'); return n }
const kind = (b: Uint8Array): 'jpeg' | 'webp' | null => {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg'
  if (b.length > 12 && String.fromCharCode(...b.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...b.subarray(8, 12)) === 'WEBP') return 'webp'
  return null
}
export const imageType = (b: Uint8Array) => { const k = kind(b); if (!k) throw new Error('not an image'); return `image/${k}` }

/** Reads and checks everything. Builds a new header from known fields only, so nothing unexpected is ever kept. */
export function readPack(bytes: Uint8Array): Unpacked {
  if (bytes.length > MAX_PACK) throw new Error('too big')
  if (bytes.length < 20 || String.fromCharCode(...bytes.subarray(0, MAGIC.length)) !== MAGIC) throw new Error('not a sky')
  const len = new DataView(bytes.buffer, bytes.byteOffset).getUint32(MAGIC.length)
  let at = MAGIC.length + 4
  if (len > 65536 || at + len > bytes.length) throw new Error('bad header')
  const h = JSON.parse(new TextDecoder().decode(bytes.subarray(at, at + len))) as PackHeader
  at += len
  if (h.v !== 1 || !Array.isArray(h.parts) || h.parts.length > 60 || !Array.isArray(h.fireworks) || !Array.isArray(h.found)) throw new Error('bad header')
  const parts = h.parts.map((n) => { int(n, 1, MAX_PACK); if (at + n > bytes.length) throw new Error('cut short'); const p = bytes.subarray(at, at + n); at += n; return p })
  if (at !== bytes.length) throw new Error('extra data')
  if (h.fireworks.length < 1 || h.fireworks.length > 12 || h.found.length > 500) throw new Error('bad count')
  const used = new Set<number>()
  const part = (v: unknown) => { const i = int(v, 0, parts.length - 1); if (used.has(i)) throw new Error('part used twice'); used.add(i); return i }
  const image = (v: unknown) => { const i = part(v); if (!kind(parts[i])) throw new Error('not an image'); return i }
  const header: PackHeader = {
    v: 1,
    width: int(h.width, 16, 4096), height: int(h.height, 16, 4096), seconds: num(h.seconds, 0, 120),
    found: h.found.map((t) => num(t, 0, 120)),
    steadied: h.steadied === true,
    distance: h.distance ? { delay: num(h.distance.delay, 0, 10), metres: num(h.distance.metres, 0, 5000) } : null,
    wish: null,
    soundRate: int(h.soundRate, 8000, 48000),
    background: image(h.background),
    preview: h.preview == null ? null : image(h.preview),
    single: h.single == null ? null : image(h.single),
    fireworks: h.fireworks.map((f) => {
      if (!Array.isArray(f.box) || f.box.length !== 4 || !Array.isArray(f.cell) || f.cell.length !== 2) throw new Error('bad firework')
      const box = f.box.map((v) => num(v, -1, 2)) as [number, number, number, number]
      const sound = f.sound == null ? null : part(f.sound)
      if (sound !== null && (parts[sound].length > 200000 || parts[sound].length % 2)) throw new Error('bad sound')
      return {
        start: num(f.start, 0, 120), end: num(f.end, 0, 130), x: num(f.x, -0.5, 1.5), y: num(f.y, -0.5, 1.5), r: num(f.r, 0, 1), box,
        cell: [int(f.cell[0], 1, 2048), int(f.cell[1], 1, 2048)], columns: int(f.columns, 1, 40), frames: int(f.frames, 1, 40), seconds: num(f.seconds, 0.05, 6),
        still: image(f.still), strip: image(f.strip), sound,
      }
    }),
    parts: h.parts.slice(),
  }
  if (h.wish) {
    if (typeof h.wish.text !== 'string') throw new Error('bad wish')
    const text = cleanWish(h.wish.text)
    if ([...h.wish.text].length > MAX_WISH) throw new Error('wish too long')
    if (text) header.wish = { text, at: int(h.wish.at, 0, header.fireworks.length - 1) }
  }
  if (used.size !== parts.length) throw new Error('unused data')
  if (typeof h.made === 'number') header.made = h.made
  if (typeof h.keyHash === 'string' && /^[0-9a-f]{64}$/.test(h.keyHash)) header.keyHash = h.keyHash
  return { header, parts }
}

/** Plain text only: control and direction-changing characters are dropped, spaces are tidied. */
export const cleanWish = (t: string) => [...t.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, MAX_WISH).join('')
