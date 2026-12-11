import { Link } from 'react-router-dom'
import SEO, { breadcrumbSchema, faqSchema, SITE_URL } from '../components/SEO'
import { SERVICES, SERVICE_BY_SLUG } from '../data/services'
import { NAP } from '../data/clinic'
import NotFound from './NotFound'
import Icon from '../components/Icon'

// One page per treatment, e.g. /root-canal-treatment-sitamarhi.
// Content lives in src/data/services.js.

function procedureSchema(s) {
  return {
    '@context': 'https://schema.org',
    '@type': 'MedicalProcedure',
    name: s.name,
    description: s.description,
    url: `${SITE_URL}/${s.slug}`,
    procedureType: `https://schema.org/${s.procedureType}`,
    bodyLocation: s.bodyLocation,
    howPerformed: s.process.map(p => `${p.step}: ${p.text}`).join(' '),
    followup: s.recovery.join(' '),
    // Offered at the clinic (the Dentist entity on every page has this @id)
    provider: { '@id': `${SITE_URL}/#dentist` },
  }
}

const h2 = { fontFamily: 'var(--font-display)', fontSize: 'clamp(24px, 3vw, 32px)', color: 'var(--navy-800)', fontWeight: 600, marginBottom: '18px' }
const para = { fontSize: '15px', color: 'var(--text-muted)', lineHeight: '1.9', marginBottom: '16px' }
const li = { fontSize: '15px', color: 'var(--text-muted)', lineHeight: '1.8', marginBottom: '10px' }

function CallWhatsApp({ name, location }) {
  const msg = encodeURIComponent(`Hello, I'd like to book an appointment for ${name} at Usha Multi Speciality Dental Clinic.`)
  return (
    <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }} data-track-location={location}>
      <a href={`tel:${NAP.phoneE164}`} className="btn-primary"><Icon name="phone" size={18} />Call {NAP.phoneDisplay}</a>
      <a href={`https://wa.me/${NAP.whatsapp}?text=${msg}`} target="_blank" rel="noopener noreferrer" className="btn-whatsapp"><Icon name="whatsapp" size={18} />WhatsApp Us</a>
    </div>
  )
}

export default function ServicePage({ slug }) {
  const s = SERVICE_BY_SLUG[slug]
  if (!s) return <NotFound />
  const others = SERVICES.filter(o => o.slug !== s.slug)
  const related = s.related.map(r => SERVICE_BY_SLUG[r]).filter(Boolean)
  // The question people actually type (or ask an AI assistant), answered in one go
  const quick = {
    q: `Where can I get ${s.name.toLowerCase()} in Sitamarhi?`,
    a: `At ${NAP.name}, ${NAP.addressOneLine}, by Dr. Suresh Kumar (BDS, PGCOI) and Dr. Preeti Rajguru (BDS, MDS). Call or WhatsApp ${NAP.phoneDisplay} to book; OPD runs Monday to Saturday.`,
  }

  return (
    <div className="page-fade">
      <SEO
        title={s.title}
        description={s.description}
        path={`/${s.slug}`}
        image={`${SITE_URL}${s.image}`}
        jsonLd={[
          procedureSchema(s),
          faqSchema([quick, ...s.faqs].map(f => ({ question: f.q, answer: f.a }))),
          breadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'Services', path: '/specializations' },
            { name: s.name, path: `/${s.slug}` },
          ]),
        ]}
      />

      {/* Hero */}
      <section style={{ background: 'linear-gradient(160deg, var(--ivory), var(--white) 60%, var(--teal-pale))', padding: '160px 0 70px' }}>
        <div className="container">
          <nav aria-label="Breadcrumb" style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '18px' }}>
            <Link to="/" style={{ color: 'var(--gold-deep)' }}>Home</Link> › <Link to="/specializations" style={{ color: 'var(--gold-deep)' }}>Services</Link> › <span>{s.name}</span>
          </nav>
          <div className="hero-grid" style={{ display: 'grid', gridTemplateColumns: '1.1fr 0.9fr', gap: '40px', alignItems: 'center' }}>
            <div>
              <span className="section-tag">{s.shortName}</span>
              <div className="gold-line" />
              <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(32px, 4.6vw, 52px)', color: 'var(--navy-800)', fontWeight: 600, marginBottom: '20px', lineHeight: 1.15 }}>{s.h1}</h1>
              {s.intro.map((p, i) => <p key={i} style={para}>{p}</p>)}
              <div style={{ marginTop: '24px' }}><CallWhatsApp name={s.name} location="service_page_top" /></div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              {/* Real width/height attributes reserve the space (no layout shift);
                  small source images are not blown up beyond 1.5x. */}
              <img src={s.image} alt={s.imageAlt} width={s.imageWidth} height={s.imageHeight} fetchpriority="high" decoding="async"
                style={{ width: '100%', maxWidth: `${Math.min(Math.round(s.imageWidth * 1.5), 560)}px`, height: 'auto', borderRadius: '8px', boxShadow: 'var(--shadow-md)' }} />
            </div>
          </div>
        </div>
      </section>

      <section style={{ padding: '70px 0', background: 'var(--white)' }}>
        <div className="container" style={{ maxWidth: '900px' }}>
          <div style={{ background: 'var(--teal-pale)', borderLeft: '3px solid var(--gold)', borderRadius: 'var(--radius-md)', padding: 'var(--space-5) var(--space-6)', marginBottom: 'var(--space-12)' }}>
            <h2 style={{ fontSize: 'var(--fs-lg)', color: 'var(--navy-800)', fontWeight: 600, fontFamily: 'var(--font-body)', marginBottom: 'var(--space-2)' }}>{quick.q}</h2>
            <p style={{ ...para, marginBottom: 0 }}>{quick.a}</p>
          </div>

          <h2 style={h2}>When do you need {s.name.toLowerCase()}?</h2>
          <ul style={{ paddingLeft: '20px', marginBottom: '48px' }}>
            {s.whenNeeded.map((w, i) => <li key={i} style={li}>{w}</li>)}
          </ul>

          <h2 style={h2}>How the treatment is done</h2>
          <ol style={{ paddingLeft: '20px', marginBottom: '48px' }}>
            {s.process.map((p, i) => (
              <li key={i} style={li}><h3 style={{ display: 'inline', fontSize: '15px', color: 'var(--navy-800)', fontWeight: 600 }}>{p.step}:</h3> {p.text}</li>
            ))}
          </ol>

          <h2 style={h2}>{s.slug === 'emergency-dentist-sitamarhi' ? 'What to do until you reach us' : 'Recovery and aftercare'}</h2>
          <ul style={{ paddingLeft: '20px', marginBottom: '48px' }}>
            {s.recovery.map((r, i) => <li key={i} style={li}>{r}</li>)}
          </ul>

          <h2 style={h2}>Frequently asked questions</h2>
          <div style={{ marginBottom: '48px' }}>
            {s.faqs.map((f, i) => (
              <div key={i} style={{ borderBottom: '1px solid rgba(15,39,68,0.08)', padding: '18px 0' }}>
                <h3 style={{ fontSize: '16px', color: 'var(--navy-800)', fontWeight: 600, marginBottom: '8px' }}>{f.q}</h3>
                <p style={{ ...para, marginBottom: 0 }}>{f.a}</p>
              </div>
            ))}
          </div>

          <div style={{ background: 'var(--ivory)', border: '1px solid rgba(199,166,106,0.25)', borderRadius: '8px', padding: '32px' }}>
            <h2 style={{ ...h2, fontSize: '24px' }}>Book {s.name.toLowerCase()} in Sitamarhi</h2>
            <p style={para}>
              {NAP.name}, {NAP.addressOneLine}. Call or WhatsApp {NAP.phoneDisplay}, or <Link to="/contact#book" style={{ color: 'var(--gold-deep)', fontWeight: 600 }}>book an appointment online</Link>. OPD timings are listed on the <Link to="/contact" style={{ color: 'var(--gold-deep)' }}>Contact page</Link>.
            </p>
            <CallWhatsApp name={s.name} location="service_page_bottom" />
          </div>
        </div>
      </section>

      <section style={{ padding: '60px 0 80px', background: 'var(--ivory)' }}>
        <div className="container" style={{ maxWidth: '900px' }}>
          <h2 style={h2}>Related treatments</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '36px' }}>
            {related.map(r => (
              <Link key={r.slug} to={`/${r.slug}`} style={{ display: 'block', background: 'var(--white)', border: '1px solid rgba(199,166,106,0.25)', borderRadius: '8px', padding: '20px', textDecoration: 'none' }}>
                <h3 style={{ fontSize: '16px', color: 'var(--navy-800)', fontWeight: 600, marginBottom: '6px' }}>{r.name}</h3>
                <span style={{ fontSize: '13px', color: 'var(--gold-deep)' }}>Learn more →</span>
              </Link>
            ))}
          </div>
          <h3 style={{ fontSize: '14px', color: 'var(--navy-800)', fontWeight: 600, marginBottom: '10px' }}>All treatments at our Sitamarhi clinic</h3>
          <p style={{ fontSize: '14px', lineHeight: '2' }}>
            {others.map((o, i) => (
              <span key={o.slug}>{i > 0 && ' · '}<Link to={`/${o.slug}`} style={{ color: 'var(--gold-deep)' }}>{o.name}</Link></span>
            ))}
          </p>
        </div>
      </section>
    </div>
  )
}
