import { Helmet } from 'react-helmet-async'
import { NAP } from '../data/clinic'

export const SITE_URL = 'https://www.ushadental.com'
const SITE_NAME = 'Usha Multi Speciality Dental Clinic'
// Shorter brand tag used only in <title> tags — Google truncates titles past
// ~60 characters, so the full name (used everywhere else: OG tags, schema,
// footer, body copy) is too long to also append to every page title.
const SITE_NAME_SHORT = 'Usha Dental Clinic'
const DEFAULT_IMAGE = `${SITE_URL}/og-image.jpg`

// Clinic identity — reused across every page's LocalBusiness/Dentist schema
export const CLINIC = {
  name: NAP.name,
  legalName: NAP.name,
  telephone: NAP.phoneE164,
  streetAddress: NAP.street,
  addressLocality: NAP.locality,
  addressRegion: NAP.region,
  postalCode: NAP.postalCode,
  addressCountry: NAP.country,
  url: SITE_URL,
  image: DEFAULT_IMAGE,
  priceRange: '₹₹',
  sameAs: NAP.sameAs,
}

/**
 * Drop this at the top of any page to control that page's <title>,
 * meta description, canonical URL, Open Graph / Twitter tags, and
 * (optionally) inject one or more JSON-LD structured-data blocks.
 *
 * jsonLd: a single schema.org object, or an array of them.
 */
// lang: page language ('en' or 'hi'). alternates: other-language versions of
// this page, e.g. [{ lang: 'hi', path: '/hi' }] — written as hreflang links.
export default function SEO({ title, description, path = '/', keywords, image, jsonLd, noindex = false, type = 'website', lang = 'en', alternates = [] }) {
  const fullTitle = title ? `${title} | ${SITE_NAME_SHORT}` : `Best Dentist in Sitamarhi | ${SITE_NAME_SHORT}`
  const canonical = `${SITE_URL}${path}`
  const desc = description || 'Usha Multi Speciality Dental Clinic, Bhavdepur, Sitamarhi, Bihar. Root canal, dental implants, braces, cosmetic & pediatric dentistry by Dr. Suresh Kumar & Dr. Preeti Rajguru.'
  const img = image || DEFAULT_IMAGE
  const schemas = jsonLd ? (Array.isArray(jsonLd) ? jsonLd : [jsonLd]) : []

  return (
    <Helmet>
      <html lang={lang} />
      <title>{fullTitle}</title>
      <meta name="description" content={desc} />
      {keywords && <meta name="keywords" content={keywords} />}
      {/* No canonical on noindex pages (404, login) */}
      {!noindex && <link rel="canonical" href={canonical} />}
      {noindex
        ? <meta name="robots" content="noindex, nofollow" />
        : <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />}

      {!noindex && alternates.length > 0 && [{ lang, path }, ...alternates].map(a => (
        <link key={a.lang} rel="alternate" hrefLang={a.lang === 'en' ? 'en-IN' : 'hi-IN'} href={`${SITE_URL}${a.path}`} />
      ))}
      {!noindex && alternates.length > 0 && <link rel="alternate" hrefLang="x-default" href={`${SITE_URL}${lang === 'en' ? path : alternates.find(a => a.lang === 'en')?.path || '/'}`} />}

      {/* Open Graph */}
      <meta property="og:type" content={type} />
      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={desc} />
      <meta property="og:url" content={canonical} />
      <meta property="og:image" content={img} />
      <meta property="og:image:alt" content={fullTitle} />
      <meta property="og:locale" content={lang === 'hi' ? 'hi_IN' : 'en_IN'} />

      {/* Twitter */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={desc} />
      <meta name="twitter:image" content={img} />

      {/* Local SEO */}
      <meta name="geo.region" content="IN-BR" />
      <meta name="geo.placename" content="Sitamarhi" />

      {schemas.map((schema, i) => (
        <script key={i} type="application/ld+json">{JSON.stringify(schema)}</script>
      ))}
    </Helmet>
  )
}

// Full Dentist/LocalBusiness schema — use once on the Home page.
export function dentistSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Dentist',
    '@id': `${SITE_URL}/#dentist`,
    name: CLINIC.name,
    image: CLINIC.image,
    logo: `${SITE_URL}/usha-dental-logo.png`,
    url: CLINIC.url,
    telephone: CLINIC.telephone,
    priceRange: CLINIC.priceRange,
    foundingDate: String(NAP.established),
    currenciesAccepted: 'INR',
    paymentAccepted: 'Cash, UPI, Card',
    hasMap: 'https://maps.google.com/maps?q=Usha%20Multi%20Speciality%20Dental%20Clinic%2C%20Bhavdepur%2C%20Sitamarhi%2C%20Bihar%20843302',
    // Same as the OPD timings shown on the Contact page
    openingHoursSpecification: [
      { '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday'], opens: '10:00', closes: '14:00' },
      { '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday'], opens: '16:00', closes: '19:00' },
      { '@type': 'OpeningHoursSpecification', dayOfWeek: ['Thursday', 'Friday'], opens: '10:00', closes: '14:00' },
      { '@type': 'OpeningHoursSpecification', dayOfWeek: ['Thursday', 'Friday'], opens: '16:00', closes: '18:00' },
      { '@type': 'OpeningHoursSpecification', dayOfWeek: 'Saturday', opens: '09:00', closes: '13:00' },
    ],
    address: {
      '@type': 'PostalAddress',
      streetAddress: CLINIC.streetAddress,
      addressLocality: CLINIC.addressLocality,
      addressRegion: CLINIC.addressRegion,
      postalCode: CLINIC.postalCode,
      addressCountry: CLINIC.addressCountry,
    },
    ...(NAP.latitude != null && NAP.longitude != null
      ? { geo: { '@type': 'GeoCoordinates', latitude: NAP.latitude, longitude: NAP.longitude } }
      : {}),
    email: NAP.email,
    areaServed: ['Sitamarhi', 'Bhavdepur', 'Dumra', 'Riga', 'Pupri', 'Bairgania', 'Sitamarhi district, Bihar'].map(name => ({ '@type': 'Place', name })),
    medicalSpecialty: ['Dentistry', 'Orthodontics', 'Oral Surgery', 'Pediatric Dentistry', 'Cosmetic Dentistry'],
    employee: DOCTORS.map(d => ({ '@id': d['@id'] })),
    ...(CLINIC.sameAs.length ? { sameAs: CLINIC.sameAs } : {}),
  }
}

// WebSite schema — helps Google show the clinic's name (instead of the bare
// domain) above search results. Use once on the Home page.
export function websiteSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${SITE_URL}/#website`,
    name: SITE_NAME,
    alternateName: [SITE_NAME_SHORT, 'Usha Dental'],
    url: `${SITE_URL}/`,
    inLanguage: 'en-IN',
    publisher: { '@id': `${SITE_URL}/#dentist` },
  }
}

// List of services/treatments as an OfferCatalog — use on the Specializations
// page so Google can understand the specific services offered, matching the
// standard schema.org pattern for a local business's service list.
export function servicesSchema(specs) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Dentist',
    '@id': `${SITE_URL}/#dentist`,
    name: CLINIC.name,
    hasOfferCatalog: {
      '@type': 'OfferCatalog',
      name: 'Dental Services in Sitamarhi',
      itemListElement: specs.map(s => ({
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Service',
          name: s.title,
          description: s.desc,
          areaServed: 'Sitamarhi, Bihar',
        },
      })),
    },
  }
}

export function breadcrumbSchema(items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: it.name,
      item: `${SITE_URL}${it.path}`,
    })),
  }
}

export function faqSchema(faqs) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(f => ({
      '@type': 'Question',
      name: f.question,
      acceptedAnswer: { '@type': 'Answer', text: f.answer },
    })),
  }
}

export function articleSchema(post) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.excerpt || undefined,
    image: post.cover_image || DEFAULT_IMAGE,
    datePublished: post.published_at,
    dateModified: post.updated_at || post.published_at,
    author: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
    publisher: {
      '@type': 'Organization',
      name: SITE_NAME,
      logo: { '@type': 'ImageObject', url: `${SITE_URL}/usha-dental-logo.png` },
    },
    mainEntityOfPage: { '@type': 'WebPage', '@id': `${SITE_URL}/blog/${post.slug}` },
  }
}

// The clinic's dentists. Only confirmed facts: name, title, degree shown on
// the About page. TODO(client): registration numbers / years of experience /
// specialisations if the doctors want them listed.
export const DOCTORS = [
  {
    '@type': ['Person', 'Physician'],
    '@id': `${SITE_URL}/about#dr-suresh-kumar`,
    name: 'Dr. Suresh Kumar',
    jobTitle: 'Consultant Implantologist',
    honorificSuffix: 'BDS, PGCOI',
    alumniOf: [
      { '@type': 'CollegeOrUniversity', name: 'Government Dental College and Hospital, Mumbai' },
      { '@type': 'CollegeOrUniversity', name: 'Maulana Azad Institute of Dental Sciences, New Delhi' },
    ],
    image: `${SITE_URL}/dr-suresh-kumar.jpg`,
    worksFor: { '@id': `${SITE_URL}/#dentist` },
  },
  {
    '@type': ['Person', 'Physician'],
    '@id': `${SITE_URL}/about#dr-preeti-rajguru`,
    name: 'Dr. Preeti Rajguru',
    jobTitle: 'Dentist',
    honorificSuffix: 'BDS, MDS',
    alumniOf: [
      { '@type': 'CollegeOrUniversity', name: 'Government Dental College and Hospital, Mumbai' },
      { '@type': 'CollegeOrUniversity', name: 'Government Dental College and Research Institute, Bengaluru' },
    ],
    image: `${SITE_URL}/dr-preeti-rajguru.jpg`,
    worksFor: { '@id': `${SITE_URL}/#dentist` },
  },
]

export function doctorsSchema() {
  return DOCTORS.map(d => ({ '@context': 'https://schema.org', ...d }))
}
