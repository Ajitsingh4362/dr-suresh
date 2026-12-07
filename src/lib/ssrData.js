// Data that the build put into a prerendered page (e.g. a blog post), so the
// page renders its real content straight away — on the server while
// prerendering, and in the browser before any Supabase request.
//
// Server: scripts/seo-postbuild.mjs sets globalThis.__USHA_DATA__ before
// rendering, then writes it into the page as <script id="usha-data">.
// Browser: we read that script tag once.
let clientData

export function getSsrData(key) {
  if (typeof window === 'undefined') return globalThis.__USHA_DATA__?.[key]
  if (clientData === undefined) {
    clientData = null
    try {
      const el = document.getElementById('usha-data')
      if (el) clientData = JSON.parse(el.textContent)
    } catch (_) {}
  }
  return clientData?.[key]
}
