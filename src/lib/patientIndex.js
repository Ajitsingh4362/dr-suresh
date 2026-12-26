import { supabase } from './supabase'

// Short patient list used to match appointments to existing patients. The bell
// and the Appointments page often ask at the same moment: they share one request.
let inFlight = null

export function fetchPatientIndex() {
  inFlight ??= Promise.resolve(supabase.from('patients').select('id, name, phone, patient_code'))
    .then(({ data }) => data || [])
    .finally(() => { inFlight = null })
  return inFlight
}
