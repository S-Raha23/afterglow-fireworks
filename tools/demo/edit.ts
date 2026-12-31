// Browser side of the demo: puts recorded screens, the original clip, captions and the recorded sound into one file.
import { ALL_FORMATS, AudioBufferSource, BlobSource, BufferTarget, CanvasSink, CanvasSource, Input, Output, WebMOutputFormat } from 'mediabunny'

type Shot =
  | { kind: 'clip'; from: number; to: number; caption: string; sound?: boolean }
  | { kind: 'freeze'; at: number; time: number; caption: string }
  | { kind: 'screen'; name: string; from: number; to: number; speed?: number; caption: string; sound?: boolean }
  | { kind: 'card'; time: number; lines: string[]; small: string[] }
interface Reel { frames: { file: string; t: number }[]; sound: string | null; soundAt: number }

const W = 1600, H = 1000, PIC = 900
const get = async (u: string) => (await fetch(u)).blob()

async function makeDemo({ clip, reels, shots }: { clip: string; reels: Record<string, Reel>; shots: Shot[] }) {
  for (const [family, file] of [['Sky Serif', 'serif'], ['Sky Sans', 'sans']]) document.fonts.add(await new FontFace(family, `url(/f/work/demo/${file}.woff2)`).load())
  const canvas = new OffscreenCanvas(W, H), g = canvas.getContext('2d', { alpha: false })!
  const output = new Output({ format: new WebMOutputFormat(), target: new BufferTarget() })
  const video = new CanvasSource(canvas, { codec: 'vp9', bitrate: 3_200_000, keyFrameInterval: 4 })
  const audio = new AudioBufferSource({ codec: 'opus', bitrate: 128_000 })
  output.addVideoTrack(video, { frameRate: 30 })
  output.addAudioTrack(audio)
  await output.start()
  const input = new Input({ source: new BlobSource(await get(clip)), formats: ALL_FORMATS })
  const film = new CanvasSink((await input.getPrimaryVideoTrack())!, { width: W, height: PIC, fit: 'cover' })
  const long = (s: Shot) => s.kind === 'clip' ? s.to - s.from : s.kind === 'screen' ? (s.to - s.from) / (s.speed ?? 1) : s.time
  const total = shots.reduce((n, s) => n + long(s), 0)
  const mix = new OfflineAudioContext(2, Math.ceil(total * 48000), 48000)
  const lay = (b: AudioBuffer, at: number, from: number, time: number) => {
    const s = mix.createBufferSource(), v = mix.createGain()
    s.buffer = b
    const skip = Math.max(0, -from)
    v.gain.setValueAtTime(0, at + skip); v.gain.linearRampToValueAtTime(1, at + skip + 0.05); v.gain.setValueAtTime(1, at + time - 0.3); v.gain.linearRampToValueAtTime(0, at + time)
    s.connect(v).connect(mix.destination)
    s.start(at + skip, Math.max(0, from), time - skip)
  }
  const night = () => { g.fillStyle = '#05060f'; g.fillRect(0, 0, W, H) }
  const words = (text: string, a: number) => {
    g.globalAlpha = a; g.fillStyle = '#f4f1ea'; g.font = '40px "Sky Serif"'; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText(text, W / 2, PIC + 50); g.globalAlpha = 1
  }
  let n = 0, start = 0
  const loud = await new AudioContext().decodeAudioData(await (await get(clip)).arrayBuffer())
  for (const s of shots) {
    const time = long(s), count = Math.round(time * 30)
    const ease = (k: number) => Math.min(1, k / 9, (count - k) / 9)
    if (s.kind === 'clip' || s.kind === 'freeze') {
      const times = Array.from({ length: count }, (_, k) => s.kind === 'clip' ? s.from + k / 30 : s.at)
      let k = 0
      for await (const f of film.canvasesAtTimestamps(times)) { night(); if (f) g.drawImage(f.canvas, 0, 0); words(s.caption, ease(k++)); await video.add(n++ / 30, 1 / 30) }
      if (s.kind === 'clip' && s.sound) lay(loud, start, s.from, time)
    } else if (s.kind === 'screen') {
      const reel = reels[s.name]
      let at = -1, shown: ImageBitmap | null = null
      for (let k = 0; k < count; k++) {
        const t = s.from + (k / 30) * (s.speed ?? 1)
        let i = Math.max(0, at)
        while (i + 1 < reel.frames.length && reel.frames[i + 1].t <= t) i++
        if (i !== at) { shown?.close(); shown = await createImageBitmap(await get('/f/' + reel.frames[i].file)); at = i }
        night(); g.drawImage(shown!, 0, 0, W, PIC); words(s.caption, ease(k)); await video.add(n++ / 30, 1 / 30)
      }
      if (s.sound && reel.sound) lay(await new AudioContext().decodeAudioData(await (await get('/f/' + reel.sound)).arrayBuffer()), start, s.from - reel.soundAt, time)
    } else for (let k = 0; k < count; k++) {
      night(); g.globalAlpha = ease(k); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#f4f1ea'
      s.lines.forEach((l, i) => { g.font = `${i ? 54 : 120}px "Sky Serif"`; g.fillText(l, W / 2, 380 + i * 110) })
      g.font = '26px "Sky Sans"'; g.fillStyle = 'rgb(244 241 234 / .74)'
      s.small.forEach((l, i) => g.fillText(l, W / 2, 660 + i * 42))
      g.globalAlpha = 1
      await video.add(n++ / 30, 1 / 30)
    }
    start += time
  }
  await audio.add(await mix.startRendering())
  await output.finalize()
  const u = new Uint8Array(output.target.buffer!)
  let b = ''
  for (let i = 0; i < u.length; i += 32768) b += String.fromCharCode(...u.subarray(i, i + 32768))
  return { data: btoa(b), seconds: total }
}
Object.assign(window, { makeDemo })
