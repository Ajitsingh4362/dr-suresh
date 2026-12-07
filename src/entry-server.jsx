// Build-time only: renders one URL of the site to HTML (used by
// scripts/seo-postbuild.mjs to prerender every public page). Never shipped
// to the browser.
import React from 'react'
import { renderToPipeableStream } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom/server'
import { HelmetProvider } from 'react-helmet-async'
import { Writable } from 'node:stream'
import { Layout } from './App.jsx'

// Resolves with { html, head, errors }. Waits for lazy pages (onAllReady),
// so the HTML contains the full page, not the loading spinner.
export function render(url) {
  return new Promise((resolve, reject) => {
    const helmetContext = {}
    const errors = []
    let html = ''
    const timer = setTimeout(() => { stream.abort(); reject(new Error('render timed out')) }, 20000)
    const stream = renderToPipeableStream(
      // Same tree as src/main.jsx, with StaticRouter instead of BrowserRouter
      <React.StrictMode>
        <HelmetProvider context={helmetContext}>
          <StaticRouter location={url}>
            <Layout />
          </StaticRouter>
        </HelmetProvider>
      </React.StrictMode>,
      {
        onAllReady() {
          const sink = new Writable({ write(chunk, _enc, cb) { html += chunk; cb() } })
          sink.on('finish', () => {
            clearTimeout(timer)
            const h = helmetContext.helmet
            const head = h
              ? [h.title, h.meta, h.link, h.script].map(x => x.toString()).filter(Boolean).join('\n    ')
              : ''
            const htmlAttrs = h ? h.htmlAttributes.toString() : ''
            resolve({ html, head, htmlAttrs, errors })
          })
          stream.pipe(sink)
        },
        onShellError(err) { clearTimeout(timer); reject(err) },
        onError(err) { errors.push(err) },
      }
    )
  })
}
