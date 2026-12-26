// YYYY-MM-DD in the clinic's own time. toISOString() gives the UTC date, which
// in India is still yesterday until 5:30 in the morning.
export function isoDate(d = new Date()) {
  const x = new Date(d)
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}
