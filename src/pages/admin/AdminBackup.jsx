import { useEffect, useState } from 'react'
import { notifierFetch } from '../../lib/supabase'

const when = (at) => new Date(at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
const size = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`)

async function ask(path, options) {
  const res = await notifierFetch(path, options)
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.ok) throw new Error(data.error || 'The backup service did not answer. Please try again in a minute.')
  return data
}

export default function AdminBackup() {
  const [status, setStatus] = useState(undefined) // undefined: loading, null: none yet
  const [files, setFiles] = useState([])
  const [all, setAll] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  async function load() {
    try {
      const data = await ask('/backup/status')
      setStatus(data.status ?? null)
      setFiles(data.files)
    } catch (err) {
      setError(err.message)
      setStatus((s) => s ?? null)
    }
  }
  useEffect(() => { load() }, [])

  async function backUpNow() {
    setBusy('run')
    setError('')
    try { await ask('/backup/run', { method: 'POST' }) } catch (err) { setError(err.message) }
    await load()
    setBusy('')
  }

  async function download(name) {
    setBusy(name)
    setError('')
    let data
    try {
      const res = await notifierFetch(`/backup/file/${name}`)
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'please try again in a minute.')
      data = await res.blob()
    } catch (err) {
      setError(`Could not download: ${err.message}`)
      return
    } finally {
      setBusy('')
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(data)
    a.download = `usha-backup-${name}`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10000)
  }

  if (status === undefined) return <div className="admin-panel"><p className="admin-empty">Loading...</p></div>

  const c = status?.counts
  const old = !status?.at || Date.now() - new Date(status.at) > 2 * 86400000
  const good = c && !old && !status.error
  return (
    <div className="admin-panel alerts-page">
      <div className="admin-panel-header"><h1>Backup</h1></div>

      <section className="alerts-card">
        <h2><i className={`alerts-dot${good ? ' on' : c || status?.error ? ' bad' : ''}`} />
          {good ? 'Backup is working' : status?.error ? 'The last backup failed' : c ? 'The last backup is old' : 'No backup yet'}</h2>
        <p>All records are copied every night by themselves. The last 30 days are kept, and one backup of each month for a year.</p>
        {c && (
          <p className="alerts-small">
            Last backup: <b>{when(status.at)}</b> · {c.patients} patients, {c.patient_consultations} visits, {c.patient_invoices} bills, {c.appointments} appointments
          </p>
        )}
        {status?.error && <p className="alerts-note bad">Failed {when(status.failedAt)}: {status.error}. It is tried again tonight, or press the button.</p>}
        {error && <p role="alert" className="alerts-note bad">{error}</p>}
        <button type="button" className="admin-btn-primary" disabled={Boolean(busy)} onClick={backUpNow}>{busy === 'run' ? 'Backing up...' : 'Back up now'}</button>
      </section>

      {files.length > 0 && (
        <section className="alerts-card">
          <h2>Download a copy</h2>
          <p>Once a month, save one on the clinic’s computer or a pen drive. It holds all patient records, so keep it private.</p>
          <ul className="backup-list">
            {(all ? files : files.slice(0, 5)).map((f) => (
              <li key={f.name}>
                <span><b>{new Date(`${f.name.slice(0, 10)}T00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</b>{f.size ? size(f.size) : ''}</span>
                <button type="button" className="admin-btn-outline admin-btn-sm" disabled={Boolean(busy)} onClick={() => download(f.name)}>{busy === f.name ? 'Downloading...' : 'Download'}</button>
              </li>
            ))}
          </ul>
          {!all && files.length > 5 && <button type="button" className="admin-btn-outline" onClick={() => setAll(true)}>Show all {files.length}</button>}
        </section>
      )}

      <section className="alerts-card">
        <h2>Good to know</h2>
        <p>X-ray and report files, and website photos, are not inside the backup, only their list.</p>
        <p>If something was deleted by mistake, tell your website developer the date. They can bring it back from these files.</p>
      </section>
    </div>
  )
}
