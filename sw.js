// Abre siempre con la copia guardada: al instante, con buena señal, mala o ninguna. Cada versión se descarga completa
// en su propia copia y la app avisa cuando ya está. Sin subir el número de CACHE, los teléfonos no ven los cambios.
const CACHE = 'auto-mantenimiento-v10';
const ASSETS = ['./', 'index.html', 'styles.css', 'app.js', 'logic.js', 'ignis.js', 'icons.js', 'icons/motor.webp', 'icon.svg', 'icons/favicon-32.png', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  // Solo las versiones viejas de esta app: las demás de urouno.github.io guardan su copia en el mismo lugar
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('auto-mantenimiento-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // La página se pide y se guarda siempre como index.html: si otra app borra la copia, se rehace sola al abrir con señal
  // Hasta la versión 6 la foto era motor.jpg: si esa página sigue abierta cuando llega la nueva, recibe la de ahora
  const pide = e.request.mode === 'navigate' ? 'index.html' : url.pathname.endsWith('/motor.jpg') ? 'icons/motor.webp' : e.request;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const copia = await c.match(pide, { ignoreSearch: true });
    if (copia) return copia;
    const res = await fetch(pide);
    if (res.ok) await c.put(pide, res.clone()).catch(() => {}); // sin espacio: se abre igual, solo no se guarda
    return res;
  })());
});
