/** Reads video frames, and does the two slow jobs: watching the video small, and collecting fireworks full size. */
import { ALL_FORMATS, BlobSource, Input, VideoSampleSink, type InputVideoTrack, type VideoSample } from 'mediabunny'
import { Extractor } from '../src/compose.ts'
import { toLuma } from '../src/detect.ts'
import { shiftFrame } from '../src/steady.ts'
import type { Burst, Frame, Sprite } from '../src/types.ts'

export const FPS = 30
export const openVideo = (file: Blob) => new Input({ source: new BlobSource(file), formats: ALL_FORMATS })

export interface View { W: number; H: number; w: number; h: number; total: number; first: number; soft: boolean }
export type HelperJob = { file: Blob; view: View } & (
  | { type: 'scan'; from: number; to: number; full: number[] }
  | { type: 'gather'; mine: Burst[]; shown: Burst[]; bg: Uint8ClampedArray; shifts: Float32Array; clipFrames: number }
)
export type HelperNews =
  | { type: 'step'; frames: number }
  | { type: 'scanned'; from: number; lumas: Uint8Array[]; sparks: number[]; plates: { f: number; full: Frame }[] }
  | { type: 'sprite'; sprite: Sprite }
  | { type: 'end' }
  | { type: 'failed'; detail: string }

/**
 * Frames `from` to `to`, in ordinary memory.
 * `need` says which sizes are wanted for a frame, so nothing is drawn for no reason.
 */
export async function* frames(track: InputVideoTrack, v: View, from: number, to: number, need: (f: number) => { small?: boolean; full?: boolean }) {
  const board = (width: number, height: number) => new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true, alpha: false })!
  const big = board(v.W, v.H), mini = board(v.w, v.h)
  mini.imageSmoothingQuality = 'medium'
  const read = (c: OffscreenCanvasRenderingContext2D, width: number, height: number): Frame => ({ width, height, data: c.getImageData(0, 0, width, height).data })
  const sink = new VideoSampleSink(track, v.soft ? { hardwareAcceleration: 'prefer-software' } : {})
  let f = from, shown = -1
  let small: Frame | null = null, full: Frame | null = null
  for await (const got of sink.samplesAtTimestamps(Array.from({ length: to - from }, (_, k) => v.first + (from + k) / FPS))) {
    const n = need(f)
    if (got) {
      if (got.timestamp !== shown) { small = null; full = null; shown = got.timestamp }
      if (n.full && !full) { await paint(got, big, v.W, v.H); full = read(big, v.W, v.H) }
      if (n.small && !small) { await paint(got, mini, v.w, v.h); small = read(mini, v.w, v.h) }
      got.close()
    }
    yield { small: n.small ? small : null, full: n.full ? full : null, f }
    f++
  }
}

/**
 * Draws one video frame at the wanted size. Phones film in HDR, and turning HDR into ordinary colour inside a readable
 * canvas can be slow. Going through a small bitmap first was faster in full runs on real clips.
 */
async function paint(sample: VideoSample, c: OffscreenCanvasRenderingContext2D, width: number, height: number) {
  const turn = sample.rotation, side = turn === 90 || turn === 270
  const bw = side ? height : width, bh = side ? width : height
  const frame = sample.toVideoFrame()
  let small: ImageBitmap | null = null
  try { small = await createImageBitmap(frame, { resizeWidth: bw, resizeHeight: bh, resizeQuality: 'medium' }) } catch { /* drawn directly below */ } finally { frame.close() }
  if (!small) return sample.draw(c, 0, 0, width, height)
  c.save()
  c.translate(width / 2, height / 2)
  c.rotate((turn * Math.PI) / 180)
  c.drawImage(small, -bw / 2, -bh / 2)
  c.restore()
  small.close()
}

export const steadyFrame = (frame: Frame, f: number, shifts: Float32Array, v: View) => shiftFrame(frame, ((shifts[f * 2] ?? 0) * v.W) / v.w, ((shifts[f * 2 + 1] ?? 0) * v.W) / v.w)

export async function help(job: HelperJob, out: (m: HelperNews, move?: Transferable[]) => void) {
  const track = (await openVideo(job.file).getPrimaryVideoTrack())!
  const v = job.view
  if (job.type === 'scan') {
    const want = new Set(job.full)
    const lumas: Uint8Array[] = [], counts: number[] = [], plates: { f: number; full: Frame }[] = []
    let last: Uint8Array | null = null, count = 0, since = 0
    for await (const { small, full, f } of frames(track, v, job.from, job.to, (f) => ({ small: true, full: want.has(f) }))) {
      if (small) { last = toLuma(small); count = sparks(small) }
      lumas.push(last ? last.slice() : new Uint8Array(v.w * v.h))
      counts.push(count)
      if (full) plates.push({ f, full })
      if (++since === 6) { out({ type: 'step', frames: since }); since = 0 }
    }
    out({ type: 'scanned', from: job.from, lumas, sparks: counts, plates }, lumas.map((l) => l.buffer))
    return
  }
  const from = Math.max(0, Math.floor(Math.min(...job.mine.map((b) => b.start)) * FPS) - 1)
  const to = Math.min(v.total, Math.ceil(Math.max(...job.mine.map((b) => b.end)) * FPS) + 2)
  const busy = (t: number) => job.mine.some((b) => t >= b.start - 0.05 && t <= b.end + 0.05)
  const ex = new Extractor(v.W, v.H, job.bg, job.mine, job.shown, job.clipFrames, 0.5, job.shown)
  const waiting = new Set(ex.sprites)
  const lift = (t: number) => { for (const s of waiting) if (t > s.burst.end) { waiting.delete(s); out({ type: 'sprite', sprite: s }) } }
  for await (const { full, f } of frames(track, v, from, to, (f) => ({ full: busy(f / FPS) }))) {
    if (full) ex.push(steadyFrame(full, f, job.shifts, v), f / FPS)
    lift(f / FPS)
    if (f % 6 === 0) out({ type: 'step', frames: 6 })
  }
  lift(Infinity)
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
