/// <reference lib="webworker" />
/**
 * Runs the whole engine away from the page, so the interface never freezes. Tested in Chromium.
 * Needs: npm i mediabunny (exact frame decoding for MP4, MOV and WebM through WebCodecs).
 */
import { ALL_FORMATS, BlobSource, Input, VideoSampleSink } from 'mediabunny'
import { Detector } from '../src/detect.ts'
import { Extractor, backgroundPlate, compose, exposure } from '../src/compose.ts'
import { selectBursts } from '../src/select.ts'
import { matchSound, type SoundMatch } from '../src/sound.ts'
import { shiftFrame } from '../src/steady.ts'
import type { Burst, Frame, Sprite } from '../src/types.ts'

export type Problem = 'cannot-open' | 'no-video' | 'too-short' | 'no-fireworks' | 'too-shaky'
export type ToWorker = { type: 'start'; file: Blob; pcm?: Float32Array; sampleRate?: number; maxWidth?: number; maxSeconds?: number; clipFrames?: number; phone?: boolean }
export type FromWorker =
  | { type: 'progress'; stage: 'watching' | 'finding' | 'collecting' | 'composing'; value: number }
  | { type: 'found'; bursts: Burst[]; picked: number[]; seconds: number; width: number; height: number }
  /** One firework is complete: its whole life has been collected. RGB light on black. */
  | { type: 'lifted'; id: number; x: number; y: number; width: number; height: number; rgb: Uint8ClampedArray }
  | { type: 'done'; width: number; height: number; photo: Uint8ClampedArray; background: Uint8ClampedArray; sprites: Sprite[]; bursts: Burst[]; sound: SoundMatch | null; seconds: number; cutShort: boolean; /** border to trim, in pixels, where steadying left nothing real */ crop: { left: number; top: number; right: number; bottom: number }; /** the video frame with the most sparks in it */ single: Uint8ClampedArray; singleAt: number; shake: number; warning: 'ghosting' | null }
  | { type: 'problem'; problem: Problem; detail?: string }

const ctx = self as unknown as DedicatedWorkerGlobalScope
const say = (m: FromWorker, move: Transferable[] = []) => ctx.postMessage(m, move)
const FPS = 30
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2)

ctx.onmessage = async (e: MessageEvent<ToWorker>) => {
  if (e.data.type !== 'start') return
  try { await run(e.data) } catch (err) { say({ type: 'problem', problem: 'cannot-open', detail: String(err) }) }
}

async function run(job: ToWorker) {
  const input = new Input({ source: new BlobSource(job.file), formats: ALL_FORMATS })
  if (!(await input.canRead())) return say({ type: 'problem', problem: 'no-video' })
  const track = await input.getPrimaryVideoTrack()
  if (!track) return say({ type: 'problem', problem: 'no-video' })
  if (!(await track.canDecode())) return say({ type: 'problem', problem: 'cannot-open', detail: 'codec' })
  const first = await track.getFirstTimestamp()
  const whole = (await track.computeDuration()) - first
  const seconds = Math.min(job.maxSeconds ?? 45, whole)
  if (seconds < 2) return say({ type: 'problem', problem: 'too-short' })
  const aspect = track.displayWidth / track.displayHeight
  const long = Math.min(job.maxWidth ?? 1280, Math.max(track.displayWidth, track.displayHeight))
  const W = even(aspect >= 1 ? long : long * aspect)
  const H = even(aspect >= 1 ? long / aspect : long)
  const w = even(aspect >= 1 ? 240 : 240 * Math.max(0.56, aspect))
  const h = even(w / aspect)
  const total = Math.max(1, Math.floor(seconds * FPS))

  /**
   * Every frame in time order, drawn straight into ordinary memory: reading back from the graphics card is very slow.
   * `need` says which sizes are wanted for a frame, so nothing is drawn for no reason.
   */
  const board = (width: number, height: number) => new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true, alpha: false })!
  const big = board(W, H), mini = board(w, h)
  mini.imageSmoothingQuality = 'medium'
  const read = (c: OffscreenCanvasRenderingContext2D, width: number, height: number): Frame => ({ width, height, data: c.getImageData(0, 0, width, height).data })
  // On computers, decoding on the processor is faster here, because every frame is needed in ordinary memory.
  const setup = await track.getDecoderConfig()
  const soft = !job.phone && !!setup && (await VideoDecoder.isConfigSupported({ ...setup, hardwareAcceleration: 'prefer-software' }).then((r) => r.supported, () => false))
  async function* frames(need: (f: number) => { small?: boolean; full?: boolean }): AsyncGenerator<{ small: Frame | null; full: Frame | null; f: number }> {
    const sink = new VideoSampleSink(track!, soft ? { hardwareAcceleration: 'prefer-software' } : {})
    let f = 0
    let small: Frame | null = null, full: Frame | null = null
    let shown = -1
    for await (const got of sink.samplesAtTimestamps(Array.from({ length: total }, (_, k) => first + k / FPS))) {
      const n = need(f)
      if (got) {
        if (got.timestamp !== shown) { small = null; full = null; shown = got.timestamp }
        if (n.full && !full) { got.draw(big, 0, 0, W, H); full = read(big, W, H) }
        if (n.small && !small) { got.draw(mini, 0, 0, w, h); small = read(mini, w, h) }
        got.close()
      }
      yield { small: n.small ? small : null, full: n.full ? full : null, f }
      f++
    }
  }

  const det = new Detector(w, h, FPS)
  const want = new Set(Array.from({ length: 17 }, (_, k) => Math.floor((k * (total - 1)) / 16)))
  const plates: { full: Frame; f: number }[] = []
  let sparkle = -1
  let singleAt = 0
  let before: Frame | null = null
  for await (const { small, full, f } of frames((f) => ({ small: true, full: want.has(f) }))) {
    const frame: Frame | null = small ?? before
    before = frame
    if (frame) {
      det.push(frame)
      const n = sparks(frame)
      if (n > sparkle) { sparkle = n; singleAt = f }
    }
    if (full) plates.push({ full, f })
    if (f % 6 === 0) say({ type: 'progress', stage: 'watching', value: f / total })
  }
  say({ type: 'progress', stage: 'finding', value: 0 })
  const a = det.finish()
  if (a.steady.tooShaky) return say({ type: 'problem', problem: 'too-shaky' })
  const picked = selectBursts(a.bursts, W / H, 12, 10)
  if (!picked.length) return say({ type: 'problem', problem: 'no-fireworks' })
  say({ type: 'found', bursts: a.bursts, picked: picked.map((b) => b.id), seconds, width: W, height: H })

  const fix = (frame: Frame, f: number) => shiftFrame(frame, ((a.steady.shifts[f * 2] ?? 0) * W) / w, ((a.steady.shifts[f * 2 + 1] ?? 0) * W) / w)
  const bg = backgroundPlate(plates.map((p) => fix(p.full, p.f)))
  plates.length = 0
  const ex = new Extractor(W, H, bg, picked, a.bursts, job.clipFrames ?? 20)
  const busy = (t: number) => picked.some((b) => t >= b.start - 0.05 && t <= b.end + 0.05)
  const waiting = new Set(ex.sprites)
  let single = new Uint8ClampedArray(0)
  const lift = (t: number) => {
    for (const s of waiting) if (t > s.burst.end) {
      waiting.delete(s)
      const rgb = s.rgb.slice()
      say({ type: 'lifted', id: s.burst.id, x: s.x, y: s.y, width: s.width, height: s.height, rgb }, [rgb.buffer])
    }
  }
  for await (const { full, f } of frames((f) => ({ full: f === singleAt || busy(f / FPS) }))) {
    if (full && f === singleAt) single = new Uint8ClampedArray(fix(full, f).data)
    if (full && busy(f / FPS)) ex.push(fix(full, f), f / FPS)
    lift(f / FPS)
    if (f % 6 === 0) say({ type: 'progress', stage: 'collecting', value: f / total })
  }
  lift(Infinity)
  say({ type: 'progress', stage: 'composing', value: 0 })
  // Bake the exposure into every sprite. Replays keep the brightness that was filmed.
  const gain = exposure(W, H, ex.sprites)
  for (const s of ex.sprites) for (let i = 0; i < s.rgb.length; i++) s.rgb[i] = s.rgb[i] * gain
  const photo = compose(W, H, bg, ex.sprites, 1)
  const sound = job.pcm && job.sampleRate ? matchSound(a.bursts.map((b) => b.start), job.pcm, job.sampleRate) : null
  say({ type: 'done', width: W, height: H, photo, background: bg, sprites: ex.sprites, bursts: a.bursts, sound, shake: a.steady.shake, crop: border(), single, singleAt: singleAt / FPS, seconds, cutShort: whole > seconds + 0.5, warning: a.steady.shake > 0.045 ? 'ghosting' : null }, [photo.buffer, single.buffer])

  function border() {
    const c = { left: 0, top: 0, right: 0, bottom: 0 }
    for (let f = 0; f < total; f++) {
      const dx = ((a.steady.shifts[f * 2] ?? 0) * W) / w, dy = ((a.steady.shifts[f * 2 + 1] ?? 0) * W) / w
      c.left = Math.max(c.left, dx); c.right = Math.max(c.right, -dx); c.top = Math.max(c.top, dy); c.bottom = Math.max(c.bottom, -dy)
    }
    return { left: Math.ceil(c.left), top: Math.ceil(c.top), right: Math.ceil(c.right), bottom: Math.ceil(c.bottom) }
  }
}

/** Counts small bright details, so the frame with the most visible sparks wins, not the one with the biggest white flash. */
function sparks(f: Frame): number {
  const { width, height, data } = f
  let n = 0
  for (let y = 2; y < height - 2; y++)
    for (let x = 2; x < width - 2; x++) {
      const i = (y * width + x) * 4 + 1
      if (data[i] < 250 && data[i] * 2 - data[i - 8] - data[i + 8] > 40) n++
    }
  return n
}
