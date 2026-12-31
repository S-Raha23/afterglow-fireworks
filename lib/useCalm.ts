import { useSyncExternalStore } from 'react'
const query = '(prefers-reduced-motion: reduce)'
/** True when the person asked their device for less movement. */
export const useCalm = () => useSyncExternalStore((f) => { const m = matchMedia(query); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, () => matchMedia(query).matches, () => false)
