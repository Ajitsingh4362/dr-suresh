import { Link } from 'react-router-dom'
import Icon from './Icon'
import { NAP } from '../data/clinic'

// Phones only (CSS hides it above 768px): a bar fixed to the bottom of the
// screen with the three things patients want — Call, WhatsApp, Book.
// Call/WhatsApp clicks are tracked for Google Ads as button_location
// "mobile_bar" by the global listener in src/lib/analytics.js.
export default function MobileActionBar() {
  const msg = encodeURIComponent("Hello, I'd like to book an appointment at Usha Multi Speciality Dental Clinic.")
  return (
    <nav className="action-bar" aria-label="Contact the clinic" data-track-location="mobile_bar">
      <a href={`tel:${NAP.phoneE164}`} className="ab-call">
        <Icon name="phone" size={22} />
        Call
      </a>
      <a href={`https://wa.me/${NAP.whatsapp}?text=${msg}`} target="_blank" rel="noopener noreferrer" className="ab-wa">
        <Icon name="whatsapp" size={22} />
        WhatsApp
      </a>
      <Link to="/contact#book" className="ab-book">
        <Icon name="calendar" size={22} />
        Book
      </Link>
    </nav>
  )
}
