// Patient report, laid out like the clinic's printed prescription pad:
//   page 1  = the latest visit (patient box, C/C, O/E, diagnosis, next
//             appointment on the left, Rx on the right, advice, services)
//   page 2+ = earlier visits and medical history, same header style.
// BP, Sugar and Diagnosis have no field in the admin panel yet, so they are
// printed as blank lines for the doctor to fill in by pen.
// Text is English only: jsPDF's built-in fonts can't shape Hindi (matras
// and conjuncts would print broken).

import {
  W, H, M, FOOT_TOP, INDIGO, TEAL, GOLD, INK, MUTED, LINE, WHITE, TINT,
  fmtDate, loadJsPDF, loadLogo, drawer, drawHeader, drawFooter, drawPortalStrip,
} from './pdfLetterhead'

const ADVICE = [
  'After extraction: keep the gauze pressed for 30-45 minutes. No rinsing, spitting or drinking with a straw for 24 hours.',
  'Do not eat for 2 hours; then take soft, cool or normal food. Avoid hot, spicy food, smoking and alcohol for 48 hours.',
  'Root canal: do not eat for 1-2 hours (until the numbness wears off) and do not chew hard food with the treated tooth.',
  'Take medicines on time. Contact us at once if there is heavy bleeding, severe pain or swelling.',
]

const SERVICES = ['Dental Implant', 'Root Canal', 'Crowns & Bridges', 'Cosmetic Dentistry', 'Braces & Aligners',
  'Teeth Whitening', 'Scaling & Polishing', 'Pediatric Dentistry', 'Oral Surgery']

export async function generatePatientPDF({ patient, medical, consultations, autoPrint = false }) {
  const jsPDF = await loadJsPDF()
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })

  medical = medical || {}
  const visits = [...(consultations || [])].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))
  const latest = visits[0] || null

  // ─── drawing helpers ───────────────────────────────────
  const { font, text, wrap, fill, line } = drawer(doc)
  // A label followed by its value on a dotted-free underline, like the pad
  const field = (label, value, x, y, w) => {
    text(label, x, y, TEAL, 'normal', 9)
    font('normal', 9)
    const lw = doc.getTextWidth(label) + 1.5
    line(x + lw, y + 1, x + w, y + 1)
    if (value) {
      doc.setTextColor(...INK); font('bold', 9.5)
      const parts = doc.splitTextToSize(String(value), w - lw - 4)
      doc.text(parts[0] + (parts.length > 1 ? '...' : ''), x + lw + 1, y - 0.3)
    }
  }

  const logo = await loadLogo()
  const header = (compact) => drawHeader(doc, logo, compact)
  const footer = () => drawFooter(doc)

  // ─── PAGE 1: the pad ───────────────────────────────────
  let y = header(false)

  // Patient box
  const pbH = 30
  doc.setDrawColor(...TEAL); doc.setLineWidth(0.6); doc.roundedRect(M, y, W - 2 * M, pbH, 4, 4, 'S')
  const ageSex = [patient.age, patient.gender].filter(Boolean).join(' / ')
  const visitDate = fmtDate(latest ? latest.date : new Date())
  const mh = [medical.past_medical_history, medical.allergies ? 'Allergy: ' + medical.allergies : '', medical.current_medications ? 'Medicines: ' + medical.current_medications : '']
    .filter(Boolean).join(' | ')
  const iw = W - 2 * M - 8, ix = M + 4
  field('Name :', patient.name, ix, y + 8, iw * 0.55)
  field('Age / Sex :', ageSex, ix + iw * 0.57, y + 8, iw * 0.2)
  field('Date :', visitDate, ix + iw * 0.79, y + 8, iw * 0.21)
  field('M/H :', mh, ix, y + 16.5, iw * 0.55)
  field('Mobile :', patient.phone, ix + iw * 0.57, y + 16.5, iw * 0.43)
  field('BP :', '', ix, y + 25, iw * 0.24)
  field('Sugar :', '', ix + iw * 0.26, y + 25, iw * 0.26)
  field('Address :', patient.address, ix + iw * 0.54, y + 25, iw * 0.46)
  y += pbH + 2
  // Patient portal login, so the patient can see reports and bills online
  y = drawPortalStrip(doc, patient, y)

  // Body: left notes column | right Rx
  const bodyTop = y + 3
  const adviceTop = FOOT_TOP - 50 // advice + services block sits above the footer
  const leftW = 62
  const rx = M + leftW + 6
  line(M + leftW + 2, bodyTop, M + leftW + 2, adviceTop - 4, INDIGO, 0.4)

  const blocks = [
    ['CHIEF COMPLAINT (C/C)', (latest && latest.chief_complaint) || medical.chief_complaint],
    ['CLINICAL FINDINGS (O/E)', latest && latest.observations],
    ['PROVISIONAL DIAGNOSIS', ''],
    ['NEXT APPOINTMENT', latest && latest.follow_up_date ? fmtDate(latest.follow_up_date, { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }) : ''],
  ]
  const blockH = (adviceTop - 4 - bodyTop) / blocks.length
  blocks.forEach(([title, value], i) => {
    const by = bodyTop + i * blockH
    text(title, M + leftW / 2, by + 5, TEAL, 'bold', 8.5, { align: 'center' })
    if (value) {
      // show the value, capped to the block's space
      doc.setTextColor(...INK); font('normal', 8.5)
      const maxLines = Math.max(1, Math.floor((blockH - 11) / 4.2))
      let lines = doc.splitTextToSize(String(value), leftW - 6)
      if (lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] += ' ...' }
      doc.text(lines, M + 3, by + 11)
    } else {
      // blank lines to write on
      for (let ly = by + 13; ly < by + blockH - 3; ly += 7) line(M + 3, ly, M + leftW - 3, ly)
    }
    if (i < blocks.length - 1) line(M, by + blockH, M + leftW, by + blockH, LINE, 0.3)
  })

  // Rx
  text('Rx', rx, bodyTop + 7, INDIGO, 'bold', 18)
  text('PRESCRIPTION', rx + 11, bodyTop + 6.5, TEAL, 'bold', 9)
  line(rx + 38, bodyTop + 7, W - M, bodyTop + 7)
  if (latest && latest.prescription) {
    let ry = bodyTop + 15
    doc.setTextColor(...INK); font('normal', 10)
    const rxLines = doc.splitTextToSize(String(latest.prescription), W - M - rx - 2)
    const maxRx = Math.floor((adviceTop - 6 - ry) / 5.6)
    const shown = rxLines.slice(0, maxRx)
    doc.text(shown, rx + 2, ry, { lineHeightFactor: 1.6 })
    if (rxLines.length > maxRx) text('(continued on the next page)', rx + 2, adviceTop - 6, MUTED, 'italic', 8)
  }
  if (latest && latest.consultation_type) text('Visit type: ' + latest.consultation_type, W - M, bodyTop + 13, MUTED, 'normal', 7.5, { align: 'right' })

  // Advice
  let ay = adviceTop
  line(M, ay, W - M, ay, TEAL, 0.4)
  doc.setFillColor(...TEAL); doc.roundedRect(W / 2 - 13, ay - 3, 26, 6, 3, 3, 'F')
  text('ADVICE', W / 2, ay + 1.2, WHITE, 'bold', 8.5, { align: 'center' })
  ay += 7
  ADVICE.forEach((a) => {
    doc.setDrawColor(...MUTED); doc.setLineWidth(0.25); doc.rect(M + 1, ay - 2.6, 2.6, 2.6, 'S')
    ay = wrap(a, M + 6, ay, W - 2 * M - 6, INK, 'normal', 7.8, 3.6) + 0.6
  })

  // Services
  ay += 2.5
  line(M, ay, W - M, ay, TEAL, 0.4)
  doc.setFillColor(...TEAL); doc.roundedRect(W / 2 - 18, ay - 3, 36, 6, 3, 3, 'F')
  text('OUR SERVICES', W / 2, ay + 1.2, WHITE, 'bold', 8.5, { align: 'center' })
  ay += 7.5
  const sw = (W - 2 * M) / SERVICES.length
  SERVICES.forEach((s, i) => {
    const sx = M + i * sw + sw / 2
    doc.setTextColor(...INK); font('normal', 7)
    doc.text(doc.splitTextToSize(s, sw - 2), sx, ay, { align: 'center' })
    if (i) line(M + i * sw, ay - 3, M + i * sw, ay + 5, LINE, 0.25)
  })
  footer()

  // ─── PAGE 2+: rest of the prescription, earlier visits, history ───
  const rxOverflow = (() => {
    if (!latest || !latest.prescription) return null
    font('normal', 10)
    const rxLines = doc.splitTextToSize(String(latest.prescription), W - M - rx - 2)
    const maxRx = Math.floor((adviceTop - 6 - (bodyTop + 15)) / 5.6)
    return rxLines.length > maxRx ? rxLines.slice(maxRx) : null
  })()
  const earlier = visits.slice(1, 11)
  const medItems = [
    ['Past medical history', medical.past_medical_history],
    ['Family history', medical.family_history],
    ['Allergies', medical.allergies],
    ['Current medicines', medical.current_medications],
    ['Blood group', patient.blood_group],
  ].filter((r) => r[1])

  if (rxOverflow || earlier.length || medItems.length) {
    const MAX_Y = FOOT_TOP - 6
    const newPage = () => { doc.addPage(); y = header(true); footer() }
    const need = (h) => { if (y + h > MAX_Y) newPage() }
    const section = (title) => {
      need(16)
      doc.setFillColor(...INDIGO); doc.roundedRect(M, y, W - 2 * M, 7, 1.5, 1.5, 'F')
      text(title, M + 4, y + 4.8, WHITE, 'bold', 9)
      y += 12
    }
    newPage()
    text(patient.name || 'Patient', M, y, INK, 'bold', 12)
    const pw2 = String(patient.phone || '').replace(/\D/g, '').slice(-4)
    text([ageSex, patient.phone, patient.patient_code ? 'ID: ' + patient.patient_code : '', patient.patient_code && pw2.length === 4 ? 'Password: ' + pw2 : ''].filter(Boolean).join('   ·   '), W - M, y, MUTED, 'normal', 8.5, { align: 'right' })
    y += 8

    if (rxOverflow) {
      section('PRESCRIPTION (continued) - ' + visitDate)
      rxOverflow.forEach((l) => { need(6); text(l, M + 4, y, INK, 'normal', 10); y += 5.6 })
      y += 3
    }

    if (medItems.length) {
      section('MEDICAL HISTORY')
      medItems.forEach(([k, v]) => {
        need(10)
        text(k, M + 4, y, TEAL, 'bold', 8.5)
        y = wrap(v, M + 48, y, W - 2 * M - 48, INK, 'normal', 9, 4.6) + 2
      })
      y += 2
    }

    if (earlier.length) {
      section('EARLIER VISITS')
      earlier.forEach((c) => {
        need(18)
        const top = y
        text(fmtDate(c.date), M + 4, y + 1, INDIGO, 'bold', 9.5)
        if (c.consultation_type) text(c.consultation_type, M + 34, y + 1, MUTED, 'normal', 8)
        if (c.follow_up_date) text('Next: ' + fmtDate(c.follow_up_date), W - M - 2, y + 1, TEAL, 'bold', 8, { align: 'right' })
        y += 6
        if (c.chief_complaint) y = wrap('C/C: ' + c.chief_complaint, M + 4, y, W - 2 * M - 8, INK, 'normal', 8.8, 4.4) + 0.8
        if (c.observations) y = wrap('O/E: ' + c.observations, M + 4, y, W - 2 * M - 8, MUTED, 'normal', 8.5, 4.4) + 0.8
        if (c.prescription) {
          doc.setTextColor(...INK); font('normal', 8.8)
          const lines = doc.splitTextToSize(String(c.prescription), W - 2 * M - 18)
          need(lines.length * 4.4 + 4)
          fill(M + 3, y - 3.4, W - 2 * M - 6, lines.length * 4.4 + 3, TINT)
          text('Rx', M + 5, y, INDIGO, 'bold', 9)
          doc.setTextColor(...INK); font('normal', 8.8); doc.text(lines, M + 13, y)
          y += lines.length * 4.4 + 1
        }
        line(M, y + 1.5, W - M, y + 1.5, LINE, 0.2)
        line(M + 1, top - 3.5, M + 1, y, GOLD, 0.8)
        y += 6
      })
      if (visits.length > 11) { need(8); text('... and ' + (visits.length - 11) + ' older visits', M + 4, y, MUTED, 'italic', 8.5) }
    }
  }

  // Page numbers
  const total = doc.getNumberOfPages()
  if (total > 1) {
    for (let p = 1; p <= total; p++) {
      doc.setPage(p)
      text('Page ' + p + ' of ' + total, W - M, FOOT_TOP - 2, MUTED, 'normal', 7, { align: 'right' })
    }
  }

  const filename = 'UMDC-Report-' + (patient.name || 'Patient').replace(/\s+/g, '-') + '-' + new Date().toISOString().split('T')[0] + '.pdf'
  if (autoPrint) {
    const url = URL.createObjectURL(doc.output('blob'))
    const win = window.open(url, '_blank')
    if (win) win.onload = () => setTimeout(() => win.print(), 500)
  } else {
    doc.save(filename)
  }
}

// Blob export for WhatsApp sharing
export async function generatePatientPDFBlob({ patient, medical, consultations }) {
  await generatePatientPDF({ patient, medical, consultations })
}
