// All WhatsApp messages the admin panel sends to patients, in formal Hindi
// (Devanagari). Kept in one place so every page sends the same wording.
// Medicine names stay in English on purpose (that is how they are printed
// on strips and asked for at the chemist); how to take them is in Hindi.
// The automatic messages (reminders, birthday, feedback...) are written in
// whatsapp-notifier/index.js in the same style.

export const CLINIC_HI = 'उषा मल्टी स्पेशियलिटी डेंटल क्लिनिक'
export const DOCTOR_HI = 'डॉ. सुरेश कुमार'
export const FOOTER_HI = '\n\n*अपॉइंटमेंट बुक करें: www.ushadental.com*'
const SIGNATURE = `\n\nसादर,\n${CLINIC_HI}`

// "2026-12-08" -> "8 दिसंबर 2026"
export function hiDate(d) {
  if (!d) return ''
  const date = new Date(d)
  if (isNaN(date)) return String(d)
  return date.toLocaleDateString('hi-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })
}

// "11:00 AM" -> "सुबह 11:00 बजे", "2:00 PM" -> "दोपहर 2:00 बजे"
export function hiTime(t) {
  if (!t) return ''
  const m = /^\s*(\d{1,2}):(\d{2})\s*(AM|PM)\s*$/i.exec(t)
  if (!m) return t
  let h = parseInt(m[1], 10) % 12
  if (m[3].toUpperCase() === 'PM') h += 12
  const part = h < 12 ? 'सुबह' : h < 16 ? 'दोपहर' : h < 20 ? 'शाम' : 'रात'
  return `${part} ${m[1]}:${m[2]} बजे`
}

const FREQUENCY_HI = {
  'Once daily': 'दिन में 1 बार',
  'Twice daily (1-0-1)': 'दिन में 2 बार (सुबह-शाम)',
  'Thrice daily (1-1-1)': 'दिन में 3 बार (सुबह-दोपहर-रात)',
  '4 times daily': 'दिन में 4 बार',
  'SOS (as needed)': 'ज़रूरत पड़ने पर',
  'Bedtime only': 'रात को सोते समय',
}
const TIMING_HI = {
  'After food': 'खाने के बाद',
  'Before food': 'खाने से पहले',
  'Anytime': 'किसी भी समय',
}
function durationHi(d) {
  if (!d) return ''
  return d
    .replace(/(\d+)\s*days?/i, '$1 दिन')
    .replace(/(\d+)\s*weeks?/i, '$1 सप्ताह')
    .replace(/(\d+)\s*months?/i, '$1 महीने')
}

const ITEM_HI = {
  'Appointment Fee': 'अपॉइंटमेंट शुल्क',
  'Consultation Fee': 'परामर्श शुल्क',
}

const money = n => `₹${Number(n || 0).toLocaleString('en-IN')}`

// ─── Appointment confirmed (dashboard, Appointments page, Calendar) ───
export function appointmentConfirmationMsg(appt) {
  const lines = [
    `नमस्ते ${appt.name} जी,`,
    '',
    `${CLINIC_HI} में आपकी अपॉइंटमेंट की पुष्टि हो गई है।`,
    '',
  ]
  if (appt.service) lines.push(`🦷 सेवा: ${appt.service}`)
  lines.push(`📅 तारीख: ${appt.preferred_date ? hiDate(appt.preferred_date) : 'क्लिनिक द्वारा शीघ्र बताई जाएगी'}`)
  if (appt.preferred_time) lines.push(`⏰ समय: ${hiTime(appt.preferred_time)}`)
  lines.push(`👨‍⚕️ डॉक्टर: ${DOCTOR_HI}`)
  lines.push('')
  lines.push('कृपया निर्धारित समय से 10 मिनट पहले पहुँचें। समय में किसी भी बदलाव के लिए इसी नंबर पर संदेश भेजें।')
  return lines.join('\n') + SIGNATURE + FOOTER_HI
}

function loginBlock(patientCode, password) {
  if (!patientCode) return ''
  const lines = [
    '',
    '🔐 *पेशेंट डैशबोर्ड लॉगिन*',
    `पेशेंट आईडी: *${patientCode}*`,
  ]
  if (password) lines.push(`पासवर्ड: *${password}* (आपके मोबाइल नंबर के अंतिम 4 अंक)`)
  lines.push('लॉगिन करें: www.ushadental.com/patient-login')
  lines.push('')
  lines.push('डैशबोर्ड पर आप अपनी दवाइयाँ, बिल और रिपोर्ट देख सकते हैं तथा अगली अपॉइंटमेंट भी बुक कर सकते हैं।')
  return '\n' + lines.join('\n')
}

// ─── New patient: welcome (+ dashboard login, + appointment fee receipt) ───
// receipt (optional): { invoice_number, amount } — when the appointment fee
// is taken while creating the patient, it goes in this same message, so the
// patient gets ONE message instead of a welcome and a separate receipt.
export function welcomeMsg({ name, patientCode, password, receipt }) {
  const lines = [
    `नमस्ते ${name} जी,`,
    '',
    `${CLINIC_HI} में आपका हार्दिक स्वागत है। आपका पेशेंट रिकॉर्ड बना दिया गया है। आपके दाँतों के स्वास्थ्य की देखभाल करना हमारे लिए सम्मान की बात है।`,
  ]
  if (receipt && Number(receipt.amount) > 0) {
    lines.push('')
    lines.push('🧾 *अपॉइंटमेंट शुल्क की रसीद*')
    lines.push(`बिल नंबर: ${receipt.invoice_number}`)
    lines.push(`राशि: ${money(receipt.amount)} — भुगतान प्राप्त हुआ, धन्यवाद। 🙏`)
  }
  return lines.join('\n') + loginBlock(patientCode, password) + SIGNATURE + FOOTER_HI
}

// ─── "Send login on WhatsApp" from the patient profile ───
export function portalLoginMsg({ name, patientCode, password }) {
  const text = [
    `नमस्ते ${name} जी,`,
    '',
    `${CLINIC_HI} के पेशेंट डैशबोर्ड की आपकी लॉगिन जानकारी नीचे दी गई है।`,
  ].join('\n')
  return text + loginBlock(patientCode, password) + SIGNATURE + FOOTER_HI
}

// ─── Prescription (sent when a consultation is saved) ───
// medicines: [{ name, dosage, frequency, timing, duration }] from the
// medicine builder; prescriptionText is used when the doctor typed it freely.
export function prescriptionMsg({ name, medicines, prescriptionText, followUpDate, followUpNotes }) {
  const meds = (medicines || []).filter(m => m.name && m.name.trim())
  const lines = [
    `नमस्ते ${name} जी,`,
    '',
    `${CLINIC_HI} से आपका पर्चा (प्रिस्क्रिप्शन) नीचे दिया गया है।`,
    '',
    '💊 *दवाइयाँ:*',
  ]
  if (meds.length > 0) {
    meds.forEach((m, i) => {
      const how = [FREQUENCY_HI[m.frequency] || m.frequency, TIMING_HI[m.timing] || m.timing, durationHi(m.duration)].filter(Boolean).join(', ')
      lines.push(`${i + 1}. ${m.name.trim()}${m.dosage ? ' ' + m.dosage : ''} — ${how}`)
    })
  } else if (prescriptionText) {
    lines.push(prescriptionText)
  }
  if (followUpDate) {
    lines.push('')
    lines.push(`📅 अगली जाँच (फॉलो-अप): ${hiDate(followUpDate)}${followUpNotes ? ` — ${followUpNotes}` : ''}`)
  }
  lines.push('')
  lines.push('कृपया दवाइयाँ ठीक उसी प्रकार लें जैसा बताया गया है। कोई भी परेशानी या प्रश्न हो तो तुरंत हमसे संपर्क करें।')
  lines.push('')
  lines.push('शीघ्र स्वस्थ होने की शुभकामनाओं सहित,')
  lines.push(CLINIC_HI)
  return lines.join('\n') + FOOTER_HI
}

// ─── Invoice / receipt ───
export function invoiceMsg({ name, invoice_number, date, items, discount_amount, total_amount, paid_amount }) {
  const total = Number(total_amount || 0)
  const paid = Number(paid_amount || 0)
  const due = Math.max(total - paid, 0)
  const subtotal = (items || []).reduce((s, it) => s + (parseFloat(it.amount) || 0), 0)
  const lines = [
    `नमस्ते ${name} जी,`,
    '',
    `${CLINIC_HI} का आपका बिल नीचे दिया गया है।`,
    '',
    `🧾 बिल नंबर: ${invoice_number || '—'}`,
    `📅 तारीख: ${hiDate(date)}`,
    '',
    '*विवरण:*',
  ]
  ;(items || []).forEach(it => lines.push(`• ${ITEM_HI[it.description] || it.description} — ${money(it.amount)}`))
  lines.push('')
  if (Number(discount_amount) > 0) {
    lines.push(`उप-योग: ${money(subtotal)}`)
    lines.push(`छूट: -${money(discount_amount)}`)
  }
  lines.push(`*कुल राशि: ${money(total)}*`)
  lines.push(`भुगतान किया गया: ${money(paid)}`)
  if (due > 0) {
    lines.push(`*बकाया राशि: ${money(due)}*`)
    lines.push('')
    lines.push('बकाया राशि आप अपनी सुविधानुसार अगली विज़िट पर या पेशेंट डैशबोर्ड (www.ushadental.com/patient-login) से UPI द्वारा जमा कर सकते हैं।')
  } else {
    lines.push('')
    lines.push('आपके भुगतान के लिए धन्यवाद। 🙏')
  }
  return lines.join('\n') + SIGNATURE + FOOTER_HI
}

// ─── Payment reminder, sent by hand from a list of dues (dueReminder.js) ───
export function dueReminderMsg({ name, due }) {
  const text = [
    `नमस्ते ${name} जी,`,
    '',
    `आशा है कि आप स्वस्थ होंगे। यह ${CLINIC_HI} की ओर से एक विनम्र अनुस्मारक है कि आपके बिल की *${money(due)}* राशि बकाया है।`,
    '',
    'कृपया अपनी सुविधानुसार अगली विज़िट पर या पेशेंट डैशबोर्ड (www.ushadental.com/patient-login) से UPI द्वारा जमा कर दें। अपना पूरा बिल भी आप वहीं देख सकते हैं।',
    '',
    'यदि आप भुगतान कर चुके हैं, तो कृपया इस संदेश को अनदेखा करें। धन्यवाद। 🙏',
  ].join('\n')
  return text + SIGNATURE + FOOTER_HI
}

// ─── Follow-up reminder sent by hand from the dashboard list ───
export function followUpManualMsg({ name, followUpDate, todayStr }) {
  const daysAway = Math.round((new Date(followUpDate) - new Date(todayStr)) / 86400000)
  const when = daysAway <= 0 ? 'आज' : daysAway === 1 ? `कल, ${hiDate(followUpDate)} को` : `${hiDate(followUpDate)} को`
  const text = [
    `नमस्ते ${name} जी,`,
    '',
    `यह आपको याद दिलाने के लिए है कि ${when} ${DOCTOR_HI} के साथ आपकी फॉलो-अप जाँच निर्धारित है।`,
    '',
    'कृपया समय पर क्लिनिक पहुँचें। यदि आप तारीख बदलना चाहते हैं, तो इसी नंबर पर हमें संदेश भेजें।',
  ].join('\n')
  return text + SIGNATURE + FOOTER_HI
}

// ─── Health report PDF shared by hand from the patient profile ───
export function healthReportMsg({ name }) {
  const text = [
    `नमस्ते ${name} जी,`,
    '',
    `${CLINIC_HI} की ओर से आपकी स्वास्थ्य रिपोर्ट इस संदेश के साथ भेजी जा रही है।`,
    '',
    'किसी भी जानकारी या अपॉइंटमेंट के लिए इसी नंबर पर संपर्क करें।',
  ].join('\n')
  return text + SIGNATURE + FOOTER_HI
}
