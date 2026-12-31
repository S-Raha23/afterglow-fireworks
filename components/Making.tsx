'use client'
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { makeSky, readSound } from '../engine/browser/useEngine.ts'
import type { FromWorker, Problem } from '../engine/browser/worker.ts'
import { Making as Scene } from '../lib/making.ts'
import { rgbToCanvas, skyFromEngine, type Sky } from '../lib/sky.ts'

type Props = {
  /** a new video, or the sample being shown again */
  from: { file: File } | { sample: Sky; video: string }
  calm: boolean
  onDone: (sky: Sky) => void
  onProblem: (p: Problem) => void
  onCancel: () => void
}

export default function Making({ from, calm, onDone, onProblem, onCancel }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const [line, setLine] = useState('')
  const [dark, setDark] = useState(false)
  const [rect, setRect] = useState({ x: 0, y: 0, w: 0, h: 0 })
  const calls = useRef({ onDone, onProblem })
  useEffect(() => { calls.current = { onDone, onProblem } })

  useEffect(() => {
    const el = canvas.current!, v = video.current!
    let result: Sky | null = null
    let alive = true
    const timers: ReturnType<typeof setTimeout>[] = []
    const later = (f: () => void, ms: number) => timers.push(setTimeout(() => alive && f(), ms))
    const scene = new Scene(el, calm, { onLine: setLine, onSkyline: () => setDark(true), onReady: () => result && calls.current.onDone(result) })
    const fit = () => { scene.resize(innerWidth, innerHeight); setRect({ ...scene.place }) }
    fit()
    addEventListener('resize', fit)

    const url = 'file' in from ? URL.createObjectURL(from.file) : from.video
    v.src = url
    // The video follows the line, not the other way round: it shows the part being read now.
    let target = 0
    const follow = setInterval(() => {
      const d = v.duration
      if (!Number.isFinite(d) || v.seeking || v.readyState < 1) return
      const at = Math.min(d - 0.05, target)
      if (Math.abs(v.currentTime - at) > 0.12) v.currentTime = at
    }, 160)
    let stop = () => {}

    if ('file' in from) {
      later(() => setLine((l) => l || 'Watching your sky'), 300)
      v.onloadedmetadata = () => { if (v.videoWidth) { scene.setSize(v.videoWidth, v.videoHeight); setRect({ ...scene.place }) } }
      let seconds = 1
      let size = { w: 1, h: 1 }
      const sound = readSound(from.file)
      const phone = Math.min(innerWidth, innerHeight) < 600
      stop = makeSky(from.file, async (m: FromWorker) => {
        if (!alive) return
        if (m.type === 'progress') {
          if (m.stage === 'watching') scene.watching(m.value, 1)
          if (m.stage === 'collecting') scene.watching(m.value, 2)
          if (m.stage === 'watching' || m.stage === 'collecting') target = m.value * Math.min(45, Number.isFinite(v.duration) ? v.duration : 45)
        } else if (m.type === 'found') {
          seconds = m.seconds
          size = { w: m.width, h: m.height }
          scene.setSize(size.w, size.h)
          const chosen = new Set(m.picked)
          scene.found(m.bursts.map((b) => ({ id: b.id, start: b.start, x: b.x, y: b.y, r: b.r, picked: chosen.has(b.id) })), seconds)
          setRect({ ...scene.place })
        } else if (m.type === 'lifted') {
          scene.lifted(m.id, rgbToCanvas(m.rgb, m.width, m.height), { x: m.x / size.w, y: m.y / size.h, w: m.width / size.w, h: m.height / size.h })
        } else if (m.type === 'done') {
          const s = await sound
          if (!alive) return
          result = skyFromEngine(m, s)
          scene.finish(rgbToCanvas(m.background, m.width, m.height), result.steadied)
        } else calls.current.onProblem(m.problem)
      }, { maxWidth: phone ? 960 : 1280, phone })
    } else {
      // The sample was made earlier by the same engine. This shows that making again, from its saved moments.
      const s = from.sample
      result = s
      scene.setSize(s.width, s.height)
      setRect({ ...scene.place })
      // Which saved firework belongs to which found moment. Two can start in the same instant.
      const owner = new Map<number, number>()
      s.fireworks.forEach((f, i) => { const id = s.found.findIndex((t, k) => Math.abs(t - f.start) < 0.001 && !owner.has(k)); if (id >= 0) owner.set(id, i) })
      const sweep = 3400, t0 = performance.now()
      const run = setInterval(() => {
        const k = Math.min(1, (performance.now() - t0) / sweep)
        scene.watching(k, 1)
        target = k * s.seconds
        if (k < 1) return
        clearInterval(run)
        scene.found(s.found.map((t, id) => {
          const f = owner.has(id) ? s.fireworks[owner.get(id)!] : null
          return { id, start: t, x: f?.x ?? 0, y: f?.y ?? 0, r: f?.r ?? 0, picked: !!f }
        }), s.seconds)
        setRect({ ...scene.place })
        for (const [id, i] of [...owner].sort((a, b) => s.found[a[0]] - s.found[b[0]])) scene.lifted(id, s.fireworks[i].still, s.fireworks[i].box)
        const again = performance.now() + 2500
        const second = setInterval(() => {
          const q = Math.max(0, Math.min(1, (performance.now() - again) / (s.fireworks.length * 420)))
          if (q > 0) { scene.watching(q, 2); target = q * s.seconds }
          if (q >= 1) clearInterval(second)
        }, 60)
        timers.push(second)
        scene.finish(s.background, s.steadied)
      }, 60)
      timers.push(run)
      later(() => setLine((l) => l || 'Watching the sky'), 300)
    }
    return () => { alive = false; stop(); scene.stop(); clearInterval(follow); timers.forEach(clearTimeout); removeEventListener('resize', fit); v.removeAttribute('src'); v.load(); if ('file' in from) URL.revokeObjectURL(url) }
  }, [from, calm])

  return (
    <div className="making" data-testid="making">
      <video ref={video} className="making-video" muted playsInline preload="auto" aria-hidden style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h, opacity: dark ? 0 : undefined }} />
      <canvas ref={canvas} className="making-canvas" aria-hidden />
      <div className="making-line" role="status" aria-live="polite">
        <AnimatePresence mode="wait">
          {line && <motion.p key={line} initial={{ opacity: 0, y: calm ? 0 : 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.25 } }} transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}>{line}</motion.p>}
        </AnimatePresence>
      </div>
      <button className="quiet making-stop" style={{ opacity: dark ? 0 : 1 }} onClick={onCancel}>{'file' in from ? 'Stop' : 'Skip'}</button>
    </div>
  )
}
