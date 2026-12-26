// push.js
// "New appointment" notifications on the phones and computers where an admin
// turned alerts on (admin panel -> Alerts). They arrive even when the admin
// panel is closed.
//
// - The devices and the signing keys are kept in the whatsapp_auth table (this
//   service's own key/value store) under keys starting with "push-". Logging
//   WhatsApp out keeps them, see clearAll() in supabaseAuthState.js.
// - A new booking is noticed at once through Supabase Realtime, and at the
//   latest by the check every 20 seconds (Realtime connections can drop).
// - At 9 PM the day comes in one notification (can be switched off on the
//   Alerts page).
// - Every booking is announced once, also after a restart: it is claimed in
//   whatsapp_notification_log first.

const crypto = require('crypto')
const webpush = require('web-push')

const CHECK_EVERY_MS = 20 * 1000
const LOOK_BACK_MS = 2 * 60 * 60 * 1000 // bookings made while the service was down
const KEEP_FOR_S = 12 * 60 * 60 // how long the push service holds it for a phone that is off
const ANY_DAY = '2000-01-01' // "once ever" in whatsapp_notification_log

// Only the browsers' own push services, so nobody can make this server call other addresses
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/

const NOT_LOCKED = 'Alerts are waiting for one step: run sql/lock_whatsapp_tables.sql in Supabase.'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const keyFor = (endpoint) => `push-sub-${crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 40)}`

function validSubscription(s, allowedHosts = PUSH_HOSTS) {
  try {
    const url = new URL(s.endpoint)
    return url.protocol === 'https:' && allowedHosts.test(url.hostname) && s.endpoint.length < 1000 &&
      /^[\w-]{80,100}$/.test(s.keys.p256dh) && /^[\w-]{16,32}$/.test(s.keys.auth)
  } catch (_) { return false }
}

function createPush({ supabase, outsider, claimNotificationSlot, website, todayIST, hourIST, send = webpush.sendNotification }) {
  const store = () => supabase.from('whatsapp_auth')
  let vapid = null

  // The website's public key is in every visitor's browser. While it can still
  // read whatsapp_auth, nothing secret of the alerts may be saved there.
  async function mustBeLocked() {
    const { data, error } = await outsider.from('whatsapp_auth').select('key').limit(1)
    if (error && error.code !== '42501') throw new Error(`Could not check the table: ${error.message}`)
    if (data?.length) throw Object.assign(new Error(NOT_LOCKED), { notLocked: true })
  }

  // Made on the first start and kept: a new pair would silence every device
  async function keys() {
    if (vapid) return vapid
    const read = async () => {
      const { data, error } = await store().select('value').eq('key', 'push-vapid').maybeSingle()
      if (error) throw new Error(`Could not read the notification keys: ${error.message}`)
      return data?.value || null
    }
    let pair = await read()
    if (!pair) {
      await mustBeLocked()
      const { error } = await store().insert({ key: 'push-vapid', value: webpush.generateVAPIDKeys() })
      pair = await read() // the saved one, also if another copy of this service was first
      if (!pair) throw new Error(`Could not save the notification keys: ${error?.message || 'not found after saving'}`)
    }
    vapid = pair
    return vapid
  }

  async function devices() {
    const { data, error } = await store().select('key, value').like('key', 'push-sub-%')
    if (error) throw new Error(`Could not read the alert devices: ${error.message}`)
    return data || []
  }

  async function sendTo(row, payload) {
    const { publicKey, privateKey } = await keys()
    for (let attempt = 1; ; attempt++) {
      try {
        await send({ endpoint: row.value.endpoint, keys: row.value.keys }, JSON.stringify(payload), {
          vapidDetails: { subject: `https://${website}`, publicKey, privateKey },
          TTL: KEEP_FOR_S, urgency: 'high', timeout: 10000,
        })
        return true
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) { // alerts turned off or app removed
          await store().delete().eq('key', row.key)
          console.log('Alerts: removed a device that is gone')
          return false
        }
        if (attempt === 3) {
          console.error('Alerts: could not notify a device:', err.statusCode || '', err.message)
          return false
        }
        await wait(1500 * attempt)
      }
    }
  }

  const announced = new Set()
  let checking = null
  async function check() {
    const since = new Date(Date.now() - LOOK_BACK_MS).toISOString()
    const { data, error } = await supabase.from('appointments')
      .select('id, name, service, preferred_date, preferred_time, created_at')
      .eq('status', 'pending').gte('created_at', since).order('created_at', { ascending: false }).limit(20)
    if (error) throw new Error(error.message)
    const fresh = (data || []).filter((a) => !announced.has(a.id)).reverse()
    if (!fresh.length) return
    const to = await devices()
    for (const a of fresh) {
      if (to.length) {
        const mine = await claimNotificationSlot('appointment', a.id, 'admin_alert', ANY_DAY)
        if (mine) {
          const results = await Promise.all(to.map((d) => sendTo(d, {
            type: 'appointment', id: a.id, name: a.name, service: a.service,
            date: a.preferred_date, time: a.preferred_time, at: a.created_at,
          })))
          console.log(`Alerts: new booking sent to ${results.filter(Boolean).length} of ${to.length} device(s)`)
        }
      }
      announced.add(a.id)
    }
    if (announced.size > 2000) [...announced].slice(0, 1000).forEach((id) => announced.delete(id))
  }
  // One at a time; a booking that arrives during a check gets its own check after it
  function checkSoon() {
    checking = (checking || Promise.resolve()).then(check).catch((err) => console.error('Alerts: check failed:', err.message))
    return checking
  }

  const rupees = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`
  const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
  async function dayText() {
    const today = todayIST()
    const next = new Date(`${today}T00:00:00Z`)
    next.setUTCDate(next.getUTCDate() + 1)
    const tomorrow = next.toISOString().slice(0, 10)
    const answers = await Promise.all([
      supabase.from('appointments').select('preferred_date').in('preferred_date', [today, tomorrow]).neq('status', 'cancelled'),
      supabase.from('patients').select('id').gte('created_at', `${today}T00:00:00+05:30`),
      supabase.from('patient_invoice_payments').select('amount').eq('paid_on', today),
      supabase.from('patient_invoices').select('total_amount, paid_amount').eq('date', today),
    ])
    const failed = answers.find((a) => a.error)
    if (failed) throw new Error(failed.error.message)
    const [appts, patients, payments, bills] = answers.map((a) => a.data)
    const received = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0)
    const due = bills.reduce((sum, b) => sum + Math.max(Number(b.total_amount || 0) - Number(b.paid_amount || 0), 0), 0)
    const now = appts.filter((a) => a.preferred_date === today).length
    const later = appts.length - now
    return {
      quiet: !now && !later && !patients.length && !received && !due,
      text: [`${count(now, 'appointment')}, ${count(patients.length, 'new patient')}`,
        `${rupees(received)} received, ${rupees(due)} due on today's bills`, `Tomorrow: ${count(later, 'appointment')}`].join('\n'),
    }
  }
  const summary = async () => ({ type: 'summary', id: `day-${todayIST()}`, text: (await dayText()).text, at: new Date().toISOString() })

  // Called every 15 minutes; sends once, between 9 PM and midnight
  let summaryDone = '' // also kept here, in case the notification log can't be written
  async function nightly() {
    if (hourIST() < 21 || summaryDone === todayIST()) return
    const to = (await devices()).filter((d) => d.value.summary)
    if (!to.length || (await dayText()).quiet) return
    if (!(await claimNotificationSlot('job', 'day_summary', 'admin_alert', todayIST()))) return
    summaryDone = todayIST()
    const payload = await summary()
    const results = await Promise.all(to.map((d) => sendTo(d, payload)))
    console.log(`Alerts: day summary sent to ${results.filter(Boolean).length} of ${to.length} device(s)`)
  }

  async function start() {
    let busy = false
    setInterval(async () => {
      if (busy) return
      busy = true
      await checkSoon()
      busy = false
    }, CHECK_EVERY_MS)
    for (;;) { // the database may not answer right after a start
      try { await keys(); break } catch (err) { console.error('Alerts:', err.message); await wait(err.notLocked ? 60000 : 15000) }
    }
    checkSoon()
    supabase.channel('appointment-alerts')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'appointments' }, () => { checkSoon() })
      .subscribe()
  }

  function routes(app, { requireAdminAuth, limiter }) {
    const route = (fn) => (req, res) => fn(req, res).catch((err) => {
      console.error('Alerts:', err.message)
      res.status(500).json({ ok: false, error: err.notLocked ? NOT_LOCKED : 'The alert service could not do that. Please try again.' })
    })

    app.get('/push/key', limiter, route(async (req, res) => { res.json({ ok: true, key: (await keys()).publicKey }) }))

    app.post('/push/subscribe', limiter, requireAdminAuth, route(async (req, res) => {
      const { subscription, session, summary: wantsSummary } = req.body || {}
      await keys()
      if (!validSubscription(subscription)) return res.status(400).json({ ok: false, error: 'This browser sent an unknown kind of subscription.' })
      const { endpoint, keys: { p256dh, auth } } = subscription
      const { error } = await store().upsert({
        key: keyFor(endpoint), updated_at: new Date().toISOString(),
        value: { endpoint, keys: { p256dh, auth }, session: typeof session === 'string' ? session.slice(0, 60) : null,
          summary: wantsSummary === true },
      })
      if (error) throw new Error(error.message)
      res.json({ ok: true })
    }))

    // This device (endpoint), or a device that was logged out from the Devices page (session)
    app.post('/push/unsubscribe', limiter, requireAdminAuth, route(async (req, res) => {
      const { endpoint, session } = req.body || {}
      const gone = (await devices()).filter((d) => (endpoint && d.value.endpoint === endpoint) || (session && d.value.session === session))
      for (const d of gone) {
        const { error } = await store().delete().eq('key', d.key)
        if (error) throw new Error(error.message)
      }
      res.json({ ok: true, removed: gone.length })
    }))

    // Sent a few seconds later, so there is time to lock the phone
    app.post('/push/test', limiter, requireAdminAuth, route(async (req, res) => {
      const device = (await devices()).find((d) => d.value.endpoint === req.body?.endpoint)
      if (!device) return res.status(404).json({ ok: false, error: 'Alerts are not on for this device.' })
      if (req.body.summary) {
        if (!device.value.summary) return res.status(403).json({ ok: false, error: 'The day summary is off for this device.' })
        const payload = await summary()
        res.json({ ok: true })
        return void await sendTo(device, payload)
      }
      res.json({ ok: true })
      await wait(5000)
      await sendTo(device, { type: 'test', id: `test-${Date.now()}`, at: new Date().toISOString() })
    }))
  }

  return { start, routes, nightly }
}

module.exports = { createPush, validSubscription }
