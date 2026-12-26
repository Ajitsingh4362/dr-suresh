// Sending WhatsApp messages from the admin panel, through the clinic's own
// WhatsApp service (whatsapp-notifier/ on Render, see NOTIFIER_URL).
import { notifierFetch } from './supabase'

// "98765 43210" / "+91-9876543210" -> "919876543210"
export function cleanPhone(phone) {
  let p = (phone || '').replace(/[^\d]/g, '')
  if (p.length === 10) p = '91' + p
  return p
}

export function waLink(phone, message) {
  return `https://wa.me/${cleanPhone(phone)}${message ? `?text=${encodeURIComponent(message)}` : ''}`
}

// Resolves to { ok, error }; it never throws
export async function sendWhatsApp({ number, message, type = 'manual', name }) {
  const phone = cleanPhone(number)
  if (phone.length < 12) return { ok: false, error: `Invalid phone number: "${number}"` }
  try {
    const res = await notifierFetch('/notify', { method: 'POST', body: JSON.stringify({ number: phone, message, type, name }) })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`)
    return { ok: true }
  } catch (err) {
    console.warn('WhatsApp message failed:', err)
    return { ok: false, error: err.message }
  }
}
