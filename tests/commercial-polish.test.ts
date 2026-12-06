import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { SpatialHashGrid } from '@wardspire/core';
import { exportSaveCode, importSaveCode } from '../src/game/shareCard';
import { DEFAULT_META, DEFAULT_SETTINGS, TECH_CONFIG, loadMeta, type MetaProgress } from '../src/game/storage';
import { TICKS_PER_SECOND, War3DEngine } from '../src/game/war3dEngine';
import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial, NoColorSpace, RepeatWrapping, SRGBColorSpace } from 'three';
import { createFireBloomTexture, createReliefTextures, surfaceNormalMap, surfaceTexture } from '../src/game/textures3d';
import { applyBakedArchitecturalAO, buildCourtyardTerrace, clearScenePropGroup } from '../src/game/zhanguoProps3d';
import { LEVEL_SCRIPTS } from '../src/game/levels';

describe('commercial polish regressions', () => {
  it.each(['stoneBrick', 'roofTile', 'timberWood', 'bronzeMetal', 'flagstone', 'snow', 'cliffRock', 'meadow'] as const)(
    'caches a color-space-correct %s albedo and unit-length Sobel normal map',
    kind => {
      const pair = createReliefTextures(kind);
      expect(createReliefTextures(kind)).toBe(pair);
      expect(pair.albedo.colorSpace).toBe(SRGBColorSpace);
      expect(pair.normalMap.colorSpace).toBe(NoColorSpace);
      expect(pair.normalMap.wrapS).toBe(RepeatWrapping);
      expect(pair.normalMap.image.width).toBe(pair.albedo.image.width);
      const pixels = pair.normalMap.image.data as Uint8Array;
      let steepest = 0;
      for (let i = 0; i < pixels.length; i += 64) {
        const nx = (pixels[i] - 128) / 127;
        const ny = (pixels[i + 1] - 128) / 127;
        const nz = (pixels[i + 2] - 128) / 127;
        if (Math.abs(Math.hypot(nx, ny, nz) - 1) > 0.012 || nz <= 0 || pixels[i + 3] !== 255) {
          throw new Error('Invalid tangent-space normal at byte ' + i);
        }
        steepest = Math.max(steepest, Math.hypot(nx, ny));
      }
      expect(steepest).toBeGreaterThan(0.035);
    }
  );

  it('uses the paired masonry textures and caches a radial fire halo', () => {
    const stone = createReliefTextures('stoneBrick');
    expect(surfaceTexture('stoneBrickTex')).toBe(stone.albedo);
    expect(surfaceNormalMap('stoneBrickTex')).toBe(stone.normalMap);
    const bloom = createFireBloomTexture();
    expect(createFireBloomTexture()).toBe(bloom);
    const { data, width } = bloom.image;
    const center = (width * (width / 2) + width / 2) * 4;
    const rim = center + (width / 4) * 4;
    expect(data[center + 3]).toBeGreaterThan(data[rim + 3]);
    expect(data[rim]).toBeGreaterThan(data[rim + 1] * 2);
    expect(data[3]).toBe(0);
  });

  it('bakes warmer ground contact, under-eave occlusion and recesses into vertex colors', () => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 0, 1.92, 0, 2, 1.92, 0, 0, 2.05, 0], 3));
    applyBakedArchitecturalAO(geometry, [{ y: 2, halfWidth: 1, halfDepth: 1 }]);
    const color = geometry.getAttribute('color');
    expect(color.getY(0)).toBeCloseTo(0.76);
    expect(color.getX(0)).toBeGreaterThan(color.getZ(0));
    expect(color.getY(1)).toBeCloseTo(0.7);
    expect(color.getY(2)).toBe(1);
    expect(color.getY(3)).toBe(1);
    applyBakedArchitecturalAO(geometry, [], 0.12);
    expect(geometry.getAttribute('color').getY(2)).toBeCloseTo(0.88);
    geometry.dispose();
  });

  it('keeps the package, app, service worker and asset queries on 3.1.0', () => {
    const read = (file: string) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    expect(JSON.parse(read('package.json')).version).toBe('3.1.0');
    const lock = JSON.parse(read('package-lock.json'));
    expect(lock.version).toBe('3.1.0');
    expect(lock.packages[''].version).toBe('3.1.0');
    expect(read('index.html')).toContain('<span>v3.1.0</span>');
    expect(read('public/sw.js')).toContain("CACHE_NAME = 'zhanguo-3d-v3.1.0'");
    expect(read('src/main.ts')).toContain('zhanguo-3d-v3.1.0-replay');
    for (const file of ['index.html', 'public/sw.js', 'src/style.css', 'src/game/assets3d.ts',
      'src/game/audio.ts', 'src/game/levels.ts', 'src/game/war3dEngine.ts']) {
      const queries = [...read(file).matchAll(/\?v=(\d+\.\d+\.\d+)/g)];
      expect(queries.length).toBeGreaterThan(0);
      expect(new Set(queries.map(query => query[1]))).toEqual(new Set(['3.1.0']));
    }
  });

  it('batches the carved terrace by relief material and bakes its recessed foundation', () => {
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} })
      })
    });
    try {
      const terrace = buildCourtyardTerrace('hangu', 0.38);
      try {
        const opaque = terrace.children.filter(
          (child): child is Mesh<BufferGeometry, MeshStandardMaterial> =>
            child instanceof Mesh && child.material instanceof MeshStandardMaterial
        );
        expect(opaque).toHaveLength(3);
        for (const kind of ['stoneBrick', 'flagstone', 'bronzeMetal'] as const) {
          const pair = createReliefTextures(kind);
          const mesh = opaque.find(part => part.material.normalMap === pair.normalMap)!;
          expect(mesh.material.map).toBe(pair.albedo);
          expect(mesh.material.vertexColors).toBe(true);
          const color = mesh.geometry.getAttribute('color');
          expect(color.count).toBe(mesh.geometry.getAttribute('position').count);
          expect(color.getY(0)).toBeLessThan(1);
        }
        const floor = opaque.find(part => part.material.map?.name === 'flagstone')!;
        const wall = opaque.find(part => part.material.map?.name === 'stoneBrick')!;
        floor.geometry.computeBoundingBox();
        wall.geometry.computeBoundingBox();
        expect(floor.geometry.boundingBox!.max.y).toBeLessThan(wall.geometry.boundingBox!.max.y);
        expect(terrace.children).toHaveLength(4);
      } finally {
        clearScenePropGroup(terrace);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('gives each milestone two opening lines and a distinct boss-wave alert', () => {
    const scripts = [10, 20, 24, 30, 40, 50].map(stage => LEVEL_SCRIPTS[stage]);
    for (const script of scripts) {
      expect(script.pre_battle).toHaveLength(2);
      expect(script.wave_alert[2]?.tone).toBe('enemy');
    }
    expect(new Set(scripts.map(script => script.wave_alert[2]?.text)).size).toBe(scripts.length);
  });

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

  it('keeps a veteran Bai Qi rush from capturing Stage 1 during Wave 1', () => {
    const meta = structuredClone(DEFAULT_META);
    meta.totalCampsDestroyed = 9999;
    for (const tech of TECH_CONFIG) meta.techLevels[tech.key] = tech.maxLevel;
    const onToast = vi.fn();
    const onBattleEnd = vi.fn();
    const engine = new War3DEngine(meta, {
      onToast,
      onBattleEnd,
      onAllusionDraft: choices => engine.pickAllusion(choices[0].id)
    });
    engine.setSeed(173);
    engine.startNewRun('baiqi', meta, 1);
    expect(engine.leadArmyToSiege(true)).toBe(true);
    const dt = 1 / TICKS_PER_SECOND;
    let floorReachedAt: number | undefined;
    let waveTwoAt: number | undefined;
    for (let tick = 0; tick < 30 * TICKS_PER_SECOND && !engine.ended; tick++) {
      engine.step(dt);
      if (engine.wave < 2) {
        expect(engine.ended).toBe(false);
        expect(engine.camps.some(camp => !camp.destroyed)).toBe(true);
        if (onToast.mock.calls.some(([title]) => title === '敌营坚墙')) {
          floorReachedAt ??= engine.stats.elapsed;
          const camp = engine.camps.find(camp => !camp.destroyed)!;
          expect(camp.hp).toBe(Math.ceil(camp.maxHp * 0.12));
        }
      } else {
        waveTwoAt ??= engine.stats.elapsed;
      }
    }
    expect(floorReachedAt).toBeLessThan(12);
    expect(waveTwoAt! - floorReachedAt!).toBeLessThanOrEqual(2.2 + dt);
    expect(onToast.mock.calls.filter(([title]) => title === '敌营坚墙')).toHaveLength(1);
    expect(onBattleEnd).toHaveBeenCalledOnce();
    expect(onBattleEnd.mock.calls[0][0]).toBe(true);
    expect(onBattleEnd.mock.calls[0][1].wave).toBeGreaterThanOrEqual(2);
  });

  it('reports one defeat when the last camp and keep fall in the same tick', () => {
    const onBattleEnd = vi.fn();
    const engine = new War3DEngine(structuredClone(DEFAULT_META), { onBattleEnd });
    engine.autoUpgrade = false;
    engine.wave = 2;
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
      ['src/game/scene3d.ts', 'hero-baiqi.glb'],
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
      keys: async () => ['zhanguo-3d-v2', 'zhanguo-3d-v3.0.0', 'zhanguo-3d-v3.0.1', 'zhanguo-3d-v3.0.2', 'zhanguo-3d-v3.0.3', 'zhanguo-3d-v3.0.5', 'zhanguo-3d-v3.0.6', 'another-app'],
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
    expect(caches.delete.mock.calls.flat()).toEqual([
      'zhanguo-3d-v2', 'zhanguo-3d-v3.0.0', 'zhanguo-3d-v3.0.1', 'zhanguo-3d-v3.0.2', 'zhanguo-3d-v3.0.3', 'zhanguo-3d-v3.0.5', 'zhanguo-3d-v3.0.6'
    ]);
    expect(caches.open).toHaveBeenCalledWith('zhanguo-3d-v3.1.0');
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
