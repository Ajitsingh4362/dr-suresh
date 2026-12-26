// Phone home screen: today's numbers, four large icons for everyday work and a
// small icon for every other section.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Archive, BellRing, CalendarCheck, ChevronRight, DatabaseBackup, CalendarDays, ChartColumn, CircleQuestionMark, Download, Globe, Image as ImageIcon,
  LogOut, Megaphone, MessageCircle, MonitorSmartphone, Newspaper, NotebookPen, Pill, Star, UserPlus, Users,
} from 'lucide-react'
import { useCachedState } from '../lib/pageCache'
import { isoDate } from '../lib/dates'
import { NOTIFIER_URL, supabase } from '../lib/supabase'
import { alertStatus } from '../lib/alerts'

async function loadToday() {
  const today = isoDate()
  const [appts, pending, payments] = await Promise.all([
    supabase.from('appointments').select('id, status').eq('preferred_date', today),
    supabase.from('appointments').select('id').eq('status', 'pending'),
    supabase.from('patient_invoice_payments').select('amount').eq('paid_on', today),
  ])
  if (appts.error || pending.error || payments.error) return null
  return {
    appointments: appts.data.filter((a) => a.status !== 'cancelled').length,
    pending: pending.data.length,
    income: payments.data.reduce((sum, p) => sum + Number(p.amount || 0), 0),
  }
}

async function loadWhatsApp() {
  try {
    const res = await fetch(`${NOTIFIER_URL}/status`)
    return (await res.json()).connected ? 'Connected' : 'Not connected'
  } catch {
    return 'Not reachable'
  }
}

export default function MobileHome({ canInstall, installApp, onLogout }) {
  const [today, setToday] = useCachedState('m-home-today', null)
  const [whatsapp, setWhatsapp] = useCachedState('m-home-whatsapp', '')
  const [alerts, setAlerts] = useState('')

  useEffect(() => {
    let open = true
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      loadToday().then((t) => { if (open && t) setToday(t) })
      loadWhatsApp().then((s) => { if (open) setWhatsapp(s) })
      alertStatus().then((s) => { if (open) setAlerts(s) }).catch(() => {})
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('new-appointment', refresh)
    return () => {
      open = false
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('new-appointment', refresh)
    }
  }, [setToday, setWhatsapp])

  const big = (to, Icon, color, label, note, badge) => (
    <Link to={to} className={`m-big m-${color}`}>
      {badge > 0 && <em>{badge}</em>}
      <Icon size={44} strokeWidth={1.8} />
      <span><b>{label}</b><small>{note || '\u00A0'}</small></span>
    </Link>
  )
  const face = (Icon, color, label) => <><i className={`m-${color}`}><Icon size={28} strokeWidth={1.9} /></i>{label}</>
  const small = (to, Icon, color, label) => <Link to={to} className="m-small">{face(Icon, color, label)}</Link>

  return (
    <div className="m-homescreen">
      <div className="m-today">
        <p><b>{today ? today.appointments : '–'}</b>Appts today</p>
        <p><b>{today ? today.pending : '–'}</b>To confirm</p>
        <p><b>{today ? `₹${today.income.toLocaleString('en-IN')}` : '–'}</b>Income today</p>
      </div>

      {['off', 'install', 'blocked'].includes(alerts) && (
        <Link to="alerts" className="m-alertbar"><BellRing size={22} /><span><b>Turn on appointment alerts</b>Get a notification with sound</span><ChevronRight size={20} /></Link>
      )}

      <div className="m-bigs">
        {big('patients', Users, 'blue', 'Patients', 'Search and open')}
        {big('appointments', CalendarCheck, 'orange', 'Appointments', today ? (today.pending ? `${today.pending} to confirm` : 'All confirmed') : '', today?.pending)}
        {big('patients/new', UserPlus, 'teal', 'Add Patient', 'New registration')}
        {big('whatsapp', MessageCircle, 'green', 'WhatsApp', whatsapp)}
      </div>

      <div className="m-smalls">
        {small('calendar', CalendarDays, 'red', 'Calendar')}
        {small('analytics', ChartColumn, 'indigo', 'Analytics')}
        {small('templates', Pill, 'teal', 'Rx Templates')}
        {small('old-patients', Archive, 'amber', 'Old Patients')}
        {small('notes', NotebookPen, 'amber', 'My Notes')}
        {small('gallery', ImageIcon, 'plum', 'Gallery')}
        {small('testimonials', Star, 'orange', 'Testimonials')}
        {small('posts', Newspaper, 'indigo', 'Blog Posts')}
        {small('faq', CircleQuestionMark, 'sky', 'FAQ')}
        {small('settings', Megaphone, 'plum', 'Popup')}
        {small('alerts', BellRing, 'red', 'Alerts')}
        {small('backup', DatabaseBackup, 'green', 'Backup')}
        {small('devices', MonitorSmartphone, 'slate', 'Devices')}
        <a href="/" target="_blank" rel="noreferrer" className="m-small">{face(Globe, 'slate', 'View Site')}</a>
        {canInstall && <button type="button" className="m-small" onClick={installApp}>{face(Download, 'slate', 'Install App')}</button>}
        <button type="button" className="m-small" onClick={() => { if (window.confirm('Log out of the admin panel?')) onLogout() }}>{face(LogOut, 'red', 'Logout')}</button>
      </div>
    </div>
  )
}
