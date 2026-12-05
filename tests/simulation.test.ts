import { describe, expect, it } from 'vitest';
import { ALLUSIONS_100, BOND_INFO } from '../src/game/allusions100.ts';
import { CAMPAIGNS_10 } from '../src/game/campaigns10.ts';
import {
  computeAccountPower,
  computeIdleGranaryReward,
  DAILY_QUESTS,
  getDailyChallenge,
  pullRelics,
  WARRING_RELICS
} from '../src/game/retention.ts';
import {
  ACHIEVEMENTS,
  canClaimDaily,
  claimDailySupply,
  DEFAULT_META
} from '../src/game/storage.ts';
import { STRATAGEMS_36 } from '../src/game/stratagems36.ts';
import { War3DEngine } from '../src/game/war3dEngine.ts';

describe('Warring States 3D — 36 Stratagems & 100 Allusions Integrity', () => {
  it('defines all 36 unique stratagems across 6 classical categories', () => {
    expect(STRATAGEMS_36).toHaveLength(36);
    const ids = new Set(STRATAGEMS_36.map((s) => s.id));
    const names = new Set(STRATAGEMS_36.map((s) => s.name));
    const indices = new Set(STRATAGEMS_36.map((s) => s.index));
    expect(ids.size).toBe(36);
    expect(names.size).toBe(36);
    expect(indices.size).toBe(36);

    const categories = new Set(STRATAGEMS_36.map((s) => s.category));
    expect(categories.size).toBe(6);
  });

  it('defines all 100 unique Spring & Autumn / Warring States allusions across 5 bonds', () => {
    expect(ALLUSIONS_100).toHaveLength(100);
    const ids = new Set(ALLUSIONS_100.map((a) => a.id));
    const names = new Set(ALLUSIONS_100.map((a) => a.name));
    expect(ids.size).toBe(100);
    expect(names.size).toBe(100);
    for (let i = 1; i <= 100; i++) {
      expect(ids.has(i)).toBe(true);
    }

    const bonds = new Set(ALLUSIONS_100.map((a) => a.bond));
    expect(bonds.size).toBe(Object.keys(BOND_INFO).length);
  });
});

describe('War3DEngine + @wardspire/core Simulation', () => {
  it('initializes Wardspire 24x24 elevation grid, 10 pads, and stage-specific camps', () => {
    const engine = new War3DEngine(structuredClone(DEFAULT_META));
    expect(engine.grid.width).toBe(24);
    expect(engine.grid.height).toBe(24);
    expect(engine.pads).toHaveLength(10);
    expect(engine.pads.filter((p) => p.elevation === 3)).toHaveLength(4);
    expect(engine.camps.length).toBeGreaterThanOrEqual(2);
  });

  it('validates all 10 Warring States campaign stages, Wardspire paths, camps & waves', () => {
    expect(CAMPAIGNS_10).toHaveLength(10);
    const archetypes = CAMPAIGNS_10.map(stage => stage.sceneArchetype);
    expect(archetypes).toEqual([
      'hangu', 'hangu', 'maling', 'coast', 'maling',
      'changping', 'snow_pass', 'changping', 'xianyang', 'xianyang'
    ]);
    expect(new Set(archetypes).size).toBe(6);
    const ids = new Set(CAMPAIGNS_10.map((s) => s.id));
    expect(ids.size).toBe(10);

    const engine = new War3DEngine(structuredClone(DEFAULT_META));
    for (const stage of CAMPAIGNS_10) {
      engine.startNewRun('baiqi', structuredClone(DEFAULT_META), stage.id);
      expect(engine.levelId).toBe(stage.id);
      expect(engine.camps).toHaveLength(stage.camps.length);
      expect(engine.pathsById.size).toBe(stage.camps.length);
      engine.triggerNextWaveNow();
      for (let i = 0; i < 40; i++) engine.step(0.05);
      expect(engine.snapshot().wave).toBe(1);
      expect(engine.snapshot().enemiesCount + engine.stats.enemiesSlain).toBeGreaterThan(0);
    }
  });

  it('builds elevated towers on Wardspire grid and steps deterministic 20Hz waves', () => {
    const engine = new War3DEngine(structuredClone(DEFAULT_META));
    engine.setSeed(2026);
    engine.gold = 200;

    const beforeBuilt = engine.stats.towersBuilt;
    const ok1 = engine.buildOrUpgradePad('pad_nw_hill', 'crossbow');
    const ok2 = engine.buildOrUpgradePad('pad_ne_hill', 'catapult');
    const ok3 = engine.buildOrUpgradePad('pad_n_gate', 'barracks');
    expect(ok1).toBe(true);
    expect(ok2).toBe(true);
    expect(ok3).toBe(true);
    expect(engine.stats.towersBuilt).toBe(beforeBuilt + 3);

    engine.triggerNextWaveNow();
    for (let i = 0; i < 120; i++) {
      engine.step(0.05);
    }
    const snap = engine.snapshot();
    expect(snap.wave).toBe(1);
    expect(snap.tick).toBeGreaterThan(100);
    expect(snap.enemiesCount + snap.stats.enemiesSlain).toBeGreaterThan(0);
  });

  it('executes every single one of the 36 Stratagems cleanly without throwing', () => {
    const engine = new War3DEngine(structuredClone(DEFAULT_META));
    engine.autoBattle = false;
    engine.triggerNextWaveNow();
    for (let i = 0; i < 60; i++) engine.step(0.05);

    for (const s of STRATAGEMS_36) {
      engine.ended = false;
      engine.awaitingDraft = false;
      engine.gold = 999;
      engine.stratagemCooldowns[s.id] = 0;
      const cast = engine.castStratagem(s.id);
      expect(cast).toBe(true);
      engine.step(0.05);
    }
    expect(engine.stats.stratagemsUsed).toBe(36);
  });

  it('applies Allusions and activates 3-piece Bond Synergies + permanent Codex unlock', () => {
    const meta = structuredClone(DEFAULT_META);
    const engine = new War3DEngine(meta);
    const baseAtk = engine.getMods().heroAtk;

    const milAllusions = ALLUSIONS_100.filter((a) => a.bond === 'military').slice(0, 3);
    for (const a of milAllusions) {
      engine.pickAllusion(a.id);
    }

    expect(engine.bondCounts.military).toBe(3);
    expect(engine.getMods().heroAtk).toBeGreaterThan(baseAtk + 0.25);
    for (const a of milAllusions) {
      expect(meta.discoveredAllusions.includes(a.id)).toBe(true);
    }
  });

  it('executes all 3 Hero Musou Ultimates & tracks Achievements + Daily Supply', () => {
    const meta = structuredClone(DEFAULT_META);
    expect(ACHIEVEMENTS).toHaveLength(12);
    expect(canClaimDaily(meta)).toBe(true);
    const dailyReward = claimDailySupply(meta);
    expect(dailyReward).toBeGreaterThanOrEqual(125);
    expect(canClaimDaily(meta)).toBe(false);

    const engine = new War3DEngine(meta);
    for (const gid of ['baiqi', 'sunbin', 'limu'] as const) {
      engine.startNewRun(gid, meta, 2);
      engine.triggerNextWaveNow();
      for (let i = 0; i < 40; i++) engine.step(0.05);
      engine.heroRage = 100;
      expect(engine.castHeroUltimate()).toBe(true);
      expect(engine.heroRage).toBe(0);
    }
    expect(meta.totalUltimates).toBe(3);
  });

  it('runs autonomous combat & path-planning by default with zero manual input', () => {
    const engine = new War3DEngine(structuredClone(DEFAULT_META));
    engine.setSeed(2026);
    expect(engine.autoBattle).toBe(true);
    const startX = engine.hero.x;
    const startZ = engine.hero.z;
    const initialBuilt = engine.stats.towersBuilt;

    // Step 14 seconds with ZERO manual input: AI must plan routes, move, collect coins, build towers & fight!
    for (let i = 0; i < 280; i++) {
      engine.step(0.05);
    }

    const movedDist = Math.hypot(engine.hero.x - startX, engine.hero.z - startZ);
    expect(movedDist).toBeGreaterThan(2);
    expect(engine.stats.coinsCollected).toBeGreaterThan(0);
    expect(engine.stats.towersBuilt).toBeGreaterThan(initialBuilt);
    expect(engine.wave).toBeGreaterThanOrEqual(1);
    expect(engine.stats.enemiesSlain + engine.enemies.length).toBeGreaterThan(0);
  });

  it('validates 16 Relics 5-Pull Gacha, Daily Challenge mutators, Idle Granary & Endless camp regen', () => {
    const meta = structuredClone(DEFAULT_META);
    expect(WARRING_RELICS).toHaveLength(16);
    expect(DAILY_QUESTS).toHaveLength(4);

    // 5-Pull Gacha guarantees at least 1 high-rarity relic & boosts account power
    const basePower = computeAccountPower(meta);
    const pulls = pullRelics(meta, 5);
    expect(pulls).toHaveLength(5);
    expect(pulls.some((p) => p.relic.rarity !== '良器')).toBe(true);
    expect(computeAccountPower(meta)).toBeGreaterThan(basePower);

    // Offline Idle Granary reward scales cleanly
    meta.lastIdleClaimMs = Date.now() - 200 * 60 * 1000;
    const idle = computeIdleGranaryReward(meta);
    expect(idle.jade).toBeGreaterThan(200);
    expect(idle.tickets).toBe(1);

    // Daily Challenge deterministic mutators & Golden Treasure Chest spawn
    const dc = getDailyChallenge('2026-12-05');
    expect(dc.stageId).toBeGreaterThanOrEqual(1);
    expect(dc.stageId).toBeLessThanOrEqual(10);
    expect(dc.mutators[0].id).not.toBe(dc.mutators[1].id);

    const engine = new War3DEngine(meta);
    engine.startNewRun('baiqi', meta, dc.stageId, 'daily', dc.mutators);
    expect(engine.mode).toBe('daily');
    expect(engine.treasureChests.length).toBeGreaterThanOrEqual(1);

    // Endless Mode regenerates camps instead of ending the game
    engine.startNewRun('baiqi', meta, 1, 'endless');
    for (const c of engine.camps) c.hp = 1;
    engine.castStratagem('weiwei_jiuzhao');
    expect(engine.ended).toBe(false);
  });

  it('supports foolproof 1-tap quickBestBuildOrUpgrade and background steward autoUpgrade', () => {
    const engine = new War3DEngine(structuredClone(DEFAULT_META));
    engine.setSeed(2026);
    engine.gold = 120;

    const rec1 = engine.getBestBuildRecommendation();
    expect(rec1).not.toBeNull();
    expect(rec1!.cost).toBeGreaterThan(0);

    const beforeBuilt = engine.stats.towersBuilt;
    expect(engine.quickBestBuildOrUpgrade()).toBe(true);
    expect(engine.stats.towersBuilt).toBe(beforeBuilt + 1);

    // Verify steward autoUpgrade automatically upgrades structures when gold is abundant
    engine.gold = 350;
    const totalLevelsBefore = engine.pads.reduce((sum, p) => sum + p.level, 0);
    for (let i = 0; i < 120; i++) {
      engine.step(0.05);
    }
    const totalLevelsAfter = engine.pads.reduce((sum, p) => sum + p.level, 0);
    expect(totalLevelsAfter).toBeGreaterThan(totalLevelsBefore + 1);
  });
});
