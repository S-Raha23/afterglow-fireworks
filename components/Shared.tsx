'use client'
import Link from 'next/link'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { sentSkies, takeDown } from '../lib/share.ts'
import { unpackSky, type Sky } from '../lib/sky.ts'
import Living from './Living.tsx'

const never = () => () => {}

export default function Shared({ id, url, down }: { id: string; url: string | null; down: boolean }) {
  const [sky, setSky] = useState<Sky | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'gone' | 'trouble'>(down ? 'trouble' : url ? 'loading' : 'gone')
  const [wishFound, setWishFound] = useState(false)
  const [note, setNote] = useState('')
  const key = useSyncExternalStore(never, () => sentSkies().find((s) => s.id === id)?.key ?? '', () => '')

  useEffect(() => {
    if (!url) return
    let on = true
    fetch(url, { cache: 'no-cache' }).then(async (r) => {
      if (r.status === 404 || r.status === 403) { if (on) setState('gone'); return }
      if (!r.ok) throw new Error(String(r.status))
      const s = await unpackSky(new Uint8Array(await r.arrayBuffer()))
      if (on) { setSky(s); setState('ready') }
    }).catch(() => { if (on) setState('trouble') })
    return () => { on = false }
  }, [url])

  if (state === 'loading') return <main><div className="layer waiting"><p className="center" role="status">A sky is on its way</p></div></main>
  if (state !== 'ready' || !sky) return (
    <main><div className="layer waiting"><div className="center">
      <h1>{state === 'gone' ? 'This sky has faded.' : "This sky couldn't be opened."}</h1>
      <p className="made">{state === 'gone' ? 'Skies last 30 days, or until the sender takes them down. Check that the link is complete.' : 'Check your connection and try again.'}</p>
      <div className="row"><Link className="main" href="/">Make your own</Link></div>
    </div></div></main>
  )
  const n = sky.fireworks.length
  return (
    <main>
      <div className="layer">
        <Living sky={sky} greet onWish={() => setWishFound(true)}>
          {({ finale }) => (<>
            <h1>{sky.wish && !wishFound ? <>One of them is hiding <span>something for you.</span></> : <>A friend sent you <span>this sky.</span></>}</h1>
            <p className="made">Made from {n} real moment{n === 1 ? '' : 's'} in one video. Touch {n === 1 ? 'it' : 'them'}.</p>
            {sky.distance && <p className="fact">They were about {sky.distance.metres} metres away. <small>The boom took {sky.distance.delay.toFixed(1)} seconds.</small></p>}
            <div className="row">
              <button className="second" onClick={finale}>Finale</button>
              <Link className={wishFound || !sky.wish ? 'main' : 'second'} href="/">Make your own</Link>
            </div>
            {key && <div className="row small"><button className="link" onClick={async () => { if (await takeDown({ id, key })) setState('gone'); else setNote("It couldn't be taken down right now. Try again.") }}>Take this sky down</button></div>}
            {note && <p className="said" role="status">{note}</p>}
          </>)}
        </Living>
      </div>
    </main>
  )
}
