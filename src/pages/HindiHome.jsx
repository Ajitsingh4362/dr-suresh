import { Link } from 'react-router-dom'
import SEO, { faqSchema, breadcrumbSchema, dentistSchema } from '../components/SEO'
import Icon from '../components/Icon'
import { NAP, OPD_TIMINGS } from '../data/clinic'

// /hi — the clinic in Hindi, for patients (and AI assistants) searching in
// Hindi, e.g. "सीतामढ़ी में दांत का डॉक्टर". Facts only; treatment links go
// to the detailed English pages.

const ADDRESS_HI = 'भवदेपुर चौक के पास, शिव मंदिर, माता वैष्णो मंदिर रोड, भवदेपुर, सीतामढ़ी, बिहार 843302'

const TREATMENTS_HI = [
  { hi: 'रूट कैनाल ट्रीटमेंट (RCT)', text: 'संक्रमित या दर्द वाले दांत को निकाले बिना बचाने का इलाज।', to: '/root-canal-treatment-sitamarhi' },
  { hi: 'डेंटल इम्प्लांट', text: 'टूटे या निकले हुए दांत की जगह मज़बूत, असली जैसा नया दांत।', to: '/dental-implants-sitamarhi' },
  { hi: 'ब्रेसेस (दांत सीधे करना)', text: 'टेढ़े-मेढ़े, आगे निकले या दूर-दूर दांतों का इलाज — बच्चों और बड़ों दोनों के लिए।', to: '/braces-orthodontics-sitamarhi' },
  { hi: 'कॉस्मेटिक डेंटिस्ट्री / स्माइल मेकओवर', text: 'टूटे, पीले या असमान दांतों को सुंदर बनाना।', to: '/cosmetic-dentistry-sitamarhi' },
  { hi: 'दांतों की सफ़ाई और व्हाइटनिंग', text: 'चाय, गुटखा, पान या तंबाकू के दाग़ हटाकर दांतों को साफ़ और चमकदार बनाना।', to: '/teeth-whitening-sitamarhi' },
  { hi: 'बच्चों के दांतों का इलाज', text: 'बच्चों के दांतों की जांच, कीड़ा (कैविटी) से बचाव और कोमल इलाज।', to: '/pediatric-dentist-sitamarhi' },
  { hi: 'दांत निकालना (अक्ल दाढ़ सहित)', text: 'जो दांत बचाया न जा सके या अक्ल दाढ़ बार-बार दर्द दे, उसे सुरक्षित तरीके से निकालना।', to: '/tooth-extraction-sitamarhi' },
  { hi: 'इमरजेंसी डेंटल केयर', text: 'तेज़ दर्द, सूजन, दांत टूटने या चोट लगने पर तुरंत इलाज।', to: '/emergency-dentist-sitamarhi' },
]

const DAY_HI = { 'Monday – Wednesday': 'सोमवार – बुधवार', 'Thursday – Friday': 'गुरुवार – शुक्रवार', Saturday: 'शनिवार', Sunday: 'रविवार' }
const timeHi = t => t
  .replace('Morning only', 'केवल सुबह').replace('Emergency only', 'केवल इमरजेंसी').replace('Closed', 'बंद')
  .replace(/(\d{1,2}:\d{2}) AM/g, 'सुबह $1')
  // 12–3 PM is दोपहर (afternoon), 4 PM onwards शाम (evening)
  .replace(/(\d{1,2}):(\d{2}) PM/g, (_, h, m) => `${(+h === 12 || +h < 4) ? 'दोपहर' : 'शाम'} ${h}:${m}`)

const FAQ_HI = [
  { q: 'सीतामढ़ी में उषा मल्टी स्पेशियलिटी डेंटल क्लिनिक कहाँ है?', a: `क्लिनिक ${ADDRESS_HI} पर है। फ़ोन और व्हाट्सऐप: ${NAP.phoneDisplay}।` },
  { q: 'क्लिनिक में कौन-कौन डॉक्टर हैं?', a: 'डॉ. सुरेश कुमार (BDS, गवर्नमेंट डेंटल कॉलेज एंड हॉस्पिटल, मुंबई; PGCOI, मौलाना आज़ाद इंस्टीट्यूट ऑफ़ डेंटल साइंसेज़, नई दिल्ली; कंसल्टेंट इम्प्लांटोलॉजिस्ट) और डॉ. प्रीति राजगुरु (BDS, गवर्नमेंट डेंटल कॉलेज एंड हॉस्पिटल, मुंबई; MDS, गवर्नमेंट डेंटल कॉलेज एंड रिसर्च इंस्टीट्यूट, बेंगलुरु)।' },
  { q: 'क्लिनिक कब से चल रहा है?', a: `क्लिनिक की स्थापना ${NAP.established} में हुई थी।` },
  { q: 'क्या रूट कैनाल में दर्द होता है?', a: 'रूट कैनाल लोकल एनेस्थीसिया (सुन्न करने की दवा) देकर किया जाता है, इसलिए ज़्यादातर मरीज़ों को इलाज के दौरान दर्द नहीं, बस हल्का दबाव महसूस होता है।' },
  { q: 'अपॉइंटमेंट कैसे बुक करें?', a: `${NAP.phoneDisplay} पर कॉल या व्हाट्सऐप करें, या www.ushadental.com/contact पर ऑनलाइन बुक करें।` },
  { q: 'इलाज का ख़र्च कितना है?', a: 'ख़र्च दांत की स्थिति और इलाज पर निर्भर करता है। जांच के बाद डॉक्टर सही अनुमान बताते हैं। मौजूदा फ़ीस के लिए कॉल या व्हाट्सऐप करें।' },
]

const h2 = { fontFamily: 'var(--font-display)', fontSize: 'var(--fs-3xl)', color: 'var(--navy-800)', fontWeight: 600, marginBottom: 'var(--space-5)' }
const p = { fontSize: 'var(--fs-lg)', color: 'var(--charcoal)', lineHeight: 1.9, marginBottom: 'var(--space-4)' }

export default function HindiHome() {
  const wa = encodeURIComponent('नमस्ते, मुझे उषा मल्टी स्पेशियलिटी डेंटल क्लिनिक में अपॉइंटमेंट चाहिए।')
  return (
    <div className="page-fade" lang="hi">
      <SEO
        lang="hi"
        alternates={[{ lang: 'en', path: '/' }]}
        title="सीतामढ़ी में दांतों का डॉक्टर — उषा डेंटल क्लिनिक"
        description="उषा मल्टी स्पेशियलिटी डेंटल क्लिनिक, भवदेपुर, सीतामढ़ी: रूट कैनाल, इम्प्लांट, ब्रेसेस, बच्चों के दांत। डॉ. सुरेश कुमार (BDS, PGCOI) और डॉ. प्रीति राजगुरु (BDS, MDS)। कॉल: +91 89873 67274"
        path="/hi"
        jsonLd={[
          dentistSchema(),
          faqSchema(FAQ_HI.map(f => ({ question: f.q, answer: f.a }))),
          breadcrumbSchema([{ name: 'Home', path: '/' }, { name: 'हिंदी', path: '/hi' }]),
        ]}
      />

      <section style={{ background: 'linear-gradient(160deg, var(--ivory), var(--white) 60%, var(--teal-pale))', padding: '150px 0 var(--space-16)' }}>
        <div className="container" style={{ maxWidth: '900px' }}>
          <p style={{ fontSize: 'var(--fs-sm)', marginBottom: 'var(--space-4)' }}><Link to="/" lang="en" hrefLang="en" style={{ color: 'var(--gold-deep)' }}>Read in English →</Link></p>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 'var(--fs-4xl)', color: 'var(--navy-800)', fontWeight: 600, lineHeight: 1.3, marginBottom: 'var(--space-5)' }}>
            सीतामढ़ी में दांतों का इलाज — उषा मल्टी स्पेशियलिटी डेंटल क्लिनिक
          </h1>
          <p style={p}>
            उषा मल्टी स्पेशियलिटी डेंटल क्लिनिक सीतामढ़ी के भवदेपुर में स्थित दांतों का क्लिनिक है, जिसकी स्थापना {NAP.established} में हुई। यहाँ डॉ. सुरेश कुमार (BDS, PGCOI) और डॉ. प्रीति राजगुरु (BDS, MDS) दांतों के दर्द, रूट कैनाल, इम्प्लांट, ब्रेसेस और बच्चों के दांतों का इलाज करते हैं।
          </p>
          <div style={{ display: 'flex', gap: 'var(--space-3)', flexWrap: 'wrap', marginTop: 'var(--space-6)' }} data-track-location="hindi_page">
            <a href={`tel:${NAP.phoneE164}`} className="btn-primary btn-lg"><Icon name="phone" size={18} />कॉल करें</a>
            <a href={`https://wa.me/${NAP.whatsapp}?text=${wa}`} target="_blank" rel="noopener noreferrer" className="btn-whatsapp btn-lg"><Icon name="whatsapp" size={18} />व्हाट्सऐप करें</a>
            <Link to="/contact#book" className="btn-outline-dark btn-lg"><Icon name="calendar" size={18} />ऑनलाइन बुक करें</Link>
          </div>
        </div>
      </section>

      <section style={{ padding: 'var(--section-y) 0', background: 'var(--white)' }}>
        <div className="container" style={{ maxWidth: '900px' }}>
          <h2 style={h2}>यहाँ होने वाले इलाज</h2>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {TREATMENTS_HI.map(t => (
              <li key={t.to} style={{ padding: 'var(--space-4) 0', borderBottom: '1px solid rgba(15,39,68,0.08)' }}>
                <h3 style={{ fontSize: 'var(--fs-lg)', fontFamily: 'var(--font-body)', fontWeight: 700, color: 'var(--navy-800)', marginBottom: 'var(--space-1)' }}>{t.hi}</h3>
                <p style={{ fontSize: 'var(--fs-base)', color: 'var(--text-muted)', lineHeight: 1.8, margin: 0 }}>
                  {t.text} <Link to={t.to} style={{ color: 'var(--gold-deep)', whiteSpace: 'nowrap' }}>पूरी जानकारी (English) →</Link>
                </p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section style={{ padding: 'var(--section-y) 0', background: 'var(--ivory)' }}>
        <div className="container" style={{ maxWidth: '900px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 'var(--space-10)' }}>
          <div>
            <h2 style={h2}>पता और संपर्क</h2>
            <p style={p}><strong>{NAP.name}</strong><br />{ADDRESS_HI}</p>
            <p style={p}>फ़ोन / व्हाट्सऐप: <a href={`tel:${NAP.phoneE164}`} style={{ color: 'var(--maroon)', fontWeight: 600 }}>{NAP.phoneDisplay}</a></p>
          </div>
          <div>
            <h2 style={h2}>ओपीडी का समय</h2>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--fs-base)' }}>
              <tbody>
                {OPD_TIMINGS.map(t => (
                  <tr key={t.day} style={{ borderBottom: '1px solid rgba(15,39,68,0.08)' }}>
                    <th scope="row" style={{ textAlign: 'left', padding: 'var(--space-3) 0', fontWeight: 600, color: 'var(--navy-800)' }}>{DAY_HI[t.day] || t.day}</th>
                    <td style={{ padding: 'var(--space-3) 0', color: 'var(--text-muted)' }}>
                      {timeHi(t.morning)}{t.open && t.evening !== 'Morning only' ? `, ${timeHi(t.evening)}` : t.open ? ` (${timeHi(t.evening)})` : ` — ${timeHi(t.evening)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section style={{ padding: 'var(--section-y) 0', background: 'var(--white)' }}>
        <div className="container" style={{ maxWidth: '900px' }}>
          <h2 style={h2}>अक्सर पूछे जाने वाले सवाल</h2>
          {FAQ_HI.map(f => (
            <div key={f.q} style={{ padding: 'var(--space-4) 0', borderBottom: '1px solid rgba(15,39,68,0.08)' }}>
              <h3 style={{ fontSize: 'var(--fs-lg)', fontFamily: 'var(--font-body)', fontWeight: 700, color: 'var(--navy-800)', marginBottom: 'var(--space-2)' }}>{f.q}</h3>
              <p style={{ fontSize: 'var(--fs-base)', color: 'var(--text-muted)', lineHeight: 1.85, margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
