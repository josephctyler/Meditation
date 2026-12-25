// Bump this version whenever a cached file changes.
const prefix = 'meditation-' + self.registration.scope + '-'
const version = prefix + '5'
const assets = ['index.html', 'timer.js', 'style.css', 'bowl.wav', 'chime.wav', 'gong.wav', 'temple.wav', 'manifest.webmanifest',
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
