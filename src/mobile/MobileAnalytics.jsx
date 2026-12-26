// Analytics on a phone: one choice of period at the top drives everything
// below it. The money amounts open a list of the patients behind them. Period
// and list are kept in the address (?p=month&list=due), so the phone's own back
// button works. The records are loaded by pages/AdminAnalytics.
import { useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowDown, ArrowUp, ChevronRight, MessageCircle, Phone, Search } from 'lucide-react'
import { isoDate } from '../lib/dates'
import { useShowMore } from '../lib/useShowMore'
import { useDueReminder } from '../lib/dueReminder'

const PERIODS = [['today', 'Today'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year'], ['date', 'Date']]
const STATUSES = [['confirmed', 'Confirmed', '#1f9d54'], ['pending', 'To confirm', '#d79a17'], ['cancelled', 'Cancelled', '#d2453f'], ['completed', 'Completed', '#2f6fe4']]
const LISTS = { billed: 'Billed', collected: 'Collected', due: 'Due', 'all-collected': 'Collected so far', 'all-due': 'Due from patients' }

const money = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`
const compact = (n) => (n >= 1e5 ? `${+(n / 1e5).toFixed(1)}L` : n >= 1e4 ? `${+(n / 1e3).toFixed(1)}K` : n.toLocaleString('en-IN'))
const plural = (n, word) => `${n.toLocaleString('en-IN')} ${word}${n === 1 ? '' : 's'}`
const show = (d, options) => new Date(d).toLocaleDateString('en-IN', options)
const DAY = { day: 'numeric', month: 'short' }
const dayOf = (iso) => new Date(`${iso}T00:00`)
const shift = (d, days) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days)
const total = (list, key) => list.reduce((sum, r) => sum + r[key], 0)

// First and last day of the period, the same stretch of the period before it to
// compare with, and the bars of the chart (one per day, or per month of a year)
function periodInfo(period, date) {
  const now = dayOf(isoDate()), y = now.getFullYear(), m = now.getMonth()
  const days = (from, count, label) => Array.from({ length: count }, (_, i) => {
    const d = shift(from, i), iso = isoDate(d)
    return { from: iso, to: iso, tick: label(d, i), name: show(d, { weekday: 'short', ...DAY }) }
  })
  if (period === 'week') {
    const monday = shift(now, -((now.getDay() + 6) % 7))
    return {
      from: monday, to: shift(monday, 6), label: 'This week', before: [shift(monday, -7), shift(now, -7)],
      bars: days(monday, 7, (d) => show(d, { weekday: 'short' })),
    }
  }
  if (period === 'month') {
    const first = new Date(y, m, 1), last = new Date(y, m + 1, 0), lastBefore = new Date(y, m, 0).getDate()
    return {
      from: first, to: last, label: show(now, { month: 'long', year: 'numeric' }),
      before: [new Date(y, m - 1, 1), new Date(y, m - 1, Math.min(now.getDate(), lastBefore))],
      bars: days(first, last.getDate(), (d, i) => (i % 7 ? '' : d.getDate())),
    }
  }
  if (period === 'year') {
    return {
      from: new Date(y, 0, 1), to: new Date(y, 11, 31), label: `Year ${y}`, before: [new Date(y - 1, 0, 1), new Date(y - 1, m, now.getDate())],
      bars: Array.from({ length: 12 }, (_, i) => {
        const d = new Date(y, i, 1)
        return { from: isoDate(d), to: isoDate(new Date(y, i + 1, 0)), tick: i % 2 ? '' : show(d, { month: 'short' }), name: show(d, { month: 'long' }) }
      }),
    }
  }
  const day = period === 'date' ? dayOf(date) : now
  return {
    from: day, to: day, label: period === 'date' ? show(day, { weekday: 'short', ...DAY, year: 'numeric' }) : 'Today', before: [shift(day, -1), shift(day, -1)],
    bars: days(shift(day, -6), 7, (d) => d.getDate()), single: true,
  }
}

export default function MobileAnalytics({ appts, patients, invoices, failed, onRetry }) {
  const [params, setParams] = useSearchParams()
  const [metric, setMetric] = useState('money')
  const period = PERIODS.some(([id]) => id === params.get('p')) ? params.get('p') : 'month'
  const date = /^\d{4}-\d\d-\d\d$/.test(params.get('d') || '') ? params.get('d') : isoDate()

  const info = periodInfo(period, date)
  const from = isoDate(info.from), to = isoDate(info.to), before = info.before.map((d) => isoDate(d))
  const between = (list, a, b) => list.filter((r) => r.day >= a && r.day <= b)

  const bills = invoices.map((i) => {
    const billed = Number(i.total_amount || 0), collected = Number(i.paid_amount || 0)
    return { day: i.date, patient: i.patient_id, billed, collected, due: Math.max(billed - collected, 0) }
  })
  const bookings = appts.map((a) => ({ ...a, day: isoDate(a.created_at) }))
  const joined = patients.map((p) => ({ day: isoDate(p.created_at) }))
  const nowBills = between(bills, from, to), nowBookings = between(bookings, from, to), nowJoined = between(joined, from, to)

  const error = failed && (
    <div className="m-error" role="alert">Could not load the latest numbers. Please check the internet. <button type="button" onClick={onRetry}>Try again</button></div>
  )
  // Nothing loaded at all: zeros would look like real numbers
  if (failed && !appts.length && !patients.length && !invoices.length) return <div className="admin-panel m-stats">{error}</div>

  const list = params.get('list')
  if (Object.hasOwn(LISTS, list)) {
    const all = list.startsWith('all-')
    return <PatientAmounts title={LISTS[list]} when={all ? 'All time' : info.label} bills={all ? bills : nowBills} allBills={bills} field={list.replace('all-', '')} patients={patients} />
  }

  const billed = total(nowBills, 'billed'), collected = total(nowBills, 'collected'), due = total(nowBills, 'due')
  const beforeText = before[0] === before[1]
    ? (period === 'today' ? 'yesterday' : 'the day before')
    : rangeText(...info.before, period === 'year')
  const change = (value, old, text = String) => {
    if (!old) return null
    if (value === old) return <p className="m-change">Same as {beforeText}</p>
    const Arrow = value > old ? ArrowUp : ArrowDown
    return <p className="m-change"><Arrow size={15} strokeWidth={2.6} />{text(Math.abs(value - old))} {value > old ? 'more' : 'less'} than {beforeText}</p>
  }

  const services = Object.entries(nowBookings.reduce((n, a) => ({ ...n, [a.service || 'General']: (n[a.service || 'General'] || 0) + 1 }), {}))
    .sort((a, b) => b[1] - a[1]).slice(0, 5)
  const statuses = STATUSES.map(([id, label, color]) => ({ id, label, color, count: nowBookings.filter((a) => a.status === id).length }))
    .filter((s) => s.count || s.id !== 'completed')
  const metrics = {
    money: ['Money', bills, (rows) => total(rows, 'collected'), money],
    bookings: ['Bookings', bookings, (rows) => rows.length, (n) => plural(n, 'booking')],
    patients: ['Patients', joined, (rows) => rows.length, (n) => plural(n, 'new patient')],
  }
  const [, rows, measure, text] = metrics[metric]
  const bars = info.bars.map((b) => ({ ...b, value: measure(between(rows, b.from, b.to)) }))

  // A list opens as its own page (so Back closes it); changing the period does not
  const listLink = (name) => `?${new URLSearchParams({ p: period, ...(period === 'date' && { d: date }), list: name })}`
  const pick = (p, d = date) => setParams(p === 'date' ? { p, d } : { p }, { replace: true })
  const amount = (name, label, value) => <Link to={listLink(name)}><small>{label}</small><b>{money(value)}<ChevronRight size={17} /></b></Link>

  return (
    <div className="admin-panel m-stats">
      {error}

      <div className="m-chips m-chips-fit" role="group" aria-label="Period">
        {PERIODS.map(([id, label]) => <button type="button" key={id} className={id === period ? 'on' : ''} aria-pressed={id === period} onClick={() => pick(id)}>{label}</button>)}
      </div>
      {period === 'date' && <input type="date" className="m-date" aria-label="Date" value={date} max={isoDate()} onChange={(e) => e.target.value && pick('date', e.target.value)} />}

      <section className="m-hero">
        <Link to={listLink('collected')} className="m-hero-main">
          <small>Collected · {info.label}</small>
          <strong>{money(collected)}<ChevronRight size={24} /></strong>
        </Link>
        {change(collected, total(between(bills, ...before), 'collected'), money)}
        <div className="m-meter" role="img" aria-label={billed ? `${Math.round((collected / billed) * 100)}% of the billed amount is collected` : 'Nothing billed'}>
          <i style={{ width: `${billed ? Math.min((collected / billed) * 100, 100) : 0}%` }} />
        </div>
        <div className="m-hero-split">
          {amount('billed', `Billed · ${plural(nowBills.length, 'bill')}`, billed)}
          {amount('due', 'Due', due)}
        </div>
      </section>

      <section className="m-box">
        <div className="m-seg" role="group" aria-label="Show in chart">
          {Object.entries(metrics).map(([id, [label]]) => <button type="button" key={id} className={id === metric ? 'on' : ''} aria-pressed={id === metric} onClick={() => setMetric(id)}>{label}</button>)}
        </div>
        <Bars key={`${metric}|${from}|${to}`} bars={bars} text={text} label={info.label} single={info.single} isMoney={metric === 'money'} />
      </section>

      <section className="m-box">
        <h2>Bookings</h2>
        <p className="m-figure">{nowBookings.length}<span>{info.label}</span></p>
        {change(nowBookings.length, between(bookings, ...before).length)}
        {nowBookings.length > 0 && (
          <div className="m-split" aria-hidden="true">
            {statuses.filter((s) => s.count).map((s) => <i key={s.id} style={{ flexGrow: s.count, background: s.color }} />)}
          </div>
        )}
        <div className="m-counts" style={{ '--n': statuses.length }}>
          {statuses.map((s) => <p key={s.id}><b>{s.count}</b><i style={{ background: s.color }} />{s.label}</p>)}
        </div>
      </section>

      <div className="m-pair">
        <section className="m-box"><h2>New patients</h2><p className="m-figure">{nowJoined.length}</p><p>{info.label}</p></section>
        <Link to="/admin/patients" className="m-box"><h2>All patients</h2><p className="m-figure">{patients.length.toLocaleString('en-IN')}</p><p className="m-link">Open list<ChevronRight size={16} /></p></Link>
      </div>

      {services.length > 0 && (
        <section className="m-box">
          <h2>Most booked</h2>
          {services.map(([name, count]) => (
            <div className="m-rank" key={name}><p>{name}<b>{count}</b></p><i style={{ width: `${(count / services[0][1]) * 100}%` }} /></div>
          ))}
        </section>
      )}

      <section>
        <h2 className="m-day-title">All time</h2>
        <div className="m-list">
          <Link to={listLink('all-collected')}>Collected so far<span>{money(total(bills, 'collected'))}</span><ChevronRight size={19} /></Link>
          <Link to={listLink('all-due')}>Due from patients<span>{money(total(bills, 'due'))}</span><ChevronRight size={19} /></Link>
        </div>
      </section>

      {appts.length > 0 && (
        <section>
          <h2 className="m-day-title">Latest bookings</h2>
          <div className="m-list m-day">
            {appts.slice(-5).reverse().map((a) => {
              const s = STATUSES.find(([id]) => id === a.status)
              return (
                <Link to="/admin/appointments" key={a.id}>
                  <i style={{ background: s?.[2] }} />
                  <b>{a.name}<small>{[a.service || 'General', s?.[1], show(a.created_at, DAY)].filter(Boolean).join(' · ')}</small></b>
                  <ChevronRight size={19} />
                </Link>
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}

// Column chart. Touching or sliding over it shows that day's (or month's) value
// above it; the same values can be opened as a list below.
function Bars({ bars, text, label, single, isMoney }) {
  const [picked, setPicked] = useState(single ? bars.length - 1 : null)
  const plot = useRef(null)
  const top = niceTop(Math.max(...bars.map((b) => b.value)))
  const sum = bars.reduce((n, b) => n + b.value, 0)
  const bar = bars[picked]
  const pickAt = (e) => {
    const box = plot.current.getBoundingClientRect()
    setPicked(Math.max(0, Math.min(bars.length - 1, Math.floor(((e.clientX - box.left) / box.width) * bars.length))))
  }
  const filled = bars.filter((b) => b.value > 0)
  if (!filled.length) return <p className="m-nothing">Nothing here yet for this period.</p>
  return (
    <>
      <p className="m-readout" aria-live="polite"><small>{bar ? bar.name : `${label} · total`}</small><b>{text(bar ? bar.value : sum)}</b></p>
      <div className="m-chart">
        <div className="m-axis" aria-hidden="true"><span>{isMoney && '₹'}{compact(top)}</span><span>{isMoney && '₹'}{compact(top / 2)}</span><span>0</span></div>
        <div className="m-plot" ref={plot} role="img" aria-label={`Chart, ${text(sum)} in total. The values are in the list below.`}
          onPointerDown={pickAt} onPointerMove={(e) => (e.pointerType !== 'mouse' || e.buttons) && pickAt(e)}>
          {bars.map((b, i) => (
            <span key={b.from} className={bar && i !== picked ? 'dim' : ''}><i style={{ height: b.value ? `max(3px, ${(b.value / top) * 100}%)` : 0 }} /></span>
          ))}
        </div>
        <div className="m-ticks" aria-hidden="true">{bars.map((b) => <span key={b.from}>{b.tick}</span>)}</div>
      </div>
      <details className="m-more m-values">
        <summary>Show as list</summary>
        {filled.map((b) => <p key={b.from}>{b.name}<b>{text(b.value)}</b></p>)}
      </details>
    </>
  )
}

// "1–27 Nov", "29 Nov – 5 Dec" or, with the year, "1 Jan – 27 Dec 2025"
function rangeText(a, b, year) {
  const end = show(b, year ? { ...DAY, year: 'numeric' } : DAY)
  return a.getMonth() === b.getMonth() ? `${a.getDate()}–${end}` : `${show(a, DAY)} – ${end}`
}

// A round number for the top line whose half is round too
function niceTop(max) {
  if (max <= 2) return 2
  const unit = 10 ** Math.floor(Math.log10(max))
  return (unit === 1 ? [4, 6, 8, 10] : [1, 2, 3, 4, 5, 6, 8, 10]).find((s) => s * unit >= max) * unit
}

// The patients behind an amount, largest first
function PatientAmounts({ title, when, bills, allBills, field, patients }) {
  const [search, setSearch] = useState('')
  const { remind, sending, sentText } = useDueReminder()
  const owes = (id) => total(allBills.filter((b) => b.patient === id), 'due')
  const byId = new Map(patients.map((p) => [p.id, p])), sums = new Map()
  bills.forEach((b) => {
    if (b[field] <= 0) return
    const row = sums.get(b.patient) || { id: b.patient, name: byId.get(b.patient)?.name || 'Unknown patient', phone: byId.get(b.patient)?.phone, amount: 0, bills: 0 }
    sums.set(b.patient, { ...row, amount: row.amount + b[field], bills: row.bills + 1 })
  })
  const rows = [...sums.values()].sort((a, b) => b.amount - a.amount)
  const q = search.trim().toLowerCase()
  const [visible, moreButton] = useShowMore(rows.filter((r) => `${r.name} ${r.phone || ''}`.toLowerCase().includes(q)), q)
  return (
    <div className="admin-panel m-stats">
      <section className="m-hero">
        <div className="m-hero-main"><small>{title} · {when}</small><strong>{money(total(rows, 'amount'))}</strong></div>
        <p className="m-change">{plural(rows.length, 'patient')}{field === 'due' && rows.length > 0 ? ' · tap the green button to send a reminder' : ''}</p>
      </section>
      {rows.length > 0 && (
        <label className="m-search">
          <Search size={20} />
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or mobile" aria-label="Search patients" />
        </label>
      )}
      {!visible.length ? <p className="admin-empty">{rows.length ? 'No patients found.' : 'No amounts for this period.'}</p> : (
        <div className="m-cards">
          {visible.map((r) => (
            <div className="m-card" key={r.id}>
              <Link to={`/admin/patients/${r.id}?view=Billing`} className="m-card-main m-amount">
                <span className="m-card-text"><b>{r.name}</b><small>{(field === 'due' && sentText(r.id)) || plural(r.bills, 'bill')}</small></span>
                <strong>{money(r.amount)}</strong>
              </Link>
              {r.phone && <a className="m-round" href={`tel:${r.phone}`} aria-label={`Call ${r.name}`}><Phone size={20} /></a>}
              {r.phone && field === 'due' && (
                <button type="button" className="m-round m-round-wa" disabled={sending === r.id} aria-label={`Send ${r.name} a payment reminder on WhatsApp`}
                  onClick={() => remind({ ...r, due: owes(r.id) })}><MessageCircle size={20} /></button>
              )}
            </div>
          ))}
          {moreButton}
        </div>
      )}
    </div>
  )
}
