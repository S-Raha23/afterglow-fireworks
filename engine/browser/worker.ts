/// <reference lib="webworker" />
/**
 * Runs the whole engine away from the page, so the interface never freezes.
 * One worker leads. It splits the reading of the video between a few helpers (helper.ts), because reading
 * full size frames is the slow part. Each firework is always collected from start to end by one helper.
 */
import type { InputVideoTrack } from 'mediabunny'
import { Detector } from '../src/detect.ts'
import { backgroundPlate, brightShare, compose, exposure, settle } from '../src/compose.ts'
import { litShare } from '../src/real.ts'
import { selectBursts } from '../src/select.ts'
import { matchSound, type SoundMatch } from '../src/sound.ts'
import type { Burst, Frame, Sprite } from '../src/types.ts'
import { FPS, frames, help, openVideo, steadyFrame, type HelperJob, type HelperNews, type View } from './read.ts'

export type Problem = 'cannot-open' | 'no-video' | 'too-short' | 'no-fireworks' | 'too-shaky'
export type ToWorker = { type: 'start'; file: Blob; pcm?: Float32Array; sampleRate?: number; maxWidth?: number; maxSeconds?: number; clipFrames?: number; phone?: boolean }
export type FromWorker =
  | { type: 'progress'; stage: 'watching' | 'finding' | 'collecting' | 'composing'; value: number }
  | { type: 'found'; bursts: Burst[]; picked: number[]; seconds: number; width: number; height: number }
  /** One firework is complete: its whole life has been collected. RGB light on black. */
  | { type: 'lifted'; id: number; x: number; y: number; width: number; height: number; rgb: Uint8ClampedArray }
  | { type: 'done'; width: number; height: number; photo: Uint8ClampedArray; background: Uint8ClampedArray; sprites: Sprite[]; bursts: Burst[]; sound: SoundMatch | null; seconds: number; cutShort: boolean; /** seconds of the steady part that was used, or null when all of it was */ part: number | null; /** border to trim, in pixels, where steadying left nothing real */ crop: { left: number; top: number; right: number; bottom: number }; /** the video frame with the most sparks in it */ single: Uint8ClampedArray; singleAt: number; shake: number; warning: 'ghosting' | null }
  | { type: 'problem'; problem: Problem; detail?: string }

const ctx = self as unknown as DedicatedWorkerGlobalScope
const say = (m: FromWorker, move: Transferable[] = []) => ctx.postMessage(m, move)
/** seconds to use when the whole video cannot be held still */
const PART = 22
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2)

ctx.onmessage = async (e: MessageEvent<ToWorker>) => {
  try { await run(e.data) } catch (err) { say({ type: 'problem', problem: 'cannot-open', detail: String(err instanceof Error ? err.stack : err) }) }
}

/** Runs jobs side by side. If this browser cannot start helpers from here, the same work is done in this worker. */
async function share(jobs: HelperJob[], on: (m: HelperNews) => void): Promise<void> {
  await Promise.all(jobs.map((job) => new Promise<void>((ok, no) => {
    const alone = () => { help(job, (m) => on(m)).then(ok, no) }
    let helper: Worker
    try { helper = new Worker(new URL('./helper.ts', import.meta.url), { type: 'module' }) } catch { return alone() }
    let started = false
    helper.onerror = (e) => { e.preventDefault(); helper.terminate(); if (started) no(new Error(e.message)); else alone() }
    helper.onmessage = (e: MessageEvent<HelperNews>) => {
      started = true
      if (e.data.type === 'end') { helper.terminate(); ok() } else if (e.data.type === 'failed') { helper.terminate(); no(new Error(e.data.detail)) } else on(e.data)
    }
    helper.postMessage(job)
  })))
}

async function run(job: ToWorker) {
  const input = openVideo(job.file)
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
  // On computers, decoding on the processor is faster here, because every frame is needed in ordinary memory.
  const setup = await track.getDecoderConfig()
  const soft = !job.phone && !!setup && (await VideoDecoder.isConfigSupported({ ...setup, hardwareAcceleration: 'prefer-software' }).then((r) => !!r.supported, () => false))
  const view: View = { W, H, w, h, total, first, soft }
  const team = Math.max(1, Math.min(job.phone ? 2 : 4, Math.floor((navigator.hardwareConcurrency || 2) / 2)))

  // 1. Watch the whole video, small.
  const want = Array.from({ length: 25 }, (_, k) => Math.floor((k * (total - 1)) / 24))
  const cuts = Array.from({ length: team + 1 }, (_, k) => Math.round((k * total) / team))
  const seen: Extract<HelperNews, { type: 'scanned' }>[] = []
  let read = 0
  await share(cuts.slice(0, -1).map((from, k) => ({ type: 'scan', file: job.file, view, from, to: cuts[k + 1], full: want.filter((f) => f >= from && f < cuts[k + 1]) })), (m) => {
    if (m.type === 'scanned') seen.push(m)
    if (m.type === 'step') { read += m.frames; say({ type: 'progress', stage: 'watching', value: Math.min(1, read / total) }) }
  })
  seen.sort((a, b) => a.from - b.from)
  const lumas = seen.flatMap((s) => s.lumas), counts = seen.flatMap((s) => s.sparks)
  let plates = seen.flatMap((s) => s.plates)
  seen.length = 0

  say({ type: 'progress', stage: 'finding', value: 0 })
  const look = (from: number, to: number) => {
    const det = new Detector(w, h, FPS)
    for (let f = from; f < to; f++) det.pushLuma(lumas[f])
    const a = det.finish()
    // A flash also lights up car roofs, windows and water. Those are not fireworks, so they are never counted.
    const lit = litShare(a, lumas.slice(from, to))
    a.bursts = a.bursts.filter((b) => !(a.steady.tracked && b.y > 0.84) && lit(b) > 0.03)
    // Times and corrections count from the start of the video, whichever part was used.
    for (const b of a.bursts) { b.start += from / FPS; b.end += from / FPS }
    const shifts = new Float32Array(total * 2)
    shifts.set(a.steady.shifts, from * 2)
    return { ...a, shifts, from, to, picked: a.steady.tooShaky ? [] : selectBursts(a.bursts, W / H, 12, 8) }
  }
  let a = look(0, total)
  if (a.steady.tooShaky && seconds > PART + 4) {
    // Arms drift during a long video. Use the part that holds still and shows the most.
    const step = (total - PART * FPS) / 3
    const worth = (x: typeof a) => x.picked.reduce((n, b) => n + 1 + b.score, 0)
    for (let k = 0; k < 4; k++) {
      const from = Math.round(k * step), part = look(from, from + PART * FPS)
      if (!part.steady.tooShaky && (a.steady.tooShaky || worth(part) > worth(a))) a = part
      say({ type: 'progress', stage: 'finding', value: (k + 1) / 4 })
    }
  }
  // No photo is better than a smeared one.
  if (a.steady.tooShaky || a.steady.smeary) return say({ type: 'problem', problem: 'too-shaky' })
  const picked = a.picked
  plates = plates.filter((p) => p.f >= a.from && p.f < a.to)
  let singleAt = a.from
  for (let f = a.from; f < a.to; f++) if (counts[f] > counts[singleAt]) singleAt = f
  if (!picked.length) return say({ type: 'problem', problem: 'no-fireworks' })
  say({ type: 'found', bursts: a.bursts, picked: picked.map((b) => b.id), seconds, width: W, height: H })

  // 2. Collect the whole life of every chosen firework, full size.
  const shifts = a.shifts
  const bg = backgroundPlate(plates.map((p) => steadyFrame(p.full, p.f, shifts, view)))
  plates.length = 0
  const single = new Uint8ClampedArray((await one(track, view, singleAt, shifts))?.data ?? [])
  const groups = split(picked, team)
  const sprites: Sprite[] = []
  const work = groups.reduce((n, g) => n + (Math.max(...g.map((b) => b.end)) - Math.min(...g.map((b) => b.start))) * FPS, 0)
  let done = 0
  await share(groups.map((mine) => ({ type: 'gather', file: job.file, view, mine, shown: picked, bg, shifts, clipFrames: job.clipFrames ?? 20 })), (m) => {
    if (m.type === 'step') { done += m.frames; say({ type: 'progress', stage: 'collecting', value: Math.min(1, done / work) }) }
    if (m.type !== 'sprite') return
    const s = m.sprite
    if (brightShare(s) < 0.01) return
    sprites.push(s)
    const rgb = s.rgb.slice()
    say({ type: 'lifted', id: s.burst.id, x: s.x, y: s.y, width: s.width, height: s.height, rgb }, [rgb.buffer])
  })
  if (!sprites.length) return say({ type: 'problem', problem: 'no-fireworks' })
  sprites.sort((p, q) => p.burst.start - q.burst.start)
  say({ type: 'progress', stage: 'composing', value: 0 })
  // Bake the exposure into every sprite. Replays keep the brightness that was filmed.
  settle(W, H, sprites)
  const gain = exposure(W, H, sprites)
  for (const s of sprites) for (let i = 0; i < s.rgb.length; i++) s.rgb[i] = s.rgb[i] * gain
  const photo = compose(W, H, bg, sprites, 1)
  const sound = job.pcm && job.sampleRate ? matchSound(a.bursts.map((b) => b.start), job.pcm, job.sampleRate) : null
  say({ type: 'done', width: W, height: H, photo, background: bg, sprites, bursts: a.bursts, sound, shake: a.steady.shake, crop: border(shifts, view), single, singleAt: singleAt / FPS, seconds, cutShort: whole > seconds + 0.5, part: a.to - a.from < total ? PART : null, warning: a.steady.shake > 0.045 ? 'ghosting' : null }, [photo.buffer, single.buffer])
}

async function one(track: InputVideoTrack, v: View, f: number, shifts: Float32Array): Promise<Frame | null> {
  for await (const { full } of frames(track, v, f, f + 1, () => ({ full: true }))) return full && steadyFrame(full, f, shifts, v)
  return null
}

/** Neighbours in time go to the same helper. Each group gets about the same amount of video to read. */
function split(bursts: Burst[], n: number): Burst[][] {
  const list = [...bursts].sort((a, b) => a.start - b.start)
  const all = list.reduce((s, b) => s + b.end - b.start, 0)
  const out: Burst[][] = Array.from({ length: n }, () => [])
  let sum = 0
  for (const b of list) { out[Math.min(n - 1, Math.floor(((sum + (b.end - b.start) / 2) / all) * n))].push(b); sum += b.end - b.start }
  return out.filter((g) => g.length)
}

function border(shifts: Float32Array, v: View) {
  const c = { left: 0, top: 0, right: 0, bottom: 0 }
  for (let f = 0; f < v.total; f++) {
    const dx = ((shifts[f * 2] ?? 0) * v.W) / v.w, dy = ((shifts[f * 2 + 1] ?? 0) * v.W) / v.w
    c.left = Math.max(c.left, dx); c.right = Math.max(c.right, -dx); c.top = Math.max(c.top, dy); c.bottom = Math.max(c.bottom, -dy)
  }
  return { left: Math.ceil(c.left), top: Math.ceil(c.top), right: Math.ceil(c.right), bottom: Math.ceil(c.bottom) }
}
