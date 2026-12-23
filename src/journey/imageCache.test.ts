import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { imageCacheVersion } from '../../scripts/image-cache-version';
import test from 'node:test';
import vm from 'node:vm';

const workerCode = readFileSync('public/image-cache-sw.js', 'utf8');
const scope = 'https://example.test/movevi-app-preview/';
const stores = new Map<string, Map<string, Response>>();

function boot(version: string, responseType = 'image/webp', media?: string) {
  const listeners = new Map<string, (event: any) => void>();
  let requests = 0;
  let cacheOnlyRequests = 0;
  const cacheStorage = {
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    open: async (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const data = stores.get(name)!;
      return {
        match: async (request: Request) => data.get(request.url)?.clone(),
        put: async (request: Request, response: Response) => { data.set(request.url, response); },
        keys: async () => [...data.keys()].map(url => ({ url })),
        delete: async (request: Request) => data.delete(request.url),
      };
    },
  };
  vm.runInNewContext(workerCode, {
    URL, Request, caches: cacheStorage,
    fetch: async (request: Request) => {
      if (request?.cache === 'only-if-cached') cacheOnlyRequests++;
      else requests++;
      return new Response('network-' + version, { headers: { 'content-type': responseType } });
    },
    self: {
      registration: { scope },
      location: { href: scope + 'image-cache-sw.js?v=' + version + (media ? '&media=' + media : '') },
      addEventListener: (name: string, handler: (event: any) => void) => listeners.set(name, handler),
      clients: { claim: async () => {} },
      skipWaiting: async () => {},
    },
  });
  const activate = async () => {
    let pending: Promise<unknown> | undefined;
    listeners.get('activate')!({ waitUntil: (promise: Promise<unknown>) => { pending = promise; } });
    await pending;
  };
  const request = async (url: string, destination = 'image', method = 'GET', range = false) => {
    let response: Promise<Response> | undefined;
    let pending: Promise<unknown> | undefined;
    listeners.get('fetch')!({
      request: { url: new URL(url, scope).href, destination, method, headers: new Headers(range ? { range: 'bytes=0-' } : {}) },
      respondWith: (promise: Promise<Response>) => { response = promise; },
      waitUntil: (promise: Promise<unknown>) => { pending = promise; },
    });
    const result = response ? await (await response).text() : undefined;
    await pending;
    return result;
  };
  const seed = async (urls: string[]) => {
    let pending: Promise<unknown> | undefined;
    listeners.get('message')!({ data: { type: 'remember-visible-images', urls }, waitUntil: (promise: Promise<unknown>) => { pending = promise; } });
    await pending;
  };
  return { activate, request, seed, count: () => requests, cacheOnlyCount: () => cacheOnlyRequests };
}

test('bundled image cache reuses images during a deployment and refreshes them for a new one', async () => {
  stores.clear();
  const first = boot('a');
  await first.activate();
  const hashed = 'images/recommendations/feature/0123456789abcdef0123.webp';
  const named = 'images/community/runners.webp';
  assert.equal(await first.request(hashed), 'network-a');
  assert.equal(await first.request(hashed), 'network-a');
  assert.equal(await first.request(named), 'network-a');
  assert.equal(await first.request(named), 'network-a');
  assert.equal(first.count(), 2);
  const next = boot('b');
  await next.activate();
  assert.equal(await next.request(hashed), 'network-b');
  assert.equal(await next.request(named), 'network-b');
  assert.equal(next.count(), 2);
  assert.ok(![...stores.keys()].some(name => name.includes('-a-')));
});

test('unchanged image content is reused after a code-only release', async () => {
  stores.clear();
  const a = boot('one', 'image/webp', 'same-media');
  await a.activate();
  const thumbnail = 'images/cities/grid/a.webp';
  const cover = 'images/journey/a.webp';
  assert.equal(await a.request(thumbnail), 'network-one');
  assert.equal(await a.request(cover), 'network-one');
  assert.ok([...stores.keys()].some(name => name.endsWith('-thumb')));
  assert.ok([...stores.keys()].some(name => name.endsWith('-full')));
  const b = boot('two', 'image/webp', 'same-media');
  await b.activate();
  assert.equal(await b.request(thumbnail), 'network-one');
  assert.equal(await b.request(cover), 'network-one');
  assert.equal(b.count(), 0);
  const c = boot('three', 'image/webp', 'changed-media');
  await c.activate();
  assert.equal(await c.request(thumbnail), 'network-three');
  assert.equal(c.count(), 1);
});

test('concurrent requests share the same cold image response', async () => {
  stores.clear();
  const worker = boot('concurrent');
  const url = 'images/cities/grid/a.webp';
  assert.deepEqual(await Promise.all([worker.request(url), worker.request(url), worker.request(url)]),
    ['network-concurrent', 'network-concurrent', 'network-concurrent']);
  assert.equal(worker.count(), 1);
});

test('media fingerprint changes for images but not videos or code', t => {
  const dir = mkdtempSync(join(tmpdir(), 'movevi-media-signature-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'images'));
  mkdirSync(join(dir, 'video', 'run-scenes'), { recursive: true });
  writeFileSync(join(dir, 'images', 'photo.webp'), 'image a');
  writeFileSync(join(dir, 'video', 'run-scenes', 'demo.mp4'), 'video a');
  writeFileSync(join(dir, 'video', 'run-scenes', 'demo.webp'), 'poster a');
  const before = imageCacheVersion(dir);
  writeFileSync(join(dir, 'video', 'run-scenes', 'demo.mp4'), 'video b');
  writeFileSync(join(dir, 'bundle.js'), 'code b');
  assert.equal(imageCacheVersion(dir), before);
  writeFileSync(join(dir, 'images', 'photo.webp'), 'image b');
  const after = imageCacheVersion(dir);
  assert.notEqual(after, before);
  writeFileSync(join(dir, 'video', 'run-scenes', 'demo.webp'), 'poster b');
  assert.notEqual(imageCacheVersion(dir), after);
});

test('the worker never intercepts videos, HTML, APIs, external images or ranges', async () => {
  stores.clear();
  const worker = boot('c');
  for (const [url, destination] of [
    ['video/run-scenes/desk-break.mp4', 'video'], ['index.html', 'document'],
    ['version.json', ''], ['api/avatar.webp', 'image'],
    ['https://other.test/photo.webp', 'image'], ['/unrelated/image.webp', 'image'],
  ]) assert.equal(await worker.request(url, destination), undefined);
  assert.equal(await worker.request('images/welfare/car.webp', 'image', 'POST'), undefined);
  assert.equal(await worker.request('images/welfare/car.webp', 'image', 'GET', true), undefined);
  assert.equal(worker.count(), 0);
});

test('a server fallback document is not cached as an image', async () => {
  stores.clear();
  const worker = boot('d', 'text/html');
  await worker.request('images/unknown.webp');
  await worker.request('images/unknown.webp');
  assert.equal(worker.count(), 2);
});

test('first-page images can be remembered without another network request', async () => {
  stores.clear();
  const worker = boot('seed');
  await worker.seed([
    scope + 'images/cities/cover/tokyo.webp',
    scope + 'video/routes/demo.mp4',
    'https://example.invalid/image.webp',
    scope + 'api/private.webp',
  ]);
  assert.equal(worker.cacheOnlyCount(), 1);
  assert.equal(worker.count(), 0);
  assert.equal(await worker.request('images/cities/cover/tokyo.webp'), 'network-seed');
  assert.equal(worker.count(), 0);
});
