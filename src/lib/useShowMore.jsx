import { useEffect, useRef, useState } from 'react'

const STEP = 40

// Long lists draw 40 rows first and add more as the end scrolls into view,
// so opening a list stays quick with hundreds of patients.
// resetKey: back to the first rows when it changes (search text, filter, tab).
export function useShowMore(items, resetKey = '') {
  const [state, setState] = useState({ key: resetKey, count: STEP })
  const count = state.key === resetKey ? state.count : STEP
  const end = useRef(null)
  const hasMore = items.length > count
  const more = () => setState({ key: resetKey, count: count + STEP })

  useEffect(() => {
    if (!hasMore || !end.current) return
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) setState({ key: resetKey, count: count + STEP })
    }, { rootMargin: '600px 0px' })
    io.observe(end.current)
    return () => io.disconnect()
  }, [hasMore, count, resetKey])

  const moreButton = hasMore && (
    <div ref={end} style={{ textAlign: 'center', padding: '16px' }}>
      <button className="admin-btn-outline admin-btn-sm" onClick={more}>Show more ({items.length - count} left)</button>
    </div>
  )
  return [items.slice(0, count), moreButton]
}
