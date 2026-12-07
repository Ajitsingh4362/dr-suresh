// The patient-portal login saved in this browser. Kept separate from
// patientPortal.js so the website header can check "is a patient logged in?"
// without loading the Supabase library on every page.
export const SESSION_KEY = 'umdc_patient_portal'

export function getPortalSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    return raw ? JSON.parse(raw) : null
  } catch (_) {
    return null
  }
}
