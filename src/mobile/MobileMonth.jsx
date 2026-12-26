// Month view on a phone: a small grid with a dot per booking (up to three);
// tapping a day lists that day's appointments below it.
import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { isoDate } from '../lib/dates'

export default function MobileMonth({ days, dayNames, apptsFor, colors, onSelect }) {
  const [picked, setPicked] = useState(isoDate())
  const day = days.find((d) => d && isoDate(d) === picked)
  const list = day ? [...apptsFor(day)].sort((a, b) => minutes(a.preferred_time) - minutes(b.preferred_time)) : []
  return (
    <>
      <div className="m-month">
        {dayNames.map((n) => <span key={n} className="m-month-name">{n.slice(0, 3)}</span>)}
        {days.map((d, i) => {
          if (!d) return <span key={`e${i}`} />
          const iso = isoDate(d), appts = apptsFor(d)
          return (
            <button type="button" key={iso} className={`${iso === picked ? 'on' : ''}${iso === isoDate() ? ' today' : ''}`} aria-pressed={iso === picked}
              aria-label={`${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}, ${appts.length} appointments`} onClick={() => setPicked(iso)}>
              {d.getDate()}
              <span>{appts.slice(0, 3).map((a) => <i key={a.id} style={{ background: colors[a.status]?.dot }} />)}</span>
            </button>
          )
        })}
      </div>
      <h2 className="m-day-title">{day ? `${day.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })} · ${list.length}` : 'Tap a day to see its appointments'}</h2>
      {day && !list.length && <p className="admin-empty">No appointments on this day.</p>}
      {list.length > 0 && (
        <div className="m-list m-day">
          {list.map((a) => (
            <button type="button" key={a.id} onClick={() => onSelect(a)}>
              <i style={{ background: colors[a.status]?.dot }} />
              <b>{a.name}<small>{[a.preferred_time, a.service, a.status].filter(Boolean).join(' · ')}</small></b>
              <ChevronRight size={19} />
            </button>
          ))}
        </div>
      )}
    </>
  )
}

// "11:00 AM" -> minutes since midnight; no time goes last
function minutes(t) {
  const m = /(\d+):(\d+)\s*(AM|PM)?/i.exec(t || '')
  if (!m) return 1e4
  return (Number(m[1]) % 12 + (/pm/i.test(m[3] || '') || (!m[3] && m[1] >= 12) ? 12 : 0)) * 60 + Number(m[2])
}
