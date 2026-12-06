import { expect, it } from 'vitest';
import { getPlayerRank } from '../src/game/ranks20';
import { exportSaveCode, importSaveCode } from '../src/game/shareCard';
import { DEFAULT_META, getTechCost, recordCampaignVictory, TECH_CONFIG } from '../src/game/storage';
import { TICKS_PER_SECOND, War3DEngine, type GeneralId, type ManualArmyStance } from '../src/game/war3dEngine';
import { isPointInWater } from '../src/game/waterNav';

function finiteFields(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value);
  if (value === null || typeof value !== 'object') return true;
  return Object.values(value).every(finiteFields);
}

const stockRoutes: { general: GeneralId; lastStage: number; seed: number; stance?: ManualArmyStance }[] = [
  { general: 'baiqi', lastStage: 50, seed: 172 },
  { general: 'sunbin', lastStage: 10, seed: 369, stance: 'rally' },
  { general: 'limu', lastStage: 10, seed: 541, stance: 'defend' }
];

it.each(stockRoutes)('clears Stages 1-$lastStage from a fresh $general save', ({ general, lastStage, seed, stance }) => {
  const progress = structuredClone(DEFAULT_META);
  const results = [];
  let draft: number | undefined;
  let clears = 0;
  let earnedJade = 0;
  let spentJade = 0;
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
      earnedJade += jade;
      progress.bestWave = Math.max(progress.bestWave, stats.wave);
    }
  });
  const dt = 1 / TICKS_PER_SECOND;
  for (let level = 1; level <= lastStage; level++) {
    expect(progress.unlockedLevel).toBe(level);
    if (level === 47) {
      // The capital approach overwhelmed the unupgraded keep in the initial run.
      for (const config of TECH_CONFIG.filter(({ key }) => key === 'moziFortify' || key === 'crossbowMastery')) {
        while (progress.techLevels[config.key] < config.maxLevel) {
          const cost = getTechCost(config.baseCost, progress.techLevels[config.key]);
          expect(earnedJade - spentJade).toBeGreaterThanOrEqual(cost);
          expect(progress.jade).toBeGreaterThanOrEqual(cost);
          progress.jade -= cost;
          spentJade += cost;
          progress.techLevels[config.key]++;
        }
      }
    }
    const rank = getPlayerRank(progress).current;
    engine.setSeed(seed + level);
    engine.startNewRun(general, progress, level);
    if (stance) {
      engine.setManualStance(stance);
      expect(engine.manualStance).toBe(stance);
      expect(engine.autoBattle).toBe(false);
    }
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
      if (stance && ticks === 2 * TICKS_PER_SECOND) engine.setAutoBattle(true);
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
    expect(ticks).toBeLessThan(limit);
    expect(clears).toBe(level);
    expect(progress.levelStars[level]).toBeGreaterThan(0);
    expect(progress.jade).toBeGreaterThan(startingJade);
    results.push({ level, seconds: Number((ticks * dt).toFixed(2)), startingGold,
      remainingGold: engine.gold, jade: progress.jade, stars: progress.levelStars[level],
      keepHp: Math.round(engine.keepHp), rank: rank.name });
  }
  expect(progress.unlockedLevel).toBe(Math.min(lastStage + 1, 50));
  expect(progress.wins).toBe(lastStage);
  expect(progress.tickets).toBe(DEFAULT_META.tickets + lastStage);
  expect(progress.jade).toBe(DEFAULT_META.jade + earnedJade - spentJade);
  expect(progress.techLevels).toEqual(lastStage === 50
    ? { ...DEFAULT_META.techLevels, moziFortify: 12, crossbowMastery: 12 }
    : DEFAULT_META.techLevels);
  expect(progress.relicLevels).toEqual(DEFAULT_META.relicLevels);
  expect(importSaveCode(exportSaveCode(progress))).toEqual(progress);
  console.info('Stock campaign:', JSON.stringify({ general, seed, stance, earnedJade, spentJade, stages: results }));
}, 60_000);
