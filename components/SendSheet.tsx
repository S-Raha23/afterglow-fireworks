'use client'
import { useState } from 'react'
import { saveFile } from '../lib/film.ts'
import { keptFor, without } from '../lib/keep.ts'
import { MAX_WISH } from '../lib/pack.ts'
import { message, sendSky, SendProblem, takeDown, type Sent } from '../lib/share.ts'
import { toBlob, type Sky } from '../lib/sky.ts'
import { photoToSave } from './Living.tsx'
import { Sheet } from './MineControls.tsx'

type State = { at: 'ready' } | { at: 'sending' } | { at: 'sent'; sent: Sent; copied: boolean; wish: boolean } | { at: 'failed'; why: string } | { at: 'gone' }

export default function SendSheet({ sky, removed, onClose }: { sky: Sky; removed: Set<number>; onClose: () => void }) {
  // The link made earlier can be copied again or taken down. If the sky changed since, it is an old one.
  const [old, setOld] = useState(() => { const s = keptFor(sky).sent; return s && s.without !== without(removed) ? s.sent : null })
  const [wish, setWish] = useState('')
  const [state, setState] = useState<State>(() => { const s = keptFor(sky).sent; return s && s.without === without(removed) ? { at: 'sent', sent: s.sent, wish: s.wish, copied: false } : { at: 'ready' } })
  const [note, setNote] = useState('')

  const send = async () => {
    setState({ at: 'sending' })
    setNote('')
    try {
      const sent = await sendSky(sky, wish, removed)
      const hasWish = !!wish.trim()
      // Phones get their own share sheet, computers get the link copied.
      const phone = matchMedia('(pointer: coarse)').matches && !!navigator.share
      let copied = false
      if (!phone) copied = await copy(message(sent.link, hasWish))
      keptFor(sky).sent = { sent, wish: hasWish, without: without(removed) }
      setState({ at: 'sent', sent, copied, wish: hasWish })
      if (phone) await navigator.share({ text: message(sent.link, hasWish) }).catch(() => {})
    } catch (e) {
      setState({ at: 'failed', why: e instanceof SendProblem && e.message === 'many' ? 'That is a lot of skies at once. Try again in an hour. You can still send the photo.' : "The link couldn't be made. You can still send the photo." })
    }
  }
  const sendPhoto = async () => {
    const blob = await toBlob(photoToSave(sky, removed, null), 'image/png')
    const file = new File([blob], 'afterglow.png', { type: 'image/png' })
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return } catch (e) { if ((e as Error).name === 'AbortError') return } }
    saveFile(blob, 'afterglow.png')
    setNote('Photo saved. You can send it from your files.')
  }
  const shareAgain = async (s: Sent, w: boolean) => {
    if (matchMedia('(pointer: coarse)').matches && navigator.share) await navigator.share({ text: message(s.link, w) }).catch(() => {})
    else setNote((await copy(message(s.link, w))) ? 'Copied.' : 'Select the link above to copy it.')
  }

  return (
    <Sheet title="Send this sky" onClose={onClose} busy={state.at === 'sending'}>
      {(state.at === 'ready' || state.at === 'sending') && (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); void send() }}>
          <label className="field"><span>Hide a wish in one firework</span>
            <input value={wish} onChange={(e) => setWish([...e.target.value].slice(0, MAX_WISH).join(''))} placeholder="Leave empty if you like" autoComplete="off" disabled={state.at === 'sending'} data-testid="wish-input" />
          </label>
          <button className="main" disabled={state.at === 'sending'}>{state.at === 'sending' ? 'Sending your sky' : 'Make the link'}</button>
          {old && <p className="made">You changed this sky. The link you made before still shows the earlier one. <button type="button" className="link" onClick={async () => { if (await takeDown(old)) { keptFor(sky).sent = null; setOld(null); setNote('The earlier one is taken down.') } else setNote("It couldn't be taken down right now. Try again.") }}>Take the earlier one down</button></p>}
          <p className="fine">Anyone with the link can see and hear this sky. It disappears after 30 days.</p>
        </form>
      )}
      {state.at === 'sent' && (
        <div className="stack">
          <p className="made">{state.copied ? 'Message copied. Paste it to a friend.' : 'Your sky is ready to send.'}</p>
          <input className="link-box" readOnly value={state.sent.link} onFocus={(e) => e.target.select()} aria-label="Link to this sky" data-testid="link" />
          <button className="main" onClick={() => shareAgain(state.sent, state.wish)}>{state.copied ? 'Copy again' : 'Send it'}</button>
          <div className="row small">
            <a className="link" href={state.sent.link} target="_blank" rel="noreferrer">Open it</a>
            <button className="link" onClick={async () => { if (await takeDown(state.sent)) { setState({ at: 'gone' }); keptFor(sky).sent = null } else setNote("It couldn't be taken down right now. Try again.") }}>Take this sky down</button>
            <button className="link" onClick={() => { setWish(''); setNote(''); setState({ at: 'ready' }) }}>Make another link</button>
          </div>
        </div>
      )}
      {state.at === 'gone' && <p className="made">Taken down. The link no longer works.</p>}
      {state.at === 'failed' && (
        <div className="stack">
          <p className="trouble" role="alert">{state.why}</p>
          <button className="main" onClick={sendPhoto}>Send the photo</button>
          <button className="link" onClick={() => setState({ at: 'ready' })}>Try the link again</button>
        </div>
      )}
      <p role="status" className="said">{note}</p>
    </Sheet>
  )
}
async function copy(t: string) { try { await navigator.clipboard.writeText(t); return true } catch { return false } }
