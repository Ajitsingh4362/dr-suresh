// "New appointment" alerts on this phone or computer:
// - the clinic's own tune, played by the panel while it is open, and
// - push notifications (public/sw.js), which also arrive while it is
//   closed. Then the phone plays its own notification sound: browsers don't let
//   a website choose that sound or its volume.
import { isStandalone } from './standalone'
import { notifierFetch } from './supabase'

const TUNE = '/sounds/usha-alert.wav'
const VOLUME_KEY = 'admin_alert_volume' // 0 to 200 (%)
const ON_KEY = 'admin_alerts_on'
const SUMMARY_KEY = 'admin_day_summary' // '0' when switched off on this device
const RUNG = new Map() // booking id -> did the tune play

/* ---- Tune ---- */
export function alertVolume() {
  const saved = localStorage.getItem(VOLUME_KEY)
  return saved === null || Number.isNaN(Number(saved)) ? 200 : Math.min(200, Math.max(0, Number(saved)))
}
export const setAlertVolume = (v) => localStorage.setItem(VOLUME_KEY, String(v))

let ctx = null
let tune = null
function loadTune() {
  tune ??= fetch(TUNE).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer() })
    .then((b) => ctx.decodeAudioData(b)).catch((err) => { tune = null; throw err })
  return tune
}

// Browsers allow sound only after the page was touched once: prepare it then
export function prepareTune() {
  const unlock = () => {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)()
    loadTune().catch(() => {})
    // Starting it inside the touch is what allows it to play later by itself
    ctx.resume().then(() => { if (!playing) ctx.suspend() }).catch(() => {})
    window.removeEventListener('pointerup', unlock)
    window.removeEventListener('keydown', unlock)
  }
  window.addEventListener('pointerup', unlock)
  window.addEventListener('keydown', unlock)
  return () => { window.removeEventListener('pointerup', unlock); window.removeEventListener('keydown', unlock) }
}

let playing = null
// The file is recorded at half of full scale, so 200% is as loud as it gets
// without distortion. Resolves to true once it is playing.
export async function playTune(volume = alertVolume()) {
  if (!volume) return false
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)()
    const buffer = await loadTune()
    await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 500))])
    if (ctx.state !== 'running') return false // not touched yet: not allowed
    playing?.stop()
    const source = ctx.createBufferSource(), gain = ctx.createGain()
    source.buffer = buffer
    gain.gain.value = volume / 100
    source.connect(gain).connect(ctx.destination)
    source.onended = () => { if (playing === source) { playing = null; ctx.suspend() } }
    playing = source
    source.start()
    return true
  } catch (err) {
    console.warn('Alert tune failed:', err)
    return false
  }
}

// Once per booking, however the news arrives (live connection or push), and in
// one tab only when the panel is open in several.
export function ringFor(id) {
  if (!RUNG.has(id)) RUNG.set(id, ring(id))
  return RUNG.get(id)
}
function ring(id) {
  if (!navigator.locks) return playTune()
  return new Promise((resolve) => {
    navigator.locks.request(`alert-${id}`, { ifAvailable: true }, async (lock) => {
      if (!lock) return resolve(true) // another tab is playing it
      resolve(await playTune())
      await new Promise((r) => setTimeout(r, 4000))
    }).catch(() => resolve(false))
  })
}

/* ---- Notifications ---- */
export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

// 'on' | 'off' | 'blocked' | 'install' (iPhone: only as an installed app) | 'unsupported'
export async function alertStatus() {
  if (!canPush()) return isIos() && !isStandalone() ? 'install' : 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  return wanted() && Notification.permission === 'granted' && await subscription() ? 'on' : 'off'
}
const wanted = () => localStorage.getItem(ON_KEY) === '1'

async function subscription() {
  const reg = await navigator.serviceWorker.getRegistration('/admin')
  return (await reg?.pushManager.getSubscription()) || null
}

const bytes = (b64) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const same = (a, b) => a && a.byteLength === b.byteLength && new Uint8Array(a).every((x, i) => x === b[i])

async function call(path, body) {
  const res = await notifierFetch(path, body ? { method: 'POST', body: JSON.stringify(body) } : {})
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.ok) throw new Error(data.error || 'The alert service did not answer. Please try again in a minute.')
  return data
}

// Subscribes this browser and tells the service, also when it already was (the
// address can change by itself).
async function subscribe() {
  await navigator.serviceWorker.register('/sw.js') // as in main.jsx
  const reg = await navigator.serviceWorker.ready
  const key = bytes((await call('/push/key')).key)
  let sub = await reg.pushManager.getSubscription()
  if (sub && !same(sub.options.applicationServerKey, key)) { await sub.unsubscribe(); sub = null }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  await call('/push/subscribe', { subscription: sub.toJSON(), session: localStorage.getItem('admin_session_id'), summary: daySummaryOn() })
}

// Call it straight from the click: browsers ask for permission only then
export async function turnAlertsOn() {
  const answer = await Notification.requestPermission()
  if (answer !== 'granted') return alertStatus()
  await subscribe()
  localStorage.setItem(ON_KEY, '1')
  return alertStatus()
}

export async function turnAlertsOff() {
  localStorage.removeItem(ON_KEY)
  const sub = await subscription()
  if (!sub) return
  await call('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {}) // else dropped at the next alert
  await sub.unsubscribe()
}

// The day in one notification at 9 PM
export const daySummaryOn = () => localStorage.getItem(SUMMARY_KEY) !== '0'
export async function setDaySummary(on) {
  localStorage.setItem(SUMMARY_KEY, on ? '1' : '0')
  await subscribe()
}
export async function sendSummaryNow() {
  await call('/push/test', { endpoint: (await subscription())?.endpoint, summary: true })
}

export async function sendTestAlert() {
  await call('/push/test', { endpoint: (await subscription())?.endpoint })
}

// Each time the panel opens: keep the subscription alive
export async function refreshAlerts() {
  if (!canPush() || !wanted() || Notification.permission !== 'granted') return
  try { await subscribe() } catch (err) { console.warn('Alerts not refreshed:', err) }
}

// Logged out, also from another device: patients' names must not appear here
// any more. The choice is kept, so alerts are back after the next login.
export async function silenceAlerts() {
  if (canPush()) await (await subscription())?.unsubscribe()
}

// A device logged out from the Devices page may be closed or lost
export async function stopAlertsOf(session) {
  await call('/push/unsubscribe', { session })
}
