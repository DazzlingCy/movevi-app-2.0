// Runtime cache for bundled images only; pages, scripts, API calls and videos
// always keep their usual network/update behaviour.
const prefix = 'movevi-image-cache-v1-';
const params = new URL(self.location.href).searchParams;
// A code-only release must not invalidate hundreds of unchanged pictures.
const version = params.get('media') || params.get('v') || 'local';
const thumbCache = prefix + version + '-thumb';
const fullCache = prefix + version + '-full';
const imagePath = /\.(?:avif|webp|png|jpe?g|gif|svg|ico)$/i;
const thumbPath = /^images\/(?:cities\/grid|recommendations\/(?:thumbnail|list)|run-scenes\/(?:cards|thumbnails|mode-covers))\//;
const inFlight = new Map();

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    try {
      const names = await caches.keys();
      await Promise.all(names.filter(name => name.startsWith(prefix) && name !== thumbCache && name !== fullCache)
        .map(name => caches.delete(name)));
    } catch {
      // Cache storage can be disabled or full; normal network loading is enough.
    }
    await self.clients.claim();
  })());
});

async function cacheImage(request, thumbnail) {
  let cache;
  try {
    cache = await caches.open(thumbnail ? thumbCache : fullCache);
    const hit = await cache.match(request);
    if (hit) return { response: hit };
  } catch {
    cache = undefined;
  }
  const response = await fetch(request);
  if (!cache || !response.ok || !response.headers.get('content-type')?.startsWith('image/')) {
    return { response };
  }
  const copy = response.clone();
  const save = (async () => {
    try {
      await cache.put(request, copy);
      const keys = await cache.keys();
      // Keep inexpensive list images separate from high-resolution covers.
      const limit = thumbnail ? 320 : 100;
      await Promise.all(keys.slice(0, Math.max(0, keys.length - limit)).map(key => cache.delete(key)));
    } catch {
      // Storage limits must never prevent rendering a downloaded image.
    }
  })();
  return { response, save };
}

function getImageJob(request, thumbnail) {
  const key = request.url;
  const existing = inFlight.get(key);
  if (existing) return existing;
  const job = cacheImage(request, thumbnail);
  inFlight.set(key, job);
  // Concurrent preloads and image elements reuse one response until it is
  // stored, even when the HTTP cache is cold.
  void job.then(result => result.save).catch(() => {}).finally(() => {
    if (inFlight.get(key) === job) inFlight.delete(key);
  });
  return job;
}

function imagePathInScope(value) {
  let url;
  try { url = new URL(value); } catch { return; }
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const path = url.pathname.slice(scope.pathname.length);
  if (!imagePath.test(path)) return;
  const scenePoster = path.startsWith('video/run-scenes/') && path.endsWith('.webp');
  if (!scenePoster && !path.startsWith('images/') && !path.startsWith('globe/') && path.includes('/')) return;
  return path;
}

self.addEventListener('message', event => {
  // On a fresh install, parser preloads may have finished before the worker
  // took control. Promote those already downloaded images into CacheStorage.
  // "only-if-cached" is deliberately used: no extra network activity.
  if (event.data?.type !== 'remember-visible-images' || !Array.isArray(event.data.urls)) return;
  event.waitUntil(Promise.allSettled(event.data.urls.slice(0, 24).map(async value => {
    if (typeof value !== 'string') return;
    const path = imagePathInScope(value);
    if (!path) return;
    const request = new Request(value, { cache: 'only-if-cached', mode: 'same-origin' });
    const result = await cacheImage(request, thumbPath.test(path));
    await result.save;
  })));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.destination !== 'image' || request.headers.has('range')) return;
  const path = imagePathInScope(request.url);
  if (!path) return;
  const job = getImageJob(request, thumbPath.test(path));
  event.respondWith(job.then(result => result.response.clone()));
  // Do not wait for the full body to be stored before displaying the image.
  event.waitUntil(job.then(result => result.save).catch(() => {}));
});
