/** Rebuilds the two test videos in ../fixtures (needs ffmpeg). Run: node tools/make-fixture.ts */
import { spawn } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeShow } from './synth.ts'
const W = 960, H = 540, fps = 30, seconds = 22, delay = 1.6
const dir = fileURLToPath(new URL('../../fixtures/', import.meta.url))
mkdirSync(dir, { recursive: true })
const wavPath = join(tmpdir(), 'afterglow-fixture.wav')
for (const [name, shake] of [['synthetic-show', 0], ['synthetic-handheld', 0.018]] as const) {
  const s = makeShow({ width: W, height: H, fps, seconds, count: 18, seed: 11, spread: 0.24, shake })
  const pcm = s.audio(delay)
  const wav = Buffer.alloc(44 + pcm.length * 2)
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + pcm.length * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(44100, 24); wav.writeUInt32LE(88200, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(pcm.length * 2, 40)
  for (let i = 0; i < pcm.length; i++) wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, pcm[i])) * 32000), 44 + i * 2)
  writeFileSync(wavPath, wav)
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(fps), '-i', '-', '-i', wavPath, '-c:v', 'libx264', '-crf', '27', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', '-shortest', dir + name + '.mp4'], { stdio: ['pipe', 'inherit', 'inherit'] })
  for (let f = 0; f < s.frames; f++) if (!ff.stdin.write(Buffer.from(s.frame(f).data.buffer))) await new Promise((r) => ff.stdin.once('drain', r))
  ff.stdin.end()
  await new Promise((r) => ff.on('close', r))
  writeFileSync(dir + name + '.truth.json', JSON.stringify({ note: 'SYNTHETIC test footage with known answers. Tests only. Never show it to users as real fireworks.', width: W, height: H, fps, seconds, shake, soundDelaySeconds: delay, distanceMetres: Math.round(delay * 343), bursts: s.truth }, null, 2))
}
