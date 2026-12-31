// Builds the two sample skies from the real clips in footage/, with the same code the site uses.
// Run: npm run sample   (needs footage/, see get-footage.mjs)
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { openLab } from './lab/lab.mjs'

const root = resolve(import.meta.dirname, '..')
const samples = [
  { name: 'wide', clip: 'valdosta-finale.webm', start: 48, end: 61, webWidth: 960, bitrate: 1_500_000 },
  { name: 'tall', clip: 'valdosta-phone.webm', start: 24, end: 45, webWidth: 540, bitrate: 900_000 },
]
await mkdir(join(root, 'public/sample'), { recursive: true })
const { page, close } = await openLab({ sample: join(root, 'tools/lab/sample.ts') })
await page.addScriptTag({ url: '/sample.js', type: 'module' })
await page.waitForFunction(() => window.makeSample)
for (const s of samples) {
  // The engine sees a high quality trim. Visitors get a small one, only to show the video behind the making scene.
  const r = await page.evaluate(async (s) => {
    const clean = await window.lab.trim('/f/footage/' + s.clip, s.start, s.end, 1920, 24_000_000)
    const small = await window.lab.trim('/f/footage/' + s.clip, s.start, s.end, s.webWidth, s.bitrate)
    return { ...(await window.makeSample(clean)), small }
  }, s)
  for (const [file, data] of [[`${s.name}.sky`, r.pack], [`${s.name}.jpg`, r.photo], [`${s.name}-og.jpg`, r.og], [`${s.name}.webm`, r.small]]) await writeFile(join(root, 'public/sample', file), Buffer.from(data, 'base64'))
  console.log(s.name, r.info)
}
await close()
