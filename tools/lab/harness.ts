// Browser side of the lab: contact sheets, trimming and full engine runs on real clips.
import { ALL_FORMATS, BlobSource, BufferTarget, CanvasSink, Conversion, Input, Mp4OutputFormat, Output, QUALITY_HIGH, WebMOutputFormat } from 'mediabunny'
import type { FromWorker } from '../../engine/browser/worker.ts'
import { readSound } from '../../engine/browser/useEngine.ts'

const open = (b: Blob) => new Input({ source: new BlobSource(b), formats: ALL_FORMATS })
const get = async (u: string) => (await fetch(u)).blob()
const b64 = async (b: Blob) => { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s) }

async function sheet(url: string, from: number, to: number, step: number, tile = 200) {
  const t = (await open(await get(url)).getPrimaryVideoTrack())!
  const th = Math.round((tile * t.displayHeight) / t.displayWidth)
  const times: number[] = []
  for (let x = from; x < to; x += step) times.push(x)
  const cols = Math.min(times.length, Math.floor(1900 / tile))
  const c = new OffscreenCanvas(cols * tile, Math.ceil(times.length / cols) * th)
  const g = c.getContext('2d')!
  let k = 0
  for await (const f of new CanvasSink(t, { width: tile, height: th, fit: 'fill' }).canvasesAtTimestamps(times)) {
    const x = (k % cols) * tile, y = Math.floor(k / cols) * th
    if (f) g.drawImage(f.canvas, x, y)
    g.fillStyle = '#ff0'; g.font = '14px sans-serif'; g.fillText(times[k].toFixed(1), x + 4, y + 16)
    k++
  }
  return b64(await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 }))
}

async function trim(url: string, start: number, end: number, width: number, bitrate: number, mp4 = 0) {
  const input = open(await get(url))
  const t = (await input.getPrimaryVideoTrack())!
  const w = Math.min(width, t.displayWidth)
  const output = new Output({ format: mp4 ? new Mp4OutputFormat() : new WebMOutputFormat(), target: new BufferTarget() })
  // No tags: phone videos carry the place and the phone model.
  const conv = await Conversion.init({ input, output, tags: {}, trim: { start, end }, video: { width: w, height: Math.round((w * t.displayHeight) / t.displayWidth / 2) * 2, fit: 'fill', frameRate: 30, codec: mp4 ? 'avc' : 'vp9', bitrate, forceTranscode: true }, audio: { codec: mp4 ? 'aac' : 'opus', bitrate: QUALITY_HIGH, forceTranscode: true } })
  await conv.execute()
  return b64(new Blob([output.target.buffer!], { type: mp4 ? 'video/mp4' : 'video/webm' }))
}

async function run(url: string, options: { maxWidth?: number; maxSeconds?: number; phone?: boolean } = {}) {
  const file = await get(url)
  const t0 = performance.now()
  const s = await readSound(file)
  const marks: Record<string, number> = {}
  return new Promise((done) => {
    const w = new Worker('/worker.js', { type: 'module' })
    w.onerror = (e) => done({ error: e.message })
    w.onmessage = async (e: MessageEvent<FromWorker>) => {
      const m = e.data
      if (m.type === 'progress' && !(m.stage in marks)) marks[m.stage] = Math.round(performance.now() - t0)
      if (m.type === 'problem') return done(m)
      if (m.type !== 'done') return
      const c = new OffscreenCanvas(m.width, m.height)
      c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(m.photo), m.width, m.height), 0, 0)
      const photo = await b64(await c.convertToBlob({ type: 'image/png' }))
      done({ marks, ms: Math.round(performance.now() - t0), size: [m.width, m.height], all: m.bursts.length, picked: m.sprites.map((p) => ({ id: p.burst.id, t: +p.burst.start.toFixed(2), e: +p.burst.end.toFixed(2), x: +p.burst.x.toFixed(3), y: +p.burst.y.toFixed(3), r: +p.burst.r.toFixed(3), s: +p.burst.score.toFixed(2) })), sound: m.sound, shake: m.shake, warning: m.warning, photo })
    }
    w.postMessage({ type: 'start', file, ...s, ...options })
  })
}
/** Small brightness frames, exactly as the detector sees them, for tuning in Node. */
async function luma(url: string) {
  const t = (await open(await get(url)).getPrimaryVideoTrack())!
  const aspect = t.displayWidth / t.displayHeight
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2)
  const w = even(aspect >= 1 ? 240 : 240 * Math.max(0.56, aspect)), h = even(w / aspect)
  const first = await t.getFirstTimestamp()
  const total = Math.floor(((await t.computeDuration()) - first) * 30)
  const out = new Uint8Array(4 + total * w * h)
  out.set([w & 255, w >> 8, h & 255, h >> 8])
  let k = 0
  for await (const f of new CanvasSink(t, { width: w, height: h, fit: 'fill', poolSize: 2 }).canvasesAtTimestamps(Array.from({ length: total }, (_, i) => first + i / 30))) {
    if (f) { const d = (f.canvas.getContext('2d') as OffscreenCanvasRenderingContext2D).getImageData(0, 0, w, h).data; for (let i = 0; i < w * h; i++) out[4 + k * w * h + i] = Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) * 0.6 + (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) * 0.1333 }
    k++
  }
  return b64(new Blob([out]))
}
Object.assign(window, { lab: { sheet, trim, run, luma } })
