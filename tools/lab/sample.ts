import { readSound } from '../../engine/browser/useEngine.ts'
import type { FromWorker } from '../../engine/browser/worker.ts'
import { drawSky, packSky, previewImage, skyFromEngine, toBlob } from '../../lib/sky.ts'

const b64 = async (b: Blob) => { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s) }

async function makeSample(video: string) {
  const file = new Blob([Uint8Array.from(atob(video), (c) => c.charCodeAt(0))])
  const sound = await readSound(file)
  const t0 = performance.now()
  const done = await new Promise<Extract<FromWorker, { type: 'done' }>>((ok, no) => {
    const w = new Worker('/worker.js', { type: 'module' })
    w.onerror = (e) => no(new Error(e.message))
    w.onmessage = (e: MessageEvent<FromWorker>) => { if (e.data.type === 'done') ok(e.data); else if (e.data.type === 'problem') no(new Error(e.data.problem)) }
    w.postMessage({ type: 'start', file, ...sound, maxWidth: 1600 })
  })
  const sky = skyFromEngine(done, sound)
  const pack = await packSky(sky, { forShare: false }), share = await packSky(sky, { forShare: true })
  return {
    pack: await b64(new Blob([pack])), photo: await b64(await toBlob(drawSky(sky), 'image/jpeg', 0.9)), og: await b64(await toBlob(previewImage(sky), 'image/jpeg', 0.86)),
    info: { ms: Math.round(performance.now() - t0), size: [sky.width, sky.height], found: sky.found.length, shown: sky.fireworks.length, withSound: sky.fireworks.filter((f) => f.sound).length, distance: sky.distance, sound: done.sound, shake: done.shake, packKB: Math.round(pack.length / 1024), shareKB: Math.round(share.length / 1024) },
  }
}
Object.assign(window, { makeSample })
