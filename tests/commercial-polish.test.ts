import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { SpatialHashGrid } from '@wardspire/core';
import { exportSaveCode, importSaveCode } from '../src/game/shareCard';
import { DEFAULT_META, DEFAULT_SETTINGS, loadMeta, type MetaProgress } from '../src/game/storage';
import { War3DEngine } from '../src/game/war3dEngine';

describe('commercial polish regressions', () => {
  it('queries across zero and reuses its output after clearing', () => {
    const grid = new SpatialHashGrid<{ x: number; z: number; hp: number }>(2);
    const a = { x: -1, z: 0, hp: 0 };
    const b = { x: 0, z: 2, hp: 30 };
    grid.insert(a);
    grid.insert(b);
    grid.insert({ x: 1e9, z: 1e9, hp: 30 });
    const out: typeof a[] = [];
    expect(grid.queryRadius(0, 0, 2, out)).toBe(out);
    expect(out).toEqual(expect.arrayContaining([a, b]));
    expect(out).toHaveLength(2);
    expect(grid.findNearest(0, 0, Infinity, unit => unit.hp > 0)).toBe(b);
    grid.clear();
    expect(grid.queryRadius(0, 0, Infinity, out)).toEqual([]);
    expect(grid.findNearest(0, 0, 2)).toBeUndefined();
  });

  it('loads legacy and malformed saves with safe settings and counters', () => {
    const legacy = { jade: 30, wins: -1, unlockedLevel: 9, settings: { masterVolume: 12, screenShake: false } };
    const getItem = vi.fn((key: string) => key.endsWith('_v2') ? JSON.stringify(legacy) : null);
    vi.stubGlobal('localStorage', { getItem });
    try {
      expect(loadMeta()).toMatchObject({
        jade: 30, wins: 0, unlockedLevel: 9,
        settings: { ...DEFAULT_SETTINGS, masterVolume: 1, screenShake: false }
      });
      getItem.mockReturnValueOnce('{"jade":1e999,"settings":{"sfxVolume":1e999}}');
      expect(loadMeta()).toMatchObject({ jade: DEFAULT_META.jade, settings: DEFAULT_SETTINGS });
      getItem.mockReturnValueOnce('malformed json');
      expect(loadMeta().settings).toEqual(DEFAULT_SETTINGS);
    } finally {
      vi.unstubAllGlobals();
    }
    const { settings: _settings, ...oldSave } = DEFAULT_META;
    expect(importSaveCode(exportSaveCode(oldSave as MetaProgress))?.settings).toEqual(DEFAULT_SETTINGS);
    const current = structuredClone(DEFAULT_META);
    current.settings.bgmVolume = 0.42;
    expect(importSaveCode(exportSaveCode(current))?.settings).toEqual(current.settings);
  });

  it('reports one defeat when the last camp and keep fall in the same tick', () => {
    const onBattleEnd = vi.fn();
    const engine = new War3DEngine(structuredClone(DEFAULT_META), { onBattleEnd });
    engine.autoUpgrade = false;
    engine.keepHp = 1;
    const [last, ...otherCamps] = engine.camps;
    for (const camp of otherCamps) camp.destroyed = true;
    vi.spyOn(engine as unknown as { updateSiege: () => void }, 'updateSiege')
      .mockImplementationOnce(() => engine['damageCamp'](last, last.hp));
    vi.spyOn(engine as unknown as { updateEnemyTactics: () => void }, 'updateEnemyTactics')
      .mockImplementationOnce(() => engine['damageKeep'](10));
    engine.step(0.05);
    engine.step(0.05);
    expect(last.destroyed).toBe(true);
    expect(engine.phase).toBe('defeat');
    expect(engine.siegeCaptureHoldTimer).toBe(0);
    expect(onBattleEnd).toHaveBeenCalledTimes(1);
    expect(onBattleEnd.mock.calls[0][0]).toBe(false);
  });
});

it('switches the unit lookups and crowd slots at 48 active units', () => {
  const engine = new War3DEngine(structuredClone(DEFAULT_META));
  const insert = vi.spyOn(SpatialHashGrid.prototype, 'insert');
  try {
    const camp = engine.camps[0];
    for (let i = 0; i < 46; i++) engine['spawnWaveEnemy'](camp.id, 'infantry');
    engine['summonGuardsAround'](0, 0, 1, -1);
    expect(engine.enemies.length + engine.allies.length).toBe(47);
    const [enemy, next] = engine.enemies;
    const target = () => engine['findNearestEnemy'](enemy.x, enemy.z, 0, candidate => candidate === enemy);
    engine['updateCrowdSpacing']();
    const slots = [enemy.crowdSlot, next.crowdSlot];
    expect(target()).toBe(enemy);
    expect(insert).not.toHaveBeenCalled();

    engine['spawnWaveEnemy'](camp.id, 'infantry');
    expect(engine.enemies.length + engine.allies.length).toBe(48);
    engine['updateCrowdSpacing']();
    expect(target()).toBe(enemy);
    expect([enemy.crowdSlot, next.crowdSlot]).toEqual(slots);
    expect(insert).toHaveBeenCalledTimes(48 + 47);

    engine.enemies.pop();
    insert.mockClear();
    engine['updateCrowdSpacing']();
    expect(target()).toBe(enemy);
    expect(insert).not.toHaveBeenCalled();
  } finally {
    insert.mockRestore();
  }
});

describe('production PWA integrity', () => {
  const read = (path: string) => readFileSync(new URL('../' + path, import.meta.url));

  it('ships a scoped standalone manifest, referenced icons and matching PNG dimensions', () => {
    const manifest = JSON.parse(read('public/manifest.webmanifest').toString('utf8'));
    expect(manifest).toMatchObject({
      name: '\u6218\u56fd\u70fd\u706b\u5f55 3D', short_name: '\u6218\u56fd\u70fd\u706b\u5f55',
      start_url: './', scope: './', display: 'standalone',
      background_color: '#16120c', theme_color: '#16120c'
    });
    expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(['192x192', '512x512']);
    for (const { src, sizes, type } of manifest.icons) {
      expect(type).toBe('image/png');
      const png = read('public/' + src);
      expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
      expect([png.readUInt32BE(16), png.readUInt32BE(20)].join('x')).toBe(sizes);
    }
    const html = read('index.html').toString('utf8');
    expect(html).toContain('rel="manifest" href="./manifest.webmanifest"');
    expect(html).toContain('href="./icons/favicon.svg"');
    expect(html).toContain('href="./icons/icon-192.png"');
    expect(html).toContain('name="theme-color" content="#16120c"');
    expect(read('public/icons/favicon.svg').toString('utf8')).toContain('viewBox="0 0 64 64"');
  });

  it('uses revalidation for the shell and worker and aligns mutable asset URLs', () => {
    const headers = read('public/_headers').toString('utf8').replace(/\r\n/g, '\n');
    for (const path of ['/', '/index.html', '/sw.js', '/manifest.webmanifest']) {
      expect(headers).toContain(path + '\n  Cache-Control: no-cache');
    }
    expect(headers).toContain('/assets/*\n  Cache-Control: public, max-age=3600, must-revalidate');
    expect(read('netlify.toml').toString('utf8')).not.toContain('[[headers]]');
    const version = JSON.parse(read('package.json').toString('utf8')).version;
    const worker = read('public/sw.js').toString('utf8');
    expect(worker).toContain('zhanguo-3d-v' + version);
    for (const [path, asset] of [
      ['src/game/audio.ts', 'bgm-warring-states.mp3'],
      ['src/game/assets3d.ts', 'zhanguo-pack.zgz'],
      ['src/style.css', 'hero-banner.webp'],
      ['index.html', 'hero-banner.webp'],
      ...['baiqi', 'sunbin', 'limu'].map(name => ['src/game/war3dEngine.ts', 'general-' + name + '.webp'])
    ]) {
      expect(read(path).toString('utf8')).toContain(asset + '?v=' + version);
      expect(worker).toContain(asset + '?v=' + version);
    }
    expect(read('src/main.ts').toString('utf8')).toContain("import.meta.env.PROD && 'serviceWorker' in navigator");
  });

  it('installs the core, removes only obsolete game caches and uses the expected fetch strategies', async () => {
    const scope = 'https://release.example/game/';
    const handlers = new Map<string, (event: any) => void>();
    const offline = new Response('offline shell');
    const cachedAsset = new Response('cached asset');
    const indexUrl = scope + 'index.html';
    const assetUrl = scope + 'assets/level.js';
    const cache = {
      addAll: vi.fn(),
      match: vi.fn((key: Request | URL) => {
        const url = key instanceof URL ? key.href : key.url;
        return url === indexUrl ? offline : url === assetUrl ? cachedAsset : undefined;
      }),
      put: vi.fn(async () => {})
    };
    const caches = {
      open: vi.fn(async () => cache),
      keys: async () => ['zhanguo-3d-v2', 'zhanguo-3d-v3.0.0', 'zhanguo-3d-v3.0.1', 'zhanguo-3d-v3.0.2', 'zhanguo-3d-v3.0.3', 'another-app'],
      delete: vi.fn()
    };
    const fetch = vi.fn(async () => new Response('network shell'));
    const claim = vi.fn();
    runInNewContext(read('public/sw.js').toString('utf8'), {
      URL, Request, Response, caches, fetch,
      self: {
        registration: { scope }, clients: { claim },
        addEventListener: (type: string, handler: (event: any) => void) => handlers.set(type, handler)
      }
    });
    for (const type of ['install', 'activate']) {
      let work: Promise<unknown> | undefined;
      handlers.get(type)!({ waitUntil: (value: Promise<unknown>) => { work = value; } });
      await work;
    }
    expect(cache.addAll).toHaveBeenCalledWith(expect.arrayContaining([
      expect.objectContaining({ url: indexUrl, cache: 'reload' }),
      expect.objectContaining({ url: scope + 'icons/icon-512.png' })
    ]));
    expect(caches.delete.mock.calls).toEqual([['zhanguo-3d-v2'], ['zhanguo-3d-v3.0.0'], ['zhanguo-3d-v3.0.1'], ['zhanguo-3d-v3.0.2']]);
    expect(caches.open).toHaveBeenCalledWith('zhanguo-3d-v3.0.3');
    expect(claim).toHaveBeenCalledOnce();
    function request(url: string, mode = 'same-origin', method = 'GET') {
      let response: Promise<Response> | undefined;
      handlers.get('fetch')!({
        request: { url, mode, method, headers: new Headers() },
        respondWith: (value: Promise<Response>) => { response = value; }
      });
      return response;
    }
    expect(request('https://other.example/assets/level.js')).toBeUndefined();
    expect(request(assetUrl, 'same-origin', 'POST')).toBeUndefined();
    expect(await request(assetUrl)).toBe(cachedAsset);
    expect(fetch).not.toHaveBeenCalled();
    expect(await (await request(scope, 'navigate'))!.text()).toBe('network shell');
    expect(cache.put).toHaveBeenCalledOnce();
    fetch.mockRejectedValueOnce(new Error('offline'));
    expect(await request(scope, 'navigate')).toBe(offline);
  });
});
