// index.js
// WhatsApp auto-notifier using Baileys — for task assigned/rejected style events,
// with a browser-friendly QR login (shown in the admin panel instead of terminal),
// PLUS an automatic follow-up reminder (sent once, the day before the follow-up date).
//
// FIRST TIME SETUP:
//   1. npm install
//   2. node index.js
//   3. Open the admin panel's WhatsApp tab — a QR image will appear there.
//      Scan it with WhatsApp (Settings -> Linked Devices -> Link a Device)
//      on the phone you're testing with (e.g. 7255049328).
//   4. Once connected, session is saved in ./auth folder — no need to
//      scan again unless you log out or delete that folder.
//
// Endpoints (default port 3001):
//   GET  /status          -> { connected: true/false }                                    [public]
//   GET  /qr               -> { qr: "data:image/png;base64,..." } or { qr: null }          [admin session required]
//   POST /notify           -> { "number": "917255049328", "message": "..." }               [admin session required]
//                             Without login only { number, type: "booking_confirmation" } works, and only
//                             if that number made a booking in the last 30 min (text is built by the server).
//   POST /logout           -> disconnects WhatsApp                                         [admin session required]
//   POST /check-followups  -> manually trigger the follow-up reminder check (for testing)   [admin session required]
//   POST /check-birthdays  -> manually trigger the birthday-wish check (for testing)         [admin session required]
//   POST /check-festivals  -> manually trigger today's festival-wish check (for testing)      [admin session required]
//   POST /check-monthly-promo          -> manually trigger the 1st/15th promo check           [admin session required]
//   POST /check-feedback-requests      -> manually trigger the post-visit feedback check      [admin session required]
//   POST /check-resolution-followups   -> manually trigger the 7-day resolution follow-up      [admin session required]
//   GET  /message-log      -> recent send attempts (sent/failed/skipped), for the admin panel's [admin session required]
//                             "View Log" — see README.md, "Message log (View Log)"
//
// "admin session required" = the caller must send an Authorization: Bearer <token> header
// with a currently-valid Supabase auth token (the same token the admin panel already holds
// after logging in) AND that login's email must be listed in the ADMIN_EMAILS env var.
// The public booking form calls /notify without logging in, so that one path is limited
// to the server-built booking confirmation (see handlePublicBookingConfirmation) plus a
// per-visitor rate limit.
//
// The four /check-* endpoints additionally accept an `X-Cron-Secret: <CRON_SECRET>` header
// instead of an admin session — this lets a free external scheduler call them directly as a
// backup to the 9 AM cron below, since Render's free tier can spin this service down when
// idle (see README.md, "Render free tier & missed reminders").

// The encryption library inside Baileys (libsignal) prints whole session
// objects — including private keys — with console.info/warn, e.g.
// "Closing session: SessionEntry { ... privKey ... }". Those would sit in
// Render's logs. This replaces any such object with a short note, before
// anything else loads; the log line itself still shows what happened.
function hideSignalSecrets(arg) {
  if (arg && typeof arg === 'object' &&
      (arg.constructor?.name === 'SessionEntry' || arg._chains || arg.currentRatchet || arg.indexInfo)) {
    return '[encryption session details hidden]'
  }
  return arg
}
for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
  const original = console[level].bind(console)
  console[level] = (...args) => original(...args.map(hideSignalSecrets))
}

const makeWASocket = require('@whiskeysockets/baileys').default
const { DisconnectReason, fetchLatestWaWebVersion, makeCacheableSignalKeyStore } = require('@whiskeysockets/baileys')
const QRCode = require('qrcode')
const crypto = require('crypto')
const express = require('express')
const cors = require('cors')
const rateLimit = require('express-rate-limit')
const pino = require('pino')
const cron = require('node-cron')
const { createClient } = require('@supabase/supabase-js')
const { useSupabaseAuthState } = require('./supabaseAuthState')
const { createPush } = require('./push')
const { createBackup } = require('./backup')

const PORT = process.env.PORT || 3001
// Footer on every automatic message — same as the admin panel's messages
// (src/lib/whatsappMessages.js).
const WHATSAPP_FOOTER = '\n\n*अपॉइंटमेंट बुक करें: www.ushadental.com*'
let sock = null
let clearAuthState = null // set once useSupabaseAuthState() resolves
let authStore = null // the Supabase auth state helpers (flush, sent-message store)

// Tiny TTL cache with the get/set/del/flushAll shape Baileys expects for
// msgRetryCounterCache (how many times a patient's phone asked us to re-send
// a message it couldn't decrypt). Kept across reconnects on purpose.
class TtlCache {
  constructor(ttlMs) { this.ttlMs = ttlMs; this.map = new Map() }
  get(k) {
    const e = this.map.get(k)
    if (!e) return undefined
    if (Date.now() > e.exp) { this.map.delete(k); return undefined }
    return e.v
  }
  set(k, v) {
    this.map.set(k, { v, exp: Date.now() + this.ttlMs })
    if (this.map.size > 5000) this.map.delete(this.map.keys().next().value)
    return true
  }
  del(k) { this.map.delete(k) }
  flushAll() { this.map.clear() }
}
const msgRetryCounterCache = new TtlCache(60 * 60 * 1000)
let isReady = false
let isShuttingDown = false // set true during graceful shutdown so connection.update doesn't try to reconnect
let currentQrDataUrl = null // base64 PNG data URL of the latest QR
const contactsCache = {} // jid -> { id, name, notify }
const pendingSends = {} // messageId -> { resolve } — waiting for delivery ack
let sendQueue = Promise.resolve() // serializes all outgoing sends so they're spaced out, not bursty

// Same public Supabase project the website uses (anon key — already public in the frontend)
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://scihrslohphuakyczrkv.supabase.co'
// This is a trusted backend-only service (never exposed to a browser), so it should use the
// service_role key to read patient data — the anon key can't see it under RLS (by design,
// so the public website can't read patient records). Get this from Supabase dashboard ->
// Settings -> API -> service_role key, and set it as SUPABASE_SERVICE_ROLE_KEY in Render's
// environment variables. Falls back to the anon key (which will only see public tables) if
// the service role key isn't set, so this still boots without it.
const PUBLIC_KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNjaWhyc2xvaHBodWFreWN6cmt2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ0NTY1NjAsImV4cCI6MjEwMDAzMjU2MH0.v3sAY8Gm6N94h1MdzQabHevm7Fy8COEKLgUsX74LKBs'
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || PUBLIC_KEY
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)
if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.warn('WARNING: SUPABASE_SERVICE_ROLE_KEY is not set. Using the public key: patient data may be hidden from this service, and the WhatsApp tables must stay unlocked. Set it in Render -> Environment.')
}

// Optional shared secret that lets an external scheduler (e.g. a free
// cron-job.org task) call the /check-* endpoints directly as a backup to
// the in-process 9 AM cron below — see the "Render free tier & missed
// reminders" section in README.md for why this is needed. Set this in
// Render's environment variables; if it's left unset, those endpoints
// simply fall back to admin-session-only auth (current behaviour).
const CRON_SECRET = process.env.CRON_SECRET || null

// Festival wishes and the 1st/15th promo send the SAME text to every active
// patient on one day. That bulk pattern is the main reason WhatsApp bans
// numbers used through Baileys, so both are OFF unless Render -> Environment
// has ENABLE_BULK_BROADCASTS=true. (Birthdays stay on: one person a day.)
const BULK_BROADCASTS_ENABLED = process.env.ENABLE_BULK_BROADCASTS === 'true'

// Prevents the same WhatsApp message going out twice to the same person on
// the same day — needed now that a check can be triggered both by the
// internal cron AND by an external backup call on the same day. Returns
// true if this call "wins" and should proceed to send; false if something
// already sent this exact notification today. Fails OPEN (returns true) on
// an unexpected DB error, e.g. if the migration in
// sql/whatsapp_notification_log.sql hasn't been run yet, so a dedup problem
// never silently blocks real reminders from going out.
async function claimNotificationSlot(entityType, entityId, notificationType, dateStr) {
  const { error } = await supabase.from('whatsapp_notification_log').insert({
    entity_type: entityType,
    entity_id: String(entityId),
    notification_type: notificationType,
    sent_date: dateStr,
  })
  if (!error) return true
  if (error.code === '23505') return false // unique_violation -> already sent today
  console.error(`  Dedup check failed for ${entityType}:${entityId} (${notificationType}):`, error.message)
  return true
}

// Undoes claimNotificationSlot() when the send that followed it actually
// failed (e.g. WhatsApp wasn't connected yet) — without this, a failed
// attempt would permanently look like "already sent today" and the real
// message would never go out even after the connection is fixed later
// the same day.
async function releaseNotificationSlot(entityType, entityId, notificationType, dateStr) {
  try {
    await supabase.from('whatsapp_notification_log').delete()
      .eq('entity_type', entityType).eq('entity_id', String(entityId))
      .eq('notification_type', notificationType).eq('sent_date', dateStr)
  } catch (err) {
    console.error(`  Failed to release notification slot for ${entityType}:${entityId} (${notificationType}):`, err.message)
  }
}

// WhatsApp refuses old WhatsApp Web versions with "Connection Failure | 405".
// The version baked into Baileys (and fetchLatestBaileysVersion(), whose
// GitHub file now 404s) is too old since Dec 2026. The live version comes
// from web.whatsapp.com — but that site often answers Render's shared IPs
// with 429 (too many requests), so we can't depend on it alone. Order:
//   1. WA_WEB_VERSION env var, if set (manual override, e.g. 2.3000.1057625226)
//   2. live version from web.whatsapp.com (asked at most every 5 min,
//      remembered for 6 hours, and saved to Supabase for later restarts)
//   3. the newest of: last saved live version / KNOWN_GOOD_WA_VERSION
// The stale built-in version is never used.
const KNOWN_GOOD_WA_VERSION = [2, 3000, 1057894411] // live on web.whatsapp.com on 2026-12-08
const VERSION_CACHE_MS = 6 * 60 * 60 * 1000
const VERSION_RETRY_MS = 5 * 60 * 1000
const VERSION_DB_KEY = 'wa-web-version'
let cachedVersion = null
let cachedVersionAt = 0
let lastVersionFetchAt = 0

function versionFromEnv() {
  const raw = (process.env.WA_WEB_VERSION || '').trim()
  if (!raw) return null
  const parts = raw.split('.').map(n => parseInt(n, 10))
  if (parts.length === 1 && parts[0] > 0) return [2, 3000, parts[0]]
  if (parts.length === 3 && parts.every(n => n >= 0)) return parts
  console.warn(`Ignoring WA_WEB_VERSION="${raw}" (expected e.g. 2.3000.1057625226).`)
  return null
}

function newerVersion(a, b) {
  if (!a) return b
  if (!b) return a
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i] ? a : b
  return a
}

async function fetchLiveWaVersion() {
  try {
    const live = await fetchLatestWaWebVersion({
      timeout: 10000,
      headers: {
        // Look like the browser asking for its service worker, not a bot.
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept': '*/*',
        'Accept-Language': 'en-US,en;q=0.9',
        'Service-Worker': 'script',
        'Referer': 'https://web.whatsapp.com/',
      },
    })
    if (live?.isLatest && Array.isArray(live.version)) return live.version
    console.warn('Could not read the live WhatsApp Web version:', live?.error?.message || 'unknown reason')
  } catch (err) {
    console.warn('Could not read the live WhatsApp Web version:', err.message)
  }
  return null
}

async function loadSavedWaVersion() {
  try {
    const { data } = await supabase.from('whatsapp_auth').select('value').eq('key', VERSION_DB_KEY).maybeSingle()
    const v = data?.value?.version
    return Array.isArray(v) && v.length === 3 ? v : null
  } catch (_) { return null }
}

async function saveWaVersion(version) {
  try {
    await supabase.from('whatsapp_auth').upsert({ key: VERSION_DB_KEY, value: { version }, updated_at: new Date().toISOString() })
  } catch (_) { /* best effort */ }
}

async function getWaWebVersion() {
  const fromEnv = versionFromEnv()
  if (fromEnv) return fromEnv

  const now = Date.now()
  if (cachedVersion && now - cachedVersionAt < VERSION_CACHE_MS) return cachedVersion

  if (now - lastVersionFetchAt >= VERSION_RETRY_MS) {
    lastVersionFetchAt = now
    const live = await fetchLiveWaVersion()
    if (live) {
      cachedVersion = live
      cachedVersionAt = now
      saveWaVersion(live)
      return live
    }
  }

  // web.whatsapp.com unreachable right now: use the newest version we know.
  const saved = await loadSavedWaVersion()
  return newerVersion(newerVersion(saved, cachedVersion), KNOWN_GOOD_WA_VERSION)
}

// Reconnect delay: 3s normally; after repeated failures it backs off up to
// 60s, so a refusing server isn't hammered every 3 seconds all night.
let consecutiveFailures = 0
function reconnectDelayMs() {
  return Math.min(60000, 3000 * Math.pow(2, Math.max(0, consecutiveFailures - 1)))
}

// Every new socket gets a number. Events and reconnect timers of an older
// socket are ignored, so after /logout the old socket can't write its creds
// back over the cleared session or start a second socket next to the new one.
let socketGen = 0

// What the connection is doing right now, shown in the admin panel so
// "Generating QR code..." never hides the real reason.
let waState = 'starting' // starting | qr | connected | reconnecting
let waLastError = null
let waStateAt = Date.now()
function setWaState(state, error) {
  waState = state
  waStateAt = Date.now()
  if (error !== undefined) waLastError = error
}

const waitAtMost = (promise, ms) => Promise.race([promise, new Promise((r) => setTimeout(r, ms))])

// Throw away the current socket (and any pending reconnect) and start fresh.
function restartWhatsApp(reason) {
  if (isShuttingDown) return
  console.log('Restarting WhatsApp connection:', reason)
  socketGen++
  const old = sock
  sock = null
  isReady = false
  currentQrDataUrl = null
  consecutiveFailures = 0
  setWaState('starting')
  if (old) { try { old.end(undefined) } catch (_) {} }
  startWhatsApp()
}

// Watchdog: if we are not connected and nothing has happened for a while
// (a start that hung, or a reconnect timer that never fired), start again.
setInterval(() => {
  if (isShuttingDown || isReady) return
  const idle = Date.now() - waStateAt
  if (waState === 'starting' && idle > 90 * 1000) restartWhatsApp('start took longer than 90s')
  else if (waState === 'reconnecting' && idle > 2 * 60 * 1000) restartWhatsApp('no reconnect for 2 minutes')
}, 30 * 1000)

async function startWhatsApp() {
  const gen = ++socketGen
  setWaState('starting')
  try {
    await openSocket(gen)
  } catch (err) {
    if (gen !== socketGen) return
    console.error('Could not start WhatsApp:', err?.message || err)
    setWaState('reconnecting', err?.message || String(err))
    consecutiveFailures++
    setTimeout(() => { if (gen === socketGen) startWhatsApp() }, reconnectDelayMs())
  }
}

async function openSocket(gen) {
  // Session is persisted in Supabase (not local disk) so it survives
  // Render free-tier restarts after the service spins down from inactivity.
  // If we're reconnecting, let the previous connection's key writes finish first.
  if (authStore) await waitAtMost(authStore.flush().catch(() => {}), 15000)
  if (gen !== socketGen) return
  authStore = await useSupabaseAuthState(supabase)
  if (gen !== socketGen) return
  const { state, saveCreds, clearAll } = authStore
  clearAuthState = clearAll
  authStore.pruneSentMessages().catch(() => {})
  const version = await getWaWebVersion()
  if (gen !== socketGen) return
  console.log('Using WhatsApp Web version:', version.join('.'))

  const logger = pino({ level: 'error' }) // shows real errors from inside Baileys itself
  const store = authStore
  sock = makeWASocket({
    auth: {
      creds: state.creds,
      // Keeps encryption keys in memory so every message uses the latest ones.
      keys: makeCacheableSignalKeyStore(state.keys, logger),
    },
    version,
    logger,
    markOnlineOnConnect: true,
    // FIX for "Waiting for this message. This may take a while.":
    // when a patient's phone can't decrypt a message, it asks us to send it
    // again. Baileys can only do that if it can look up what we sent.
    getMessage: async (key) => {
      try {
        return await store.loadSentMessage(key.id)
      } catch (err) {
        console.error('getMessage lookup failed:', err.message)
        return undefined
      }
    },
    msgRetryCounterCache,
  })

  sock.ev.on('connection.update', async (update) => {
    if (gen !== socketGen) return // an old socket (e.g. after /logout)
    const { connection, lastDisconnect, qr } = update

    if (qr) {
      const dataUrl = await QRCode.toDataURL(qr, { width: 320, margin: 1 })
      if (gen !== socketGen) return
      currentQrDataUrl = dataUrl
      setWaState('qr')
      console.log('New QR generated — open the admin panel WhatsApp tab to scan it.')
    }

    if (connection === 'close') {
      isReady = false
      currentQrDataUrl = null
      if (isShuttingDown) {
        console.log('Shutting down — not reconnecting.')
        return
      }
      const statusCode = lastDisconnect?.error?.output?.statusCode
      const hadQr = waState === 'qr'
      setWaState('reconnecting', `${lastDisconnect?.error?.message || 'connection closed'}${statusCode ? ` (${statusCode})` : ''}`)
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut
      console.log('Disconnect reason:', lastDisconnect?.error?.message || lastDisconnect?.error, '| statusCode:', statusCode)
      if (statusCode === DisconnectReason.connectionReplaced) {
        // 440 "conflict (replaced)": another copy of this service connected
        // with the same session — normally the new instance during a Render
        // deploy. Reconnecting at once would kick it off again (and it would
        // kick us back). Wait 30s: by then this old instance has usually been
        // stopped (SIGTERM), and if not, we reconnect normally.
        console.log('Another instance took over this WhatsApp session (deploy?) — waiting 30s before reconnecting.')
        setTimeout(() => { if (!isShuttingDown && gen === socketGen) startWhatsApp() }, 30000)
      } else if (shouldReconnect) {
        // A QR that nobody scanned in time is not a failure: show a new one soon.
        if (!hadQr) consecutiveFailures++
        const delay = reconnectDelayMs()
        console.log(`Reconnecting in ${Math.round(delay / 1000)}s...`)
        setTimeout(() => { if (gen === socketGen) startWhatsApp() }, delay)
      } else {
        // Logged out (or bad/stale saved session) — clear it and start fresh
        // so a new QR is generated instead of getting stuck forever.
        console.log('Logged out — clearing saved session and generating a fresh QR...')
        if (clearAuthState) await clearAuthState().catch(() => {})
        setTimeout(() => { if (gen === socketGen) startWhatsApp() }, 3000)
      }
    } else if (connection === 'open') {
      consecutiveFailures = 0
      setWaState('connected', null)
      isReady = true
      currentQrDataUrl = null
      console.log('WhatsApp connected and ready.')
      // Catch up anything missed while we were asleep/disconnected.
      setTimeout(() => runDueJobs('connected').catch(() => {}), 60 * 1000)
    }
  })

  sock.ev.on('creds.update', () => { if (gen === socketGen) saveCreds() })

  // Track delivery status for messages we send, so we know if WhatsApp's
  // server actually accepted/delivered them (status 2 = SERVER_ACK,
  // 3 = DELIVERY_ACK, 4 = READ) vs silently dropped them (stays at 1 = PENDING).
  sock.ev.on('messages.update', (updates) => {
    for (const u of updates) {
      const id = u.key?.id
      if (id && pendingSends[id]) {
        const status = u.update?.status
        if (status >= 2) {
          pendingSends[id].resolve(status)
          delete pendingSends[id]
        }
      }
    }
  })

  // Build up a contacts cache as WhatsApp syncs them to us
  // Baileys 7: a contact's id may be its LID ("...@lid"); the phone-number
  // JID is then in c.phoneNumber. We key the cache by the phone-number JID.
  const contactPnJid = (c) => {
    if (c.id && c.id.endsWith('@s.whatsapp.net')) return c.id
    if (c.phoneNumber && String(c.phoneNumber).endsWith('@s.whatsapp.net')) return c.phoneNumber
    return null
  }
  sock.ev.on('contacts.upsert', (contacts) => {
    for (const c of contacts) {
      const id = contactPnJid(c)
      if (id) contactsCache[id] = { id, name: c.name || c.notify || null, notify: c.notify || null }
    }
  })
  sock.ev.on('contacts.update', (updates) => {
    for (const c of updates) {
      const id = contactPnJid(c)
      if (id) contactsCache[id] = { ...(contactsCache[id] || {}), id, name: c.name || c.notify || contactsCache[id]?.name || null }
    }
  })
}

// ─── Helper: send a message ─────────────────────────────
// number format: country code + number, no + or spaces. e.g. "917255049328"
// Wrapped in a queue so sends are spaced out (not fired in a burst), with a
// "typing" presence simulation before each one and one automatic retry if
// WhatsApp never acknowledges delivery — this is what actually improves
// delivery to numbers that have no prior chat history with this account.
function sendWhatsAppMessage(number, message, mentionNumber, meta = {}) {
  const task = sendQueue
    .then(() => sendOnce(number, message, mentionNumber))
    .then(
      () => { logMessage({ number, name: meta.name, type: meta.type, status: 'sent' }) },
      (err) => { logMessage({ number, name: meta.name, type: meta.type, status: 'failed', reason: err.message }); throw err }
    )
  // Keep the queue alive even if this particular send fails, so later
  // messages don't get stuck behind a rejected promise.
  sendQueue = task.catch(() => {})
  return task
}

function wait(ms) { return new Promise(r => setTimeout(r, ms)) }

// The feedback-request and resolution-followup checks (below) run every 30
// minutes all day, since they fire "N hours/days after entry" rather than
// at a fixed clock time. But that doesn't mean it's OK to actually message
// a patient at 2 AM — this restricts real sends to a reasonable daytime
// window regardless of server timezone. A patient who becomes "due"
// outside this window just waits for the next in-window check to catch
// them (nothing is lost, just delayed a few hours).
function isWithinSendingHours() {
  const hour = parseInt(
    new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', hour: 'numeric', hour12: false }).format(new Date()),
    10
  )
  return hour >= 9 && hour < 20 // 9 AM to 8 PM IST
}

// ─── Message text: formal Hindi (Devanagari) ───────────────
// Every message to a patient is in Hindi, in the same style as the admin
// panel's messages (src/lib/whatsappMessages.js).
const CLINIC_HI = 'उषा मल्टी स्पेशियलिटी डेंटल क्लिनिक'
const DOCTOR_HI = 'डॉ. सुरेश कुमार'
// Short link on the clinic website; vercel.json redirects it to the
// clinic's Google review page (change the Google link there, not here).
const GOOGLE_REVIEW_LINK = 'https://www.ushadental.com/review'
const SIGNATURE_HI = `\n\nसादर,\n${CLINIC_HI}`

// "2026-12-08" -> "8 दिसंबर 2026"
function hiDate(d) {
  if (!d) return ''
  const date = new Date(d)
  if (isNaN(date)) return String(d)
  return date.toLocaleDateString('hi-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })
}

// "11:00 AM" -> "सुबह 11:00 बजे"
function hiTime(t) {
  if (!t) return ''
  const m = /^\s*(\d{1,2}):(\d{2})\s*(AM|PM)\s*$/i.exec(t)
  if (!m) return t
  let h = parseInt(m[1], 10) % 12
  if (m[3].toUpperCase() === 'PM') h += 12
  const part = h < 12 ? 'सुबह' : h < 16 ? 'दोपहर' : h < 20 ? 'शाम' : 'रात'
  return `${part} ${m[1]}:${m[2]} बजे`
}

// True if the text is written in Hindi (Devanagari). Festival / promo texts
// come from Supabase; only Hindi ones are sent as they are.
function isHindiText(t) {
  return /[\u0900-\u097F]/.test(t || '')
}

// Greeting + body + signature + footer.
function hindiMessage(name, bodyLines) {
  return [`नमस्ते ${name} जी,`, '', ...bodyLines].join('\n') + SIGNATURE_HI + WHATSAPP_FOOTER
}

// Records every send attempt (sent / failed / skipped) so the admin panel's
// "View Log" can show what actually went out. Best-effort — a logging
// failure should never be the reason a real message doesn't go out, so
// errors here are swallowed (just printed to the console).
async function logMessage({ number, name, type, status, reason }) {
  try {
    await supabase.from('whatsapp_message_log').insert({
      recipient_number: number || null,
      recipient_name: name || null,
      message_type: type || 'unknown',
      status,
      reason: reason || null,
    })
  } catch (err) {
    console.error('  Failed to write message log entry:', err.message)
  }
}

// ─── SMS (normal text message), sent ALONG WITH WhatsApp ────────────────
// For the appointment confirmation, appointment reminder and follow-up
// reminder, the patient also gets a short Hindi SMS through Fast2SMS's DLT
// route. Indian law (TRAI DLT) requires a registered sender ID and
// pre-approved templates, so nothing is sent until these are set in
// Render -> Environment:
//   SMS_API_KEY                        Fast2SMS API key
//   SMS_SENDER_ID                      DLT-approved sender ID, e.g. USHADC
//   SMS_TPL_APPOINTMENT_CONFIRMATION   Fast2SMS "Message ID" of each approved
//   SMS_TPL_APPOINTMENT_REMINDER       template (DLT Manager). A type whose
//   SMS_TPL_FOLLOW_UP                  ID is missing is simply not sent.
// The {#var#} values in each DLT template, in order, must be:
//   appointment_confirmation: name | date | time
//     "नमस्ते {#var#} जी, उषा डेंटल क्लिनिक में आपकी अपॉइंटमेंट {#var#}, {#var#} के लिए पक्की हो गई है। -उषा डेंटल"
//   appointment_reminder: name | time
//     "नमस्ते {#var#} जी, कल {#var#} उषा डेंटल क्लिनिक में आपकी अपॉइंटमेंट है। कृपया समय पर पहुँचें। -उषा डेंटल"
//   follow_up: name | date
//     "नमस्ते {#var#} जी, कल {#var#} को डॉ. सुरेश कुमार के साथ आपकी फॉलो-अप जाँच है। कृपया समय पर पहुँचें। -उषा डेंटल"
// Each SMS has its own "sent" record, so it goes out once even when the
// WhatsApp message is retried, and it is sent even if WhatsApp fails.
const SMS_API_KEY = process.env.SMS_API_KEY || null
const SMS_SENDER_ID = process.env.SMS_SENDER_ID || null
const SMS_TEMPLATES = {
  appointment_confirmation: process.env.SMS_TPL_APPOINTMENT_CONFIRMATION || null,
  appointment_reminder: process.env.SMS_TPL_APPOINTMENT_REMINDER || null,
  follow_up: process.env.SMS_TPL_FOLLOW_UP || null,
}
if (SMS_API_KEY && SMS_SENDER_ID) {
  const on = Object.entries(SMS_TEMPLATES).filter(([, id]) => id).map(([t]) => t)
  console.log(`SMS enabled (sender ${SMS_SENDER_ID}) for: ${on.join(', ') || 'no templates set yet'}`)
} else {
  console.log('SMS disabled (SMS_API_KEY / SMS_SENDER_ID not set).')
}

// "सुबह 11:00 बजे", or a neutral phrase when no time was given.
function smsTime(t) {
  return t ? hiTime(t) : 'क्लिनिक के समय'
}

// A DLT variable may not contain "|" (Fast2SMS's separator) and is limited
// in length, so values are cleaned and kept short.
function smsVar(v) {
  return String(v == null ? '' : v).replace(/[|\r\n]+/g, ' ').trim().slice(0, 30)
}

// Sends one templated SMS. dedup = [entityType, entityId, notificationType,
// date] for claimNotificationSlot, so the same SMS never goes twice.
// Never throws: SMS problems are logged, they don't stop WhatsApp.
async function sendSms({ number, name, type, vars, dedup }) {
  const templateId = SMS_TEMPLATES[type]
  if (!SMS_API_KEY || !SMS_SENDER_ID || !templateId) return { skipped: 'not_configured' }
  const phone = cleanPhone(String(number || ''))
  const logType = `sms:${type}`
  if (!isValidIndianMobile(phone)) {
    logMessage({ number: phone, name, type: logType, status: 'failed', reason: `${phone} - invalid number format` })
    return { failed: 'invalid_number' }
  }
  if (dedup && !(await claimNotificationSlot(...dedup))) return { skipped: 'already_sent' }
  try {
    const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
      method: 'POST',
      headers: { Authorization: SMS_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        route: 'dlt',
        sender_id: SMS_SENDER_ID,
        message: /^\d+$/.test(templateId) ? Number(templateId) : templateId,
        variables_values: vars.map(smsVar).join('|'),
        numbers: phone.slice(2), // Fast2SMS wants the 10-digit number, no 91
      }),
      signal: AbortSignal.timeout(15000),
    })
    const data = await res.json().catch(() => ({}))
    if (res.ok && data.return === true) {
      logMessage({ number: phone, name, type: logType, status: 'sent' })
      return { sent: true }
    }
    const reason = [res.status, Array.isArray(data.message) ? data.message.join(' ') : data.message].filter(Boolean).join(' - ')
    throw new Error(reason || 'SMS not accepted')
  } catch (err) {
    console.error(`  SMS (${type}) to ${phone} failed:`, err.message)
    logMessage({ number: phone, name, type: logType, status: 'failed', reason: err.message })
    if (dedup) await releaseNotificationSlot(...dedup) // allow a later retry
    return { failed: err.message }
  }
}

// Confirmation SMS: reads the appointment itself (name, date, time, phone)
// so the SMS always matches the record. Once per appointment and date/time.
async function sendAppointmentConfirmationSms(appointmentId) {
  if (!SMS_API_KEY || !SMS_SENDER_ID || !SMS_TEMPLATES.appointment_confirmation) return
  const { data: appt, error } = await supabase
    .from('appointments')
    .select('id, name, phone, preferred_date, preferred_time')
    .eq('id', appointmentId)
    .maybeSingle()
  if (error || !appt || !appt.phone || !appt.preferred_date) return
  await sendSms({
    number: appt.phone, name: appt.name, type: 'appointment_confirmation',
    vars: [appt.name, hiDate(appt.preferred_date), smsTime(appt.preferred_time)],
    dedup: ['appointment', String(appt.id), `sms:appointment_confirmation:${appt.preferred_date}|${appt.preferred_time || ''}`, '2000-01-01'],
  })
}

async function resolveJid(number) {
  if (number.includes('@g.us') || number.includes('@')) return number // already a full JID
  const results = await sock.onWhatsApp(number)
  const match = results && results[0]
  if (!match || !match.exists) {
    throw new Error(`${number} does not appear to be a valid WhatsApp number`)
  }
  // We send to the phone-number JID. Since Baileys 7, the library itself
  // looks up the patient's LID and keeps ONE encryption session per person
  // (phone number <-> LID). Baileys 6.7 had no such mapping: WhatsApp now
  // routes many chats by LID, the patient's phone and our session disagreed
  // about the keys, and the patient saw "Waiting for this message. This may
  // take a while." (WhiskeySockets/Baileys #1701, #1767).
  return `${number}@s.whatsapp.net`
}

async function sendOnce(number, message, mentionNumber, isRetry = false) {
  if (!isReady) throw new Error('WhatsApp is not connected yet.')

  const jid = await resolveJid(number)

  const payload = { text: message }
  if (mentionNumber) {
    const mentionJid = mentionNumber.includes('@') ? mentionNumber : `${mentionNumber}@s.whatsapp.net`
    payload.mentions = [mentionJid]
  }

  // Simulate a human typing instead of blasting the message instantly —
  // cold-sends to unfamiliar numbers are far more likely to get silently
  // dropped by WhatsApp's spam heuristics without this.
  if (!jid.includes('@g.us')) {
    await sock.presenceSubscribe(jid).catch(() => {})
    await wait(300)
    await sock.sendPresenceUpdate('composing', jid).catch(() => {})
    await wait(1200 + Math.random() * 1500)
    await sock.sendPresenceUpdate('paused', jid).catch(() => {})
    await wait(200)
  }

  const sent = await sock.sendMessage(jid, payload)
  const msgId = sent?.key?.id
  // Keep a copy so it can be re-sent if the patient's phone can't decrypt it.
  if (msgId && sent?.message && authStore) authStore.saveSentMessage(msgId, sent.message)

  // IMPORTANT: we never send the same message a second time.
  // The old code re-sent the message if no delivery receipt came back within
  // 8 seconds. But a receipt only comes when the patient's phone is online —
  // if it was off or on weak network, the patient later got the SAME message
  // twice (and the second copy, encrypted while the first was still pending,
  // was a common cause of "Waiting for this message"). WhatsApp delivers on
  // its own once the phone comes online, so one send is enough.
  // We still watch for the receipt briefly, only to log whether it arrived.
  if (msgId) {
    const status = await new Promise((resolve) => {
      pendingSends[msgId] = { resolve }
      setTimeout(() => {
        if (pendingSends[msgId]) {
          delete pendingSends[msgId]
          resolve(null)
        }
      }, 3000)
    })
    if (status === null) {
      console.log(`Sent to ${jid}; no delivery receipt yet (phone may be offline) — WhatsApp will deliver when it comes online.`)
    }
  }

  // Small gap before the next queued message goes out.
  await wait(800 + Math.random() * 700)
}

function cleanPhone(phone) {
  let p = (phone || '').replace(/[^\d]/g, '')
  if (p.length === 10) p = '91' + p
  return p
}

// A proper Indian mobile number after cleanPhone(): 91 + 10 digits starting 6-9.
// Anything else (e.g. a 9-digit typo) can never be delivered, so we don't try.
function isValidIndianMobile(p) {
  return /^91[6-9]\d{9}$/.test(p)
}

// Errors that will fail the same way every time (number not on WhatsApp,
// wrong format). These are NOT retried — retrying them every 30 minutes
// filled the log and kept hitting WhatsApp with the same bad numbers.
function isPermanentSendError(err) {
  const m = (err && err.message) || ''
  return m.includes('does not appear to be a valid WhatsApp number') || m.includes('invalid number format')
}

// Groups due consultation rows so each person gets ONE message, even if they
// have several consultation entries (or two patient records with the same
// mobile number). Returns [{ phone, patient, rowIds, rows }].
function groupDueRowsByPhone(rows, ptMap) {
  const groups = new Map()
  for (const row of rows) {
    const patient = ptMap[row.patient_id]
    if (!patient?.phone) continue
    const phone = cleanPhone(patient.phone)
    if (!groups.has(phone)) groups.set(phone, { phone, patient, rowIds: [], rows: [] })
    groups.get(phone).rowIds.push(row.id)
    groups.get(phone).rows.push(row)
  }
  return [...groups.values()]
}

// Sends one consultation-based automatic message per person and records it.
// - Claims all of that person's due rows first, so two overlapping runs
//   can't both send.
// - Permanent failures (not on WhatsApp / bad number) stay marked as done.
// - Temporary failures (connection dropped etc.) are released for a retry;
//   the age window in the query stops those retries after a while.
async function sendConsultationNotice({ group, column, type, msg }) {
  const { phone, patient, rowIds } = group
  const { data: claimed, error: claimErr } = await supabase
    .from('patient_consultations')
    .update({ [column]: new Date().toISOString() })
    .in('id', rowIds)
    .is(column, null)
    .select('id')
  if (claimErr) throw claimErr
  if (!claimed || claimed.length === 0) return false // another run already handled it

  try {
    if (!isValidIndianMobile(phone)) {
      logMessage({ number: phone, name: patient.name, type, status: 'failed', reason: `${phone} - invalid number format (please correct the patient's mobile number)` })
      throw new Error('invalid number format')
    }
    await sendWhatsAppMessage(phone, msg, undefined, { name: patient.name, type })
    return true
  } catch (err) {
    if (!isPermanentSendError(err)) {
      await supabase.from('patient_consultations').update({ [column]: null }).in('id', claimed.map(r => r.id))
    }
    throw err
  }
}

// ─── Automatic follow-up reminder check ──────────────────
// Sends ONE reminder, the day before the follow-up date ("your follow-up is
// tomorrow"). Runs on every scheduler pass (every 15 min, 9 AM - 8 PM IST),
// not once a day, so a follow-up for tomorrow that is entered in the
// afternoon still gets its reminder the same day. Each row is claimed in
// last_reminder_sent_date before sending, so nobody gets it twice.
async function checkFollowUpsAndNotify() {
  console.log('Running follow-up reminder check...')
  if (!isReady) {
    console.log('  Skipped — WhatsApp not connected.')
    logMessage({ type: 'follow_up', status: 'skipped', reason: 'not connected' })
    return { checked: 0, sent: 0, skipped: 'not_connected' }
  }

  // India dates, so "today" never depends on the server's own timezone.
  const todayStr = todayIST()
  const tomorrow = new Date(`${todayStr}T00:00:00Z`)
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
  const tomorrowStr = tomorrow.toISOString().split('T')[0]

  const { data: rows, error: err1 } = await supabase
    .from('patient_consultations')
    .select('id, follow_up_date, patient_id, last_reminder_sent_date')
    .eq('follow_up_date', tomorrowStr)

  if (err1) {
    console.error('  Error fetching consultations:', err1.message)
    return { checked: 0, sent: 0, error: err1.message }
  }

  const due = (rows || []).filter(r => r.last_reminder_sent_date !== todayStr)
  if (due.length === 0) {
    console.log('  No follow-ups due today.')
    return { checked: 0, sent: 0 }
  }

  const patientIds = [...new Set(due.map(r => r.patient_id))]
  const { data: patients, error: err2 } = await supabase
    .from('patients')
    .select('id, name, phone')
    .in('id', patientIds)

  if (err2) {
    console.error('  Error fetching patients:', err2.message)
    return { checked: due.length, sent: 0, error: err2.message }
  }

  const ptMap = {}
  ;(patients || []).forEach(p => { ptMap[p.id] = p })

  let sentCount = 0
  // One message per phone number, even if the person has several due
  // consultation rows (or two patient records share the number).
  const groups = groupDueRowsByPhone(due, ptMap)
  for (const group of groups) {
    const patient = group.patient
    const msg = hindiMessage(patient.name, [
      `यह आपको याद दिलाने के लिए है कि कल, ${hiDate(tomorrowStr)} को ${CLINIC_HI} में ${DOCTOR_HI} के साथ आपकी फॉलो-अप जाँच निर्धारित है।`,
      '',
      'कृपया समय पर क्लिनिक पहुँचें। यदि आप तारीख बदलना चाहते हैं, तो इसी नंबर पर हमें संदेश भेजें।',
    ])

    // SMS along with the WhatsApp message (once per number per follow-up date).
    await sendSms({
      number: group.phone, name: patient.name, type: 'follow_up',
      vars: [patient.name, hiDate(tomorrowStr)],
      dedup: ['phone', group.phone, `sms:follow_up:${tomorrowStr}`, todayStr],
    })

    try {
      const sent = await sendFollowUpReminder({ group, todayStr, msg })
      if (!sent) continue
      sentCount++
      console.log(`  Sent reminder to ${patient.name} (${patient.phone})`)
      await new Promise(r => setTimeout(r, 2000)) // small gap between messages
    } catch (err) {
      console.error(`  Failed to send to ${patient.name}:`, err.message)
    }
  }

  console.log(`Follow-up check done. ${sentCount}/${groups.length} reminders sent.`)
  return { checked: groups.length, sent: sentCount }
}

// Same safety rules as sendConsultationNotice(), for the daily follow-up
// reminder (which is marked per day in last_reminder_sent_date):
// - marks all of this person's due rows as "reminded today" BEFORE sending,
//   and only rows not already marked, so two overlapping runs (e.g. during a
//   Render redeploy) can't both send;
// - a wrong-format number is not sent to (logged as failed);
// - permanent failures stay marked for today; temporary failures put the
//   old values back so a later run today retries.
async function sendFollowUpReminder({ group, todayStr, msg }) {
  const { phone, patient, rowIds, rows } = group
  const { data: claimed, error: claimErr } = await supabase
    .from('patient_consultations')
    .update({ last_reminder_sent_date: todayStr })
    .in('id', rowIds)
    .or(`last_reminder_sent_date.is.null,last_reminder_sent_date.neq.${todayStr}`)
    .select('id')
  if (claimErr) throw claimErr
  if (!claimed || claimed.length === 0) return false // another run already reminded today

  try {
    if (!isValidIndianMobile(phone)) {
      logMessage({ number: phone, name: patient.name, type: 'follow_up', status: 'failed', reason: `${phone} - invalid number format (please correct the patient's mobile number)` })
      throw new Error('invalid number format')
    }
    await sendWhatsAppMessage(phone, msg, undefined, { name: patient.name, type: 'follow_up' })
    return true
  } catch (err) {
    if (!isPermanentSendError(err)) {
      // Put back each row's previous last_reminder_sent_date.
      const claimedIds = new Set(claimed.map(r => r.id))
      const byPrev = new Map()
      for (const r of rows) {
        if (!claimedIds.has(r.id)) continue
        const prev = r.last_reminder_sent_date || null
        if (!byPrev.has(prev)) byPrev.set(prev, [])
        byPrev.get(prev).push(r.id)
      }
      for (const [prev, ids] of byPrev) {
        await supabase.from('patient_consultations').update({ last_reminder_sent_date: prev }).in('id', ids)
      }
    }
    throw err
  }
}

// ─── Automatic post-visit feedback request (5 hours after entry) ────────
// Finds consultation entries created 5+ hours ago that haven't had a
// feedback request sent yet. Runs every 30 min (not once daily) since
// "5 hours after" isn't tied to a fixed clock time like the other checks.
async function checkFeedbackRequestsAndNotify() {
  console.log('Running post-visit feedback check...')
  if (!isWithinSendingHours()) {
    console.log('  Skipped — outside sending hours (9 AM - 8 PM IST). Will retry on the next in-window check.')
    return { checked: 0, sent: 0, skipped: 'outside_sending_hours' }
  }
  if (!isReady) {
    console.log('  Skipped — WhatsApp not connected.')
    logMessage({ type: 'feedback_request', status: 'skipped', reason: 'not connected' })
    return { checked: 0, sent: 0, skipped: 'not_connected' }
  }

  const cutoff = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString()
  // Only visits from the last 2 days. Older entries (old data, imported
  // records) must not get a "how was your visit?" message weeks later.
  const oldest = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString()

  const { data: rows, error: err1 } = await supabase
    .from('patient_consultations')
    .select('id, patient_id, created_at')
    .lte('created_at', cutoff)
    .gte('created_at', oldest)
    .is('feedback_sent_at', null)

  if (err1) {
    console.error('  Error fetching consultations:', err1.message)
    return { checked: 0, sent: 0, error: err1.message }
  }
  if (!rows || rows.length === 0) {
    console.log('  No feedback requests due.')
    return { checked: 0, sent: 0 }
  }

  const patientIds = [...new Set(rows.map(r => r.patient_id))]
  const { data: patients, error: err2 } = await supabase
    .from('patients')
    .select('id, name, phone')
    .in('id', patientIds)
  if (err2) {
    console.error('  Error fetching patients:', err2.message)
    return { checked: rows.length, sent: 0, error: err2.message }
  }
  const ptMap = {}
  ;(patients || []).forEach(p => { ptMap[p.id] = p })

  let sentCount = 0
  const groups = groupDueRowsByPhone(rows, ptMap)
  for (const group of groups) {
    const patient = group.patient

    const msg = hindiMessage(patient.name, [
      `${CLINIC_HI} में पधारने के लिए आपका धन्यवाद।`,
      '',
      `${DOCTOR_HI} के साथ आपका अनुभव कैसा रहा? आपकी राय हमारे लिए बहुत महत्वपूर्ण है — कृपया इसी संदेश का उत्तर देकर हमें बताएँ।`,
      '',
      // Sent to every patient (Google forbids asking only happy ones).
      `यदि आप चाहें, तो Google पर अपना अनुभव साझा करें, इससे अन्य परिवारों को अच्छा दंत उपचार ढूँढने में सहायता मिलती है: ${GOOGLE_REVIEW_LINK}`,
    ])

    try {
      const sent = await sendConsultationNotice({ group, column: 'feedback_sent_at', type: 'feedback_request', msg })
      if (!sent) continue
      sentCount++
      console.log(`  Sent feedback request to ${patient.name} (${patient.phone})`)
      await new Promise(r => setTimeout(r, 2000))
    } catch (err) {
      console.error(`  Failed to send to ${patient.name}:`, err.message)
    }
  }

  console.log(`Feedback check done. ${sentCount}/${groups.length} requests sent.`)
  return { checked: groups.length, sent: sentCount }
}

// ─── Automatic resolution follow-up (7 days after entry) ────────────────
// Finds consultation entries created 7+ days ago that haven't had a
// resolution follow-up sent yet.
async function checkResolutionFollowupsAndNotify() {
  console.log('Running resolution follow-up check...')
  if (!isWithinSendingHours()) {
    console.log('  Skipped — outside sending hours (9 AM - 8 PM IST). Will retry on the next in-window check.')
    return { checked: 0, sent: 0, skipped: 'outside_sending_hours' }
  }
  if (!isReady) {
    console.log('  Skipped — WhatsApp not connected.')
    logMessage({ type: 'resolution_followup', status: 'skipped', reason: 'not connected' })
    return { checked: 0, sent: 0, skipped: 'not_connected' }
  }

  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
  // Only visits that are 7-10 days old, so old records never get this message.
  const oldest = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString()

  const { data: rows, error: err1 } = await supabase
    .from('patient_consultations')
    .select('id, patient_id, created_at')
    .lte('created_at', cutoff)
    .gte('created_at', oldest)
    .is('resolution_followup_sent_at', null)

  if (err1) {
    console.error('  Error fetching consultations:', err1.message)
    return { checked: 0, sent: 0, error: err1.message }
  }
  if (!rows || rows.length === 0) {
    console.log('  No resolution follow-ups due.')
    return { checked: 0, sent: 0 }
  }

  const patientIds = [...new Set(rows.map(r => r.patient_id))]
  const { data: patients, error: err2 } = await supabase
    .from('patients')
    .select('id, name, phone')
    .in('id', patientIds)
  if (err2) {
    console.error('  Error fetching patients:', err2.message)
    return { checked: rows.length, sent: 0, error: err2.message }
  }
  const ptMap = {}
  ;(patients || []).forEach(p => { ptMap[p.id] = p })

  let sentCount = 0
  const groups = groupDueRowsByPhone(rows, ptMap)
  for (const group of groups) {
    const patient = group.patient

    const msg = hindiMessage(patient.name, [
      `${CLINIC_HI} में आपकी पिछली विज़िट को एक सप्ताह हो गया है। आशा है कि अब आप बेहतर महसूस कर रहे हैं।`,
      '',
      'क्या आपकी समस्या ठीक हो गई है? यदि अब भी कोई परेशानी है, तो कृपया इसी नंबर पर हमें बताएँ — हम आपकी सहायता के लिए सदैव उपलब्ध हैं।',
    ])

    try {
      const sent = await sendConsultationNotice({ group, column: 'resolution_followup_sent_at', type: 'resolution_followup', msg })
      if (!sent) continue
      sentCount++
      console.log(`  Sent resolution follow-up to ${patient.name} (${patient.phone})`)
      await new Promise(r => setTimeout(r, 2000))
    } catch (err) {
      console.error(`  Failed to send to ${patient.name}:`, err.message)
    }
  }

  console.log(`Resolution follow-up check done. ${sentCount}/${groups.length} sent.`)
  return { checked: groups.length, sent: sentCount }
}

// ─── Automatic appointment reminders (1 day before) ──────
// Finds confirmed appointments whose preferred_date is tomorrow, and sends
// a reminder. Runs once daily — since each appointment date only matches
// "tomorrow" on exactly one day, no separate dedup tracking is needed.
async function checkAppointmentRemindersAndNotify() {
  console.log('Running appointment reminder check...')
  if (!isReady) {
    console.log('  Skipped — WhatsApp not connected.')
    logMessage({ type: 'appointment_reminder', status: 'skipped', reason: 'not connected' })
    return { checked: 0, sent: 0, skipped: 'not_connected' }
  }

  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  const tomorrowStr = tomorrow.toISOString().split('T')[0]

  const { data: appts, error } = await supabase
    .from('appointments')
    .select('id, name, phone, service, preferred_date, preferred_time, status')
    .eq('status', 'confirmed')
    .eq('preferred_date', tomorrowStr)

  if (error) {
    console.error('  Error fetching appointments:', error.message)
    return { checked: 0, sent: 0, error: error.message }
  }

  if (!appts || appts.length === 0) {
    console.log('  No appointments tomorrow.')
    return { checked: 0, sent: 0 }
  }

  const todayStr = new Date().toISOString().split('T')[0]
  let sentCount = 0
  for (const appt of appts) {
    if (!appt.phone) continue
    const canSend = await claimNotificationSlot('appointment', appt.id, 'appointment_reminder', todayStr)
    if (!canSend) {
      logMessage({ number: cleanPhone(appt.phone), name: appt.name, type: 'appointment_reminder', status: 'skipped', reason: 'already sent today' })
      continue // already reminded this appointment today (e.g. by the backup scheduler)
    }
    const details = []
    if (appt.service) details.push(`🦷 सेवा: ${appt.service}`)
    details.push(`📅 तारीख: कल, ${hiDate(appt.preferred_date)}`)
    if (appt.preferred_time) details.push(`⏰ समय: ${hiTime(appt.preferred_time)}`)
    details.push(`👨‍⚕️ डॉक्टर: ${DOCTOR_HI}`)
    const msg = hindiMessage(appt.name, [
      `यह आपको याद दिलाने के लिए है कि कल ${CLINIC_HI} में आपकी अपॉइंटमेंट है।`,
      '',
      ...details,
      '',
      'कृपया निर्धारित समय से 10 मिनट पहले पहुँचें। यदि आप किसी कारणवश नहीं आ पाएँगे, तो कृपया इसी नंबर पर हमें सूचित करें।',
    ])

    // SMS along with the WhatsApp message (own record, so a WhatsApp retry
    // later today doesn't send the SMS again).
    await sendSms({
      number: appt.phone, name: appt.name, type: 'appointment_reminder',
      vars: [appt.name, smsTime(appt.preferred_time)],
      dedup: ['appointment', appt.id, 'sms:appointment_reminder', todayStr],
    })

    try {
      await sendWhatsAppMessage(cleanPhone(appt.phone), msg, undefined, { name: appt.name, type: 'appointment_reminder' })
      sentCount++
      console.log(`  Sent reminder to ${appt.name} (${appt.phone})`)
      await new Promise(r => setTimeout(r, 2000))
    } catch (err) {
      console.error(`  Failed to send to ${appt.name}:`, err.message)
      await releaseNotificationSlot('appointment', appt.id, 'appointment_reminder', todayStr) // let a later attempt retry today
    }
  }

  console.log(`Appointment reminder check done. ${sentCount}/${appts.length} reminders sent.`)
  return { checked: appts.length, sent: sentCount }
}

// ─── Automatic birthday wishes ────────────────────────────
async function checkBirthdaysAndNotify() {
  console.log('Running birthday check...')
  if (!isReady) {
    console.log('  Skipped — WhatsApp not connected.')
    logMessage({ type: 'birthday', status: 'skipped', reason: 'not connected' })
    return { checked: 0, sent: 0, skipped: 'not_connected' }
  }

  const today = new Date()
  const mm = String(today.getMonth() + 1).padStart(2, '0')
  const dd = String(today.getDate()).padStart(2, '0')

  const { data: patients, error } = await supabase
    .from('patients')
    .select('id, name, phone, date_of_birth')
    .not('date_of_birth', 'is', null)

  if (error) {
    console.error('  Error fetching patients:', error.message)
    return { checked: 0, sent: 0, error: error.message }
  }

  // Match month+day only — the year in date_of_birth is irrelevant here.
  const birthdays = (patients || []).filter(p => {
    const d = new Date(p.date_of_birth)
    return String(d.getMonth() + 1).padStart(2, '0') === mm && String(d.getDate()).padStart(2, '0') === dd
  })

  if (birthdays.length === 0) {
    console.log('  No birthdays today.')
    return { checked: 0, sent: 0 }
  }

  const todayStr = new Date().toISOString().split('T')[0]
  let sentCount = 0
  for (const patient of birthdays) {
    if (!patient.phone) continue
    const canSend = await claimNotificationSlot('patient', patient.id, 'birthday', todayStr)
    if (!canSend) {
      logMessage({ number: cleanPhone(patient.phone), name: patient.name, type: 'birthday', status: 'skipped', reason: 'already sent today' })
      continue // already wished today (e.g. by the backup scheduler)
    }
    const msg = hindiMessage(patient.name, [
      `${CLINIC_HI} परिवार की ओर से आपको जन्मदिन की हार्दिक शुभकामनाएँ! 🎂`,
      '',
      'ईश्वर करे आने वाला वर्ष आपके लिए उत्तम स्वास्थ्य, सुख-समृद्धि और मुस्कान से भरा हो। 🦷',
    ])
    try {
      await sendWhatsAppMessage(cleanPhone(patient.phone), msg, undefined, { name: patient.name, type: 'birthday' })
      sentCount++
      console.log(`  Sent birthday wish to ${patient.name} (${patient.phone})`)
      await new Promise(r => setTimeout(r, 2000))
    } catch (err) {
      console.error(`  Failed to send to ${patient.name}:`, err.message)
      await releaseNotificationSlot('patient', patient.id, 'birthday', todayStr)
    }
  }

  console.log(`Birthday check done. ${sentCount}/${birthdays.length} wishes sent.`)
  return { checked: birthdays.length, sent: sentCount }
}

// ─── Automatic festival wishes ─────────────────────────────
// Festival dates and messages now live in the `festivals` table (see
// sql/festivals.sql) instead of being hardcoded here — this lets festival
// dates be added/corrected every year directly from Supabase, no code
// change or redeploy needed. Most Indian festivals (Diwali, Holi, Eid,
// Raksha Bandhan, Chhath, etc.) follow the lunar/lunisolar calendar, so
// their Gregorian date changes every year — rows with a `year` only match
// that exact year; add next year's row when it's due. Rows with `year`
// left NULL (New Year, Republic Day, Independence Day, Makar Sankranti,
// Christmas) repeat safely every year.

async function checkFestivalsAndNotify() {
  if (!BULK_BROADCASTS_ENABLED) return { checked: 0, sent: 0, skipped: 'bulk_broadcasts_disabled' }
  console.log('Running festival check...')
  if (!isReady) {
    console.log('  Skipped — WhatsApp not connected.')
    logMessage({ type: 'festival', status: 'skipped', reason: 'not connected' })
    return { checked: 0, sent: 0, skipped: 'not_connected' }
  }

  const today = new Date()
  const y = today.getFullYear(), m = today.getMonth() + 1, d = today.getDate()

  const { data: todaysFestivals, error: fErr } = await supabase
    .from('festivals')
    .select('id, name, message_template, year')
    .eq('month', m)
    .eq('day', d)
    .eq('active', true)

  if (fErr) {
    console.error('  Error fetching festivals:', fErr.message)
    return { checked: 0, sent: 0, error: fErr.message }
  }

  // A row with year = null repeats every year; a row with a specific year
  // only matches that exact year.
  const festival = (todaysFestivals || []).find(f => f.year === null || f.year === y)

  if (!festival) {
    console.log('  No festival today.')
    return { checked: 0, sent: 0 }
  }
  console.log(`  Today is ${festival.name} — sending wishes.`)

  // Only active patients, to keep the list smaller and more relevant.
  const { data: patients, error } = await supabase
    .from('patients')
    .select('id, name, phone')
    .eq('status', 'active')
    .not('phone', 'is', null)

  if (error) {
    console.error('  Error fetching patients:', error.message)
    return { checked: 0, sent: 0, error: error.message }
  }

  const todayStr = new Date().toISOString().split('T')[0]
  const festivalSlug = festival.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  let sentCount = 0
  for (const patient of patients || []) {
    if (!patient.phone) continue
    const canSend = await claimNotificationSlot('patient', patient.id, `festival:${festivalSlug}`, todayStr)
    if (!canSend) {
      logMessage({ number: cleanPhone(patient.phone), name: patient.name, type: `festival:${festivalSlug}`, status: 'skipped', reason: 'already sent today' })
      continue // already wished today (e.g. by the backup scheduler)
    }
    // A Hindi message_template in Supabase is used as written; otherwise a
    // standard Hindi wish with the festival's name.
    const msg = isHindiText(festival.message_template)
      ? hindiMessage(patient.name, [festival.message_template.replace(/{name}/g, patient.name)])
      : hindiMessage(patient.name, [
          `${CLINIC_HI} परिवार की ओर से आपको और आपके परिवार को ${festival.name} की हार्दिक शुभकामनाएँ! 🙏`,
          '',
          'यह पर्व आपके जीवन में सुख, समृद्धि और अच्छा स्वास्थ्य लेकर आए।',
        ])
    try {
      await sendWhatsAppMessage(cleanPhone(patient.phone), msg, undefined, { name: patient.name, type: `festival:${festivalSlug}` })
      sentCount++
      // Extra-slow pace for this one, on purpose — sending the same message
      // to potentially hundreds of numbers in one day looks a lot more like
      // spam to WhatsApp than the usual one-off sends elsewhere in this file,
      // so this trades speed for staying well clear of that pattern.
      await new Promise(r => setTimeout(r, 5000 + Math.random() * 4000))
    } catch (err) {
      console.error(`  Failed to send to ${patient.name}:`, err.message)
      await releaseNotificationSlot('patient', patient.id, `festival:${festivalSlug}`, todayStr)
    }
  }

  console.log(`Festival check done (${festival.name}). ${sentCount}/${(patients || []).length} wishes sent.`)
  return { checked: (patients || []).length, sent: sentCount, festival: festival.name }
}

// ─── Twice-monthly promotional message (1st and 15th) ──────
// Message text lives in the `monthly_promo` table (see sql/monthly_promo.sql)
// so the offer/tip can be updated from Supabase without a code change.
async function checkMonthlyPromoAndNotify() {
  if (!BULK_BROADCASTS_ENABLED) return { checked: 0, sent: 0, skipped: 'bulk_broadcasts_disabled' }
  console.log('Running monthly promo check...')
  if (!isReady) {
    console.log('  Skipped — WhatsApp not connected.')
    logMessage({ type: 'monthly_promo', status: 'skipped', reason: 'not connected' })
    return { checked: 0, sent: 0, skipped: 'not_connected' }
  }

  const { data: promo, error: pErr } = await supabase
    .from('monthly_promo')
    .select('message_template, active')
    .eq('id', 1)
    .maybeSingle()

  if (pErr) {
    console.error('  Error fetching monthly promo:', pErr.message)
    return { checked: 0, sent: 0, error: pErr.message }
  }
  if (!promo || !promo.active) {
    console.log('  Monthly promo is inactive or not set up — skipping.')
    return { checked: 0, sent: 0, skipped: 'inactive' }
  }
  // Patients only get Hindi messages: an English promo text is not sent.
  if (!isHindiText(promo.message_template)) {
    console.log('  Monthly promo text is not in Hindi — skipping. Update monthly_promo.message_template in Supabase.')
    logMessage({ type: 'monthly_promo', status: 'skipped', reason: 'promo text is not in Hindi — update monthly_promo in Supabase' })
    return { checked: 0, sent: 0, skipped: 'promo_not_hindi' }
  }

  // Only active patients, to keep the list smaller and more relevant.
  const { data: patients, error } = await supabase
    .from('patients')
    .select('id, name, phone')
    .eq('status', 'active')
    .not('phone', 'is', null)

  if (error) {
    console.error('  Error fetching patients:', error.message)
    return { checked: 0, sent: 0, error: error.message }
  }

  const todayStr = new Date().toISOString().split('T')[0]
  let sentCount = 0
  for (const patient of patients || []) {
    if (!patient.phone) continue
    const canSend = await claimNotificationSlot('patient', patient.id, 'monthly_promo', todayStr)
    if (!canSend) {
      logMessage({ number: cleanPhone(patient.phone), name: patient.name, type: 'monthly_promo', status: 'skipped', reason: 'already sent today' })
      continue // already sent today (e.g. by the backup scheduler)
    }
    const msg = hindiMessage(patient.name, [promo.message_template.replace(/{name}/g, patient.name)])
    try {
      await sendWhatsAppMessage(cleanPhone(patient.phone), msg, undefined, { name: patient.name, type: 'monthly_promo' })
      sentCount++
      // Same extra-slow pace as festival wishes, on purpose — a promotional
      // broadcast to potentially hundreds of numbers is exactly the pattern
      // WhatsApp's spam detection watches for, so this trades speed for
      // staying well clear of it.
      await new Promise(r => setTimeout(r, 5000 + Math.random() * 4000))
    } catch (err) {
      console.error(`  Failed to send to ${patient.name}:`, err.message)
      await releaseNotificationSlot('patient', patient.id, 'monthly_promo', todayStr)
    }
  }

  console.log(`Monthly promo check done. ${sentCount}/${(patients || []).length} sent.`)
  return { checked: (patients || []).length, sent: sentCount }
}

// ─── Scheduler ─────────────────────────────────────────
// OLD problem: each daily job ran exactly once, at 9:00 AM. If at that
// moment the server was asleep (Render free tier), restarting, or WhatsApp
// was reconnecting, that day's reminders/birthday wishes were simply lost.
//
// NOW: one "run whatever is due" pass every 15 minutes between 9 AM and
// 8 PM India time, plus right after WhatsApp connects, plus whenever an
// outside scheduler calls POST /run-due. Each daily job records "done for
// today" once it completes, so running the pass many times a day never
// sends anything twice — it just catches up whatever was missed.

const IST = 'Asia/Kolkata'
function todayIST() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: IST }).format(new Date()) // YYYY-MM-DD
}

const DAILY_JOBS = [
  { name: 'appointment_reminders', run: () => checkAppointmentRemindersAndNotify() },
  { name: 'birthdays', run: () => checkBirthdaysAndNotify() },
  { name: 'festivals', run: () => checkFestivalsAndNotify() },
  { name: 'monthly_promo', run: () => checkMonthlyPromoAndNotify(), onDays: [1, 15] },
]

async function jobDoneToday(name) {
  const { data, error } = await supabase.from('whatsapp_notification_log').select('entity_id')
    .eq('entity_type', 'job').eq('entity_id', name).eq('notification_type', 'daily_job').eq('sent_date', todayIST())
    .limit(1)
  if (error) { console.error(`  Could not check job status for ${name}:`, error.message); return false }
  return (data || []).length > 0
}

let dueRunInProgress = false
async function runDueJobs(trigger = 'timer') {
  if (dueRunInProgress) return { skipped: 'already_running' }
  if (!isWithinSendingHours()) return { skipped: 'outside_sending_hours' }
  if (!isReady) return { skipped: 'not_connected' }
  dueRunInProgress = true
  const summary = {}
  try {
    console.log(`Running due jobs (${trigger})...`)
    const dayOfMonth = parseInt(todayIST().slice(8), 10)
    for (const job of DAILY_JOBS) {
      if (job.onDays && !job.onDays.includes(dayOfMonth)) continue
      if (await jobDoneToday(job.name)) { summary[job.name] = 'done earlier today'; continue }
      if (!isReady) break
      const result = await job.run().catch(err => ({ error: err.message }))
      summary[job.name] = result
      // Mark done only if it really ran with WhatsApp connected the whole time.
      if (result && !result.skipped && !result.error && isReady) {
        await claimNotificationSlot('job', job.name, 'daily_job', todayIST())
      }
    }
    // These work per visit / per row (each row is claimed before sending), not
    // once a day, so they can safely run on every pass.
    summary.follow_up_reminders = await checkFollowUpsAndNotify().catch(err => ({ error: err.message }))
    summary.feedback_requests = await checkFeedbackRequestsAndNotify().catch(err => ({ error: err.message }))
    summary.resolution_followups = await checkResolutionFollowupsAndNotify().catch(err => ({ error: err.message }))
    console.log('Due jobs finished.')
    return summary
  } finally {
    dueRunInProgress = false
  }
}

cron.schedule('*/15 * * * *', () => {
  runDueJobs('timer').catch(err => console.error('Due jobs failed:', err.message))
}, { timezone: IST })

// ─── Small HTTP server your app / admin panel can call ────
const app = express()
app.use(cors()) // allows the admin panel (different origin) to call this
app.use(express.json())

// Anyone who finds this server's URL could otherwise call /qr, /logout,
// /db-contacts, etc. directly (this repo is public on GitHub, so the list
// of endpoints is not a secret). This checks that the caller is sending a
// currently-valid Supabase login session — the same one the admin panel
// already has after logging in — before allowing those sensitive actions.
//
// A valid login alone is NOT enough: anyone can create a Supabase account if
// sign-ups are open, and that must not unlock the clinic's WhatsApp. Only the
// email addresses listed in ADMIN_EMAILS (Render -> Environment, comma
// separated, e.g. "doctor@gmail.com,reception@gmail.com") count as admins.
// If ADMIN_EMAILS is not set, nobody is treated as admin (safe default) and
// the error says what to set.
const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || '')
  .split(',').map(e => e.trim().toLowerCase()).filter(Boolean)
if (ADMIN_EMAILS.length === 0) {
  console.warn('WARNING: ADMIN_EMAILS is not set. Admin panel actions (QR, logout, sending messages) will be refused until it is set in Render -> Environment.')
}

function bearerToken(req) {
  const authHeader = req.headers.authorization || ''
  return authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
}

// Returns { ok: true, user } for an allowed admin, otherwise { ok: false, status, error }.
async function verifyAdmin(token) {
  if (!token) return { ok: false, status: 401, error: 'Missing admin session token.' }
  if (ADMIN_EMAILS.length === 0) {
    return { ok: false, status: 503, error: 'ADMIN_EMAILS is not set on the WhatsApp server (Render -> Environment).' }
  }
  try {
    const { data, error } = await supabase.auth.getUser(token)
    if (error || !data?.user) {
      console.warn('Admin login check failed:', error?.status || '', error?.message || 'no user for this token')
      return { ok: false, status: 401, error: 'Invalid or expired admin session — please refresh the admin panel and log in again.' }
    }
    const email = (data.user.email || '').toLowerCase()
    if (!ADMIN_EMAILS.includes(email)) {
      return { ok: false, status: 403, error: 'This login is not allowed to use the WhatsApp service.' }
    }
    return { ok: true, user: data.user }
  } catch (err) {
    console.warn('Admin login check crashed:', err?.message || err)
    return { ok: false, status: 401, error: 'Could not verify admin session.' }
  }
}

async function requireAdminAuth(req, res, next) {
  const result = await verifyAdmin(bearerToken(req))
  if (!result.ok) return res.status(result.status).json({ ok: false, error: result.error })
  next()
}

// The four automatic /check-* endpoints below normally only run via the
// in-process 9 AM cron. But Render's free tier spins this whole service
// down after 15 min of no traffic — if that happens to be the case right
// at 9 AM, the cron simply never fires that day (nothing queues it up for
// later). So these endpoints also accept a shared secret (CRON_SECRET env
// var) via an `X-Cron-Secret` header, so a free external scheduler (e.g.
// cron-job.org) can call them directly as a backup — that HTTP request
// also wakes the service up if it was asleep. See README.md for setup.
// Falls back to the normal admin-session check if the header isn't sent or
// doesn't match, so the admin panel's existing manual "test" buttons still
// work exactly as before.
async function requireAdminOrCron(req, res, next) {
  const cronSecret = req.headers['x-cron-secret']
  if (CRON_SECRET && cronSecret === CRON_SECRET) return next()
  return requireAdminAuth(req, res, next)
}

// /notify has to stay reachable without login (the public booking form uses
// it), so it gets a generous rate limit instead — enough headroom for real
// bookings and admin actions, but not for someone scripting a spam flood.
// The limit is counted per visitor. This service sits behind Render's proxy
// (and Cloudflare), so the raw connection IP is the proxy's, shared by every
// visitor — without the lines below, all visitors together shared one limit.
// Cloudflare puts the visitor's real IP in CF-Connecting-IP; otherwise we use
// the address Render's proxy reports (trust proxy = 1 hop).
app.set('trust proxy', 1)
const notifyLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 12,
  keyGenerator: (req) => req.headers['cf-connecting-ip'] || req.ip,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Too many requests — please wait a minute and try again.' },
})

// Notifications for the admin panel (push.js) and nightly backups (backup.js).
// Both keep private things in the database, so only with the service_role key.
if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
  const hourIST = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: IST, hour: '2-digit', hourCycle: 'h23' }).format(new Date()))
  const adminRoutes = {
    requireAdminAuth,
    limiter: rateLimit({
      windowMs: 60 * 1000, max: 30, keyGenerator: (req) => req.headers['cf-connecting-ip'] || req.ip,
      standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'Too many requests. Please wait a minute.' },
    }),
  }
  const outsider = createClient(SUPABASE_URL, PUBLIC_KEY, { auth: { persistSession: false } })
  const push = createPush({ supabase, outsider, claimNotificationSlot, website: 'www.ushadental.com', todayIST, hourIST })
  push.routes(app, adminRoutes)
  push.start()
  const backup = createBackup({ supabase, claimNotificationSlot, releaseNotificationSlot, todayIST, hourIST })
  backup.routes(app, adminRoutes)
  cron.schedule('5,20,35,50 * * * *', () => {
    push.nightly().catch((err) => console.error('Day summary failed:', err.message))
    backup.nightly().catch((err) => console.error('Backup failed:', err.message))
  }, { timezone: IST })
} else {
  app.use(['/push', '/backup'], (req, res) => res.status(503).json({ ok: false, error: 'SUPABASE_SERVICE_ROLE_KEY is not set on the WhatsApp server (Render -> Environment).' }))
}

const recentNotifies = new Map() // "number|message" -> time sent
const DUPLICATE_WINDOW_MS = 10 * 60 * 1000
function isRecentDuplicate(number, message) {
  const now = Date.now()
  for (const [k, t] of recentNotifies) if (now - t > DUPLICATE_WINDOW_MS) recentNotifies.delete(k)
  const key = `${number.replace(/\D/g, '')}|${message.trim()}`
  if (recentNotifies.has(key)) return true
  recentNotifies.set(key, now)
  return false
}
function forgetNotify(number, message) {
  recentNotifies.delete(`${number.replace(/\D/g, '')}|${message.trim()}`)
}

app.get('/status', (req, res) => {
  res.json({ connected: isReady })
})

// Which WhatsApp number this service is linked to (shown in the admin
// panel). Admin-only, like /qr. sock.user.id looks like
// "918987367274:12@s.whatsapp.net" -> number "918987367274".
app.get('/account', requireAdminAuth, (req, res) => {
  const id = (isReady && sock?.user?.id) || null
  const number = id ? id.split('@')[0].split(':')[0] : null
  res.json({ ok: true, connected: isReady, number, name: (isReady && sock?.user?.name) || null })
})

let lastQrKickAt = 0
app.get('/qr', requireAdminAuth, (req, res) => {
  // The admin is waiting for a QR. If we are only waiting out a reconnect
  // delay, or a start has hung, don't make them wait: start again now
  // (at most once every 20 seconds).
  const now = Date.now()
  if (!isReady && !currentQrDataUrl && !isShuttingDown && now - lastQrKickAt > 20000) {
    const waiting = waState === 'reconnecting' || (waState === 'starting' && now - waStateAt > 30000)
    if (waiting) {
      lastQrKickAt = now
      restartWhatsApp('admin asked for a QR')
    }
  }
  res.json({ qr: currentQrDataUrl, connected: isReady, state: waState, error: waLastError })
})

app.post('/logout', requireAdminAuth, async (req, res) => {
  try {
    // Retire the old socket first: its close event and any pending reconnect
    // are now ignored, so nothing writes the old session back or races us.
    socketGen++
    const old = sock
    sock = null
    isReady = false
    currentQrDataUrl = null
    setWaState('starting')
    if (old) {
      await waitAtMost(old.logout().catch(() => {}), 10000) // ignore if already disconnected
      try { old.end(undefined) } catch (_) {}
    }
    let clearError = null
    if (clearAuthState) await clearAuthState().catch((err) => { clearError = err })
    // Start a fresh socket right away so a new QR appears in the admin panel.
    restartWhatsApp('logout')
    if (clearError) return res.status(500).json({ ok: false, error: clearError.message })
    res.json({ ok: true })
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message })
  }
})

// Public (not logged in) callers may ONLY trigger the "we got your booking
// request" message, and only right after a real booking: there must be an
// appointment request from that number in the last 30 minutes. The text is
// built here from that appointment row, never taken from the caller, so a
// stranger can't use the clinic's number to send their own messages. Each
// appointment gets this message at most once.
const BOOKING_WINDOW_MS = 30 * 60 * 1000

function bookingConfirmationText(appt) {
  const details = []
  if (appt.service) details.push(`🦷 सेवा: ${appt.service}`)
  if (appt.preferred_date) details.push(`📅 पसंदीदा तारीख: ${hiDate(appt.preferred_date)}`)
  if (appt.preferred_time) details.push(`⏰ पसंदीदा समय: ${hiTime(appt.preferred_time)}`)
  return hindiMessage(appt.name, [
    `${CLINIC_HI} से संपर्क करने के लिए धन्यवाद। आपका अपॉइंटमेंट अनुरोध हमें प्राप्त हो गया है।`,
    ...(details.length ? ['', ...details] : []),
    '',
    'हमारी टीम शीघ्र ही इसकी पुष्टि करके इसी नंबर पर आपको सूचित करेगी।',
  ])
}

async function handlePublicBookingConfirmation(req, res) {
  const { number, type } = req.body || {}
  if (type !== 'booking_confirmation') {
    return res.status(401).json({ ok: false, error: 'Admin login required to send this message.' })
  }
  const phone = cleanPhone(String(number || ''))
  if (!isValidIndianMobile(phone)) {
    return res.status(400).json({ ok: false, error: 'Please enter a valid 10-digit mobile number.' })
  }

  const since = new Date(Date.now() - BOOKING_WINDOW_MS).toISOString()
  const { data: recent, error } = await supabase
    .from('appointments')
    .select('id, name, phone, service, preferred_date, preferred_time, created_at')
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(200)
  if (error) {
    console.error('  Booking confirmation lookup failed:', error.message)
    return res.status(500).json({ ok: false, error: 'Could not check the booking.' })
  }
  const appt = (recent || []).find(a => cleanPhone(a.phone) === phone)
  if (!appt) {
    logMessage({ number: phone, type: 'booking_confirmation', status: 'skipped', reason: 'no booking from this number in the last 30 minutes — not sent' })
    return res.status(403).json({ ok: false, error: 'No recent booking found for this number.' })
  }

  const todayStr = todayIST()
  const canSend = await claimNotificationSlot('appointment', appt.id, 'booking_confirmation', todayStr)
  if (!canSend) {
    logMessage({ number: phone, name: appt.name, type: 'booking_confirmation', status: 'skipped', reason: 'already sent for this booking' })
    return res.json({ ok: true, duplicate: true })
  }
  try {
    await sendWhatsAppMessage(phone, bookingConfirmationText(appt), undefined, { name: appt.name, type: 'booking_confirmation' })
    res.json({ ok: true })
  } catch (err) {
    await releaseNotificationSlot('appointment', appt.id, 'booking_confirmation', todayStr)
    res.status(500).json({ ok: false, error: err.message })
  }
}

app.post('/notify', notifyLimiter, async (req, res) => {
  // No login token -> only the public booking confirmation is allowed.
  const token = bearerToken(req)
  if (!token) return handlePublicBookingConfirmation(req, res)

  // A token was sent, so it must belong to an allowed admin.
  const admin = await verifyAdmin(token)
  if (!admin.ok) return res.status(admin.status).json({ ok: false, error: admin.error })

  const { number, message, mentionNumber, type, name, appointment_id: appointmentId } = req.body || {}
  if (!number || !message) {
    return res.status(400).json({ ok: false, error: 'number and message are required' })
  }
  // Same text to the same number within 10 minutes = an accidental repeat
  // (double click, form sent twice, browser retry). Answer OK, send nothing.
  if (isRecentDuplicate(String(number), String(message))) {
    logMessage({ number, name, type, status: 'skipped', reason: 'duplicate within 10 minutes — not sent again' })
    return res.json({ ok: true, duplicate: true })
  }
  // An appointment's confirmation goes out ONCE, however many times or from
  // whichever page (dashboard, Appointments, Calendar) it is confirmed. The
  // key includes a fingerprint of the text, so if the date/time is changed
  // and the appointment confirmed again, the new confirmation does go out.
  let slot = null
  if (type === 'appointment_confirmation' && appointmentId) {
    const fingerprint = crypto.createHash('sha1').update(String(message)).digest('hex').slice(0, 12)
    slot = ['appointment', String(appointmentId), `appointment_confirmation:${fingerprint}`, '2000-01-01']
    if (!(await claimNotificationSlot(...slot))) {
      logMessage({ number, name, type, status: 'skipped', reason: 'confirmation already sent for this appointment' })
      return res.json({ ok: true, duplicate: true })
    }
    // SMS along with the WhatsApp confirmation, in the background (doesn't
    // slow down the admin panel, and goes out even if WhatsApp fails).
    sendAppointmentConfirmationSms(appointmentId).catch(err => console.error('  Confirmation SMS failed:', err.message))
  }
  try {
    await sendWhatsAppMessage(number, message, mentionNumber, { name, type: type || 'notify' })
    res.json({ ok: true })
  } catch (err) {
    forgetNotify(String(number), String(message)) // failed, so allow a retry right away
    if (slot) await releaseNotificationSlot(...slot)
    res.status(500).json({ ok: false, error: err.message })
  }
})

app.get('/groups', requireAdminAuth, async (req, res) => {
  if (!isReady) return res.status(400).json({ ok: false, error: 'WhatsApp is not connected yet.' })
  try {
    const groups = await sock.groupFetchAllParticipating()
    const list = Object.values(groups).map(g => ({ id: g.id, name: g.subject, participants: g.participants.length }))
    res.json({ ok: true, groups: list })
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message })
  }
})

app.get('/contacts', requireAdminAuth, (req, res) => {
  if (!isReady) return res.status(400).json({ ok: false, error: 'WhatsApp is not connected yet.' })
  const list = Object.values(contactsCache)
    .map(c => ({ ...c, number: c.id.replace('@s.whatsapp.net', '') }))
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
  res.json({ ok: true, count: list.length, contacts: list })
})

// Returns recent WhatsApp send attempts (sent / failed / skipped) for the
// admin panel's "View Log" — supports simple pagination via ?limit and
// ?before (an ISO timestamp; returns entries older than it).
app.get('/message-log', requireAdminAuth, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 100, 500)
    let query = supabase
      .from('whatsapp_message_log')
      .select('id, created_at, recipient_number, recipient_name, message_type, status, reason')
      .order('created_at', { ascending: false })
      .limit(limit)
    if (req.query.before) query = query.lt('created_at', req.query.before)

    const { data, error } = await query
    if (error) throw new Error(error.message)
    res.json({ ok: true, count: (data || []).length, entries: data || [] })
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message })
  }
})

app.get('/db-contacts', requireAdminAuth, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('patients')
      .select('id, name, phone')
      .order('name', { ascending: true })

    if (error) throw new Error(error.message)

    const withPhone = (data || []).filter(p => p.phone)
    res.json({ ok: true, count: withPhone.length, total_patients: (data || []).length, patients: withPhone })
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message })
  }
})

// Runs everything that is due right now (safe to call as often as you like;
// nothing is ever sent twice). Called by the Supabase scheduler — see
// sql/whatsapp_scheduler.sql — which also wakes this service up if Render
// put it to sleep.
app.post('/run-due', requireAdminOrCron, async (req, res) => {
  res.json({ ok: true, started: true, connected: isReady })
  runDueJobs('external').catch(err => console.error('Due jobs failed:', err.message))
})

app.post('/check-followups', requireAdminOrCron, async (req, res) => {
  try {
    const result = await checkFollowUpsAndNotify()
    res.json({ ok: true, ...result })
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message })
  }
})

app.post('/check-appointment-reminders', requireAdminOrCron, async (req, res) => {
  try {
    const result = await checkAppointmentRemindersAndNotify()
    res.json({ ok: true, ...result })
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message })
  }
})

app.post('/check-birthdays', requireAdminOrCron, async (req, res) => {
  try {
    const result = await checkBirthdaysAndNotify()
    res.json({ ok: true, ...result })
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message })
  }
})

app.post('/check-festivals', requireAdminOrCron, async (req, res) => {
  try {
    const result = await checkFestivalsAndNotify()
    res.json({ ok: true, ...result })
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message })
  }
})

app.post('/check-monthly-promo', requireAdminOrCron, async (req, res) => {
  try {
    const result = await checkMonthlyPromoAndNotify()
    res.json({ ok: true, ...result })
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message })
  }
})

app.post('/check-feedback-requests', requireAdminOrCron, async (req, res) => {
  try {
    const result = await checkFeedbackRequestsAndNotify()
    res.json({ ok: true, ...result })
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message })
  }
})

app.post('/check-resolution-followups', requireAdminOrCron, async (req, res) => {
  try {
    const result = await checkResolutionFollowupsAndNotify()
    res.json({ ok: true, ...result })
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message })
  }
})

app.listen(PORT, () => {
  console.log(`Notifier server running on port ${PORT}`)
  console.log(`Open the admin panel's WhatsApp tab to see the QR and connect.`)
})

// ─── Self-ping keep-alive (Render free tier) ──────────────
// Render's free web services spin down after 15 minutes with no incoming
// request. Rather than depending on a separate external pinger, this makes
// the service hit its own public /status endpoint every 5 minutes, which
// counts as real incoming traffic and keeps it from ever going idle long
// enough to sleep (well under Render's 15-min spindown threshold).
// RENDER_EXTERNAL_URL is set automatically by Render on
// deploy — locally (no Render) it's absent, so this simply does nothing.
// Note: this is a well-known community workaround, not something Render
// officially guarantees — it can occasionally miss a beat (a slow/failed
// ping, a Render-side restart for maintenance, etc). The /check-* backup
// schedule in README.md ("Render free tier & missed reminders") is what
// covers those rare gaps.
const SELF_PING_URL = process.env.RENDER_EXTERNAL_URL || null
if (SELF_PING_URL && typeof fetch === 'function') {
  setInterval(() => {
    fetch(`${SELF_PING_URL}/status`).catch(() => {}) // a missed ping is fine, the next one tries again in 5 min
  }, 5 * 60 * 1000)
  console.log(`Self-ping keep-alive enabled -> ${SELF_PING_URL}/status every 5 min`)
} else if (SELF_PING_URL) {
  console.log('Self-ping keep-alive skipped: this Node version has no global fetch (need Node 18+).')
} else {
  console.log('Self-ping keep-alive disabled (RENDER_EXTERNAL_URL not set — expected when running locally).')
}

// ─── Crash safety-net ──────────────────────────────
// Baileys occasionally throws from deep inside its own internals (e.g. a
// "Connection Closed" Boom while it's mid-retry after a stream conflict) in
// a way that isn't a normal rejected promise we can catch at the call site.
// Node's default behaviour for that is to crash the entire process. That's
// worse than the original problem: instead of one connection blip, the
// whole service restarts, which itself can *cause* the next conflict (see
// the SIGTERM handler below) — a crash loop. Logging and staying up is the
// safer choice; the existing connection.update / reconnect logic already
// knows how to recover a broken connection on its own.
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception (not crashing):', err?.message || err)
})
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection (not crashing):', reason?.message || reason)
})

// ─── Graceful shutdown on redeploy ─────────────────
// Render starts the new instance and waits for it to be healthy *before*
// stopping the old one — so for a few seconds both instances are alive at
// once. Since the WhatsApp session lives in Supabase (shared by both), the
// old instance staying connected while the new one connects looks like the
// same session logging in from two places, and WhatsApp kicks one out with
// a "conflict (replaced)" error. Closing our own socket as soon as Render
// asks this instance to stop (SIGTERM) — instead of waiting to be killed —
// releases the connection cleanly, so the new instance doesn't have to
// fight over it.
function gracefulShutdown(signal) {
  console.log(`${signal} received — closing WhatsApp connection before exit...`)
  isShuttingDown = true
  try {
    if (sock) sock.end(undefined)
  } catch (err) {
    console.error('Error while closing WhatsApp socket:', err.message)
  }
  // Make sure the latest encryption keys are saved before the process exits,
  // otherwise the next start would use stale keys (-> "Waiting for this message").
  const flushed = authStore ? authStore.flush().catch(() => {}) : Promise.resolve()
  Promise.race([flushed, new Promise((r) => setTimeout(r, 8000))])
    .finally(() => setTimeout(() => process.exit(0), 500))
}
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'))
process.on('SIGINT', () => gracefulShutdown('SIGINT'))

startWhatsApp()
