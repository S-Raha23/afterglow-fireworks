'use client'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { keptFor } from '../lib/keep.ts'
import { drawSky, type Sky } from '../lib/sky.ts'
import { Speaker } from '../lib/sound.ts'
import { Stage } from '../lib/stage.ts'
import { useCalm } from '../lib/useCalm.ts'

export interface LivingApi { finale: () => void; speaker: Speaker; removed: Set<number> }
type Props = {
  sky: Sky
  /** plays one firework by itself after a moment, to show that the photo is alive */ greet: boolean
  canRemove?: boolean
  spread?: boolean
  compare?: boolean
  /** controls under the photo */ children: (api: LivingApi) => ReactNode
  hint?: string
  onTouched?: () => void
  onWish?: (tries: number) => void
}

export default function Living({ sky, greet, canRemove = false, spread = false, compare = false, children, hint = 'Touch a firework', onTouched, onWish }: Props) {
  const calm = useCalm()
  const root = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const singleCanvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<Stage | null>(null)
  const [speaker] = useState(() => new Speaker())
  const [soundOn, setSoundOn] = useState(true)
  const [touched, setTouched] = useState(false)
  const [showHint, setShowHint] = useState(false)
  const [quiet, setQuiet] = useState(false)
  const [spots, setSpots] = useState<{ x: number; y: number; r: number }[]>([])
  const [removed, setRemoved] = useState<Set<number>>(() => keptFor(sky).removed)
  const [lastRemoved, setLastRemoved] = useState<number | null>(null)
  const [split, setSplit] = useState(50)
  const [wishShown, setWishShown] = useState<'no' | 'glow' | 'kept'>('no')
  const tries = useRef(new Set<number>())
  const [count, setCount] = useState(0)
  const hasSound = useMemo(() => sky.fireworks.some((f) => f.sound), [sky])
  const finaleTimers = useRef<ReturnType<typeof setTimeout>[]>([])
  const quietTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const settle = useCallback(() => {
    clearTimeout(quietTimer.current)
    quietTimer.current = setTimeout(() => setQuiet(true), 6000)
  }, [])
  const stir = useCallback(() => { setQuiet(false); settle() }, [settle])

  useEffect(() => {
    const s = new Stage(canvas.current!, sky)
    stage.current = s
    s.onGlow = (f, x, y) => {
      const el = root.current
      if (!el) return
      const [r, g, b] = f.colour
      el.style.setProperty('--glow', `${r} ${g} ${b}`)
      // The light reaches the nearest edge of the page.
      const left = x, right = 1 - x, top = y, bottom = 1 - y, near = Math.min(left, right, top, bottom)
      el.style.setProperty('--gx', near === left ? '0%' : near === right ? '100%' : `${x * 100}%`)
      el.style.setProperty('--gy', near === top ? '0%' : near === bottom ? '100%' : `${y * 100}%`)
      el.classList.remove('lit'); void el.offsetWidth; el.classList.add('lit')
    }
    const fit = () => {
      s.resize(innerWidth, innerHeight)
      setSpots(sky.fireworks.map((_, i) => s.place(i)))
      const c = singleCanvas.current
      if (c && sky.single) {
        const d = Math.min(2, devicePixelRatio || 1)
        c.width = innerWidth * d; c.height = innerHeight * d
        const g = c.getContext('2d')!
        g.fillStyle = '#05060F'; g.fillRect(0, 0, c.width, c.height)
        g.drawImage(sky.single, s.fit.x * d, s.fit.y * d, s.fit.w * d, s.fit.h * d)
      }
    }
    fit()
    addEventListener('resize', fit)
    return () => { removeEventListener('resize', fit); s.stop(); stage.current = null }
  }, [sky])
  useEffect(() => () => { speaker.close(); finaleTimers.current.forEach(clearTimeout) }, [speaker])
  useEffect(() => { settle(); return () => clearTimeout(quietTimer.current) }, [settle])

  useEffect(() => {
    if (!greet) return
    const a = setTimeout(() => {
      if (tries.current.size) return
      // One good firework goes off by itself, silently.
      const list = sky.fireworks.map((f, i) => ({ i, v: f.r * (Math.max(...f.colour) - Math.min(...f.colour) + 40) })).sort((p, q) => q.v - p.v)
      stage.current?.replay(list[0].i)
    }, 1500)
    const b = setTimeout(() => setShowHint(true), 2300)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [sky, greet])

  useEffect(() => {
    const s = stage.current
    if (!s) return
    s.hidden = removed
    keptFor(sky).removed = removed
    s.draw(performance.now() / 1000)
  }, [removed, sky])
  const firstSpread = useRef(true)
  useEffect(() => {
    if (firstSpread.current) { firstSpread.current = false; if (!spread) return }
    stage.current?.spread(spread, calm)
    const t = setTimeout(() => setSpots(sky.fireworks.map((_, i) => stage.current?.place(i) ?? { x: 0, y: 0, r: 0 })), calm ? 60 : 1500)
    return () => clearTimeout(t)
  }, [spread, calm, sky])

  const play = useCallback((i: number) => {
    speaker.wake()
    stage.current?.replay(i)
    speaker.play(sky, sky.fireworks[i])
    if (!tries.current.size) { setTouched(true); onTouched?.() }
    if (sky.wish && !tries.current.has(-1)) {
      tries.current.add(i)
      setCount((n) => n + 1)
      if (sky.wish.at === i) { tries.current.add(-1); setWishShown('glow'); setTimeout(() => setWishShown('kept'), 6000) }
    } else tries.current.add(i)
    stir()
  }, [sky, speaker, onTouched, stir])
  useEffect(() => { if (wishShown === 'glow') onWish?.(count) }, [wishShown, count, onWish])

  const finale = useCallback(() => {
    speaker.wake()
    setTouched(true)
    const list = sky.fireworks.map((f, i) => ({ f, i })).filter(({ i }) => !removed.has(i)).sort((a, b) => a.f.x - b.f.x)
    // First one after another across the sky, then all of them together.
    finaleTimers.current.forEach(clearTimeout)
    const gap = calm ? 0.3 : Math.min(0.5, 3 / list.length)
    list.forEach(({ f, i }, k) => {
      stage.current?.replay(i, k * gap)
      speaker.play(sky, f, 0.7, k * gap)
    })
    finaleTimers.current = [setTimeout(() => {
      list.forEach(({ f, i }, k) => {
        stage.current?.replay(i, k * 0.05)
        speaker.play(sky, f, 0.95 / Math.sqrt(list.length), k * 0.05)
      })
    }, (list.length * gap + 0.7) * 1000)]
    stir()
  }, [sky, speaker, removed, calm, stir])

  const remove = useCallback((i: number) => {
    setRemoved((r) => (r.size >= sky.fireworks.length - 1 ? r : new Set(r).add(i)))
    setLastRemoved(i)
  }, [sky])
  const bringBack = () => { setRemoved(new Set()); setLastRemoved(null) }

  // Touch, swipe and press-and-hold.
  const press = useRef<{ id: number; x: number; y: number; i: number; hold?: ReturnType<typeof setTimeout>; done: Set<number> } | null>(null)
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    const i = stage.current?.hit(e.clientX, e.clientY, e.pointerType !== 'mouse') ?? -1
    press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, i, done: new Set(i >= 0 ? [i] : []) }
    if (i >= 0) {
      play(i)
      if (canRemove) press.current.hold = setTimeout(() => { remove(i); press.current = null }, 700)
    } else { speaker.wake(); stir() }
  }
  const move = (e: React.PointerEvent) => {
    const p = press.current
    if (!p || p.id !== e.pointerId) { if (e.pointerType === 'mouse') { stir(); const i = stage.current?.hit(e.clientX, e.clientY, false) ?? -1; if (canvas.current) canvas.current.style.cursor = i >= 0 ? 'pointer' : 'default' } return }
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) clearTimeout(p.hold)
    const steps = e.nativeEvent.getCoalescedEvents?.() ?? []
    for (const q of steps.length ? steps : [e.nativeEvent]) {
      const i = stage.current?.hit(q.clientX, q.clientY, false) ?? -1
      if (i >= 0 && i !== p.i) { p.i = i; if (!p.done.has(i)) { p.done.add(i); play(i) } }
    }
  }
  const up = () => { clearTimeout(press.current?.hold); press.current = null }

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'f' || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('input, textarea, dialog')) return
      finale()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [finale])

  const n = sky.fireworks.length
  return (
    <div ref={root} className={`living ${quiet && touched ? 'is-quiet' : ''} ${wishShown === 'glow' ? 'is-wish' : ''}`} data-testid="living" onKeyDown={stir}>
      <canvas ref={canvas} className="sky" data-testid="sky" role="img" aria-label={`One photo with ${n - removed.size} fireworks from one video`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()} />
      <div className="tint" aria-hidden />
      <div className="spots">
        {spots.map((p, i) => removed.has(i) ? null : (
          <button key={i} className="spot" style={{ left: p.x, top: p.y, width: Math.max(44, p.r * 1.5), height: Math.max(44, p.r * 1.5) }}
            aria-label={`Firework ${i + 1} of ${n}, ${Math.round(sky.fireworks[i].start)} second${Math.round(sky.fireworks[i].start) === 1 ? '' : 's'} in`} data-spot={i}
            onClick={() => play(i)} onKeyDown={(e) => { if (canRemove && (e.key === 'Delete' || e.key === 'Backspace')) remove(i) }} />
        ))}
      </div>

      {sky.single && <div className="compare" hidden={!compare}>
        <canvas ref={singleCanvas} style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }} aria-hidden />
        <div className="compare-line" style={{ left: `${split}%` }} aria-hidden />
        <span className="compare-name left" style={{ opacity: split > 22 ? 1 : 0 }}>Best single moment</span>
        <span className="compare-name right" style={{ opacity: split < 78 ? 1 : 0 }}>All together</span>
        <input type="range" min={0} max={100} step={0.5} value={split} onChange={(e) => setSplit(+e.target.value)} aria-label="Compare the best single moment with all of them together" />
      </div>}

      <AnimatePresence>
        {sky.wish && wishShown === 'glow' && (
          <motion.p key="wish" className="wish-glow" data-testid="wish" initial={{ opacity: 0, scale: calm ? 1 : 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1], delay: 0.35 }}
            style={{ '--x': `${spots[sky.wish.at]?.x ?? 0}px`, '--y': `${spots[sky.wish.at]?.y ?? 0}px` } as React.CSSProperties}>{sky.wish.text}</motion.p>
        )}
      </AnimatePresence>

      {hasSound && <button className="round sound" aria-pressed={soundOn} aria-label={soundOn ? 'Turn sound off' : 'Turn sound on'} onClick={() => { speaker.wake(); speaker.mute(soundOn); setSoundOn(!soundOn) }}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z" />{soundOn ? <path d="M15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11" /> : <path d="m16 9.500 5 5m0-5-5 5" />}</svg>
      </button>}

      <div className="below">
        <AnimatePresence>
          {showHint && !touched && <motion.p className="hint" key="hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.8 }}>{hint}</motion.p>}
          {lastRemoved !== null && removed.size > 0 && <motion.p className="hint" key="removed" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>Firework removed. <button className="link" onClick={bringBack}>Bring back</button></motion.p>}
        </AnimatePresence>
        {sky.wish && wishShown !== 'no' && <p className="wish-kept" data-testid="wish-kept"><span>“{sky.wish.text}”</span><small>Found it on try {count}.</small></p>}
        {/* eslint-disable-next-line react-hooks/refs -- finale only runs from a click or a key, never while rendering */}
        {children({ finale, speaker, removed })}
      </div>
    </div>
  )
}

/** A photo for saving, with an optional caption. */
export function photoToSave(sky: Sky, removed: Set<number>, caption: string | null): HTMLCanvasElement {
  const c = drawSky(sky, sky.width, removed)
  if (caption) {
    const g = c.getContext('2d')!, size = Math.round(Math.min(c.width, c.height) * 0.05)
    g.font = `${size}px ${getComputedStyle(document.documentElement).getPropertyValue('--serif') || 'serif'}, serif`
    g.textAlign = 'center'
    g.fillStyle = 'rgba(244,241,234,.92)'
    g.shadowColor = 'rgba(5,6,15,.9)'; g.shadowBlur = size * 0.6
    g.fillText(caption, c.width / 2, c.height - size * 1.4)
  }
  return c
}
