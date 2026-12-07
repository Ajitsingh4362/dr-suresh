import { Link } from 'react-router-dom'
import { NAP, DOCTOR_FACTS, OPD_TIMINGS, AREAS_SERVED } from '../data/clinic'
import { SERVICES } from '../data/services'

// "Clinic at a glance": short questions with direct, checkable answers —
// the format search engines and AI assistants (ChatGPT, Gemini, Perplexity,
// Google AI Overviews) quote most readily. Facts only, no "best"/"top" claims.
// Everything comes from src/data/*, so it always matches the rest of the site.
export function clinicFactsQA() {
  const hours = OPD_TIMINGS.map(t => `${t.day}: ${t.open ? `${t.morning}${t.evening === 'Morning only' ? '' : `, ${t.evening}`}` : t.evening}`).join('; ')
  return [
    {
      q: 'Where is Usha Multi Speciality Dental Clinic in Sitamarhi?',
      a: `${NAP.name} is at ${NAP.addressOneLine}. Phone and WhatsApp: ${NAP.phoneDisplay}.`,
    },
    {
      q: 'Who are the dentists at Usha Multi Speciality Dental Clinic?',
      a: DOCTOR_FACTS.map(d => `${d.name} — ${d.role}, ${d.qualification}`).join('. ') + '.',
    },
    {
      q: 'Since when has the clinic been running?',
      a: `The clinic was established in ${NAP.established}.`,
    },
    {
      q: 'Which dental treatments are available?',
      a: `${SERVICES.map(s => s.name).join(', ')}, along with routine check-ups, cleaning and fillings.`,
    },
    {
      q: 'What are the OPD timings?',
      a: `${hours}.`,
    },
    {
      q: 'Which areas do patients come from?',
      a: `Patients visit from ${AREAS_SERVED.join(', ')} and other parts of Sitamarhi district, Bihar.`,
    },
    {
      q: 'How do I book an appointment?',
      a: `Call or WhatsApp ${NAP.phoneDisplay}, or book online on the Contact page of ushadental.com.`,
    },
  ]
}

export default function ClinicFacts({ headingLevel = 'h2' }) {
  const H = headingLevel
  const qa = clinicFactsQA()
  return (
    <section style={{ padding: 'var(--section-y) 0', background: 'var(--white)' }} aria-labelledby="clinic-facts-title">
      <div className="container" style={{ maxWidth: '900px' }}>
        <span className="section-tag">Quick Facts</span>
        <div className="gold-line" />
        <H id="clinic-facts-title" style={{ fontFamily: 'var(--font-display)', fontSize: 'var(--fs-3xl)', color: 'var(--navy-800)', fontWeight: 600, marginBottom: 'var(--space-6)' }}>
          Usha Multi Speciality Dental Clinic, Sitamarhi — at a glance
        </H>
        <dl style={{ margin: 0 }}>
          {qa.map((item, i) => (
            <div key={i} style={{ padding: 'var(--space-4) 0', borderBottom: '1px solid rgba(15,39,68,0.08)' }}>
              <dt style={{ fontWeight: 600, color: 'var(--navy-800)', fontSize: 'var(--fs-base)', marginBottom: 'var(--space-1)' }}>{item.q}</dt>
              <dd style={{ margin: 0, color: 'var(--text-muted)', fontSize: 'var(--fs-sm)', lineHeight: 'var(--lh-body)' }}>{item.a}</dd>
            </div>
          ))}
        </dl>
        <p style={{ marginTop: 'var(--space-5)', fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>
          Treatment details: {SERVICES.map((s, i) => (
            <span key={s.slug}>{i > 0 && ' · '}<Link to={`/${s.slug}`} style={{ color: 'var(--gold-deep)' }}>{s.name}</Link></span>
          ))}
        </p>
      </div>
    </section>
  )
}
