// Bump this version whenever a cached file changes.
const prefix = 'meditation-' + self.registration.scope + '-'
const version = prefix + '1'
const assets = ['index.html', 'timer.js', 'manifest.webmanifest',
  'icon-180.png', 'icon-192.png', 'icon-512.png']

self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache =>
    cache.addAll(assets.map(path => new Request(path, { cache: 'reload' })))
  ))
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== version) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET') return
  const key = request.mode === 'navigate' ? 'index.html' : request
  event.respondWith(caches.match(key, { cacheName: version })
    .then(hit => hit || fetch(request)))
})

self.addEventListener('message', event => {
  if (event.data !== 'check') return
  event.waitUntil((async () => {
    const cache = await caches.open(version)
    const hits = await Promise.all(assets.map(path => cache.match(path)))
    event.ports[0].postMessage(hits.every(Boolean))
  })())
})
