// ---- PWA app-shell caching ----
// Lets the site/admin install like a native app on mobile.
//
// Rules (fixed): every PAGE load goes to the network first, so a refresh
// always shows the latest deployed version. The old version served most
// pages (e.g. /patient-dashboard, /about) from cache forever, so visitors
// kept seeing an old build after every deploy. Only Vite's hashed build
// files (/assets/*, which never change once built) are cache-first; other
// static files are refreshed in the background.
const CACHE_NAME = 'usha-shell-v2'
const SHELL_ASSETS = [
  '/manifest.json',
  '/usha-dental-logo-sm.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
]

function isPageRequest(req, url) {
  return req.mode === 'navigate' ||
    (req.headers.get('accept') || '').includes('text/html') ||
    url.pathname.endsWith('.html')
}

function putInCache(req, res) {
  if (res && res.ok && res.type === 'basic') {
    const copy = res.clone()
    caches.open(CACHE_NAME).then(function (cache) { cache.put(req, copy) })
  }
  return res
}

self.addEventListener('fetch', function(event) {
  const req = event.request
  const url = new URL(req.url)

  // Never intercept Supabase / third-party API calls or non-GET requests.
  if (req.method !== 'GET' || url.origin !== self.location.origin) return
  // Let the browser fetch the service worker itself normally.
  if (url.pathname === '/sw.js') return

  // Pages: network first (always fresh), cached copy only when offline.
  if (isPageRequest(req, url)) {
    event.respondWith(
      fetch(req).then(function (res) { return putInCache(req, res) }).catch(function () {
        return caches.match(req).then(function (cached) { return cached || caches.match('/') })
      })
    )
    return
  }

  // Hashed build files never change -> cache first is safe and fast.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then(function (cached) {
        return cached || fetch(req).then(function (res) { return putInCache(req, res) })
      })
    )
    return
  }

  // Everything else (images, manifest, icons): serve cached copy if any,
  // but always refresh it in the background.
  event.respondWith(
    caches.match(req).then(function (cached) {
      const network = fetch(req).then(function (res) { return putInCache(req, res) }).catch(function () { return cached })
      return cached || network
    })
  )
})

// ---- "New appointment" and day summary notifications ----
// Sent by whatsapp-notifier/push.js to the devices where alerts were turned on
// (admin panel -> Alerts); they also arrive while the panel is closed.
const panels = async () => (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
  .filter((c) => new URL(c.url).pathname.startsWith('/admin'))

// Asks an open panel to play the clinic's own tune. True if it is playing.
function ring(client, data) {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = (e) => resolve(e.data === true)
    setTimeout(() => resolve(false), 1200)
    client.postMessage({ type: 'alert', data }, [port2])
  })
}

self.addEventListener('push', (e) => {
  let data = {}
  try { data = e.data.json() } catch { /* shown as a general notice below */ }
  e.waitUntil((async () => {
    if (data.type === 'summary') {
      return self.registration.showNotification('Today at the clinic', {
        body: data.text, icon: '/icons/icon-192.png', badge: '/icons/alert-badge.png', tag: data.id, renotify: true,
        timestamp: Date.parse(data.at), data: { url: '/admin/analytics?p=today' },
      })
    }
    const open = await panels()
    const rang = await Promise.all(open.map((c) => ring(c, data)))
    // The phone's own sound is left out only when the tune is playing on the screen in use
    const silent = open.some((c, i) => rang[i] && c.visibilityState === 'visible')

    const test = data.type === 'test'
    const day = data.date && new Date(`${data.date}T00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
    await self.registration.showNotification(test ? 'Test alert' : 'New appointment', {
      body: test ? 'Appointment alerts are working on this device.'
        : [data.name, data.service, [day, data.time].filter(Boolean).join(', ')].filter(Boolean).join('\n') || 'Open the admin panel to see it.',
      icon: '/icons/icon-192.png',
      badge: '/icons/alert-badge.png',
      tag: `alert-${data.id || 'new'}`,
      timestamp: data.at ? Date.parse(data.at) : Date.now(),
      requireInteraction: !test,
      data: { url: test ? '/admin/alerts' : '/admin/appointments' },
      ...(silent ? { silent: true } : { renotify: true, vibrate: [400, 150, 400, 150, 800] }),
    })
  })())
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = e.notification.data?.url || '/admin/appointments'
  e.waitUntil((async () => {
    const [open] = await panels()
    if (!open) return self.clients.openWindow(url)
    await open.focus().catch(() => {})
    open.postMessage({ type: 'open', url })
  })())
})

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
))
self.addEventListener('activate', e => e.waitUntil(
  caches.keys()
    .then(names => Promise.all(names.filter(n => n !== CACHE_NAME).map(n => caches.delete(n))))
    .then(() => self.clients.claim())
))
