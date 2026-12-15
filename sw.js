// Bump this version when shipping changes to anything in the offline shell.
const version = 'v5';
const scope = new URL(self.registration.scope);
const cachePrefix = `cw-trainer:${scope.href}:`;
const cacheName = cachePrefix + version;
const entry = new URL('index.html', scope).href;
const shell = new Set([
  'index.html',
  'manifest.json',
  'css/main.css',
  'css/themes.css',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
  'icons/apple-touch-icon.png',
  'js/app.js',
  'js/interface.js',
  'js/install.js',
  'js/keyer-console.js',
  'js/keyer-recording.js',
  'js/keyer-recording-worklet.js',
  'js/practice-console.js',
  'js/progress-view.js',
  'js/receive-view.js',
  'js/receive-worklet.js',
  'js/core/audio.js',
  'js/core/conditions.js',
  'js/core/decoder.js',
  'js/core/keyer.js',
  'js/core/morse.js',
  'js/core/practice.js',
  'js/core/progress.js',
  'js/core/receive.js',
  'js/core/timing.js',
  'js/core/wave.js',
  'firmware/xiao-browser/code.py',
].map(path => new URL(path, scope).href));

self.addEventListener('install', event => {
  const requests = [...shell].map(url => new Request(url, { cache: 'reload' }));
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(requests)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(cachePrefix) && name !== cacheName)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'ACTIVATE_UPDATE') event.waitUntil(self.skipWaiting());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  url.search = '';
  url.hash = '';
  const href = url.href;
  const appNavigation = request.mode === 'navigate' && (href === scope.href || href === entry);
  if (!appNavigation && !shell.has(href)) return;

  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(appNavigation ? entry : href) || fetch(request);
  })());
});
