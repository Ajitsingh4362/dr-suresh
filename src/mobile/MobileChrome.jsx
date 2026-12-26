// The bars around every page on a phone: the top bar (back button, title,
// bell) and the bottom dock. The home screen has its own heading, no dock.
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { CalendarCheck, ChevronLeft, House, MessageCircle, Plus, Users } from 'lucide-react'

const TITLES = {
  analytics: 'Analytics', calendar: 'Calendar', patients: 'Patients', 'old-patients': 'Old Patients',
  appointments: 'Appointments', templates: 'Rx Templates', testimonials: 'Testimonials',
  posts: 'Blog Posts', gallery: 'Gallery', faq: 'FAQ', settings: 'Popup Settings',
  notes: 'My Notes', whatsapp: 'WhatsApp', devices: 'Devices', alerts: 'Alerts', backup: 'Backup',
}

// Parts of a patient's profile, opened with ?view=... so the phone's own back
// button returns to the profile.
export const PROFILE_VIEWS = {
  Overview: 'Patient Details', 'Medical History': 'Medical History', Consultations: 'Visits & Rx',
  Billing: 'Bills & Payments', Notes: 'Notes', Documents: 'X-rays & Reports', Appointments: 'Appointments',
}

export const isHomePath = (pathname) => /^\/admin\/?$/.test(pathname)

function pageInfo({ pathname, search }) {
  const [, , section, sub] = pathname.split('/')
  if (section === 'patients' && sub === 'new') return { title: 'Add Patient', parent: '/admin/patients' }
  if (section === 'patients' && sub) {
    const view = PROFILE_VIEWS[new URLSearchParams(search).get('view')]
    return view ? { title: view, parent: pathname } : { title: 'Patient', parent: '/admin/patients' }
  }
  if (section === 'posts' && sub) return { title: 'Blog Post', parent: '/admin/posts' }
  if (section === 'analytics' && new URLSearchParams(search).has('list')) return { title: 'Amounts', parent: pathname }
  return { title: TITLES[section] || 'Admin', parent: '/admin' }
}

export function MobileTopBar({ bell }) {
  const location = useLocation()
  const navigate = useNavigate()

  if (isHomePath(location.pathname)) {
    return (
      <header className="m-homebar">
        <img src="/usha-dental-logo-sm.webp" alt="" />
        <div>
          <h1>Usha Multi Speciality Dental Clinic</h1>
          <p>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        </div>
        {bell}
      </header>
    )
  }

  const { title, parent } = pageInfo(location)
  // Same as the phone's back button; a page opened directly goes to its parent
  const back = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate(parent, { replace: true }))
  return (
    <header className="m-topbar">
      <button type="button" className="m-back" onClick={back}><ChevronLeft size={24} strokeWidth={2.4} />Back</button>
      <h1>{title}</h1>
      {bell}
    </header>
  )
}

export function MobileDock() {
  const item = (to, Icon, label, end) => (
    <NavLink to={to} end={end} className={({ isActive }) => (isActive ? 'on' : '')}>
      <Icon size={23} /><span>{label}</span>
    </NavLink>
  )
  return (
    <nav className="m-dock" aria-label="Main">
      {item('/admin', House, 'Home', true)}
      {item('/admin/patients', Users, 'Patients')}
      <NavLink to="/admin/patients/new" className="m-dock-plus" aria-label="Add patient"><Plus size={28} strokeWidth={2.4} /></NavLink>
      {item('/admin/appointments', CalendarCheck, 'Appts')}
      {item('/admin/whatsapp', MessageCircle, 'WhatsApp')}
    </nav>
  )
}
