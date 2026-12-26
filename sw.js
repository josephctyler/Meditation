// Bump this version whenever a cached file changes.
const prefix = 'meditation-' + self.registration.scope + '-'
const version = prefix + '18'
const audition = ['listen.html', 'listen-415135.wav', 'listen-193022.wav',
  'listen-482646.wav', 'listen-553049.wav', 'listen-449952.wav']
const assets = [...audition, 'index.html', 'timer.js', 'style.css', 'chime.wav', 'temple.wav', 'manifest.webmanifest',
  'icon-180.png', 'icon-192.png', 'icon-512.png']

self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache =>
    cache.addAll(assets.map(path => new Request(path, { cache: 'reload' })))
  ).then(() => self.skipWaiting()))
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
  const url = new URL(request.url)
  const file = url.pathname.split('/').pop()
  const local = url.href.startsWith(self.registration.scope)
  const key = local && audition.includes(file) ? file :
    request.mode === 'navigate' ? 'index.html' : request
  event.respondWith(caches.match(key, { cacheName: version })
    .then(hit => hit || fetch(request)))
})
