// Shared letterhead for the clinic's PDFs (patient report, invoice), in the
// style of the printed prescription pad: logo + indigo name, tagline pill,
// both doctors with their degrees, contact box, address, and an indigo
// footer band. English only: jsPDF's built-in fonts can't shape Hindi.

export const W = 210
export const H = 297
export const M = 12
export const FOOT_TOP = H - 17 // the indigo footer band starts here

export const INDIGO = [57, 63, 151]
export const TEAL = [29, 107, 101]
export const GOLD = [226, 167, 46]
export const INK = [31, 35, 64]
export const MUTED = [95, 100, 120]
export const LINE = [170, 176, 196]
export const WHITE = [255, 255, 255]
export const TINT = [238, 246, 245]

export const PHONE_1 = '06226-796512'
export const PHONE_2 = '89873 67274'
export const EMAIL = 'ushadentalclinic@gmail.com'
export const SITE = 'www.ushadental.com'
const ADDRESS = 'Mata Vaishno Mandir Road, Bhavdepur Chowk (near Shankar Mandir), Sitamarhi - 843302, Bihar'

const DOCTORS = [
  {
    name: 'Dr. Suresh Kumar',
    degree: 'BDS, PGCOI (Oral Implantology)',
    lines: [
      'BDS (Govt. Dental College & Hospital, Mumbai)',
      'Post Graduate in Oral Implantology',
      '(Maulana Azad Institute of Dental Sciences, New Delhi)',
      'Former Dental Surgeon (St. George Hospital, Mumbai)',
    ],
  },
  {
    name: 'Dr. Preeti Rajguru',
    degree: 'BDS, MDS (Master of Dental Surgery)',
    lines: [
      'MDS (Govt. Dental College & Research Institute, Bengaluru)',
      'BDS (Govt. Dental College & Hospital, Mumbai)',
      'Ex-Resident (YCM, Pune)',
    ],
  },
]

export const fmtDate = (d, opts = { day: '2-digit', month: 'short', year: 'numeric' }) =>
  d ? new Date(d).toLocaleDateString('en-IN', opts) : ''

export async function loadJsPDF() {
  if (!window.jspdf) {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'
      script.onload = resolve
      script.onerror = reject
      document.head.appendChild(script)
    })
  }
  return window.jspdf.jsPDF
}

export async function loadImage(url) {
  try {
    const blob = await (await fetch(url)).blob()
    return await new Promise((res) => {
      const r = new FileReader()
      r.onload = () => res(r.result)
      r.readAsDataURL(blob)
    })
  } catch (_) {
    return null
  }
}

export const loadLogo = () => loadImage('/usha-pad-logo.jpg')

// Small drawing helpers bound to one jsPDF document
export function drawer(doc) {
  const font = (style, size) => { doc.setFont('helvetica', style); doc.setFontSize(size) }
  const text = (s, x, y, color, style, size, opts = {}) => {
    if (s === undefined || s === null || s === '') return
    doc.setTextColor(...color); font(style, size); doc.text(String(s), x, y, opts)
  }
  const wrap = (s, x, y, w, color, style, size, lh) => {
    if (!s) return y
    doc.setTextColor(...color); font(style, size)
    const lines = doc.splitTextToSize(String(s), w)
    doc.text(lines, x, y)
    return y + lines.length * lh
  }
  const fill = (x, y, w, h, c) => { doc.setFillColor(...c); doc.rect(x, y, w, h, 'F') }
  const line = (x1, y1, x2, y2, c = LINE, w = 0.25) => { doc.setDrawColor(...c); doc.setLineWidth(w); doc.line(x1, y1, x2, y2) }
  return { font, text, wrap, fill, line }
}

// Full letterhead (page 1): returns the y where content can start.
// Compact header (later pages): logo + one-line name.
export function drawHeader(doc, logo, compact = false) {
  const { text, line } = drawer(doc)
  if (logo) doc.addImage(logo, 'JPEG', M, 7, compact ? 20 : 30, compact ? 20 : 30)
  if (compact) {
    const cx = 118
    text('USHA MULTI SPECIALITY DENTAL CLINIC', cx, 17, INDIGO, 'bold', 15, { align: 'center' })
    text('Sitamarhi, Bihar  |  ' + PHONE_1 + '  |  ' + PHONE_2, cx, 23, MUTED, 'normal', 8.5, { align: 'center' })
    line(M, 30, W - M, 30, INDIGO, 0.5)
    return 36
  }
  const cx = 123
  text('USHA MULTI SPECIALITY', cx, 17, INDIGO, 'bold', 21, { align: 'center' })
  text('DENTAL CLINIC', cx, 28, INDIGO, 'bold', 25, { align: 'center' })
  text('Estd. 2010  ·  Sitamarhi, Bihar', cx, 34.5, TEAL, 'bold', 9, { align: 'center' })
  doc.setFillColor(...INDIGO); doc.roundedRect(M, 39, W - 2 * M, 6.5, 3.2, 3.2, 'F')
  text('PAIN-FREE DENTAL CARE  |  DENTAL IMPLANTS  |  FAMILY DENTISTRY  |  COSMETIC DENTISTRY', W / 2, 43.4, WHITE, 'bold', 8.5, { align: 'center' })

  // Doctors (two columns) + contact box + address
  let y = 49
  const { font } = drawer(doc)
  const colW = (W - 2 * M - 46) / 2
  DOCTORS.forEach((d, i) => {
    const x = M + i * (colW + 4)
    let dy = y + 5
    text(d.name, x, dy, INDIGO, 'bold', 13); dy += 4.6
    text(d.degree, x, dy, TEAL, 'bold', 8); dy += 4
    d.lines.forEach((l) => {
      doc.setTextColor(...MUTED); font('normal', 7.2)
      doc.splitTextToSize(l, colW - 3).forEach((part) => { doc.text(part, x, dy); dy += 3.4 })
    })
  })
  line(M + colW + 1, y + 1, M + colW + 1, y + 25, INDIGO, 0.4)
  const bx = W - M - 42
  doc.setDrawColor(...TEAL); doc.setLineWidth(0.4); doc.roundedRect(bx, y + 1, 42, 24, 2, 2, 'S')
  text('Call', bx + 3, y + 6, MUTED, 'normal', 7)
  text(PHONE_1, bx + 3, y + 10, INK, 'bold', 9)
  text('WhatsApp', bx + 3, y + 14.5, MUTED, 'normal', 7)
  text(PHONE_2, bx + 3, y + 18.5, INK, 'bold', 9)
  text(EMAIL, bx + 3, y + 22.5, TEAL, 'normal', 6.4)
  y += 28
  line(M, y, W - M, y, INDIGO, 0.4)
  text(ADDRESS, W / 2, y + 4.6, INDIGO, 'bold', 8.5, { align: 'center' })
  y += 7
  line(M, y, W - M, y, INDIGO, 0.4)
  return y + 3
}

export function drawFooter(doc, note = 'Confidential · for medical use only') {
  const { text, fill, font } = drawer(doc)
  fill(0, FOOT_TOP, W, H - FOOT_TOP, INDIGO)
  text('BOOK APPOINTMENT', M, FOOT_TOP + 6, WHITE, 'bold', 8.5)
  text(PHONE_1 + '   ·   ' + PHONE_2 + ' (WhatsApp)', M, FOOT_TOP + 11.5, [255, 215, 122], 'bold', 9)
  text('STERILIZED INSTRUMENTS', 104, FOOT_TOP + 6, WHITE, 'bold', 8.5, { align: 'center' })
  text('Digital X-Ray · Safe & Hygienic', 104, FOOT_TOP + 11.5, WHITE, 'normal', 8.5, { align: 'center' })
  doc.setTextColor(...WHITE); font('bold', 9)
  doc.textWithLink(SITE, W - M - doc.getTextWidth(SITE), FOOT_TOP + 6, { url: 'https://www.ushadental.com' })
  text(note, W - M, FOOT_TOP + 11.5, WHITE, 'normal', 7.5, { align: 'right' })
}

// Patient portal login strip (ID, password = last 4 digits of the phone)
export function drawPortalStrip(doc, patient, y) {
  if (!patient || !patient.patient_code) return y
  const { text, font } = drawer(doc)
  const pw = String(patient.phone || '').replace(/\D/g, '').slice(-4)
  doc.setFillColor(...TINT); doc.setDrawColor(...TEAL); doc.setLineWidth(0.3)
  doc.roundedRect(M, y, W - 2 * M, 8, 2, 2, 'FD')
  let lx = M + 4
  const pair = (k, v) => {
    text(k, lx, y + 5.3, TEAL, 'normal', 8.5); font('normal', 8.5); lx += doc.getTextWidth(k) + 1.5
    text(v, lx, y + 5.3, INK, 'bold', 10); font('bold', 10); lx += doc.getTextWidth(v) + 7
  }
  pair('Patient ID:', patient.patient_code)
  if (pw.length === 4) pair('Password:', pw)
  const link = SITE + '/patient-login'
  font('bold', 8.5)
  const linkW = doc.getTextWidth(link)
  text('View online:', W - M - 4 - linkW - 1.5, y + 5.3, MUTED, 'normal', 8, { align: 'right' })
  doc.setTextColor(...INDIGO); font('bold', 8.5)
  doc.textWithLink(link, W - M - 4 - linkW, y + 5.3, { url: 'https://www.ushadental.com/patient-login' })
  return y + 10
}
