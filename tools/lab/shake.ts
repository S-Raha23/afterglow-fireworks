import { readFileSync } from 'node:fs'
import { Detector, selectBursts } from '../../engine/src/index.ts'
for (const f of process.argv.slice(2)) {
  const b = readFileSync(`work/${f}.luma`), w = b[0] + b[1] * 256, h = b[2] + b[3] * 256, n = w * h, F = (b.length - 4) / n
  const d = new Detector(w, h, 30)
  for (let k = 0; k < F; k++) { const a = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { const v = b[4 + k * n + i]; a[i * 4] = a[i * 4 + 1] = a[i * 4 + 2] = v }; d.push({ width: w, height: h, data: a }) }
  const a = d.finish()
  const p = selectBursts(a.bursts, w / h)
  console.log(f, `${w}x${h}`, F, 'shake', a.steady.shake.toFixed(3), 'tracked', a.steady.tracked, 'tooShaky', a.steady.tooShaky, 'bursts', a.bursts.length, 'picked', p.length)
  if (process.env.V) for (const x of p) console.log('  ', x.start.toFixed(2), x.end.toFixed(2), x.x.toFixed(2), x.y.toFixed(2), 'r', x.r.toFixed(3), 's', x.score.toFixed(2))
}
