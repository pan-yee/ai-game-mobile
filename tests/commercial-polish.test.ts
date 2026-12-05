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
