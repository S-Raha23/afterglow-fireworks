'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { words } from '../lib/problems.ts'
import { unpackSky, type Sky } from '../lib/sky.ts'
import { useCalm } from '../lib/useCalm.ts'
import Home from './Home.tsx'
import Living from './Living.tsx'
import Making from './Making.tsx'
import MineControls, { Sheet } from './MineControls.tsx'
import Original from './Original.tsx'

type View = { at: 'sample'; again?: number } | { at: 'remaking' } | { at: 'original'; file: File } | { at: 'making'; file: File } | { at: 'mine'; sky: Sky }

const credits = {
  wide: { title: 'Valdosta Fireworks finale July 4 2026', href: 'https://commons.wikimedia.org/wiki/File:Valdosta_Fireworks_finale_July_4_2026.webm' },
  tall: { title: 'Valdosta Fireworks July 4 2026', href: 'https://commons.wikimedia.org/wiki/File:Valdosta_Fireworks_July_4_2026.webm' },
}

export default function Afterglow() {
  const calm = useCalm()
  const [view, setView] = useState<View>({ at: 'sample' })
  const [sample, setSample] = useState<{ sky: Sky; name: 'wide' | 'tall' } | null>(null)
  const [lost, setLost] = useState(false)
  const [trouble, setTrouble] = useState('')
  const [over, setOver] = useState(false)
  const [ours, setOurs] = useState(false)
  const pick = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let on = true
    const name = innerWidth >= innerHeight ? 'wide' as const : 'tall' as const
    fetch(`/sample/${name}.sky`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer() })
      .then((b) => unpackSky(new Uint8Array(b))).then((sky) => { if (on) setSample({ sky, name }) }).catch(() => { if (on) setLost(true) })
    return () => { on = false }
  }, [])

  // A finished sky is never thrown away by a stopped or failed new video, or by going back.
  const [mine, setMine] = useState<Sky | null>(null)
  const kept = useRef<Sky | null>(null)
  const start = useCallback((file: File | undefined | null) => {
    if (!file) return
    setTrouble('')
    if (!history.state?.sky) history.pushState({ sky: true }, '')
    setView({ at: 'making', file })
  }, [])
  // A ready video is shown whole first. People already know their own.
  const showOriginal = useCallback((file: File) => {
    setOurs(false); setTrouble('')
    if (!history.state?.sky) history.pushState({ sky: true }, '')
    setView({ at: 'original', file })
  }, [])
  const home = useCallback(() => {
    setTrouble('')
    setView({ at: 'sample' })
    if (history.state?.sky) history.back()
  }, [])
  const backToMine = () => {
    if (!mine) return
    setTrouble('')
    if (!history.state?.sky) history.pushState({ sky: true }, '')
    setView({ at: 'mine', sky: mine })
  }
  const stopMaking = useCallback((why = '') => {
    setTrouble(why)
    setView(kept.current ? { at: 'mine', sky: kept.current } : { at: 'sample' })
  }, [])
  useEffect(() => {
    if (!mine) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', ask)
    return () => removeEventListener('beforeunload', ask)
  }, [mine])

  // The whole page accepts a dropped file.
  useEffect(() => {
    const over = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); setOver(true) } }
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setOver(false) }
    const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); start(e.dataTransfer?.files[0]) }
    addEventListener('dragover', over); addEventListener('dragleave', leave); addEventListener('drop', drop)
    return () => { removeEventListener('dragover', over); removeEventListener('dragleave', leave); removeEventListener('drop', drop) }
  }, [start])

  // Back leaves your own photo and returns to the opening sky instead of leaving the site.
  useEffect(() => {
    const back = (e: PopStateEvent) => { setTrouble(''); setView(e.state?.sky && kept.current ? { at: 'mine', sky: kept.current } : { at: 'sample' }) }
    addEventListener('popstate', back)
    return () => removeEventListener('popstate', back)
  }, [])

  const choose = () => pick.current?.click()
  const again = view.at === 'sample' ? view.again : undefined
  return (
    <main>
      <input ref={pick} type="file" accept="video/*,.mp4,.mov,.webm,.m4v,.mkv" hidden data-testid="file" onChange={(e) => { start(e.target.files?.[0]); e.target.value = '' }} />
      {view.at !== 'sample' && <Home onHome={home} />}
      <AnimatePresence mode="popLayout">
        {view.at === 'sample' && sample && (
          <motion.div key={`sample${again ?? ''}`} className="layer" initial={{ opacity: again ? 0.99 : 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.8 }}>
            <Living sky={sample.sky} greet hint="">
              {({ finale }) => (<>
                <h1><span>Every firework.</span> <span>One photo. Touch it.</span></h1>
                <p className="made">Keep this New Year’s fireworks in one photo.</p>
                {trouble && <p className="trouble" role="alert">{trouble}</p>}
                <div className="row"><button className="main" onClick={choose}>Use my video</button><button className="second" onClick={() => setOurs(true)}>Try one of ours</button></div>
                <div className="row small">
                  {mine && <button className="link" onClick={backToMine}>Back to my sky</button>}
                  <button className="link" onClick={finale}>Finale</button>
                  <button className="link" onClick={() => setView({ at: 'remaking' })}>See how it was made</button>
                </div>
                <p className="fine">Your video stays on your device. Only a sky you send is uploaded.<br />
                  This sky: {sample.sky.fireworks.length} real moments from <a href={credits[sample.name].href} target="_blank" rel="noreferrer">{credits[sample.name].title}</a> by Michael Rivera, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>, edited.</p>
              </>)}
            </Living>
          </motion.div>
        )}
        {view.at === 'sample' && !sample && (
          <div key="wait" className="layer waiting">
            {lost && <div className="below"><h1>Every firework. One photo.</h1><p className="made">The sample sky didn’t load, but your own video still works.</p>{trouble && <p className="trouble" role="alert">{trouble}</p>}<div className="row"><button className="main" onClick={choose}>Use my video</button></div></div>}
          </div>
        )}
        {view.at === 'remaking' && sample && (
          <motion.div key="remaking" className="layer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }}>
            <Making from={{ sample: sample.sky, video: `/sample/${sample.name}.webm` }} calm={calm} onDone={() => setView({ at: 'sample', again: Date.now() })} onProblem={() => setView({ at: 'sample' })} onCancel={() => setView({ at: 'sample' })} />
          </motion.div>
        )}
        {view.at === 'original' && (
          <motion.div key="original" className="layer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }}>
            <OriginalFile file={view.file} onDone={start} />
          </motion.div>
        )}
        {view.at === 'making' && (
          <motion.div key={`making-${view.file.name}-${view.file.lastModified}`} className="layer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }}>
            <MakingFile file={view.file} calm={calm}
              onDone={(sky) => { kept.current = sky; setMine(sky); setView({ at: 'mine', sky }) }}
              onProblem={(p) => stopMaking(words[p])}
              onCancel={() => stopMaking()} />
          </motion.div>
        )}
        {view.at === 'mine' && (
          <motion.div key="mine" className="layer" initial={{ opacity: 0.6 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }}>
            <MineControls sky={view.sky} trouble={trouble} onAnother={choose} />
          </motion.div>
        )}
      </AnimatePresence>
      {ours && <OursSheet onClose={() => setOurs(false)} onPick={showOriginal} />}
      {over && <div className="drop" aria-hidden><p>Let go of your fireworks</p></div>}
    </main>
  )
}

const ready = [
  { file: 'finale', name: 'The big finale', about: 'Pink, gold and green. 12 seconds.', credit: credits.wide },
  { file: 'trees', name: 'Over the trees', about: 'Filmed on a phone. 21 seconds.', credit: credits.tall },
]

/** For people without a fireworks video. The chosen video goes through exactly the same making as anybody's own. */
function OursSheet({ onClose, onPick }: { onClose: () => void; onPick: (f: File) => void }) {
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState('')
  const take = async (name: string) => {
    setBusy(name); setNote('')
    try {
      const r = await fetch(`/sample/${name}.mp4`)
      if (!r.ok) throw new Error(String(r.status))
      onPick(new File([await r.blob()], `${name}.mp4`, { type: 'video/mp4' }))
    } catch { setBusy(''); setNote("That video didn't load. Check your connection and try again.") }
  }
  return (
    <Sheet title="Pick a video" onClose={onClose}>
      <p className="made">No fireworks video? Make a sky from one of these.</p>
      <div className="ours">
        {ready.map((v) => (
          <button key={v.file} disabled={!!busy} onClick={() => take(v.file)}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a small ready picture, nothing to optimise */}
            <img src={`/sample/${v.file}-card.jpg`} alt="" />
            <span><strong>{v.name}</strong><small>{busy === v.file ? 'Getting the video' : v.about}</small></span>
          </button>
        ))}
      </div>
      <p className="said" role="status">{note}</p>
      <p className="fine">{ready.map((v, i) => <span key={v.file}>{i > 0 && ' and '}<a href={v.credit.href} target="_blank" rel="noreferrer">{v.credit.title}</a></span>)} by Michael Rivera, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>, edited.</p>
    </Sheet>
  )
}

function OriginalFile({ file, onDone }: { file: File; onDone: (f: File) => void }) {
  const done = useRef(false)
  return <Original file={file} onDone={() => { if (!done.current) { done.current = true; onDone(file) } }} />
}

function MakingFile({ file, calm, onDone, onProblem, onCancel }: { file: File; calm: boolean; onDone: (s: Sky) => void; onProblem: (p: keyof typeof words) => void; onCancel: () => void }) {
  const [from] = useState(() => ({ file }))
  return <Making from={from} calm={calm} onDone={onDone} onProblem={onProblem} onCancel={onCancel} />
}
