import type { Fit } from './stage.ts'
import { fadeCuts, fitPhoto, meltEdges } from './stage.ts'
import type { Picture } from './sky.ts'

export interface Moment { id: number; start: number; x: number; y: number; r: number; picked: boolean }
interface Flying { id: number; pic: Picture; /** the same picture with soft sides where the video cut it off, used while it flies */ soft: Picture | null; box: { x: number; y: number; w: number; h: number }; from: number; m: Moment }
export interface MakingEvents { onLine: (text: string) => void; onSkyline: () => void; onReady: () => void }

const ease = (k: number) => 1 - (1 - k) ** 3
const RISE = 0.75
const BLOOM = 0.75
const GAP = 0.42

/**
 * The making scene. It only shows what the engine has really done so far:
 * the line sweeps as frames are read, sparks appear at the true moments, and a firework
 * leaves the timeline once its light has been collected. If the engine is fast, the scene takes its time.
 */
export class Making {
  private g: CanvasRenderingContext2D
  private vw = 0
  private vh = 0
  private fit: Fit = { x: 0, y: 0, w: 1, h: 1 }
  private size = { w: 16, h: 9 }
  private raf = 0
  private head = 0
  private headTo = 0
  private pass = 1
  private moments: Moment[] = []
  private foundAt = 0
  private star = -1
  private seconds = 1
  private queue: Omit<Flying, 'from'>[] = []
  private flying: Flying[] = []
  private nextStart = 0
  private end: { background: Picture; steadied: boolean; at: number } | null = null
  private said = new Set<string>()
  private last = performance.now() / 1000
  private calm: boolean
  private on: MakingEvents
  private canvas: HTMLCanvasElement
  private over = false
  constructor(canvas: HTMLCanvasElement, calm: boolean, on: MakingEvents) {
    this.canvas = canvas
    this.calm = calm
    this.on = on
    this.g = canvas.getContext('2d')!
    this.raf = requestAnimationFrame(this.tick)
  }
  get place() { return this.fit }
  get playhead() { return this.head }
  resize(vw: number, vh: number) {
    const dpr = Math.min(2, devicePixelRatio || 1)
    this.vw = vw; this.vh = vh
    this.canvas.width = Math.round(vw * dpr); this.canvas.height = Math.round(vh * dpr)
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0)
    this.refit()
  }
  private refit() { this.fit = fitPhoto(this.vw, this.vh, this.size.w, this.size.h, this.moments.filter((m) => m.picked)) }
  setSize(w: number, h: number) { this.size = { w, h }; this.refit() }
  watching(value: number, pass: 1 | 2) { this.pass = pass; if (pass === 1) { this.headTo = value; if (value >= 1 && !this.foundAt) this.say('Looking for fireworks') } }
  found(moments: Moment[], seconds: number) {
    this.moments = moments
    this.refit()
    this.seconds = seconds
    this.star = moments.filter((m) => m.picked).reduce((a, b) => (b.r > a.r ? b : a), { id: -1, r: 0 } as Moment).id
    this.foundAt = performance.now() / 1000
    this.nextStart = this.foundAt + 2.6
    const n = moments.length, k = moments.filter((m) => m.picked).length
    this.on.onLine(`Found ${n} burst${n === 1 ? '' : 's'} of light`)
    setTimeout(() => !this.over && this.on.onLine(k < n ? 'Keeping the ones that shine best' : 'Collecting their light'), 1700)
  }
  lifted(id: number, pic: Picture, box: Flying['box']) {
    const m = this.moments.find((q) => q.id === id)
    if (!m) return
    this.queue.push({ id, pic, soft: fadeCuts(pic, box), box, m })
    this.queue.sort((a, b) => +(a.id === this.star) - +(b.id === this.star))
  }
  /** Everything has been collected. The skyline comes last. */
  finish(background: Picture, steadied: boolean) { this.end = { background, steadied, at: 0 } }
  stop() { this.over = true; cancelAnimationFrame(this.raf) }

  private bar() { const w = Math.min(560, this.vw - 56); return { x: (this.vw - w) / 2, w, y: this.vh - Math.max(96, this.vh * 0.13) } }

  private tick = () => {
    if (this.over) return
    this.raf = requestAnimationFrame(this.tick)
    const now = performance.now() / 1000, dt = Math.min(0.1, now - this.last)
    this.last = now
    this.head += (this.headTo - this.head) * Math.min(1, dt * 5)
    // The biggest one waits for everybody else, then opens last after a breath.
    const last = this.queue.length === 1 && this.flying.length > 0
    if (this.queue.length && now >= this.nextStart + (last ? 0.9 : 0) && (this.queue[0].id !== this.star || (last && this.end))) {
      const q = this.queue.shift()!
      this.flying.push({ ...q, from: now })
      this.nextStart = now + GAP
    }
    const landed = !this.queue.length && this.flying.every((f) => now - f.from > RISE + (f.id === this.star ? BLOOM * 1.5 : BLOOM))
    if (this.end && !this.end.at && landed && this.flying.length && now > this.foundAt + 3) {
      this.end.at = now
      if (this.end.steadied) this.say('Steadied your hands')
      setTimeout(() => { if (!this.over) { this.on.onLine(''); this.on.onSkyline() } }, this.end.steadied ? 1100 : 250)
      // The skyline fades up, then one full second of silence. Then the photo is alive.
      setTimeout(() => { if (!this.over) { this.over = true; cancelAnimationFrame(this.raf); this.on.onReady() } }, (this.end.steadied ? 1100 : 250) + 1500 + 1000)
    }
    this.draw(now)
  }
  private say(t: string) { if (!this.said.has(t)) { this.said.add(t); this.on.onLine(t) } }

  private draw(now: number) {
    const { g, fit } = this
    g.globalCompositeOperation = 'source-over'
    g.globalAlpha = 1
    // Black lets the page show through: first the video, then the night.
    g.fillStyle = '#000'
    g.fillRect(0, 0, this.vw, this.vh)
    const endAge = this.end?.at ? now - this.end.at - (this.end.steadied ? 1.1 : 0.25) : -1
    if (this.end && endAge > 0) { g.globalAlpha = Math.min(1, endAge / 1.5); g.drawImage(this.end.background, fit.x, fit.y, fit.w, fit.h) }
    const bar = this.bar()
    const spot = (m: Moment) => bar.x + (m.start / this.seconds) * bar.w

    g.globalCompositeOperation = 'screen'
    for (const f of this.flying) {
      const age = now - f.from
      const tx = fit.x + f.box.x * fit.w, ty = fit.y + f.box.y * fit.h, tw = f.box.w * fit.w, th = f.box.h * fit.h
      if (this.calm) { g.globalAlpha = Math.min(1, age / 0.8); g.drawImage(f.pic, tx, ty, tw, th); continue }
      // Slow rise as a small bright cut-out, then a fast bloom at its true place.
      const up = Math.min(1, age / RISE), k = up * up * (3 - 2 * up)
      const bloom = ease(Math.max(0, Math.min(1, (age - RISE * 0.86) / (f.id === this.star ? BLOOM * 1.5 : BLOOM))))
      const size = 0.09 + 0.05 * k + (0.86) * bloom
      const cx = fit.x + f.m.x * fit.w, cy = fit.y + f.m.y * fit.h
      const sx = spot(f.m), sy = bar.y
      const bend = (cx > this.vw / 2 ? 1 : -1) * Math.min(120, this.vw * 0.12)
      const mx = (sx + cx) / 2 + bend, my = sy + (cy - sy) * 0.35
      const px = (1 - k) ** 2 * sx + 2 * (1 - k) * k * mx + k * k * cx, py = (1 - k) ** 2 * sy + 2 * (1 - k) * k * my + k * k * cy
      const ox = (cx - tx) * size, oy = (cy - ty) * size
      const whole = f.soft ? Math.max(0, Math.min(1, (bloom - 0.9) / 0.1)) : 1
      if (f.soft && whole < 1) { g.globalAlpha = Math.min(1, age / 0.12) * (1 - whole); g.drawImage(f.soft, px - ox, py - oy, tw * size, th * size) }
      if (whole > 0) { g.globalAlpha = Math.min(1, age / 0.12) * whole; g.drawImage(f.pic, px - ox, py - oy, tw * size, th * size) }
      // Its own light, briefly doubled at the moment it opens.
      const flash = bloom > 0 && bloom < 1 ? (1 - bloom) * 0.8 : 0
      if (flash > 0.02) { g.globalAlpha = flash; g.drawImage(f.soft ?? f.pic, px - ox, py - oy, tw * size, th * size) }
    }
    g.globalAlpha = 1
    if (this.flying.length) meltEdges(g, fit, this.vw, this.vh, '0,0,0')

    // The timeline.
    const fade = this.end?.at ? Math.max(0, 1 - (now - this.end.at) / 0.8) : 1
    if (fade <= 0) return
    g.globalCompositeOperation = 'source-over'
    g.globalAlpha = 0.28 * fade
    g.fillStyle = '#F4F1EA'
    g.fillRect(bar.x, bar.y, bar.w, 1)
    g.globalAlpha = 0.9 * fade
    g.fillRect(bar.x, bar.y, bar.w * this.head, 1)
    g.fillRect(bar.x + bar.w * this.head - 0.5, bar.y - 7, 1.5, 15)
    const since = now - this.foundAt
    if (this.foundAt) for (const m of this.moments) {
      const pop = this.calm ? 1 : Math.max(0, Math.min(1, (since - (m.start / this.seconds) * 1.1) / 0.35))
      if (!pop) continue
      const gone = this.flying.some((f) => f.id === m.id)
      const lead = m.picked && since > 1.7
      const r = (lead ? 3.2 : 2) * (pop < 1 ? 1 + (1 - pop) * 2.2 : 1)
      g.globalAlpha = fade * (gone ? 0.35 : since > 1.7 && !m.picked ? 0.28 : 1)
      g.fillStyle = lead && !gone ? '#FFC45C' : '#F4F1EA'
      g.beginPath(); g.arc(spot(m), bar.y + 0.5, r, 0, 7); g.fill()
    }
  }
}
