/* Service worker de unicordis: la app abre sin conexión.
   App: primero la copia guardada y se actualiza por detrás. Contenido: primero la red, y la copia si no hay red. */
const VERSION = 'uc-v12';
const APP = ['./', 'index.html', 'styles.css', 'app.js', 'manifest.webmanifest',
  'icons/logo.svg', 'icons/logo-oscuro.svg', 'icons/qr.svg', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'fonts/poppins-latin-300-normal.woff2', 'fonts/poppins-latin-400-normal.woff2', 'fonts/poppins-latin-600-normal.woff2',
  'contenido/config.json', 'contenido/indice.json', 'nube.js', 'privacidad.html'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(APP.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => {
  if (e.data && e.data.tipo === 'precargar') {
    caches.open(VERSION).then((c) => Promise.all(e.data.urls.map((u) => fetch(u).then((r) => r.ok && c.put(u, r)).catch(() => {}))));
  }
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) { // librerías de Firebase: versión fija, se guardan
    e.respondWith(caches.match(req).then((g) => g || fetch(req).then((r) => { if (r.ok) { const c = r.clone(); caches.open(VERSION).then((x) => x.put(req, c)); } return r; })));
    return;
  }
  if (url.origin !== location.origin) return;            // la agenda de Google y Firebase van directo a la red
  if (req.headers.get('range')) return;                   // audio por partes: lo maneja el navegador
  const esContenido = url.pathname.includes('/contenido/');
  if (esContenido) {
    e.respondWith(fetch(req).then((r) => {
      if (r.ok) { const copia = r.clone(); caches.open(VERSION).then((c) => c.put(req, copia)); }
      return r;
    }).catch(() => caches.match(req, { ignoreSearch: true })));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((guardada) => {
    const red = fetch(req, { cache: 'no-cache' }).then((r) => {
      if (r.ok && r.type === 'basic') { const copia = r.clone(); caches.open(VERSION).then((c) => c.put(req, copia)); }
      return r;
    }).catch(() => guardada);
    return guardada || red;
  }));
});
