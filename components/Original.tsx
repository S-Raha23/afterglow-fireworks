'use client'
import { useEffect, useRef, useState } from 'react'

/** Plays a ready video from start to end, whole and with its sound, before its photo is made. */
export default function Original({ file, onDone }: { file: File; onDone: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const [quiet, setQuiet] = useState(false)
  useEffect(() => {
    const v = video.current!, url = URL.createObjectURL(file)
    let alive = true, frame = 0
    v.src = url
    v.play().catch(() => {
      // Some phones refuse sound here. Then it plays silently, and the sound button turns it on.
      if (!alive) return
      v.muted = true; setQuiet(true)
      v.play().catch(() => {})
    })
    const tick = () => { if (bar.current && v.duration) bar.current.style.transform = `scaleX(${v.currentTime / v.duration})`; frame = requestAnimationFrame(tick) }
    tick()
    return () => { alive = false; cancelAnimationFrame(frame); v.pause(); v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url) }
  }, [file])
  return (
    <div className="making" data-testid="original">
      <video ref={video} className="original" playsInline preload="auto" aria-label="The video this photo will be made from" onEnded={onDone} onError={(e) => { if (e.currentTarget.getAttribute('src')) onDone() }} />
      <button className="round sound" aria-pressed={!quiet} aria-label={quiet ? 'Turn sound on' : 'Turn sound off'} onClick={() => { const v = video.current!; v.muted = !quiet; setQuiet(!quiet); if (v.paused) v.play().catch(() => {}) }}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z" />{quiet ? <path d="m16 9.500 5 5m0-5-5 5" /> : <path d="M15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11" />}</svg>
      </button>
      <div className="original-foot">
        <p>First, the video itself</p>
        <div className="original-bar" aria-hidden><div ref={bar} /></div>
        <button className="quiet" onClick={() => { video.current?.pause(); onDone() }}>Skip to the photo</button>
      </div>
    </div>
  )
}
