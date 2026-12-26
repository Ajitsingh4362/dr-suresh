import { useCallback, useState } from 'react'

// Keeps each admin section's last loaded list in memory, so going back to a
// section shows it at once while fresh data loads behind it. Memory only
// (patient data is never written to the browser's disk); emptied on logout.
const cache = new Map()

export const hasCached = key => cache.has(key)
export const clearPageCache = () => cache.clear()

// useState that also remembers its value under `key` for the next visit
export function useCachedState(key, initial) {
  const [value, setValue] = useState(() => (cache.has(key) ? cache.get(key) : initial))
  const set = useCallback(next => {
    setValue(prev => {
      const v = typeof next === 'function' ? next(prev) : next
      cache.set(key, v)
      return v
    })
  }, [key])
  return [value, set]
}
