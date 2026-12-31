// Films the real site in real Chrome with the real sample clip, and cuts it into demo/afterglow-demo.webm.
// Run: npm run demo   (needs footage/ and Chrome; DEMO_URL chooses the site, for example the same build on this computer; default is the live one)
import { chromium } from '@playwright/test'
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { openLab } from './lab/lab.mjs'

const root = resolve(import.meta.dirname, '..'), work = join(root, 'work/demo'), demo = join(root, 'demo')
const site = process.env.DEMO_URL ?? 'https://afterglow-fireworks-iota.vercel.app'
const wish = 'Next year, we watch these together'
await rm(work, { recursive: true, force: true })
await mkdir(work, { recursive: true }); await mkdir(demo, { recursive: true })
process.env.CHROME = '1'
const lab = await openLab({ edit: join(root, 'tools/demo/edit.ts') })
const source = join(work, 'source.webm')
await writeFile(source, Buffer.from(await lab.page.evaluate(() => window.lab.trim('/f/footage/valdosta-finale.webm', 48, 61, 1920, 20_000_000)), 'base64'))

const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--autoplay-policy=no-user-gesture-required', '--window-size=1640,1040'] })
const size = { width: 1600, height: 900 }
/** Records what is on screen, and the sound the site itself plays. */
async function studio(name) {
  const context = await browser.newContext({ viewport: size, permissions: ['clipboard-read', 'clipboard-write'] })
  const page = await context.newPage()
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (to, ...rest) {
      if (to instanceof AudioDestinationNode && !(to.context instanceof OfflineAudioContext) && !window.tape) {
        const tap = to.context.createMediaStreamDestination(), rec = new MediaRecorder(tap.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 192000 }), bits = []
        rec.ondataavailable = (e) => bits.push(e.data)
        rec.onstart = () => { window.tape.at = Date.now() / 1000 }
        window.tape = { at: 0, stop: () => new Promise((ok) => { rec.onstop = async () => { const u = new Uint8Array(await new Blob(bits).arrayBuffer()); let s = ''; for (const v of u) s += String.fromCharCode(v); ok(btoa(s)) }; rec.stop() }) }
        connect.call(this, tap); rec.start()
      }
      return connect.call(this, to, ...rest)
    }
    // A soft dot shows where the finger is.
    addEventListener('DOMContentLoaded', () => {
      const dot = document.createElement('div')
      dot.style.cssText = 'position:fixed;left:-99px;top:0;width:44px;height:44px;margin:-22px;border-radius:50%;background:rgb(255 255 255/.22);border:2px solid rgb(255 255 255/.8);pointer-events:none;z-index:2147483647;transition:scale .12s'
      document.documentElement.append(dot)
      addEventListener('pointermove', (e) => { dot.style.left = e.clientX + 'px'; dot.style.top = e.clientY + 'px' }, true)
      addEventListener('pointerdown', () => { dot.style.scale = '.7' }, true)
      addEventListener('pointerup', () => { dot.style.scale = '1' }, true)
    })
  })
  const cdp = await context.newCDPSession(page), frames = [], writes = []
  cdp.on('Page.screencastFrame', (f) => {
    const file = `work/demo/${name}-${String(frames.length).padStart(5, '0')}.jpg`
    frames.push({ file, t: f.metadata.timestamp })
    writes.push(writeFile(join(root, file), Buffer.from(f.data, 'base64')))
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
  })
  const marks = {}
  return {
    page, marks, mark: (k) => { marks[k] = Date.now() / 1000 },
    roll: () => cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1 }),
    cut: async () => {
      await cdp.send('Page.stopScreencast')
      const tape = await page.evaluate(async () => window.tape ? { at: window.tape.at, data: await window.tape.stop() } : null)
      await Promise.all(writes)
      let sound = null
      if (tape) { sound = `work/demo/${name}.sound.webm`; await writeFile(join(root, sound), Buffer.from(tape.data, 'base64')) }
      console.log(name, frames.length, 'frames', Object.keys(marks).join(' '))
      return { frames, sound, soundAt: tape?.at ?? 0 }
    },
    snap: (file) => page.screenshot({ path: join(demo, file) }),
  }
}
const glide = async (page, x, y) => { await page.mouse.move(x, y, { steps: 24 }) }
const press = async (page, name) => { const b = await page.getByRole('button', { name, exact: true }).boundingBox(); await glide(page, b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(90); await page.mouse.up() }
const spots = (page) => page.evaluate(() => [...document.querySelectorAll('.spot')].map((s) => ({ i: +s.dataset.spot, x: parseFloat(s.style.left), y: parseFloat(s.style.top) })).filter((s) => s.y > 30 && s.y < 640))

const me = await studio('me')
const { page } = me
await page.goto(site); await page.locator('.spot').first().waitFor({ state: 'attached' }); await page.waitForTimeout(5500)
await me.snap('1-opening.png')
await page.mouse.move(800, 300)
// Fonts for the captions are the site's own.
const fonts = await page.evaluate(async () => { const out = {}; for (const f of [...document.styleSheets].flatMap((s) => [...s.cssRules]).filter((r) => r instanceof CSSFontFaceRule)) { const fam = f.style.getPropertyValue('font-family'), range = f.style.getPropertyValue('unicode-range'); if (/fallback/i.test(fam) || !/U\+0?-|U\+0000|U\+\?\?/i.test(range)) continue; const url = new URL(f.style.getPropertyValue('src').match(/url\("?([^")]+)/)[1], f.parentStyleSheet.href); const u = new Uint8Array(await (await fetch(url)).arrayBuffer()); let s = ''; for (const v of u) s += String.fromCharCode(v); out[/serif/i.test(fam) ? 'serif' : 'sans'] = btoa(s) } return out })
for (const k of ['serif', 'sans']) await writeFile(join(work, k + '.woff2'), Buffer.from(fonts[k], 'base64'))

await me.roll(); me.mark('drop')
await page.getByTestId('file').setInputFiles(source)
await page.getByText(/^Found \d+ bursts of light$/).waitFor({ timeout: 120000 }); me.mark('found'); await page.waitForTimeout(3500); await me.snap('2-making.png')
await page.getByTestId('made').waitFor({ timeout: 200000 }); await page.waitForTimeout(1500); me.mark('photo'); await me.snap('3-photo.png')
await page.waitForTimeout(3300); me.mark('touch')
const mine = await spots(page)
const far = [...mine].sort((a, b) => a.x - b.x), picks = [far[0], far.at(-1)]
await glide(page, picks[0].x, picks[0].y); await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up()
await page.waitForTimeout(450); await me.snap('4-touch.png'); await page.waitForTimeout(2100)
await glide(page, picks[1].x, picks[1].y); await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up(); await page.waitForTimeout(2700)
await glide(page, 250, 260); await page.mouse.down(); await page.mouse.move(1350, 330, { steps: 45 }); await page.mouse.up(); await page.waitForTimeout(2400)
me.mark('finale'); await press(page, 'Finale'); await page.waitForTimeout(7400)
me.mark('send'); await press(page, 'Send this sky'); await page.waitForTimeout(700)
await page.getByTestId('wish-input').click(); await page.getByTestId('wish-input').pressSequentially(wish, { delay: 45 }); await page.waitForTimeout(400)
await press(page, 'Make the link')
const link = await page.getByTestId('link').inputValue({ timeout: 90000 }); await page.waitForTimeout(1500); me.mark('sent')
const mineReel = await me.cut()

const friend = await studio('friend')
await friend.page.goto(link); await friend.page.locator('.spot').first().waitFor({ state: 'attached' }); await friend.page.mouse.move(800, 500); await friend.page.waitForTimeout(5000)
await friend.roll(); friend.mark('open'); await friend.page.waitForTimeout(1800)
for (const s of await spots(friend.page)) {
  if (await friend.page.getByTestId('wish').isVisible()) break
  await glide(friend.page, s.x, s.y); await friend.page.mouse.down(); await friend.page.waitForTimeout(80); await friend.page.mouse.up(); await friend.page.waitForTimeout(1500)
}
if (!(await friend.page.getByTestId('wish').isVisible())) throw new Error('The wish was not found')
friend.mark('wish'); await friend.page.waitForTimeout(900); await friend.snap('5-wish.png'); await friend.page.waitForTimeout(2600); friend.mark('end')
const friendReel = await friend.cut()
await page.getByRole('button', { name: 'Take this sky down' }).click(); await page.getByText('Taken down').waitFor()
await browser.close()

const m = me.marks, f = friend.marks
const making = m.photo - 1.2 - m.drop, quick = Math.max(1, making / 16), hunt = Math.max(1, (f.wish - f.open) / 7)
const nice = (v) => (v > 1.05 ? ` (${v.toFixed(1)}× speed)` : '')
const shots = [
  { kind: 'clip', from: 5, to: 9.5, caption: 'You filmed the fireworks.', sound: true },
  { kind: 'freeze', at: 9.5, time: 3.5, caption: 'This is one frame.' },
  { kind: 'screen', name: 'me', from: m.drop, to: m.photo - 1.2, speed: quick, caption: 'Afterglow picks the best bursts and collects their light.' + nice(quick) },
  { kind: 'screen', name: 'me', from: m.photo - 1.2, to: m.touch, caption: 'It looks like a photo.' },
  { kind: 'screen', name: 'me', from: m.touch, to: m.finale, caption: 'Touch it.', sound: true },
  { kind: 'screen', name: 'me', from: m.finale, to: m.send, caption: 'The finale.', sound: true },
  { kind: 'screen', name: 'me', from: m.send, to: m.sent, speed: Math.max(1, (m.sent - m.send) / 7), caption: 'Hide a wish. Send the sky.' + nice((m.sent - m.send) / 7) },
  { kind: 'screen', name: 'friend', from: f.open, to: f.wish, speed: hunt, caption: 'A friend looks for it.' + nice(hunt), sound: hunt <= 1.05 },
  { kind: 'screen', name: 'friend', from: f.wish, to: f.end, caption: 'And finds it.', sound: true },
  { kind: 'card', time: 5, lines: ['Afterglow', 'Every firework. One photo.'], small: ['afterglow-fireworks-iota.vercel.app', 'Film: Valdosta Fireworks finale July 4 2026 by Michael Rivera, CC BY 4.0, edited'] },
]
await lab.page.addScriptTag({ url: '/edit.js', type: 'module' }); await lab.page.waitForFunction(() => window.makeDemo)
const r = await lab.page.evaluate((x) => window.makeDemo(x), { clip: '/f/work/demo/source.webm', reels: { me: mineReel, friend: friendReel }, shots })
await writeFile(join(demo, 'afterglow-demo.webm'), Buffer.from(r.data, 'base64'))
await copyFile(join(demo, 'afterglow-demo.webm'), join(root, 'public/demo.webm'))
console.log('demo/afterglow-demo.webm', r.seconds.toFixed(1), 'seconds', Math.round(r.data.length * 0.75 / 1e6), 'MB')
await lab.close()
