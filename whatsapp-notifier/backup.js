// backup.js
// A copy of all of the clinic's records every night, so a wrong delete or a
// bug can be undone. The file (<date>.json.gz) goes to the private Storage
// bucket "clinic-backups", which this service makes itself. No one can open it
// from outside: the admin panel gets the files through the routes below, which
// need an admin login. The file is read back and compared after saving.
//
// Kept: the last 30 days and the first backup of each of the last 12 months.
// Not inside: the uploaded files themselves (X-rays, photos), only their list,
// and passwords / the WhatsApp session. To put records back, see
// scripts/backup/restore-sql.mjs.

const zlib = require('zlib')

const BUCKET = 'clinic-backups'
const FILE = /^\d{4}-\d\d-\d\d\.json\.gz$/
// Parents before children, as a restore needs them. They are read the other way
// round, so a record added meanwhile can't be missing its parent.
const TABLES = [
  'patients', 'patient_medical_history', 'patient_consultations', 'patient_invoices',
  'patient_invoice_payments', 'patient_documents', 'patient_notes', 'appointments', 'old_patients',
  'prescription_templates', 'admin_notes', 'testimonials', 'faqs', 'gallery_categories', 'gallery',
  'blog_categories', 'blog_posts', 'popup_settings', 'festivals', 'monthly_promo',
]
const PAGE = 500
const noBucket = (err) => /bucket not found/i.test(err.message)

function createBackup({ supabase, claimNotificationSlot, releaseNotificationSlot, todayIST, hourIST }) {
  const files = () => supabase.storage.from(BUCKET)
  const store = () => supabase.from('whatsapp_auth')

  async function readTable(table) {
    const rows = []
    for (;;) {
      let query = supabase.from(table).select('*').order('id').limit(PAGE)
      if (rows.length) query = query.gt('id', rows[rows.length - 1].id)
      const { data, error } = await query
      if (error?.code === 'PGRST205' && table !== 'patients') return [] // this clinic doesn't have that table
      if (error) throw new Error(`${table}: ${error.message}`)
      rows.push(...data)
      if (data.length < PAGE) return rows
    }
  }

  const status = async () => {
    const { data, error } = await store().select('value').eq('key', 'backup-status').maybeSingle()
    if (error) throw new Error(error.message)
    return data?.value || null
  }
  const saveStatus = async (change) => {
    const value = { ...(await status()), ...change }
    const { error } = await store().upsert({ key: 'backup-status', value, updated_at: new Date().toISOString() })
    if (error) throw new Error(error.message)
  }

  async function list() {
    const { data, error } = await files().list('', { limit: 1000, sortBy: { column: 'name', order: 'desc' } })
    if (error) {
      if (noBucket(error)) return []
      throw new Error(error.message)
    }
    return (data || []).filter((f) => FILE.test(f.name)).map((f) => ({ name: f.name, size: f.metadata?.size || 0 }))
      .sort((x, y) => (x.name < y.name ? 1 : -1))
  }

  async function prune() {
    const names = (await list()).map((f) => f.name)
    const firstOfMonth = new Map(names.map((n) => [n.slice(0, 7), n])) // newest first, so the month's oldest wins
    const keep = new Set([...names.slice(0, 30), ...[...firstOfMonth.values()].slice(0, 12)])
    const old = names.filter((n) => !keep.has(n))
    if (old.length) {
      const gone = await files().remove(old)
      if (gone.error) throw new Error(gone.error.message)
    }
  }

  let running = null
  function run() {
    running = running || backUp().finally(() => { running = null })
    return running
  }
  async function backUp() {
    const tables = {}
    for (const table of [...TABLES].reverse()) tables[table] = await readTable(table)
    // An empty answer means this service lost its access, not that all patients are gone
    if (!tables.patients.length) throw new Error('the patient records could not be read')
    const counts = Object.fromEntries(TABLES.map((t) => [t, tables[t].length]))
    const at = new Date().toISOString()
    const file = zlib.gzipSync(JSON.stringify({ format: 1, tenant: 'usha', at, counts, tables: Object.fromEntries(TABLES.map((t) => [t, tables[t]])) }))

    const path = `${todayIST()}.json.gz`
    const save = () => files().upload(path, file, { contentType: 'application/gzip', upsert: true, cacheControl: '0' })
    let up = await save()
    if (up.error && noBucket(up.error)) { // the very first backup
      const made = await supabase.storage.createBucket(BUCKET, { public: false })
      if (made.error) throw new Error(`the backup folder could not be made: ${made.error.message}`)
      up = await save()
    }
    if (up.error) throw new Error(`could not be saved: ${up.error.message}`)
    const back = await files().download(path)
    if (back.error) throw new Error(`could not be read back: ${back.error.message}`)
    const copy = Buffer.from(await back.data.arrayBuffer())
    if (!copy.equals(file)) throw new Error('the saved copy is not complete')

    await saveStatus({ at, size: file.length, counts, error: null, failedAt: null })
    await prune().catch((err) => console.error('Backup: old copies not removed:', err.message))
    console.log(`Backup saved: ${file.length} bytes, ${counts.patients} patients`)
    return { at, size: file.length, counts }
  }

  async function runAndNote() {
    try { return await run() } catch (err) {
      console.error('Backup failed:', err.message)
      await saveStatus({ error: err.message, failedAt: new Date().toISOString() }).catch(() => {})
      throw err
    }
  }

  // Called every 15 minutes: once a night from 2 AM, or later if the service was
  // down then. A failed one is tried again the next time.
  let done = '' // also kept here, in case the notification log can't be written
  async function nightly() {
    if (hourIST() < 2 || done === todayIST()) return
    const slot = ['job', 'backup', 'daily_job', todayIST()]
    if (!(await claimNotificationSlot(...slot))) return
    try { await runAndNote(); done = todayIST() } catch (_) { await releaseNotificationSlot(...slot) }
  }

  function routes(app, { requireAdminAuth, limiter }) {
    app.get('/backup/status', limiter, requireAdminAuth, async (req, res) => {
      try { res.json({ ok: true, status: await status(), files: await list() }) } catch (err) { res.status(500).json({ ok: false, error: err.message }) }
    })
    app.get('/backup/file/:name', limiter, requireAdminAuth, async (req, res) => {
      try {
        if (!FILE.test(req.params.name)) return res.status(404).json({ ok: false, error: 'There is no such backup.' })
        const { data, error } = await files().download(req.params.name)
        if (error) throw new Error(error.message)
        res.set({ 'Content-Type': 'application/gzip', 'Cache-Control': 'no-store' }).send(Buffer.from(await data.arrayBuffer()))
      } catch (err) { res.status(500).json({ ok: false, error: err.message }) }
    })
    app.post('/backup/run', limiter, requireAdminAuth, async (req, res) => {
      try { res.json({ ok: true, status: await runAndNote() }) } catch (err) { res.status(500).json({ ok: false, error: `Backup failed: ${err.message}` }) }
    })
  }

  return { nightly, routes, run }
}

module.exports = { createBackup, TABLES }
