// The beach may have no signal that day: whatever was opened once opens again without one.
const SITE = 'site';
const LAND = 'land';
/** The oldest go first. A spot takes about ten squares and twenty to forty pieces of hill. */
const MOST = { [SITE]: 60, [LAND]: 1500 };

addEventListener('install', () => skipWaiting());
addEventListener('activate', (e) => e.waitUntil(clients.claim()));

async function keep(name, request, response) {
  const cache = await caches.open(name);
  await cache.put(request, response);
  const all = await cache.keys();
  await Promise.all(all.slice(0, Math.max(0, all.length - MOST[name])).map((old) => cache.delete(old)));
}
/** Only what is ours and complete. */
const good = (r) =>
  r.status === 200 &&
  r.type === 'basic' &&
  !r.redirected &&
  !/no-store/.test(r.headers.get('cache-control') ?? '');

addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  const root = new URL('./', location.href);
  if (request.method !== 'GET' || url.origin !== root.origin) return;
  const path = url.pathname.slice(root.pathname.length);
  const page = request.mode === 'navigate';
  // The map, in any of its languages.
  if (page && !/^([a-z-]+\/)?$/.test(path)) return;
  // The page itself comes fresh whenever it can; its parts and the land never change under the same name.
  const land = /^(around|hills)\//.test(path);
  if (!page && !land && !/^assets\/|\.(svg|png|webmanifest)$/.test(path)) return;
  const name = land ? LAND : SITE;
  const key = page ? root.href + path : request;
  e.respondWith(
    (async () => {
      const kept = () => caches.match(key, { cacheName: name });
      if (!page) {
        const had = await kept();
        if (had) return had;
      }
      try {
        const fresh = await fetch(request);
        if (good(fresh)) e.waitUntil(keep(name, key, fresh.clone()).catch(() => {}));
        return fresh;
      } catch (error) {
        const had = await kept();
        if (had) return had;
        throw error;
      }
    })(),
  );
});
