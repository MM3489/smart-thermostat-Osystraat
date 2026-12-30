/* sw.js: bewaart de app op je telefoon, zodat ze ook opent zonder internet.
   Eerst proberen we altijd het internet, zodat je meteen de nieuwste versie hebt.
   Lukt dat niet (of duurt het langer dan 3 seconden), dan komt de bewaarde versie. */
const DOOS = 'stook-8';
const BESTANDEN = ['./', 'index.html', 'stijl.css', 'logica.js', 'toestel.js', 'weer.js', 'gas.js', 'broker.js', 'app.js', 'icoon-blauw.png', 'manifest.webmanifest',
  ...[300, 400, 500, 600].map(d => `lettertype/albert-sans-${d}.woff2`)];

self.addEventListener('install', e => e.waitUntil(caches.open(DOOS).then(d => d.addAll(BESTANDEN.map(b => new Request(b, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(namen => Promise.all(namen.filter(n => n !== DOOS).map(n => caches.delete(n)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const eigen = new URL(e.request.url).origin === location.origin;
  if (e.request.method !== 'GET' || !eigen || e.request.url.endsWith('verbruik.json')) return;
  e.respondWith((async () => {
    const doos = await caches.open(DOOS);
    const bewaard = await doos.match(e.request, { ignoreSearch: true });
    const vers = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) doos.put(e.request, r.clone()); else if (bewaard) throw r.status; return r; });
    if (!bewaard) return vers;
    const teTraag = new Promise(ok => setTimeout(() => ok(bewaard), 3000));
    return Promise.race([vers.catch(() => bewaard), teTraag]);
  })());
});
