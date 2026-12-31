// Downloads the real fireworks clips for Afterglow into ./footage and checks every file.
// Run: node get-footage.mjs   (safe to run again, finished files are skipped)
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, readFile, rename, stat } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const dir = join(here, 'footage')
const clips = JSON.parse(await readFile(join(dir, 'clips.json'), 'utf8')).clips
await mkdir(dir, { recursive: true })
const sha1 = async (p) => { const h = createHash('sha1'); await pipeline(createReadStream(p), h); return h.digest('hex') }
const good = async (p, c) => { try { return (await stat(p)).size === c.bytes && (await sha1(p)) === c.sha1 } catch { return false } }

let ok = 0
for (const c of clips) {
  const file = join(dir, c.file)
  if (await good(file, c)) { console.log(`[ok]   ${c.file} (already here)`); ok++; continue }
  for (let n = 1; n <= 3; n++) {
    try {
      const r = await fetch(c.url, { headers: { 'User-Agent': 'AfterglowHackathon/1.0 (student project; one-time download of 4 clips)' }, signal: AbortSignal.timeout(15 * 60_000) })
      if (!r.ok) throw new Error(`server said ${r.status}`)
      let got = 0, shown = -1
      const progress = new Transform({ transform(b, _e, next) { got += b.length; const p = Math.floor((got / c.bytes) * 10) * 10; if (p > shown) { shown = p; process.stdout.write(`\r       ${c.file} ${Math.min(100, p)}%   `) } next(null, b) } })
      await pipeline(Readable.fromWeb(r.body), progress, createWriteStream(file + '.part'))
      process.stdout.write('\r')
      if (!(await good(file + '.part', c))) throw new Error('the file does not match its fingerprint')
      await rename(file + '.part', file)
      console.log(`[ok]   ${c.file} (${(c.bytes / 1e6).toFixed(0)} MB)          `)
      ok++
      break
    } catch (e) {
      console.log(`\n[try ${n}/3] ${c.file}: ${e.cause?.code ?? e.message}`)
      if (n < 3) await new Promise((s) => setTimeout(s, n * 4000))
    }
  }
}
console.log(`${ok} of ${clips.length} clips ready.`)
process.exit(ok >= 1 ? 0 : 1)
