import React from 'react'
import { NavLink, Link } from 'react-router-dom'
import { NAP } from '../data/clinic'
import { SERVICES } from '../data/services'
import Icon from './Icon'

export default function Footer() {
  return (
    <footer style={{ background: 'var(--ivory-dark)', borderTop: '1px solid rgba(15,39,68,0.08)', padding: '60px 0 24px' }}>
      <div className="container">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '40px', marginBottom: '48px' }}>
          
          {/* Brand */}
          <div>
            <img
              src="/usha-dental-logo-160.webp" width="150" height="160"
              loading="lazy"
              decoding="async"
              alt="Usha Multi Speciality Dental Clinic"
              style={{ height: '96px', width: 'auto', marginBottom: '16px', objectFit: 'contain' }}
            />
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', lineHeight: '1.8', maxWidth: '240px' }}>
              Complete dental care in Sitamarhi — painless procedures, modern technology, care for the whole family. Also serving Dumra, Riga, Pupri, Bairgania and nearby areas.
            </p>
            <div style={{ marginTop: '20px', display: 'flex', gap: '12px' }}>
              <a href="https://wa.me/918987367274" target="_blank" rel="noopener noreferrer"
                style={{ width: '36px', height: '36px', borderRadius: '2px', background: 'var(--white)', border: '1px solid rgba(199,166,106,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'var(--transition)' }}
                onMouseEnter={e => e.currentTarget.style.background = 'var(--gold-pale)'}
                onMouseLeave={e => e.currentTarget.style.background = 'var(--white)'}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="#C7A66A"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893A11.821 11.821 0 0020.885 3.49"/></svg>
              </a>
            </div>
          </div>

          {/* Quick Links */}
          <div>
            <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--gold)', letterSpacing: '2px', textTransform: 'uppercase', marginBottom: '18px' }}>Navigation</div>
            {[
              {to:'/',l:'Home'},
              {to:'/about',l:'About Dr. Suresh Kumar'},
              {to:'/specializations',l:'Services'},
              {to:'/gallery',l:'Gallery'},
              {to:'/faq',l:'FAQ'},
              {to:'/social-service',l:'Social Service'},
              {to:'/contact',l:'Book Appointment'},
              {to:'/hi',l:'हिंदी में पढ़ें'}
            ].map(link => (
              <NavLink key={link.to} to={link.to}
                style={{ display: 'block', fontSize: '13px', color: 'var(--text-muted)', marginBottom: '10px', transition: 'color 0.25s' }}
                onMouseEnter={e => e.target.style.color = 'var(--gold-deep)'}
                onMouseLeave={e => e.target.style.color = 'var(--text-muted)'}>
                {link.l}
              </NavLink>
            ))}
          </div>

          {/* Specializations */}
          <div>
            <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--gold-deep)', letterSpacing: '2px', textTransform: 'uppercase', marginBottom: '18px' }}>Services</div>
            {SERVICES.map(s => ({ l: s.name, slug: s.slug })).map(s => (
              <Link key={s.slug} to={`/${s.slug}`}
                style={{ display: 'block', fontSize: '13px', color: 'var(--text-muted)', marginBottom: '10px', transition: 'color 0.25s', textDecoration: 'none' }}
                onMouseEnter={e => e.target.style.color = 'var(--gold-deep)'}
                onMouseLeave={e => e.target.style.color = 'var(--text-muted)'}>
                {s.l}
              </Link>
            ))}
          </div>

          {/* Contact */}
          <div>
            <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--gold-deep)', letterSpacing: '2px', textTransform: 'uppercase', marginBottom: '18px' }}>Contact</div>
            {/* NAP — exactly the same text as the schema and Contact page (src/data/clinic.js) */}
            <address style={{ fontStyle: 'normal' }}>
              {[
                { icon: <Icon name="location" size={16} />, text: <><strong style={{ fontWeight: 600 }}>{NAP.name}</strong>{'\n'}{NAP.addressOneLine}</> },
                { icon: <Icon name="phone" size={16} />, text: <a href={`tel:${NAP.phoneE164}`} style={{ color: 'inherit', textDecoration: 'none' }}>{NAP.phoneDisplay}</a> },
                { icon: <Icon name="mail" size={16} />, text: <a href={`mailto:${NAP.email}`} style={{ color: 'inherit', textDecoration: 'none' }}>{NAP.email}</a> },
              ].map((item, i) => (
                <div key={i} style={{ display: 'flex', gap: '10px', marginBottom: '14px', alignItems: 'flex-start' }}>
                  <span style={{ flexShrink: 0, marginTop: '2px', color: 'var(--gold-deep)', display: 'flex' }}>{item.icon}</span>
                  <span style={{ fontSize: '13px', color: 'var(--text-muted)', lineHeight: '1.6', whiteSpace: 'pre-line' }}>{item.text}</span>
                </div>
              ))}
            </address>
          </div>
        </div>

        {/* Bottom Bar */}
        <div style={{ borderTop: '1px solid rgba(15,39,68,0.08)', paddingTop: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <p style={{ fontSize: '12px', color: 'var(--text-light)' }}>© {new Date().getFullYear()} Usha Multi Speciality Dental Clinic. Dr. Suresh Kumar. All rights reserved.</p>
          <div style={{ display: 'flex', gap: '18px', flexWrap: 'wrap', alignItems: 'center' }}>
            <NavLink to="/privacy-policy" style={{ fontSize: '12px', color: 'var(--text-muted)', textDecoration: 'none' }}>Privacy Policy</NavLink>
            <NavLink to="/terms-conditions" style={{ fontSize: '12px', color: 'var(--text-muted)', textDecoration: 'none' }}>Terms & Conditions</NavLink>
            <NavLink to="/refund-policy" style={{ fontSize: '12px', color: 'var(--text-muted)', textDecoration: 'none' }}>Refund Policy</NavLink>
            <p style={{ fontSize: '12px', color: 'var(--text-light)', margin: 0 }}>Sitamarhi, Bihar</p>
          </div>
        </div>
      </div>
    </footer>
  )
}