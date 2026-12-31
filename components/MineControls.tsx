'use client'
import { useRef, useState, useSyncExternalStore } from 'react'
import type { Sky } from '../lib/sky.ts'
import { toBlob } from '../lib/sky.ts'
import { filmType, makeFilm, saveFile } from '../lib/film.ts'
import Living, { photoToSave, type LivingApi } from './Living.tsx'
import SendSheet, { type Sending } from './SendSheet.tsx'

const never = () => () => {}

export default function MineControls({ sky, trouble, onAnother }: { sky: Sky; trouble?: string; onAnother: () => void }) {
  const [sent, setSent] = useState<Sending | null>(null)
  const [spread, setSpread] = useState(false)
  const [compare, setCompare] = useState(false)
  const [sending, setSending] = useState<LivingApi | null>(null)
  const [saving, setSaving] = useState<LivingApi | null>(null)
  const n = sky.fireworks.length
  return (<>
    <Living sky={sky} greet={false} canRemove spread={spread} compare={compare}>
      {(api) => {
        const shown = n - api.removed.size
        return (<>
          <p className="made" data-testid="made">Made from {shown} real moment{shown === 1 ? '' : 's'} in one video.
            {sky.part ? ` We used the best ${sky.part} seconds${sky.cutShort ? ' of the first 45' : ''}.` : sky.cutShort && ' We used the first 45 seconds.'}{sky.soft && ' The camera moved a little, so some edges may look soft.'}{sky.smeary && ' The camera moved a lot, so this one may look smeared. A steadier video works better.'}</p>
          {trouble && <p className="trouble" role="alert">{trouble}</p>}
          {spread && <p className="made">Rearranged. These fireworks really happened, but not in these spots.</p>}
          <div className="row">
            <button className="main" onClick={() => { setSpread(false); setCompare(false); setSending(api) }}>Send this sky</button>
            <button className="second" onClick={() => { setSpread(false); setCompare(false); setSaving(api) }}>Save</button>
          </div>
          <div className="row small">
            <button className="link" onClick={api.finale}>Finale</button>
            {sky.single && <button className="link" aria-pressed={compare} onClick={() => setCompare(!compare)}>{compare ? 'Done comparing' : 'Before and after'}</button>}
            {shown > 1 && <button className="link" aria-pressed={spread} onClick={() => setSpread(!spread)}>{spread ? 'Put them back' : 'Spread the sky'}</button>}
            <button className="link" onClick={onAnother}>Another video</button>
          </div>
        </>)
      }}
    </Living>
    {sending && <SendSheet sky={sky} removed={sending.removed} before={sent} onSent={setSent} onClose={() => setSending(null)} />}
    {saving && <SaveSheet sky={sky} api={saving} onClose={() => setSaving(null)} />}
  </>)
}

function SaveSheet({ sky, api, onClose }: { sky: Sky; api: LivingApi; onClose: () => void }) {
  const canFilm = useSyncExternalStore(never, () => !!filmType(), () => false)
  const [caption, setCaption] = useState(false)
  const [film, setFilm] = useState<number | null>(null)
  const [said, setSaid] = useState('')
  const stop = useRef<AbortController | null>(null)
  const photo = async () => {
    try { saveFile(await toBlob(photoToSave(sky, api.removed, caption ? 'The First Sky of 2027' : null), 'image/png'), 'afterglow.png'); setSaid('Photo saved.') }
    catch { setSaid("The photo couldn't be saved. Try again.") }
  }
  const video = async () => {
    setSaid('')
    stop.current = new AbortController()
    setFilm(0)
    try {
      const b = await makeFilm(sky, api.removed, api.speaker, setFilm, stop.current.signal)
      saveFile(b, b.type.includes('mp4') ? 'afterglow.mp4' : 'afterglow.webm')
      setSaid('Video saved.')
    } catch (e) { if ((e as Error).name !== 'AbortError') setSaid("The video couldn't be made in this browser. The photo still works.") }
    setFilm(null)
  }
  const close = () => { stop.current?.abort(); onClose() }
  return (
    <Sheet title="Save your sky" onClose={close}>
      <div className="stack">
        <button className="main" onClick={photo} disabled={film !== null}>Save photo</button>
        <label className="check"><input type="checkbox" checked={caption} onChange={(e) => setCaption(e.target.checked)} /> Write “The First Sky of 2027” on it</label>
        {canFilm && <button className="second" onClick={video} disabled={film !== null}>{film === null ? 'Save video' : `Recording, ${Math.round(film * 100)}%`}</button>}
        {canFilm && film !== null && <p className="fine">It plays out loud while it records. Keep this page open.</p>}
        <p role="status" className="said">{said}</p>
      </div>
    </Sheet>
  )
}

export function Sheet({ title, onClose, busy = false, children }: { title: string; onClose: () => void; /** while something is being sent, the sheet stays, so nobody misses the link */ busy?: boolean; children: React.ReactNode }) {
  const open = (el: HTMLDialogElement | null) => { if (el && !el.open) el.showModal() }
  return (
    <dialog ref={open} className="sheet" aria-label={title} onClose={onClose} onCancel={(e) => { if (busy) e.preventDefault() }} onClick={(e) => { if (!busy && e.target === e.currentTarget) e.currentTarget.close() }}>
      <div className="sheet-in">
        <h2>{title}</h2>
        {children}
        <button className="link sheet-close" disabled={busy} onClick={(e) => e.currentTarget.closest('dialog')!.close()}>Close</button>
      </div>
    </dialog>
  )
}
