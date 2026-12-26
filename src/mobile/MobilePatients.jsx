// Patients on a phone: search, filter chips and one card per patient with
// call and WhatsApp buttons. The list itself is loaded by pages/AdminPatients.
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { MessageCircle, Phone, Search } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useCachedState } from '../lib/pageCache'
import { useShowMore } from '../lib/useShowMore'
import { waLink } from '../lib/whatsapp'
import { isoDate } from '../lib/dates'

const FILTERS = ['All', 'Today', 'Follow-up', 'Completed', 'Inactive']
const shortDate = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

export default function MobilePatients({ patients, loading, onExport }) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All')
  const [visits, setVisits] = useCachedState('m-patient-visits', [])

  useEffect(() => {
    supabase.from('patient_consultations').select('patient_id, date, follow_up_date').order('date', { ascending: false })
      .then(({ data }) => { if (data) setVisits(data) })
  }, [setVisits])

  const today = isoDate()
  const byPatient = useMemo(() => {
    const map = {}
    visits.forEach((v) => {
      const m = (map[v.patient_id] ??= { last: v.date, next: null }) // newest visit comes first
      if (v.follow_up_date >= today && (!m.next || v.follow_up_date < m.next)) m.next = v.follow_up_date
    })
    return map
  }, [visits, today])

  const q = search.trim().toLowerCase()
  const digits = q.replace(/[\s+-]/g, '')
  let shown = patients.filter((p) => {
    const v = byPatient[p.id]
    if (filter === 'Today' && v?.last !== today && isoDate(p.created_at) !== today) return false
    if (filter === 'Follow-up' && !v?.next) return false
    if (filter === 'Completed' && p.status !== 'completed') return false
    if (filter === 'Inactive' && p.status !== 'inactive') return false
    if (!q) return true
    return [p.name, p.patient_code, p.email, ...(p.tags || [])].some((s) => (s || '').toLowerCase().includes(q)) ||
      (/^\d+$/.test(digits) && (p.phone || '').replace(/\D/g, '').includes(digits))
  })
  if (filter === 'Follow-up') shown = [...shown].sort((a, b) => byPatient[a.id].next.localeCompare(byPatient[b.id].next))
  const [visible, moreButton] = useShowMore(shown, `${q}|${filter}`)

  return (
    <div className="admin-panel">
      <label className="m-search">
        <Search size={20} />
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, mobile or patient ID" aria-label="Search patients" />
      </label>
      <div className="m-chips">
        {FILTERS.map((f) => (
          <button type="button" key={f} className={f === filter ? 'on' : ''} aria-pressed={f === filter} onClick={() => setFilter(f)}>{f}</button>
        ))}
      </div>

      {loading ? <p className="admin-empty">Loading...</p> : !shown.length ? <p className="admin-empty">No patients found.</p> : (
        <div className="m-cards">
          {visible.map((p) => {
            const v = byPatient[p.id]
            return (
              <div className="m-card" key={p.id}>
                <Link to={`/admin/patients/${p.id}`} className="m-card-main">
                  <span className="m-avatar" style={{ background: p.avatar_color || 'var(--brand)' }}>{(p.name || 'P').trim()[0]?.toUpperCase()}</span>
                  <span className="m-card-text">
                    <b>{p.name}</b>
                    <small>{[[p.age, p.gender].filter(Boolean).join(' / '), p.patient_code].filter(Boolean).join(' · ')}</small>
                    <small>
                      {filter === 'Follow-up' ? `Follow-up: ${v.next === today ? 'Today' : shortDate(v.next)}`
                        : v ? `Last visit: ${v.last === today ? 'Today' : shortDate(v.last)}` : `Added: ${shortDate(p.created_at)}`}
                    </small>
                  </span>
                </Link>
                <a className="m-round" href={`tel:${p.phone}`} aria-label={`Call ${p.name}`}><Phone size={20} /></a>
                <a className="m-round m-round-wa" href={waLink(p.phone)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${p.name}`}><MessageCircle size={20} /></a>
              </div>
            )
          })}
          {moreButton}
        </div>
      )}
      {!loading && patients.length > 0 && (
        <button type="button" className="m-textbtn" onClick={() => onExport(shown)}>Export this list (CSV)</button>
      )}
    </div>
  )
}
