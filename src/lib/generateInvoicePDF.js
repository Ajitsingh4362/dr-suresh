// Invoice in the same prescription-pad letterhead as the patient report.
// Amounts use "Rs." because jsPDF's built-in fonts have no rupee sign.
import {
  W, M, FOOT_TOP, INDIGO, TEAL, INK, MUTED, LINE, WHITE, TINT,
  fmtDate, loadJsPDF, loadLogo, drawer, drawHeader, drawFooter, drawPortalStrip,
} from './pdfLetterhead'

const GREEN = [30, 130, 80]
const AMBER = [196, 128, 20]
const RED = [185, 50, 50]

const money = (n) => 'Rs. ' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })

export async function generateInvoicePDF({ patient, invoice, payments = [], autoPrint = false }) {
  const jsPDF = await loadJsPDF()
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const { font, text, wrap, fill, line } = drawer(doc)
  const logo = await loadLogo()
  patient = patient || {}

  const MAX_Y = FOOT_TOP - 6
  let y = drawHeader(doc, logo, false)
  drawFooter(doc, 'Thank you for choosing us')
  const need = (h) => {
    if (y + h > MAX_Y) {
      doc.addPage()
      y = drawHeader(doc, logo, true)
      drawFooter(doc, 'Thank you for choosing us')
    }
  }

  // ─── Title row: INVOICE + number, date, status ─────────
  y += 4
  text('INVOICE', M, y + 6, INDIGO, 'bold', 22)
  text('Invoice No.', W - M - 62, y + 1.5, MUTED, 'normal', 8)
  text(invoice.invoice_number || '-', W - M - 62, y + 6.5, INK, 'bold', 10.5)
  text('Date', W - M - 24, y + 1.5, MUTED, 'normal', 8)
  text(fmtDate(invoice.date || Date.now()), W - M - 24, y + 6.5, INK, 'bold', 10.5)
  if (invoice.status) {
    const st = String(invoice.status).toLowerCase()
    const color = st === 'paid' ? GREEN : st === 'partial' ? AMBER : RED
    const label = st === 'partial' ? 'PARTLY PAID' : st.toUpperCase()
    font('bold', 8.5)
    const bw = doc.getTextWidth(label) + 10
    doc.setFillColor(...color); doc.roundedRect(M + 48, y, bw, 7, 3.5, 3.5, 'F')
    text(label, M + 48 + bw / 2, y + 4.8, WHITE, 'bold', 8.5, { align: 'center' })
  }
  y += 12

  // ─── Bill to ───────────────────────────────────────────
  const boxH = 22
  doc.setDrawColor(...TEAL); doc.setLineWidth(0.6); doc.roundedRect(M, y, W - 2 * M, boxH, 4, 4, 'S')
  text('BILL TO', M + 5, y + 6, TEAL, 'bold', 8)
  text(patient.name || 'Patient', M + 5, y + 12.5, INK, 'bold', 13)
  const ageSex = [patient.age, patient.gender].filter(Boolean).join(' / ')
  text([patient.phone, ageSex, patient.email].filter(Boolean).join('   ·   '), M + 5, y + 18, MUTED, 'normal', 8.5)
  if (patient.address) {
    text('Address', W - M - 70, y + 6, TEAL, 'bold', 8)
    wrap(patient.address, W - M - 70, y + 11, 65, INK, 'normal', 8.5, 4)
  }
  y += boxH + 2
  y = drawPortalStrip(doc, patient, y)
  y += 4

  // ─── Items table ───────────────────────────────────────
  const xNo = M + 4, xDesc = M + 16, xAmt = W - M - 4
  const head = () => {
    doc.setFillColor(...INDIGO); doc.roundedRect(M, y, W - 2 * M, 8, 1.5, 1.5, 'F')
    text('#', xNo, y + 5.4, WHITE, 'bold', 8.5)
    text('TREATMENT / DESCRIPTION', xDesc, y + 5.4, WHITE, 'bold', 8.5)
    text('AMOUNT', xAmt, y + 5.4, WHITE, 'bold', 8.5, { align: 'right' })
    y += 8
  }
  head()
  const items = invoice.items || []
  items.forEach((item, i) => {
    font('normal', 9.5)
    const lines = doc.splitTextToSize(String(item.description || '-'), xAmt - xDesc - 35)
    const rowH = Math.max(9, lines.length * 4.6 + 4.4)
    if (y + rowH > MAX_Y) { need(rowH + 8); head() }
    if (i % 2 === 1) fill(M, y, W - 2 * M, rowH, TINT)
    text(String(i + 1), xNo, y + 6, MUTED, 'normal', 9)
    doc.setTextColor(...INK); font('normal', 9.5); doc.text(lines, xDesc, y + 6)
    text(money(item.amount), xAmt, y + 6, INK, 'bold', 9.5, { align: 'right' })
    y += rowH
  })
  line(M, y, W - M, y, INDIGO, 0.4)
  y += 6

  // ─── Totals ────────────────────────────────────────────
  const subtotal = items.reduce((s, it) => s + Number(it.amount || 0), 0)
  const discount = Number(invoice.discount_amount || 0)
  const total = Number(invoice.total_amount != null ? invoice.total_amount : subtotal - discount)
  const paid = Number(invoice.paid_amount || 0)
  const due = Math.max(total - paid, 0)

  need(48)
  const tx = W - M - 78, tv = W - M - 4
  const row = (label, value, color = INK, bold = false) => {
    text(label, tx, y, MUTED, bold ? 'bold' : 'normal', 9.5)
    text(value, tv, y, color, 'bold', bold ? 11 : 9.5, { align: 'right' })
    y += 6.5
  }
  const totalsTop = y
  if (discount > 0) {
    row('Subtotal', money(subtotal))
    row('Discount' + (invoice.discount_reason ? ' (' + invoice.discount_reason + ')' : ''), '- ' + money(discount), GREEN)
  }
  row('Total', money(total), INK, true)
  row('Paid', money(paid), GREEN)
  y += 1
  doc.setFillColor(...(due > 0 ? [252, 238, 236] : [232, 246, 238]))
  doc.roundedRect(tx - 4, y - 5.5, tv - tx + 8, 10, 2, 2, 'F')
  text('Balance Due', tx, y + 1, INK, 'bold', 10.5)
  text(money(due), tv, y + 1, due > 0 ? RED : GREEN, 'bold', 12, { align: 'right' })
  y += 10

  // Left of the totals: amount in short + thanks
  text(due > 0 ? 'Please pay the balance at your next visit.' : 'Fully paid. Thank you!', M, totalsTop, due > 0 ? RED : GREEN, 'bold', 9.5)
  text('Payment by cash / UPI / card at the clinic.', M, totalsTop + 6, MUTED, 'normal', 8.5)

  // ─── Payment history (installments) ────────────────────
  const pays = [...(payments || [])].sort((a, b) => new Date(a.paid_on || 0) - new Date(b.paid_on || 0))
  if (pays.length) {
    y += 4
    need(20)
    text('PAYMENTS RECEIVED', M, y, TEAL, 'bold', 9)
    y += 3
    line(M, y, W - M, y, TEAL, 0.4)
    y += 5
    pays.forEach((p) => {
      need(7)
      text(fmtDate(p.paid_on), M + 2, y, INK, 'normal', 9)
      if (p.note) text(p.note, M + 32, y, MUTED, 'normal', 8.5)
      text(money(p.amount), W - M - 4, y, GREEN, 'bold', 9, { align: 'right' })
      y += 6
    })
  }

  // ─── Notes ─────────────────────────────────────────────
  if (invoice.notes) {
    y += 4
    need(16)
    text('NOTES', M, y, TEAL, 'bold', 9)
    y = wrap(invoice.notes, M, y + 5.5, W - 2 * M, INK, 'normal', 9, 4.6)
  }

  // ─── Signature ─────────────────────────────────────────
  // at the bottom of the page, or on a new page if the content is that long
  if (y + 14 > MAX_Y) need(30)
  y = Math.max(y + 14, MAX_Y - 8)
  line(W - M - 55, y, W - M, y, INK, 0.3)
  text('Authorised Signatory', W - M - 27.5, y + 4.5, MUTED, 'normal', 8.5, { align: 'center' })
  text('This is a computer-generated invoice.', M, y + 4.5, MUTED, 'italic', 7.5)

  const filename = 'UMDC-Invoice-' + (invoice.invoice_number || Date.now()) + '-' + (patient.name || 'Patient').replace(/\s+/g, '-') + '.pdf'
  if (autoPrint) {
    const url = URL.createObjectURL(doc.output('blob'))
    const win = window.open(url, '_blank')
    if (win) win.onload = () => setTimeout(() => win.print(), 500)
  } else {
    doc.save(filename)
  }
}
