const CACHE_PREFIX = 'zhanguo-3d-';
const CACHE_NAME = 'zhanguo-3d-v6.0.0';
const SHELL = new URL('./index.html', self.registration.scope);
// Keep install atomic CORE lean (< 3MB): App Shell + Lobby portraits + Stage 1 first-frame essentials only
const CORE = [
  SHELL.href,
  './manifest.webmanifest',
  './credits.txt',
  './icons/favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './assets/hero-banner.webp?v=6.0.0',
  './assets/general-baiqi.webp?v=6.0.0',
  './assets/general-limu.webp?v=6.0.0',
  './assets/general-sunbin.webp?v=6.0.0',
  './assets/models/keep-qin.glb?v=6.0.0',
  './assets/models/hero-baiqi.glb?v=6.0.0',
  './assets/models/tower-archer.glb?v=6.0.0',
  './assets/models/tree-pine.glb?v=6.0.0',
  './assets/models/tree-cypress.glb?v=6.0.0',
  './assets/voice/baiqi_briefing.mp3?v=6.0.0',
  './assets/voice/stage1_boulders.mp3?v=6.0.0',
  './assets/bgm-warring-states.mp3?v=6.0.0',
  .../* Vite bundles */ [],
];

// Staged background prefetch: downloaded silently 2-at-a-time after activation so weak networks stay snappy
const STAGED_MODELS = [
  './assets/models/tower-catapult.glb?v=6.0.0',
  './assets/models/tower-barracks.glb?v=6.0.0',
  './assets/models/tower-beacon.glb?v=6.0.0',
  './assets/models/enemy-camp.glb?v=6.0.0',
  './assets/models/soldier-qin.glb?v=6.0.0',
  './assets/models/weapon-halberd.glb?v=6.0.0',
  './assets/models/boss-general.glb?v=6.0.0',
  './assets/bgm-boss-war.mp3?v=6.0.0',
  './assets/voice/baiqi_ult.mp3?v=6.0.0',
  './assets/voice/boss_arrive.mp3?v=6.0.0',
  './assets/voice/victory_cheer.mp3?v=6.0.0',
  './assets/voice/edict_chosen.mp3?v=6.0.0',
  './assets/voice/stage2_supply.mp3?v=6.0.0',
  './assets/voice/stage3_water.mp3?v=6.0.0',
  './assets/voice/limu_briefing.mp3?v=6.0.0',
  './assets/voice/limu_ult.mp3?v=6.0.0',
  './assets/voice/sunbin_briefing.mp3?v=6.0.0',
  './assets/voice/sunbin_ult.mp3?v=6.0.0',
  './assets/models/hero-limu.glb?v=6.0.0',
  './assets/models/hero-sunbin.glb?v=6.0.0',
  './assets/zhanguo-pack.zgz?v=6.0.0',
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
    // Throttled 2-concurrent background prefetch (avoids choking weak mobile networks during Stage 1 start)
    caches.open(CACHE_NAME).then(async cache => {
      if (typeof cache.add !== 'function') return;
      for (let i = 0; i < STAGED_MODELS.length; i += 2) {
        const batch = STAGED_MODELS.slice(i, i + 2);
        await Promise.allSettled(batch.map(path => cache.add(new Request(new URL(path, SHELL)))));
      }
    }).catch(() => {});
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
