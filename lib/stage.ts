import type { Firework, Picture, Sky } from './sky.ts'

export interface Fit { x: number; y: number; w: number; h: number }
export const SKY = '#05060F'

/**
 * Where the photo sits on the screen. It fills as much as it can without cutting off any firework.
 * Whatever is left over is plain night.
 */
export function fitPhoto(vw: number, vh: number, width: number, height: number, fireworks: { x: number; y: number; r: number }[]): Fit {
  const contain = Math.min(vw / width, vh / height), cover = Math.max(vw / width, vh / height)
  let x0 = 1, x1 = 0, y0 = 1, y1 = 0
  for (const f of fireworks) {
    const ry = (f.r * width) / height
    x0 = Math.min(x0, f.x - f.r); x1 = Math.max(x1, f.x + f.r); y0 = Math.min(y0, f.y - ry); y1 = Math.max(y1, f.y + ry)
  }
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(1, x1); y1 = Math.min(1, y1)
  if (x1 <= x0 || y1 <= y0) { x0 = y0 = 0; x1 = y1 = 1 }
  const all = Math.min(vw / ((x1 - x0) * width), vh / ((y1 - y0) * height))
  const scale = Math.max(contain, Math.min(cover, all))
  const w = width * scale, h = height * scale
  const place = (view: number, size: number, mid: number) => (size <= view ? (view - size) / 2 : Math.min(0, Math.max(view - size, view / 2 - mid * size)))
  // A wide photo on a tall screen sits a little above the middle, away from the buttons.
  const y = h < vh ? (vh - h) * 0.4 : place(vh, h, (y0 + y1) / 2)
  return { x: place(vw, w, (x0 + x1) / 2), y, w, h }
}

/** Lets the photo melt into the night where its edges are visible. */
export function meltEdges(g: CanvasRenderingContext2D, fit: Fit, vw: number, vh: number, colour = '5,6,15') {
  const soft = Math.min(fit.w, fit.h) * 0.12
  const side = (x0: number, y0: number, x1: number, y1: number, rx: number, ry: number, rw: number, rh: number) => {
    const a = g.createLinearGradient(x0, y0, x1, y1)
    a.addColorStop(0, `rgb(${colour})`); a.addColorStop(1, `rgba(${colour},0)`)
    g.fillStyle = a
    g.fillRect(rx, ry, rw, rh)
  }
  g.globalCompositeOperation = 'source-over'
  g.globalAlpha = 1
  if (fit.x > 0.5) { side(fit.x, 0, fit.x + soft, 0, fit.x - 1, fit.y, soft + 1, fit.h); side(fit.x + fit.w, 0, fit.x + fit.w - soft, 0, fit.x + fit.w - soft, fit.y, soft + 1, fit.h) }
  if (fit.y > 0.5) side(0, fit.y, 0, fit.y + soft, fit.x, fit.y - 1, fit.w, soft + 1)
  if (fit.y + fit.h < vh - 0.5) side(0, fit.y + fit.h, 0, fit.y + fit.h - soft, fit.x, fit.y + fit.h - soft, fit.w, soft + 1)
}

interface Replay { i: number; from: number; step: number; glow: HTMLCanvasElement; strong: number }
const LINGER = 1.1

export class Stage {
  readonly canvas: HTMLCanvasElement
  private g: CanvasRenderingContext2D
  private sky: Sky
  private plays: Replay[] = []
  private raf = 0
  private vw = 0
  private vh = 0
  private hush = 0
  /** For fireworks that the video itself cut off: a copy whose cut side fades, used only while moved. */
  private faded = new Map<number, HTMLCanvasElement>()
  fit: Fit = { x: 0, y: 0, w: 1, h: 1 }
  hidden = new Set<number>()
  private moved: { from: { x: number; y: number }[]; to: { x: number; y: number }[]; at: number; time: number } | null = null
  /** how far each firework is shown away from its true place, in photo fractions */ private shift: { x: number; y: number }[]
  onGlow: (f: Firework, x: number, y: number) => void = () => {}

  constructor(canvas: HTMLCanvasElement, sky: Sky) {
    this.canvas = canvas
    this.g = canvas.getContext('2d', { alpha: false })!
    this.sky = sky
    this.shift = sky.fireworks.map(() => ({ x: 0, y: 0 }))
  }

  resize(vw: number, vh: number, dpr = Math.min(2, globalThis.devicePixelRatio || 1)) {
    this.vw = vw; this.vh = vh
    this.canvas.width = Math.round(vw * dpr); this.canvas.height = Math.round(vh * dpr)
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0)
    this.fit = fitPhoto(vw, vh, this.sky.width, this.sky.height, this.sky.fireworks)
    this.draw(performance.now() / 1000)
  }
  place(i: number) {
    const f = this.sky.fireworks[i], s = this.shift[i], t = this.fit
    return { x: t.x + (f.x + s.x) * t.w, y: t.y + (f.y + s.y) * t.h, r: f.r * t.w }
  }
  /** Nearest burst centre within its radius. Small ones get a target a thumb can hit. */
  hit(x: number, y: number, touch: boolean): number {
    let best = -1, near = 1
    this.sky.fireworks.forEach((_, i) => {
      if (this.hidden.has(i)) return
      const p = this.place(i)
      const d = Math.hypot(x - p.x, y - p.y) / Math.max(touch ? 44 : 28, p.r * (touch ? 1.1 : 1))
      if (d < near) { near = d; best = i }
    })
    return best
  }
  replay(i: number, after = 0) {
    const f = this.sky.fireworks[i]
    if (!f || this.hidden.has(i)) return
    const old = this.plays.find((p) => p.i === i)
    const glow = old?.glow ?? document.createElement('canvas')
    glow.width = f.cell.w; glow.height = f.cell.h
    this.plays = this.plays.filter((p) => p.i !== i)
    this.plays.push({ i, from: performance.now() / 1000 + after, step: -1, glow, strong: 1 })
    const tell = () => { const p = this.place(i); this.onGlow(f, p.x / this.vw, p.y / this.vh) }
    if (after > 0.02) setTimeout(tell, after * 1000)
    else tell()
    this.wake()
  }
  get busy() { return this.plays.length > 0 }
  spread(on: boolean, calm: boolean) {
    const list = this.sky.fireworks
    if (on && !this.faded.size) list.forEach((f, i) => { const c = fadeCuts(f.still, f.box); if (c) this.faded.set(i, c) })
    const to = on ? spreadOut(this.sky) : list.map(() => ({ x: 0, y: 0 }))
    this.moved = { from: this.shift.map((s) => ({ ...s })), to, at: performance.now() / 1000, time: calm ? 0.01 : 1.4 }
    this.wake()
  }
  wake() { if (!this.raf) this.raf = requestAnimationFrame(this.tick) }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; this.plays = [] }

  private tick = () => {
    this.raf = 0
    const now = performance.now() / 1000
    if (this.moved) {
      const m = this.moved, k = Math.min(1, (now - m.at) / m.time), e = 1 - (1 - k) ** 3
      this.shift = m.from.map((a, i) => ({ x: a.x + (m.to[i].x - a.x) * e, y: a.y + (m.to[i].y - a.y) * e }))
      if (k >= 1) this.moved = null
    }
    this.plays = this.plays.filter((p) => now - p.from < this.sky.fireworks[p.i].seconds + LINGER)
    this.draw(now)
    if (this.plays.length || this.moved) this.wake()
  }

  draw(now: number) {
    const { g, fit, sky } = this
    g.globalCompositeOperation = 'source-over'
    g.globalAlpha = 1
    g.fillStyle = SKY
    g.fillRect(0, 0, this.vw, this.vh)
    g.imageSmoothingQuality = 'high'
    g.drawImage(sky.background, fit.x, fit.y, fit.w, fit.h)
    // While moved, fireworks may pass the photo's own border, so the border must melt before they are drawn.
    const moved = this.shift.some((s) => s.x || s.y)
    if (moved) meltEdges(g, fit, this.vw, this.vh)
    const loud = this.plays.reduce((m, p) => { const age = now - p.from, life = sky.fireworks[p.i].seconds; return age < 0 ? m : Math.max(m, Math.min(1, age / 0.12) * Math.max(0, Math.min(1, (life + LINGER * 0.8 - age) / LINGER))) }, 0)
    this.hush = loud
    g.globalCompositeOperation = 'screen'
    sky.fireworks.forEach((f, i) => {
      if (this.hidden.has(i)) return
      const s = this.shift[i]
      const x = fit.x + (f.box.x + s.x) * fit.w, y = fit.y + (f.box.y + s.y) * fit.h, w = f.box.w * fit.w, h = f.box.h * fit.h
      const p = this.plays.find((q) => q.i === i && now >= q.from)
      let still = 1
      if (p) {
        const age = now - p.from
        const back = Math.max(0, Math.min(1, (age - f.seconds * 0.55) / (f.seconds * 0.45 + LINGER * 0.8)))
        still = Math.min(1 - 0.78 * Math.min(1, age / 0.08), 1) + 0.78 * back * back * (3 - 2 * back)
        still = Math.min(1, still)
        paintReplay(p, f, age)
        const glow = Math.max(0, Math.min(1, 1 - (age - f.seconds) / LINGER))
        // A burst is brightest as it opens: its own light counts double for a moment.
        const kick = glow * Math.max(0, 1 - age / (f.seconds * 0.6))
        if (glow > 0.01) { g.globalAlpha = glow; g.drawImage(p.glow, x, y, w, h) }
        if (kick > 0.02) { g.globalAlpha = kick; g.drawImage(p.glow, x, y, w, h) }
      }
      // While one explodes, the finished ones step back, so the eye goes to the live one.
      g.globalAlpha = p ? still : still * (1 - 0.55 * this.hush)
      g.drawImage((s.x || s.y) && this.faded.get(i) || f.still, x, y, w, h)
    })
    if (!moved) meltEdges(g, fit, this.vw, this.vh)
  }
}

/** Null when the whole firework was inside the video. */
export function fadeCuts(pic: Picture, b: { x: number; y: number; w: number; h: number }): HTMLCanvasElement | null {
  const near = 0.004
  const cut = { left: b.x < near, top: b.y < near, right: b.x + b.w > 1 - near, bottom: b.y + b.h > 1 - near }
  if (!cut.left && !cut.top && !cut.right && !cut.bottom) return null
  const c = document.createElement('canvas')
  const w = (c.width = pic.width), h = (c.height = pic.height), soft = Math.min(w, h) * 0.22
  const g = c.getContext('2d')!
  g.drawImage(pic, 0, 0)
  const shade = (x0: number, y0: number, x1: number, y1: number) => {
    const a = g.createLinearGradient(x0, y0, x1, y1)
    a.addColorStop(0, '#000'); a.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = a
    g.fillRect(0, 0, w, h)
  }
  if (cut.left) shade(0, 0, soft, 0)
  if (cut.right) shade(w, 0, w - soft, 0)
  if (cut.top) shade(0, 0, 0, soft)
  if (cut.bottom) shade(0, h, 0, h - soft)
  return c
}

/** Plays the real frames, keeping earlier light glowing so the trails grow again. */
function paintReplay(p: Replay, f: Firework, age: number) {
  const pos = (age / f.seconds) * f.frames
  const step = Math.floor(pos * 2) // half steps, blended, so 20 frames look smooth
  const g = p.glow.getContext('2d', { alpha: false })!
  while (p.step < step) {
    p.step++
    g.globalCompositeOperation = 'source-over'
    g.globalAlpha = 1
    g.fillStyle = 'rgba(0,0,0,0.075)'
    g.fillRect(0, 0, f.cell.w, f.cell.h)
    const k = p.step >> 1
    if (k >= f.frames) continue
    g.globalCompositeOperation = 'lighten'
    g.globalAlpha = p.step & 1 ? 1 : 0.6
    g.drawImage(f.strip, (k % f.columns) * f.cell.w, Math.floor(k / f.columns) * f.cell.h, f.cell.w, f.cell.h, 0, 0, f.cell.w, f.cell.h)
  }
}

/** Pushes overlapping fireworks apart until they share the frame evenly. */
export function spreadOut(sky: Sky): { x: number; y: number }[] {
  const ratio = sky.height / sky.width
  const at = sky.fireworks.map((f) => ({ x: f.x, y: f.y * ratio, r: f.r }))
  for (let n = 0; n < 220; n++) {
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
      const a = at[i], b = at[j]
      const dx = b.x - a.x || 0.001 * (j - i), dy = b.y - a.y || 0.001, d = Math.hypot(dx, dy), want = (a.r + b.r) * 0.95
      if (d < want) { const m = ((want - d) / d) * 0.12; a.x -= dx * m; a.y -= dy * m; b.x += dx * m; b.y += dy * m }
    }
    for (const a of at) { a.x = Math.max(a.r * 0.75, Math.min(1 - a.r * 0.75, a.x)); a.y = Math.max(a.r * 0.75, Math.min(Math.max(a.r, ratio * 0.72 - a.r * 0.2), a.y)) }
  }
  return at.map((a, i) => ({ x: a.x - sky.fireworks[i].x, y: a.y / ratio - sky.fireworks[i].y }))
}

export type { Picture }
