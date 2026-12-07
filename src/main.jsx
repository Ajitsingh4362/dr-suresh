import React from 'react'
import ReactDOM from 'react-dom/client'
import { HelmetProvider } from 'react-helmet-async'
import App from './App.jsx'
import './styles/fonts.css'
import './index.css'
import './styles/features.css'
import './styles/design-system.css'
import { installClickTracking } from './lib/analytics'

// Call / WhatsApp click events for Google Ads (one document-wide listener).
installClickTracking()
const app = (
  <React.StrictMode>
    <HelmetProvider>
      <App />
    </HelmetProvider>
  </React.StrictMode>
)
const rootEl = document.getElementById('root')
// Public pages arrive prerendered (scripts/seo-postbuild.mjs): attach React to
// that HTML instead of throwing it away. Pages without prerendered HTML
// (admin, patient dashboard, new blog posts) render from scratch as before.
if (rootEl.firstElementChild) ReactDOM.hydrateRoot(rootEl, app)
else ReactDOM.createRoot(rootEl).render(app)

// PWA: service worker register karo taaki "Add to Home Screen" / app install
// kaam kare, khaas kar Admin panel ko mobile pe app jaisa use karne ke liye.
if ('serviceWorker' in navigator) {
  // If an older service worker was already controlling this page, reload
  // once when the new one takes over, so the visitor gets the latest site
  // straight away (old one served stale pages from cache).
  const hadController = !!navigator.serviceWorker.controller
  let reloaded = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return
    reloaded = true
    window.location.reload()
  })
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then(reg => reg.update())
      .catch(() => {})
  })
}
