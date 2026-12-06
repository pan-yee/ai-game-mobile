const CACHE_PREFIX = 'zhanguo-3d-';
const CACHE_NAME = 'zhanguo-3d-v5.0.0';
const SHELL = new URL('./index.html', self.registration.scope);
const CORE = [
  SHELL.href,
  './manifest.webmanifest',
  './credits.txt',
  './icons/favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './assets/hero-banner.webp?v=5.0.0',
  './assets/general-baiqi.webp?v=5.0.0',
  './assets/general-limu.webp?v=5.0.0',
  './assets/general-sunbin.webp?v=5.0.0',
  './assets/zhanguo-pack.zgz?v=5.0.0',
  './assets/voice/baiqi_briefing.mp3?v=5.0.0',
  './assets/voice/baiqi_ult.mp3?v=5.0.0',
  './assets/voice/stage2_supply.mp3?v=5.0.0',
  './assets/voice/stage3_water.mp3?v=5.0.0',
  './assets/voice/boss_arrive.mp3?v=5.0.0',
  './assets/voice/victory_cheer.mp3?v=5.0.0',
  './assets/models/boss-general.glb?v=5.0.0',
  './assets/models/hero-limu.glb?v=5.0.0',
  './assets/models/hero-sunbin.glb?v=5.0.0',
  './assets/models/keep-qin.glb?v=5.0.0',
  './assets/voice/edict_chosen.mp3?v=5.0.0',
  './assets/voice/limu_briefing.mp3?v=5.0.0',
  './assets/voice/limu_ult.mp3?v=5.0.0',
  './assets/voice/stage1_boulders.mp3?v=5.0.0',
  './assets/voice/sunbin_briefing.mp3?v=5.0.0',
  './assets/voice/sunbin_ult.mp3?v=5.0.0',
  './assets/models/hero-baiqi.glb?v=5.0.0',
  './assets/bgm-warring-states.mp3?v=5.0.0',
  './assets/bgm-boss-war.mp3?v=5.0.0',
  .../* Vite bundles */ [],
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache =>
    cache.addAll(CORE.map(path => new Request(new URL(path, SHELL), { cache: 'reload' })))));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function serve(request) {
  const cache = await caches.open(CACHE_NAME);
  if (request.mode === 'navigate') {
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone()).catch(() => {});
      if (response.status < 500) return response;
      return await cache.match(request) ?? await cache.match(SHELL) ?? response;
    } catch {
      return await cache.match(request) ?? await cache.match(SHELL) ?? Response.error();
    }
  }

  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && response.status !== 206) await cache.put(request, response.clone()).catch(() => {});
  return response;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  const pathname = new URL(request.url).pathname;
  if (request.url === new URL('./sw.js', SHELL).href) return;
  if (request.mode !== 'navigate' && !/\.(?:js|css|webp|png|svg|zgz|mp3|glb|woff2|txt|webmanifest)$/i.test(pathname)) return;
  // The game only needs complete local media files. Leave uncached byte ranges to the network.
  if (request.headers.has('range')) {
    event.respondWith(caches.open(CACHE_NAME).then(async cache =>
      await cache.match(request) ?? await fetch(request)));
    return;
  }
  event.respondWith(serve(request));
});
