// Node side of the lab. Bundles the harness, serves files, opens a browser.
// node tools/lab/lab.mjs sheet footage/a.webm 0 60 2 work/a.jpg | trim in 15 35 720 6e6 out.webm | run in out.png
import { build } from 'esbuild'
import { chromium } from '@playwright/test'
import { createReadStream } from 'node:fs'
import { mkdir, rm, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../..')
export async function openLab(extra = {}) {
  const out = join(root, 'work/lab/' + process.pid)
  await mkdir(out, { recursive: true })
  await build({ entryPoints: { harness: join(root, 'tools/lab/harness.ts'), worker: join(root, 'engine/browser/worker.ts'), helper: join(root, 'engine/browser/helper.ts'), ...extra }, bundle: true, format: 'esm', outdir: out, logLevel: 'error' })
  const server = createServer(async (q, r) => {
    let p = decodeURIComponent(q.url.split('?')[0])
    if (p === '/') return r.setHeader('content-type', 'text/html').end('<script type=module src=/harness.js></script>')
    if (p === '/helper.ts') p = '/helper.js'
    const f = p.startsWith('/f/') ? join(root, p.slice(3)) : join(out, p)
    try { const s = await stat(f); r.setHeader('content-length', s.size); r.setHeader('content-type', f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream'); createReadStream(f).pipe(r) } catch { r.statusCode = 404; r.end() }
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  const browser = await chromium.launch(process.env.CHROME ? { channel: 'chrome', headless: false } : {})
  const page = await browser.newPage()
  if (process.env.LOG) page.on('console', (m) => console.log(m.text()))
  page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && console.error(m.text()))
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.lab)
  return { page, close: async () => { await browser.close(); server.close(); await rm(out, { recursive: true, force: true }) } }
}
if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const [cmd, src, ...a] = process.argv.slice(2)
  const { page, close } = await openLab()
  const url = '/f/' + src
  const n = a.slice(0, -1).map(Number)
  const dest = a.at(-1)
  if (cmd === 'run') {
    const r = await page.evaluate(([u, w, s, ph]) => window.lab.run(u, w ? { maxWidth: w, maxSeconds: s || 45, phone: ph } : {}), [url, n[0], n[1], !!process.env.HW])
    if (r.photo) { await writeFile(dest, Buffer.from(r.photo, 'base64')); delete r.photo }
    console.log(JSON.stringify(r).replaceAll('},{', '},\n {'))
  } else await writeFile(dest, Buffer.from(await page.evaluate(([c, u, n]) => window.lab[c](u, ...n), [cmd, url, n]), 'base64'))
  await close()
}
