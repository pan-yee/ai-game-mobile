import { expect, it } from 'vitest';
import { getPlayerRank } from '../src/game/ranks20';
import { exportSaveCode, importSaveCode } from '../src/game/shareCard';
import { DEFAULT_META, recordCampaignVictory } from '../src/game/storage';
import { TICKS_PER_SECOND, War3DEngine } from '../src/game/war3dEngine';
import { isPointInWater } from '../src/game/waterNav';

function finiteFields(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value);
  if (value === null || typeof value !== 'object') return true;
  return Object.values(value).every(finiteFields);
}

it('clears Chapters 1 and 2 in order from a fresh campaign save', () => {
  const progress = structuredClone(DEFAULT_META);
  const results = [];
  let draft: number | undefined;
  let clears = 0;
  const engine = new War3DEngine(progress, {
    onAllusionDraft: choices => { draft = choices[0].id; },
    onBattleEnd: (victory, stats, jade, _replay, stars) => {
      if (victory) {
        recordCampaignVictory(progress, engine.levelId, stars);
        progress.wins++;
        progress.tickets++;
        clears++;
      }
      progress.dailyProgress.battles++;
      progress.jade += jade;
      progress.bestWave = Math.max(progress.bestWave, stats.wave);
    }
  });
  const dt = 1 / TICKS_PER_SECOND;
  for (let level = 1; level <= 20; level++) {
    expect(progress.unlockedLevel).toBe(level);
    const rank = getPlayerRank(progress).current;
    engine.setSeed(172 + level);
    engine.startNewRun('baiqi', progress, level);
    const startingGold = engine.gold;
    const startingJade = progress.jade;
    expect(startingGold).toBe(engine.stage.startGold);
    let ticks = 0;
    const limit = 60 * TICKS_PER_SECOND;
    for (; !engine.ended && ticks < limit; ticks++) {
      if (engine.awaitingDraft) {
        if (draft === undefined) throw new Error(`No draft offered on Stage ${level}`);
        engine.pickAllusion(draft);
        draft = undefined;
      }
      engine.step(dt);
      const context = () => `Stage ${level}, tick ${ticks + 1}`;
      if (engine.gold < 0 || !finiteFields(engine.snapshot()) ||
          !finiteFields(engine.projectiles) || !finiteFields(engine.coins)) {
        throw new Error(`Invalid economy or keep health at ${context()}`);
      }
      for (const entity of [engine.hero, ...engine.enemies, ...engine.allies, ...engine.camps]) {
        if (!finiteFields(entity)) throw new Error(`Non-finite entity at ${context()}`);
        if (isPointInWater(engine.waterNav, entity.x, entity.z)) {
          throw new Error(`Entity at (${entity.x}, ${entity.z}) in water at ${context()}`);
        }
      }
      engine.consumeSiegeVfxEvents();
      engine.consumeShoutEvents();
      engine.consumeTaxTicks();
    }
    expect(engine.phase, JSON.stringify(engine.snapshot())).toBe('victory');
    expect(clears).toBe(level);
    expect(progress.levelStars[level]).toBeGreaterThan(0);
    expect(progress.jade).toBeGreaterThan(startingJade);
    results.push({ level, seconds: Number((ticks * dt).toFixed(2)), startingGold,
      remainingGold: engine.gold, jade: progress.jade, stars: progress.levelStars[level],
      keepHp: Math.round(engine.keepHp), rank: rank.name });
  }
  expect(progress.unlockedLevel).toBe(21);
  expect(progress.wins).toBe(20);
  expect(progress.tickets).toBe(DEFAULT_META.tickets + 20);
  expect(progress.techLevels).toEqual(DEFAULT_META.techLevels);
  expect(progress.relicLevels).toEqual(DEFAULT_META.relicLevels);
  expect(importSaveCode(exportSaveCode(progress))).toEqual(progress);
  console.info('Chapters 1 and 2 stock campaign:', JSON.stringify(results));
}, 30_000);
