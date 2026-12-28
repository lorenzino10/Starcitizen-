// Service worker di NAVCOM: rende il sito utilizzabile offline dopo la prima visita.
// - web/vendor/ (Plotly): cache-first, il file ha la versione nel nome e non cambia mai.
// - tutto il resto dello stesso sito (HTML, JS, CSS, snapshot dati): network-first, con la
//   copia in cache come riserva quando la rete manca. Le richieste verso altri siti (es. l'API
//   CitizenHQ per l'aggiornamento live) non vengono toccate.
const CACHE = 'navcom-v4.10.0';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', 'index.html', 'css/navcom.css', 'js/app.js'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('navcom-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/')) return; // ponte telemetria: flusso continuo, mai in cache
  if (url.pathname.includes('/vendor/')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    })));
    return;
  }
  // no-cache: il browser rivalida ogni file con il sito (ETag) invece di usare per 10 minuti una
  // copia vecchia; evita di mescolare file di versioni diverse subito dopo un aggiornamento.
  e.respondWith(fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || Response.error())));
});
