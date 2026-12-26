import { useSyncExternalStore } from 'react'

// Phones and small tablets get the app-like design in this folder; wider
// screens keep the sidebar layout. Same width as in mobile.css.
const query = () => window.matchMedia('(max-width: 900px)')

const subscribe = (onChange) => {
  const q = query()
  q.addEventListener('change', onChange)
  return () => q.removeEventListener('change', onChange)
}

export const isMobileNow = () => query().matches
export const useIsMobile = () => useSyncExternalStore(subscribe, isMobileNow)
