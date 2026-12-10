// "Review us on Google" box. Links to /review, which vercel.json redirects
// to the clinic's Google review page, so the Google link lives in one place
// (vercel.json) and the printed QR code (/review-qr.png) never has to change.
// A plain <a>, not a router <Link>: the redirect happens on the server.
export default function GoogleReviewCTA() {
  return (
    <section style={{ padding: '70px 0', background: 'var(--white)' }}>
      <div className="container">
        <div className="greview-box">
          <div className="greview-text">
            <span className="section-tag">Patient Reviews</span>
            <div className="gold-line" />
            <h2 className="section-title" style={{ marginBottom: '12px' }}>Treated at our clinic?</h2>
            <p className="section-desc" style={{ marginBottom: '24px' }}>
              Please share your experience on Google. It takes a minute and helps other families in Sitamarhi find good dental care.
            </p>
            <a href="/review" target="_blank" rel="noopener" className="btn-primary">Write a Google Review</a>
          </div>
          <div className="greview-qr">
            <img src="/review-qr.png" alt="QR code to write a Google review for Usha Multi Speciality Dental Clinic" width="160" height="160" loading="lazy" />
            <p>Scan with your phone camera</p>
          </div>
        </div>
      </div>
      <style>{`
        .greview-box { display: flex; align-items: center; justify-content: space-between; gap: 40px;
          border: 1px solid rgba(15,39,68,0.08); border-top: 3px solid var(--gold); padding: 40px; background: var(--ivory); }
        .greview-text { max-width: 560px; }
        .greview-qr { text-align: center; flex-shrink: 0; }
        .greview-qr img { display: block; background: #fff; padding: 8px; border: 1px solid rgba(15,39,68,0.1); }
        .greview-qr p { font-size: 12px; color: var(--text-muted); margin-top: 8px; font-family: var(--font-body); }
        @media (max-width: 768px) {
          .greview-box { padding: 28px 22px; }
          .greview-qr { display: none; } /* on a phone, the button is enough */
        }
      `}</style>
    </section>
  )
}
