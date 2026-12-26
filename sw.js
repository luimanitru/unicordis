/* Service worker de unicordis: la app abre sin conexión.
   App: primero la copia guardada y se actualiza por detrás. Contenido: primero la red, y la copia si no hay red. */
const VERSION = 'uc-v49';
// Caché aparte, que no se borra al actualizar: guarda cuándo llegó el último aviso (para el diagnóstico y para renovar la inscripción).
const ESTADO = 'uc-estado';
const APP = ['./', 'index.html', 'styles.css', 'app.js', 'manifest.webmanifest',
  'avisos.js', 'icons/logo.svg', 'icons/logo-oscuro.svg', 'icons/qr.svg', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/badge-96.png',
  'fonts/poppins-latin-300-normal.woff2', 'fonts/poppins-latin-400-normal.woff2', 'fonts/poppins-latin-600-normal.woff2',
  'contenido/config.json', 'contenido/indice.json'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(APP.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== ESTADO).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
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
  if (url.origin !== location.origin) return;            // la agenda de Google va directo a la red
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

/* Aviso diario: llega desde Firebase Cloud Messaging y se muestra aquí. Tocarlo abre la app. */
self.addEventListener('push', (e) => {
  let p = {};
  try { p = e.data ? e.data.json() : {}; } catch { p = {}; }
  const n = p.notification || {}, d = p.data || {};
  const titulo = d.titulo || n.title || 'unicordis';
  const cuerpo = d.cuerpo || n.body || 'Tu tarjeta de hoy te espera.';
  const url = d.url || './';
  const nota = { recibido: Date.now(), enviado: Date.parse(d.enviado || '') || null };
  e.waitUntil(Promise.all([
    self.registration.showNotification(titulo, {
      body: cuerpo, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', tag: 'tarjeta-del-dia', renotify: true, data: { url },
    }),
    caches.open(ESTADO).then((c) => c.put('./estado/ultimo-aviso.json', new Response(JSON.stringify(nota), { headers: { 'content-type': 'application/json' } }))).catch(() => {}),
  ]));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const destino = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ws) => {
    const w = ws.find((c) => c.url.startsWith(self.registration.scope));
    if (w) { w.navigate?.(destino); return w.focus(); }
    return self.clients.openWindow(destino);
  }));
});
