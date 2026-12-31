import test from 'node:test'
import assert from 'node:assert/strict'
import { Detector, Extractor, backgroundPlate, compose, matchSound, measureShake, overlap, selectBursts, shiftFrame } from '../src/index.ts'
import { makeShow } from '../tools/synth.ts'

const W = 240, H = 135, fps = 30
function analyse(o: { seed: number; count: number; spread: number; shake?: number }) {
  const show = makeShow({ width: W, height: H, fps, seconds: 24, ...o })
  const d = new Detector(W, H, fps)
  for (let f = 0; f < show.frames; f++) d.push(show.frame(f))
  return { show, a: d.finish() }
}
function match(show: ReturnType<typeof makeShow>, a: ReturnType<Detector['finish']>) {
  const used = new Set<number>()
  let hit = 0
  for (const t of show.truth) {
    const m = a.bursts.find((b) => !used.has(b.id) && Math.abs(b.start - t.t) < 0.2 && Math.hypot(b.x - t.x, (b.y - t.y) * 0.5625) < 0.09)
    if (m) { used.add(m.id); hit++ }
  }
  return { recall: hit / show.truth.length, precision: hit / Math.max(1, a.bursts.length) }
}

test('finds fireworks on a steady clip', () => {
  const { show, a } = analyse({ seed: 2, count: 14, spread: 0.2 })
  const m = match(show, a)
  assert.ok(m.recall >= 0.85 && m.precision >= 0.9, JSON.stringify(m))
})

test('still works when the phone shakes', () => {
  const { show, a } = analyse({ seed: 4, count: 20, spread: 0.25, shake: 0.02 })
  const m = match(show, a)
  assert.ok(a.steady.tracked && !a.steady.tooShaky && a.steady.shake > 0.01)
  assert.ok(m.recall >= 0.8 && m.precision >= 0.85, JSON.stringify(m))
})

test('an empty night sky gives no fireworks', () => {
  const show = makeShow({ width: W, height: H, fps, seconds: 6, count: 1, seed: 3 })
  const d = new Detector(W, H, fps)
  for (let f = 0; f < 20; f++) d.push(show.frame(f % 12))
  assert.equal(d.finish().bursts.length, 0)
})

test('selection keeps bursts apart and never moves them', () => {
  const { a } = analyse({ seed: 6, count: 24, spread: 0.2 })
  const picked = selectBursts(a.bursts, W / H)
  assert.ok(picked.length >= 4 && picked.length <= 12)
  for (const p of picked) assert.ok(a.bursts.includes(p))
  for (const p of picked) for (const q of picked) if (p !== q) assert.ok(overlap(p, q, W / H) <= 0.71)
})

test('photo has far more firework light than one frame, without white-out, and a clean skyline', () => {
  const { show, a } = analyse({ seed: 2, count: 14, spread: 0.2 })
  const at = (f: number) => shiftFrame(show.frame(f), a.steady.shifts[f * 2], a.steady.shifts[f * 2 + 1])
  const bg = backgroundPlate(Array.from({ length: 17 }, (_, k) => at(Math.floor((k * (show.frames - 1)) / 16))))
  const picked = selectBursts(a.bursts, W / H)
  const ex = new Extractor(W, H, bg, picked, a.bursts)
  for (let f = 0; f < show.frames; f++) ex.push(at(f), f / fps)
  const photo = compose(W, H, bg, ex.sprites)
  const lit = (d: ArrayLike<number>) => { let n = 0; for (let i = 0; i < W * H * 4; i += 4) if (Math.max(d[i], d[i + 1], d[i + 2]) > 80) n++; return n }
  let one = 0
  for (const b of picked) one = Math.max(one, lit(at(Math.round((b.start + 0.5) * fps)).data))
  assert.ok(lit(photo) > one * 2, `${lit(photo)} vs ${one}`)
  let white = 0
  for (let i = 0; i < photo.length; i += 4) if (Math.min(photo[i], photo[i + 1], photo[i + 2]) > 245) white++
  assert.ok(white / (W * H) < 0.02)
  let drift = 0
  for (let x = 0; x < W; x++) drift = Math.max(drift, Math.abs(photo[((H - 2) * W + x) * 4] - bg[((H - 2) * W + x) * 3]))
  assert.ok(drift < 30)
})

test('sound delay gives the distance, and stays silent when unsure', () => {
  const { show, a } = analyse({ seed: 2, count: 14, spread: 0.2 })
  const starts = a.bursts.map((b) => b.start)
  const good = matchSound(starts, show.audio(1.6), 44100)
  assert.ok(good.reliable && Math.abs(good.delay - 1.6) < 0.08, JSON.stringify(good))
  assert.equal(matchSound(starts, show.audio(0), 44100).reliable, false)
  let seed = 1
  const noise = new Float32Array(44100 * 24).map(() => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - 0.5) * 0.2 })
  assert.equal(matchSound(starts, noise, 44100).reliable, false)
  assert.equal(matchSound(starts.slice(0, 4), show.audio(1.6), 44100).reliable, false)
})

// The tests below come from problems seen on real clips.

test('fireworks and smoke over a plain black sky are not mistaken for a shaking camera', () => {
  const show = makeShow({ width: W, height: H, fps, seconds: 16, seed: 7, count: 22, spread: 0.12 })
  const frames: Uint8Array[] = []
  for (let f = 0; f < show.frames; f++) {
    const fr = show.frame(f), l = new Uint8Array(W * H)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x
      // no skyline, but a slowly drifting cloud of lit smoke
      const smoke = 70 * Math.exp(-(((x - 120 - f * 0.12) / 34) ** 2) - ((y - 60) / 22) ** 2) * (0.6 + 0.4 * Math.sin(x * 0.7 + f * 0.05) * Math.cos(y * 0.6))
      l[i] = y > H * 0.7 ? 6 : Math.min(255, Math.max(fr.data[i * 4], fr.data[i * 4 + 1], fr.data[i * 4 + 2]) + smoke)
    }
    frames.push(l)
  }
  assert.equal(measureShake(frames, W, H).tooShaky, false)
})

test('a camera swinging wildly is reported, not hidden', () => {
  const show = makeShow({ width: W, height: H, fps, seconds: 12, seed: 4, count: 12, spread: 0.25, shake: 0.09 })
  const d = new Detector(W, H, fps)
  for (let f = 0; f < show.frames; f++) d.push(show.frame(f))
  assert.equal(d.finish().steady.tooShaky, true)
})

function oneBurst(light: (d: number) => [number, number, number]) {
  const w = 320, h = 180, bg = new Uint8ClampedArray(w * h * 3)
  const burst = { id: 0, start: 0, end: 1, x: 0.5, y: 0.5, r: 0.2, score: 1 }
  const ex = new Extractor(w, h, bg, [burst], [burst])
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = light(Math.hypot(x - 160, y - 90)); data.set([...c, 255], (y * w + x) * 4) }
  ex.push({ width: w, height: h, data }, 0.5)
  return { s: ex.sprites[0], at: (x: number, y: number) => { const s = ex.sprites[0]; const o = ((y - s.y) * s.width + x - s.x) * 3; return [...s.rgb.subarray(o, o + 3)] } }
}

test('smooth lit smoke does not become a white patch in the photo', () => {
  const { at } = oneBurst((d) => { const v = 150 * Math.exp(-((d / 45) ** 2)); return [v, v * 0.9, v * 0.8] })
  assert.ok(Math.max(...at(160, 90)) < 40 && Math.max(...at(185, 100)) < 40)
})

test('a red spark in red smoke stays red', () => {
  const { at } = oneBurst((d) => (d < 2.2 ? [250, 60, 50] : d < 60 ? [90, 15, 12] : [0, 0, 0]))
  const [r, g, b] = at(160, 90)
  assert.ok(r > 120 && r > g * 2.5 && r > b * 2.5, `${r},${g},${b}`)
})

test('light of a firework that is not in the photo leaves no dark wedge', () => {
  const w = 320, h = 180, bg = new Uint8ClampedArray(w * h * 3)
  const a = { id: 0, start: 0, end: 1, x: 0.45, y: 0.5, r: 0.2, score: 1 }, other = { ...a, id: 1, x: 0.55, score: 0.4 }
  const ex = new Extractor(w, h, bg, [a], [a, other])
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) data.set([255, 200, 90, 255], (y * w + x) * 4)
  ex.push({ width: w, height: h, data }, 0.6)
  const s = ex.sprites[0], o = ((88 - s.y) * s.width + 176 - s.x) * 3
  assert.ok(s.rgb[o] > 100, String(s.rgb[o]))
})

test('no distance is claimed when only some fireworks fit', () => {
  const rate = 8000, pcm = new Float32Array(rate * 24)
  let q = 11
  const rnd = () => ((q = (q * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < pcm.length; i++) pcm[i] = (rnd() - 0.5) * 0.02
  const starts = Array.from({ length: 14 }, (_, i) => 1 + i * 1.4 + rnd() * 0.5)
  for (let n = 0; n < 26; n++) { const at = Math.floor(rnd() * 22 * rate); for (let k = 0; k < 1600; k++) pcm[at + k] += (rnd() - 0.5) * Math.exp(-k / 500) }
  assert.equal(matchSound(starts, pcm, rate).reliable, false)
})
