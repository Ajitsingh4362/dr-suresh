import { Link } from 'react-router-dom'
import SEO from '../components/SEO'

// Shown for any unknown URL. The build also writes it to dist/404.html,
// which Vercel serves with a real 404 status.
export default function NotFound() {
  return (
    <div className="page-fade">
      <SEO title="Page Not Found" description="This page does not exist on the Usha Multi Speciality Dental Clinic website." path="/404" noindex />
      <section style={{ padding: '180px 0 110px', background: 'linear-gradient(160deg, var(--ivory), var(--white))', textAlign: 'center' }}>
        <div className="container" style={{ maxWidth: '640px' }}>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(32px, 5vw, 48px)', color: 'var(--navy-800)', fontWeight: 600, marginBottom: '16px' }}>Page not found</h1>
          <p style={{ fontSize: '15px', color: 'var(--text-muted)', lineHeight: '1.9', marginBottom: '28px' }}>
            Sorry, this page does not exist or has moved. You can go back to the home page, see our dental treatments, or contact the clinic.
          </p>
          <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link to="/" className="btn-primary" style={{ textDecoration: 'none' }}>Home</Link>
            <Link to="/specializations" className="btn-outline-dark" style={{ textDecoration: 'none' }}>Treatments</Link>
            <Link to="/contact" className="btn-outline-dark" style={{ textDecoration: 'none' }}>Contact</Link>
          </div>
        </div>
      </section>
    </div>
  )
}
