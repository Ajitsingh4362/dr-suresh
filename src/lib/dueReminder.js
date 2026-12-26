// "Please pay the rest" message on WhatsApp, sent by hand from a list of dues
import { useState } from 'react'
import { isoDate } from './dates'
import { sendWhatsApp } from './whatsapp'
import { dueReminderMsg } from './whatsappMessages'

// Only patient ids and dates, so nobody is reminded twice by mistake
const KEY = 'admin_due_reminders'
const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {} } catch { return {} } }

export function useDueReminder() {
  const [sent, setSent] = useState(saved)
  const [sending, setSending] = useState(null)

  // `due` is everything the patient still owes, not only this period's part
  async function remind({ id, name, phone, due }) {
    const today = isoDate()
    const again = sent[id] === today ? 'A reminder was already sent today.\n\n' : ''
    if (!window.confirm(`${again}Send a payment reminder to ${name} on WhatsApp?\n\nTotal due: ₹${Math.round(due).toLocaleString('en-IN')}`)) return
    setSending(id)
    const res = await sendWhatsApp({ number: phone, name, type: 'payment_reminder', message: dueReminderMsg({ name, due }) })
    setSending(null)
    if (!res.ok) { alert(`The reminder was not sent:\n\n${res.error}`); return }
    setSent((old) => {
      const now = { ...old, [id]: today }
      try { localStorage.setItem(KEY, JSON.stringify(now)) } catch { /* only a note */ }
      return now
    })
  }
  const sentText = (id) => sent[id] && `Reminder sent ${sent[id] === isoDate() ? 'today' : new Date(`${sent[id]}T00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`
  return { remind, sending, sentText }
}
