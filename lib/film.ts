import { Stage } from './stage.ts'
import type { Sky } from './sky.ts'
import type { Speaker } from './sound.ts'

const kinds = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm']
export const filmType = () => (typeof MediaRecorder === 'undefined' || !('captureStream' in HTMLCanvasElement.prototype) ? null : kinds.find((k) => MediaRecorder.isTypeSupported(k)) ?? null)

/** A tall clip for stories: every firework arrives in the order it happened, the photo rests, then the finale. */
export async function makeFilm(sky: Sky, removed: Set<number>, speaker: Speaker, onProgress: (v: number) => void, stop: AbortSignal): Promise<Blob> {
  const type = filmType()
  if (!type) throw new Error('no recorder')
  const canvas = document.createElement('canvas')
  const stage = new Stage(canvas, sky)
  const order = sky.fireworks.map((_, i) => i).filter((i) => !removed.has(i)).sort((a, b) => sky.fireworks[a].start - sky.fireworks[b].start)
  stage.hidden = new Set(sky.fireworks.keys())
  stage.resize(1080, 1920, 1)
  speaker.wake()
  const stream = canvas.captureStream(30)
  const sound = speaker.record()
  if (sound && sky.fireworks.some((f) => f.sound)) stream.addTrack(sound)
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 9_000_000 })
  const bits: Blob[] = []
  rec.ondataavailable = (e) => { if (e.data.size) bits.push(e.data) }
  const ended = new Promise<void>((ok) => { rec.onstop = () => ok() })
  const gap = Math.min(0.6, 5 / order.length), rest = 0.6 + order.length * gap + 1.6, total = Math.min(12, Math.max(8, rest + 3.4))
  rec.start(500)
  const t0 = performance.now()
  let next = 0, finale = false
  await new Promise<void>((ok) => {
    const beat = () => {
      const t = (performance.now() - t0) / 1000
      onProgress(Math.min(1, t / total))
      while (next < order.length && t > 0.6 + next * gap) {
        const i = order[next++]
        stage.hidden.delete(i)
        stage.replay(i)
        speaker.play(sky, sky.fireworks[i], 0.6)
      }
      if (!finale && t > rest) {
        finale = true
        const row = [...order].sort((a, b) => sky.fireworks[a].x - sky.fireworks[b].x)
        row.forEach((i, k) => { stage.replay(i, k * 0.09); speaker.play(sky, sky.fireworks[i], 0.95 / Math.sqrt(row.length), k * 0.09) })
      }
      if (!stage.busy) stage.draw(performance.now() / 1000)
      if (t >= total || stop.aborted) ok()
      else setTimeout(beat, 33)
    }
    beat()
  })
  rec.stop()
  await ended
  stage.stop()
  stream.getVideoTracks().forEach((t) => t.stop())
  if (stop.aborted) throw new DOMException('stopped', 'AbortError')
  const out = new Blob(bits, { type: type.split(';')[0] })
  if (out.size < 10000) throw new Error('empty recording')
  return out
}
export function saveFile(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
