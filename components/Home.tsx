const arrow = <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M14.500 5.500 8 12l6.500 6.500" /></svg>

/** The way back to the opening page. It sits in the same corner on every other screen. */
export default function Home({ onHome }: { onHome?: () => void }) {
  if (onHome) return <button className="home" onClick={onHome}>{arrow}Home</button>
  // A plain link: the opening page loads only when it is asked for.
  // eslint-disable-next-line @next/next/no-html-link-for-pages
  return <a className="home" href="/">{arrow}Home</a>
}
