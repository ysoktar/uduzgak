// Keeps the last version of the app in the browser, so it opens without the internet.
// Accounts and files never go through here: only the page and what it is built from.
const cacheName = 'uduzgak-app'

async function keepPage(response) {
  const cache = await caches.open(cacheName)
  const page = await response.clone().text()
  const parts = [...page.matchAll(/"(\/(?:assets\/[\w.-]+|icon\.svg))"/g)].map(match => match[1])
  // The page comes last, so it never points at something that is not here.
  await cache.addAll(parts)
  await cache.put('/', response)
  for (const request of await cache.keys()) {
    const { pathname } = new URL(request.url)
    if (pathname !== '/' && !parts.includes(pathname)) {await cache.delete(request)}
  }
}

async function openPage(event) {
  try {
    const response = await fetch('/', { cache: 'no-cache', signal: AbortSignal.timeout(5000) })
    if (response.ok) {
      event.waitUntil(keepPage(response.clone()).catch(() => undefined))
      return response
    }
  } catch { /* The website does not answer, so the last version has to do. */ }
  return await caches.match('/') ?? fetch('/')
}

self.addEventListener('install', event => {
  self.skipWaiting()
  event.waitUntil(fetch('/', { cache: 'no-cache' }).then(keepPage))
})
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', event => {
  const { pathname, origin } = new URL(event.request.url)
  if (event.request.method !== 'GET' || origin !== location.origin) {return}
  if (event.request.mode === 'navigate' && pathname === '/') {event.respondWith(openPage(event))}
  else if (/^\/(assets\/|icon\.svg$)/.test(pathname)) {
    event.respondWith(caches.match(event.request).then(kept => kept ?? fetch(event.request)))
  }
})
