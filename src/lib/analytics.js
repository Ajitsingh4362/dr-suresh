// Google Ads / GA4 conversion tracking.
// The gtag.js script itself is loaded once in index.html (G-Q1FZJKCKHX) —
// this file never adds it again, it only sends events through it.

// Send a GA4 event. Safe to call anytime: if gtag hasn't loaded (ad blocker,
// slow network, local dev) nothing happens and nothing throws.
export function trackEvent(name, params = {}) {
  try {
    if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
      window.gtag('event', name, params)
    }
  } catch (_) {
    // tracking must never break the site
  }
}

// Clinic staff (admin panel) and logged-in patients (patient dashboard) also
// click call/WhatsApp links — those are not new leads from ads, so they are
// not counted.
const EXCLUDED_PATHS = ['/admin', '/patient-dashboard']

const WHATSAPP_RE = /^(https?:\/\/)?(wa\.me|api\.whatsapp\.com|web\.whatsapp\.com|chat\.whatsapp\.com)\b|^whatsapp:/i

// Where on the page the clicked link is: an explicit data-track-location on
// the link (or a parent) wins; otherwise header / footer; otherwise the page.
function buttonLocation(link) {
  const tagged = link.closest('[data-track-location]')
  if (tagged) return tagged.getAttribute('data-track-location')
  if (link.closest('footer')) return 'footer'
  if (link.closest('nav, header, aside')) return 'header'
  const path = window.location.pathname.replace(/\/+$/, '')
  if (path === '') return 'home_page'
  const first = path.split('/')[1] || 'page'
  return `${first.replace(/[^a-z0-9]+/gi, '_')}_page`
}

let installed = false

// One click listener on the whole document (capture phase), so every call /
// WhatsApp link is covered — on every route, including links added later or
// inside blog content — without touching the links themselves. It only
// reads the click; it never calls preventDefault, so the call / WhatsApp
// opens exactly as before. Installing twice is a no-op (no double events).
export function installClickTracking() {
  if (installed || typeof document === 'undefined') return
  installed = true
  document.addEventListener('click', (e) => {
    try {
      const link = e.target && e.target.closest && e.target.closest('a[href]')
      if (!link) return
      if (EXCLUDED_PATHS.some(p => window.location.pathname.startsWith(p))) return
      const href = link.getAttribute('href') || ''
      let name = null
      if (/^tel:/i.test(href)) name = 'phone_call_click'
      else if (WHATSAPP_RE.test(href)) name = 'whatsapp_click'
      if (!name) return
      trackEvent(name, {
        link_url: href,
        button_location: buttonLocation(link),
      })
    } catch (_) {}
  }, true)
}
