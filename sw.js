// Cambia este numero cada vez que subas una version nueva
const PREFIX = 'mi-musica-';
const CACHE_NAME = PREFIX + 'v12';
const FILES = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  // Solo borra versiones viejas de esta app: el dominio se comparte con Mis finanzas
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Canciones enviadas desde el menu Compartir de Android: se guardan aparte y la app las agrega al abrirse
function saveShared(files) {
  return new Promise((ok, no) => {
    const r = indexedDB.open('mi-musica-compartir', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files', { autoIncrement: true });
    r.onerror = () => no(r.error);
    r.onsuccess = () => {
      const db = r.result, tx = db.transaction('files', 'readwrite');
      files.forEach((f) => tx.objectStore('files').add(f));
      tx.oncomplete = () => { db.close(); ok(); };
      tx.onerror = tx.onabort = () => { db.close(); no(tx.error); };
    };
  });
}
async function receiveShare(request) {
  let result = 'ok';
  try {
    const files = (await request.formData()).getAll('audio').filter((f) => f instanceof File && f.size);
    if (files.length) await saveShared(files); else result = 'vacio';
  } catch (e) { console.error(e); result = 'error'; }
  return Response.redirect(new URL('./?compartido=' + result + '#/canciones', self.registration.scope).href, 303);
}

// Primero internet (para recibir actualizaciones); sin conexion, la copia guardada.
// Las canciones no pasan por aqui: viven en IndexedDB.
self.addEventListener('fetch', (event) => {
  if (event.request.method === 'POST' && event.request.url === new URL('compartir', self.registration.scope).href) {
    event.respondWith(receiveShare(event.request));
    return;
  }
  if (event.request.method !== 'GET') return;
  if (!event.request.url.startsWith(self.registration.scope)) return;
  event.respondWith(
    // no-cache: pregunta siempre al servidor; si no, el navegador reutiliza la version vieja hasta 10 minutos
    fetch(event.request.url, { cache: 'no-cache' })
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)));
        }
        return response;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true }).then((r) => r || Response.error()))
  );
});
