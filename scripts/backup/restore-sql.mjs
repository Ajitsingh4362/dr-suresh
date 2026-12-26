// Turns a backup (<date>.json.gz, admin panel -> Backup) into SQL that puts back
// the records that are missing now. Records that still exist are not touched.
//
//   node scripts/backup/restore-sql.mjs usha-backup-2026-12-27.json.gz > restore.sql
//   node scripts/backup/restore-sql.mjs <file> --patient <patient ID> > restore.sql   (one patient only)
//
// Then run restore.sql in Supabase -> SQL Editor. The files hold patient
// records: delete them from your computer afterwards.
import fs from 'node:fs'
import zlib from 'node:zlib'

const [file, flag, code] = process.argv.slice(2)
if (!file || (flag && (flag !== '--patient' || !code))) {
  console.error('Usage: node restore-sql.mjs <backup.json.gz> [--patient <patient ID>]')
  process.exit(1)
}
const { format, tenant, at, tables } = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)))
if (format !== 1) throw new Error(`Unknown backup format ${format}`)

if (flag) {
  const patient = tables.patients.find((p) => p.patient_code === code)
  if (!patient) { console.error(`${code} is not in this backup`); process.exit(1) }
  const invoices = new Set(tables.patient_invoices.filter((i) => i.patient_id === patient.id).map((i) => i.id))
  for (const t of Object.keys(tables)) {
    tables[t] = t === 'patients' ? [patient]
      : t === 'patient_invoice_payments' ? tables[t].filter((p) => invoices.has(p.invoice_id))
        : t.startsWith('patient_') || t === 'appointments' ? tables[t].filter((r) => r.patient_id === patient.id) : []
  }
}

const text = (v) => `'${JSON.stringify(v).replaceAll("'", "''")}'`
const out = [`-- Backup of ${at}, clinic ${tenant}`, 'begin;']
for (const [table, rows] of Object.entries(tables)) {
  for (let i = 0; i < rows.length; i += 200) {
    const part = rows.slice(i, i + 200)
    const columns = Object.keys(part[0]).map((c) => `"${c}"`).join(', ')
    out.push(`insert into ${table} (${columns}) select ${columns} from jsonb_populate_recordset(null::${table}, ${text(part)}::jsonb) on conflict do nothing;`)
  }
}
// Deleting a patient unlinks their bookings, which still exist: link them again
const linked = tables.appointments.filter((a) => a.patient_id).map(({ id, patient_id }) => ({ id, patient_id }))
if (linked.length) {
  out.push(`update appointments a set patient_id = b.patient_id from jsonb_to_recordset(${text(linked)}::jsonb) as b(id uuid, patient_id uuid) where a.id = b.id and a.patient_id is null;`)
}
out.push('commit;')
console.log(out.join('\n'))
