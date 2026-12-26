// Patient screens on a phone. All data, saving and forms stay in
// pages/AdminPatientProfile; these only lay them out:
//   MobilePatientSummary   = the profile: main actions, latest visit, sections
//   MobileNewPatient       = adding a patient in three short steps
import { useState } from 'react'
import { CalendarCheck, ChevronRight, ClipboardList, FileText, FolderHeart, MessageCircle, NotebookPen, Phone, Pill, Printer, Receipt, UserPen } from 'lucide-react'
import { waLink } from '../lib/whatsapp'

const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`

export function MobilePatientSummary({
  patient, counts, latest, bills, password, fmtDate, msg, reportBusy,
  onOpen, onWriteRx, onNewBill, onReport, onCopyLogin, onSendLogin, onDelete,
}) {
  const row = (view, Icon, label, value) => (
    <button type="button" onClick={() => onOpen(view)}><Icon size={21} />{label}<span>{value}</span><ChevronRight size={19} /></button>
  )
  return (
    <div className="m-profile">
      <div className="m-profile-head">
        <span className="m-avatar" style={{ background: patient.avatar_color || 'var(--brand)' }}>{(patient.name || 'P').trim()[0]?.toUpperCase()}</span>
        <h2>{patient.name}</h2>
        <p>{[[patient.age, patient.gender].filter(Boolean).join(' / '), patient.patient_code].filter(Boolean).join(' · ')}</p>
        <a href={`tel:${patient.phone}`}><Phone size={16} />{patient.phone}</a>
      </div>
      {msg && <p className="m-msg" role="status">{msg}</p>}

      <div className="m-acts">
        <button type="button" onClick={onWriteRx}><i className="m-teal"><Pill size={29} strokeWidth={1.9} /></i>Write Rx</button>
        <button type="button" onClick={onNewBill}><i className="m-orange"><Receipt size={29} strokeWidth={1.9} /></i>Create Bill</button>
        <button type="button" onClick={onReport} disabled={reportBusy}><i className="m-blue"><Printer size={29} strokeWidth={1.9} /></i>{reportBusy ? 'Preparing...' : 'Report'}</button>
        <a href={waLink(patient.phone)} target="_blank" rel="noreferrer"><i className="m-green"><MessageCircle size={29} strokeWidth={1.9} /></i>WhatsApp</a>
      </div>

      <section className="m-box">
        <h3>{latest ? `Latest visit · ${fmtDate(latest.date)}` : 'No visits yet'}</h3>
        {latest ? (
          <dl>
            {latest.chief_complaint && <><dt>Complaint</dt><dd>{latest.chief_complaint}</dd></>}
            {latest.diagnosis && <><dt>Diagnosis</dt><dd>{latest.diagnosis}</dd></>}
            {latest.prescription && <><dt>Medicines</dt><dd>{latest.prescription}</dd></>}
            {latest.follow_up_date && <><dt>Next visit</dt><dd>{fmtDate(latest.follow_up_date)}</dd></>}
          </dl>
        ) : <p>Tap Write Rx to record the first visit.</p>}
      </section>

      <div className="m-list">
        {row('Consultations', ClipboardList, 'Visits', counts.visits)}
        {row('Billing', Receipt, 'Bills & payments', bills.due > 0 ? <strong>{rupees(bills.due)} due</strong> : rupees(bills.total))}
        {row('Documents', FileText, 'X-rays & reports', counts.documents)}
        {row('Appointments', CalendarCheck, 'Appointments', counts.appointments)}
        {row('Medical History', FolderHeart, 'Medical history')}
        {row('Notes', NotebookPen, 'Notes', counts.notes)}
        {row('Overview', UserPen, 'Patient details')}
      </div>

      <section className="m-box">
        <h3>Patient login</h3>
        <dl className="m-two">
          <div><dt>Patient ID</dt><dd>{patient.patient_code}</dd></div>
          <div><dt>Password</dt><dd>{password || 'Add a mobile number'}</dd></div>
        </dl>
        {password && (
          <div className="m-btnrow">
            <button type="button" className="m-btn" onClick={onCopyLogin}>Copy</button>
            <button type="button" className="m-btn" onClick={onSendLogin}>Send on WhatsApp</button>
          </div>
        )}
      </section>
      <button type="button" className="m-textbtn m-danger" onClick={onDelete}>Delete patient</button>
    </div>
  )
}

const STEPS = ['Basic details', 'Health details', 'Fee and save']

export function MobileNewPatient({ Field, patient, setP, setDob, medical, setM, fee, setFee, bloodGroups, saving, msg, onSave }) {
  const [step, setStep] = useState(0)
  const [error, setError] = useState('')
  const go = (n) => { setError(''); setStep(n); window.scrollTo(0, 0) }

  function next(e) {
    e.preventDefault()
    if (step === 0) {
      if (!patient.name.trim()) return setError('Enter the patient\'s name.')
      if (patient.phone.replace(/\D/g, '').length < 10) return setError('Enter a 10-digit mobile number.')
    }
    if (step < 2) go(step + 1)
    else onSave()
  }

  return (
    <form className="m-form" onSubmit={next} noValidate>
      <p className="m-step">Step {step + 1} of 3<b>{STEPS[step]}{step === 1 && <span> (optional)</span>}</b></p>
      <div className="m-progress" aria-hidden="true">{STEPS.map((s, i) => <i key={s} className={i <= step ? 'on' : ''} />)}</div>

      {step === 0 && (
        <>
          <Field label="Full name *" value={patient.name} onChange={(v) => setP('name', v)} />
          <Field label="Mobile / WhatsApp *" value={patient.phone} onChange={(v) => setP('phone', v)} type="tel" />
          <Field label="Age" value={patient.age} onChange={(v) => setP('age', v)} type="number" />
          <p className="m-label">Gender</p>
          <div className="m-choice">
            {['Male', 'Female', 'Non-binary'].map((g) => (
              <button type="button" key={g} className={patient.gender === g ? 'on' : ''} aria-pressed={patient.gender === g} onClick={() => setP('gender', patient.gender === g ? '' : g)}>{g === 'Non-binary' ? 'Other' : g}</button>
            ))}
          </div>
          <Field label="Address" value={patient.address} onChange={(v) => setP('address', v)} multiline />
        </>
      )}
      {step === 1 && (
        <>
          <Field label="Main complaint" value={medical.chief_complaint} onChange={(v) => setM('chief_complaint', v)} multiline />
          <Field label="Past illness or surgery" value={medical.past_medical_history} onChange={(v) => setM('past_medical_history', v)} multiline />
          <Field label="Allergies" value={medical.allergies} onChange={(v) => setM('allergies', v)} />
          <Field label="Current medicines" value={medical.current_medications} onChange={(v) => setM('current_medications', v)} />
          <Field label="Blood group" value={patient.blood_group} onChange={(v) => setP('blood_group', v)} options={bloodGroups} />
          <details className="m-more">
            <summary>More details</summary>
            <Field label="Date of birth" value={patient.date_of_birth} onChange={setDob} type="date" />
            <Field label="Email" value={patient.email} onChange={(v) => setP('email', v)} type="email" />
            <Field label="Occupation" value={patient.occupation} onChange={(v) => setP('occupation', v)} />
            <Field label="Referred by" value={patient.referred_by} onChange={(v) => setP('referred_by', v)} />
            <Field label="Emergency contact name" value={patient.emergency_contact_name} onChange={(v) => setP('emergency_contact_name', v)} />
            <Field label="Emergency contact phone" value={patient.emergency_contact_phone} onChange={(v) => setP('emergency_contact_phone', v)} type="tel" />
          </details>
        </>
      )}
      {step === 2 && (
        <>
          <section className="m-box">
            <h3>{patient.name}</h3>
            <p>{[patient.phone, patient.age && `Age ${patient.age}`, patient.gender].filter(Boolean).join(' · ')}</p>
          </section>
          <Field label="Appointment fee received (₹)" value={fee} onChange={setFee} type="number" placeholder="Leave empty if not paid" />
          <p className="m-hint">A paid bill is made for this amount. The patient gets a welcome message with their login on WhatsApp.</p>
        </>
      )}

      {(error || msg) && <p className="m-error" role="alert">{error || msg}</p>}
      <div className="m-btnrow">
        {step > 0 && <button type="button" className="m-btn" onClick={() => go(step - 1)} disabled={saving}>Previous</button>}
        <button type="submit" className="m-btn m-btn-main" disabled={saving}>{step < 2 ? 'Next' : saving ? 'Saving...' : 'Save Patient'}</button>
      </div>
    </form>
  )
}
