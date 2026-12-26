// What happens when the internet is slow or gone, for every database request
// of the admin panel and the patient portal (see supabase.js):
// - Reading: one try gets 12 seconds, then it is tried again by itself for up
//   to 3 minutes. The page keeps saying "Loading" and fills when it works.
// - Saving: one try only, 30 seconds. It may have reached the database although
//   the answer got lost, so a second try could save it twice.
// NetBanner.jsx shows what is going on.
import { useSyncExternalStore } from 'react'

const SLOW_MS = 5000
const READ_MS = 12000
const READ_FOR_MS = 180000
const SAVE_MS = 30000
const FILE_MS = 180000

const slow = new Map() // request -> 'read' | 'save' | 'retry'
let unsaved = '' // message about the last failed save, until closed
let state = { show: '', unsaved: '' }
const listeners = new Set()
function update() {
  const kinds = new Set(slow.values())
  const show = kinds.has('save') ? 'save' : kinds.has('retry') ? 'retry' : kinds.has('read') ? 'read' : ''
  if (show === state.show && unsaved === state.unsaved) return
  state = { show, unsaved }
  listeners.forEach((f) => f())
}
const subscribe = (f) => { listeners.add(f); return () => listeners.delete(f) }
export const useNet = () => useSyncExternalStore(subscribe, () => state)
export const closeUnsaved = () => { unsaved = ''; update() }

const waiting = new Set()
export const tryNow = () => { waiting.forEach((go) => go()) }
if (typeof window !== 'undefined') window.addEventListener('online', tryNow)

function pause(ms, signal) {
  return new Promise((resolve) => {
    const go = () => { clearTimeout(timer); waiting.delete(go); signal?.removeEventListener('abort', go); resolve() }
    const timer = setTimeout(go, ms)
    waiting.add(go)
    signal?.addEventListener('abort', go)
  })
}

// Given back as an answer, not thrown: the pages then show exactly this
// message. The Supabase library does not try a 500 again itself.
const failed = (message) => new Response(JSON.stringify({ message }), { status: 500, headers: { 'content-type': 'application/json' } })

// One try with a time limit. The whole answer is read here, so one that stops
// halfway counts as failed too.
async function once(input, init, ms) {
  const control = new AbortController()
  const stop = () => control.abort()
  const timer = setTimeout(stop, ms)
  init.signal?.addEventListener('abort', stop)
  if (init.signal?.aborted) stop()
  try {
    const res = await fetch(input, { ...init, signal: control.signal })
    const body = [204, 205, 304].includes(res.status) ? null : await res.arrayBuffer()
    return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers })
  } finally {
    clearTimeout(timer)
    init.signal?.removeEventListener('abort', stop)
  }
}

const url = (input) => (typeof input === 'string' ? input : input.url || String(input))

export async function netFetch(input, init = {}) {
  const path = new URL(url(input)).pathname
  const method = (init.method || input.method || 'GET').toUpperCase()
  if (path.startsWith('/auth/')) return once(input, init, 20000)
  if (path.startsWith('/storage/') && method !== 'GET') return save(input, init, FILE_MS)
  // Asked every few seconds in the background: nobody is waiting for it
  if (path.endsWith('/admin_sessions') && method === 'GET') return once(input, init, READ_MS)
  return method === 'GET' || method === 'HEAD' ? read(input, init, path.startsWith('/storage/') ? FILE_MS : READ_MS) : save(input, init, SAVE_MS)
}

async function read(input, init, ms) {
  const id = {}, end = Date.now() + READ_FOR_MS
  const timer = setTimeout(() => { slow.set(id, 'read'); update() }, SLOW_MS)
  try {
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await once(input, init, ms)
        // The address answers but the database behind it does not (yet)
        if (![502, 503, 504, 522, 524].includes(res.status) || attempt > 3) return res
      } catch (err) {
        if (init.signal?.aborted) throw err
      }
      if (Date.now() > end) return failed('No internet, or it is too slow. Please try again.')
      clearTimeout(timer)
      slow.set(id, 'retry')
      update()
      await pause(Math.min(2000 * attempt, 8000), init.signal)
      if (init.signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
    }
  } finally {
    clearTimeout(timer)
    slow.delete(id)
    update()
  }
}

async function save(input, init, ms) {
  const id = {}
  const timer = setTimeout(() => { slow.set(id, 'save'); update() }, SLOW_MS)
  const sure = navigator.onLine === false // nothing leaves the phone
  try {
    return await once(input, init, ms)
  } catch (err) {
    if (init.signal?.aborted) throw err
    unsaved = sure ? 'Not saved: there is no internet.' : 'This may not be saved: the internet is too slow or was cut.'
    return failed(sure ? 'There is no internet. Please try again when it is back.'
      : 'The internet is too slow or was cut. First look if it was saved, then try again.')
  } finally {
    clearTimeout(timer)
    slow.delete(id)
    update()
  }
}
