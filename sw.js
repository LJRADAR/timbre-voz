// Guarda o app para uso offline e libera o uso de vários núcleos (COOP/COEP).
const CACHE = 'timbre-1';
const EXTERNOS = ['cdn.jsdelivr.net'];

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('timbre-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  ),
);

function isolar(r) {
  if (!r || r.type === 'opaque' || r.status === 0) return r;
  const h = new Headers(r.headers);
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Embedder-Policy', 'require-corp');
  h.set('Cross-Origin-Resource-Policy', 'cross-origin');
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  const nosso = url.origin === location.origin && url.pathname.startsWith(new URL('./', location).pathname);
  if (request.method !== 'GET' || !(nosso || EXTERNOS.includes(url.hostname)) || request.headers.has('range')) return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const imutavel = !nosso || /\/(assets|voz|espeak)\//.test(url.pathname);
      const guardado = await cache.match(request, { ignoreVary: true });
      if (guardado && imutavel) return nosso ? isolar(guardado) : guardado;
      try {
        const r = await fetch(request);
        if (r.ok) cache.put(request, r.clone()).catch(() => {});
        return nosso ? isolar(r) : r;
      } catch (erro) {
        if (guardado) return isolar(guardado);
        throw erro;
      }
    })(),
  );
});
