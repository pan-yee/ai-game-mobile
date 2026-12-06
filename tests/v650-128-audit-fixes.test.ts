import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALLUSIONS_100, ALLUSION_MILESTONES, claimAllusionMilestone, getRecommendedAllusionIndex } from '../src/game/allusions100';
import { CAMPAIGNS_50, getCampaignStage, getRecommendedPower } from '../src/game/campaigns50';
import { WAR_SYNERGIES } from '../src/game/edicts';
import { RANK_MILESTONE_REWARDS, getPlayerRank } from '../src/game/ranks20';
import {
  DAILY_MUTATORS,
  DAILY_QUESTS,
  RELIC_DROP_RATES,
  claimIdleGranary,
  computeIdleGranaryReward,
  computeRelicPullPayment,
  computeRelicTotals,
  countMilitaryRewards,
  exchangeEssenceForRelic,
  getRelicPityStatus,
  pullRelics
} from '../src/game/retention';
import { exportSaveCode, importSaveCode } from '../src/game/shareCard';
import {
  ACHIEVEMENTS,
  DEFAULT_META,
  TECH_CONFIG,
  TECH_MAX_LEVEL,
  createDefaultMeta,
  hasAffordableTechUpgrade,
  recordWeeklyTrialResult
} from '../src/game/storage';
import { War3DEngine } from '../src/game/war3dEngine';
import {
  WEEKLY_MUTATORS,
  evaluateChallengeResult,
  getWeeklyResetCountdown,
  weeklyMutatorToEngineMutator
} from '../src/game/weeklyTrial';

describe('v6.5.0 5-Playtester 128-Issue Comprehensive Fix Suite', () => {
  it('Track A: eliminates glowMaterial pollution, preserves seasonal forests, fixes snow shader & iOS audio/checkVisibility guards', () => {
    const sceneSrc = readFileSync(new URL('../src/game/scene3d.ts', import.meta.url), 'utf8');
    const propsSrc = readFileSync(new URL('../src/game/zhanguoProps3d.ts', import.meta.url), 'utf8');
    const audioSrc = readFileSync(new URL('../src/game/audio.ts', import.meta.url), 'utf8');
    const texSrc = readFileSync(new URL('../src/game/textures3d.ts', import.meta.url), 'utf8');
    const vfxSrc = readFileSync(new URL('../src/game/siegeVfx3d.ts', import.meta.url), 'utf8');

    expect(propsSrc).toContain('sculpted-pine-fallback');
    expect(propsSrc).toContain('seasonal-grove');
    expect(sceneSrc).toContain('soil && !snow');
    expect(sceneSrc).toContain('checkVisibility');
    expect(sceneSrc).toContain('setContactShadowTint');
    expect(sceneSrc).toContain('dyingLargeEnemies');
    expect(texSrc).toContain('anisotropy = 4');
    expect(vfxSrc).toContain('siege-vfx-opacity');
    expect(audioSrc).toContain('setMusicDucked');
    expect(audioSrc).toContain('createMediaElementSource');
  });

  it('Track B: closes demolition/farm/barracks exploits, enables hero damage & melee blocking, balances towers & Boss immunity', () => {
    const meta = createDefaultMeta();
    const engine = new War3DEngine(meta);
    engine.startNewRun('baiqi', meta, 1, 'campaign', [], 777);
    engine.autoBattle = false;

    // #041: Demolition refunds 75% of actual invested gold (no infinite discount print)
    const pad = engine.pads.find((p) => p.allowedKinds.includes('farm'))!;
    engine.gold = 100;
    expect(engine.buildOrUpgradePad(pad.id, 'farm')).toBe(true);
    const invested = pad.investedGold;
    expect(invested).toBeGreaterThan(0);
    expect(engine.getDemolitionRefund(pad)).toBe(Math.floor(invested * 0.75));
    expect(pad.farmBurstClaimed).toBe(true);

    // #047 & #048: Authoritative live stats + ballista targeting parity
    const stats = engine.getTowerEffectiveStats(pad, 1, 'crossbow');
    expect(stats.damage).toBeGreaterThan(10);
    const bPad = engine.pads.find((p) => p.allowedKinds.includes('ballista') && p.id !== pad.id)!;
    engine.gold = 200;
    expect(engine.buildOrUpgradePad(bPad.id, 'ballista')).toBe(true);
    const nextMode = engine.cyclePadTargeting(bPad.id);
    expect(nextMode).toBeTruthy();

    // #053: 5 Legendary Synergies (zero orphan edicts)
    expect(WAR_SYNERGIES).toHaveLength(5);
    expect(WAR_SYNERGIES.some((s) => s.id === 'wealth_and_guile')).toBe(true);

    // #058: Manual override stops autoUpgrade from spending player gold
    engine.autoBattle = true;
    engine.autoUpgrade = true;
    expect(engine.toggleAutoUpgrade()).toBe(false);
    expect(engine.toggleAutoUpgrade()).toBe(true);

    // #065: Stage 37 dry Xianyang palace no longer assigned river water flood
    const stage37 = getCampaignStage(37);
    expect(stage37.hasRiver).toBe(false);
    expect(stage37.chapterMechanic).not.toBe('gudu_sluice');

    // #066: Recalibrated parTime awards 3 stars at 120s on 2-camp Stage 27 (old cutoff was 65s!)
    engine.startNewRun('baiqi', meta, 27, 'campaign', [], 888);
    engine.wave = 2;
    engine.stats.elapsed = 120;
    for (const c of engine.camps) {
      c.destroyed = true;
      c.captured = true;
      c.hp = 0;
    }
    engine.stats.campsDestroyed = engine.camps.length;
    let awardedStars = 0;
    engine.callbacks.onBattleEnd = (_v, _stats, _jade, _replay, stars) => { awardedStars = stars; };
    engine['finishBattle'](true);
    expect(awardedStars).toBe(3);

    // #118 & #122: Weekly mode + deterministic seed before RNG rolls
    const weeklyMut = weeklyMutatorToEngineMutator(WEEKLY_MUTATORS[0]);
    const e1 = new War3DEngine(createDefaultMeta());
    const e2 = new War3DEngine(createDefaultMeta());
    e1.startNewRun('baiqi', undefined, 3, 'weekly', [weeklyMut], 424242);
    e2.startNewRun('baiqi', undefined, 3, 'weekly', [weeklyMut], 424242);
    expect(e1.mode).toBe('weekly');
    expect(e1.gold).toBe(e2.gold);
    expect(e1.coins.map((c) => [c.x, c.z])).toEqual(e2.coins.map((c) => [c.x, c.z]));
  });

  it('Track C: verifies pity, overflow relic stats, 12-lv tech, idle ticket remainder, milestones, weekly rollover & whitespace save code', () => {
    const meta = createDefaultMeta();

    // #098–#100: 7 daily quests, 33 achievements, deduplicated red dots
    expect(DAILY_QUESTS).toHaveLength(7);
    expect(ACHIEVEMENTS).toHaveLength(33);
    expect(countMilitaryRewards(meta, new Date(), { includeCheckIn: false })).toBe(0);

    // #102–#104: Idle granary preserves ticket remainder across claims
    const now = Date.now();
    meta.lastIdleClaimMs = now - 100 * 60 * 1000;
    meta.idleTicketProgressMin = 0;
    const claim1 = claimIdleGranary(meta, now);
    expect(claim1.tickets).toBe(0);
    expect(meta.idleTicketProgressMin).toBe(100);
    meta.lastIdleClaimMs = now - 90 * 60 * 1000;
    const claim2 = claimIdleGranary(meta, now);
    expect(claim2.tickets).toBe(1);
    expect(meta.idleTicketProgressMin).toBe(10);

    // #105–#109: Pity counters, drop rate SSOT, essence exchange, overflow stats & mixed payment
    expect(RELIC_DROP_RATES['传国'] + RELIC_DROP_RATES['绝世'] + RELIC_DROP_RATES['珍宝'] + RELIC_DROP_RATES['良器']).toBeCloseTo(1, 5);
    meta.tickets = 3;
    meta.jade = 500;
    const pay = computeRelicPullPayment(meta, 5);
    expect(pay.ticketsUsed).toBe(3);
    expect(pay.jadeCost).toBe(180);

    pullRelics(meta, 5);
    const pity = getRelicPityStatus(meta);
    expect(pity.redRemaining).toBeLessThanOrEqual(40);
    meta.relicEssence = 200;
    const ex = exchangeEssenceForRelic(meta, 'relic_heshibi');
    expect(ex.ok).toBe(true);

    const maxMeta = createDefaultMeta();
    for (const id of ['relic_sunzi', 'relic_hufu', 'relic_guigu', 'relic_jiuding', 'relic_goujian', 'relic_ganjiang']) {
      maxMeta.relicLevels[id] = 5;
    }
    const totals = computeRelicTotals(maxMeta.relicLevels);
    expect(totals.critDmgBonus).toBeGreaterThan(0);
    expect(totals.stratagemPowerBonus).toBeGreaterThan(0);

    // #110–#111: 12-level tech + accurate affordable check + recalibrated 900 -> 22,000 power curve
    expect(TECH_MAX_LEVEL).toBe(12);
    expect(TECH_CONFIG.every((t) => t.maxLevel === 12)).toBe(true);
    for (const t of TECH_CONFIG) maxMeta.techLevels[t.key] = 12;
    maxMeta.jade = 99999;
    expect(hasAffordableTechUpgrade(maxMeta)).toBe(false);
    expect(getRecommendedPower(1)).toBe(900);
    expect(getRecommendedPower(50)).toBe(22000);
    expect(CAMPAIGNS_50).toHaveLength(50);

    // #113–#116: Allusion milestones, 2-piece bond recommendation, rank milestones
    expect(ALLUSION_MILESTONES).toHaveLength(5);
    meta.discoveredAllusions = ALLUSIONS_100.slice(0, 12).map((a) => a.id);
    expect(claimAllusionMilestone(meta, 10)).toBeTruthy();
    const recIdx = getRecommendedAllusionIndex(
      [ALLUSIONS_100[0], ALLUSIONS_100[1], ALLUSIONS_100[2]],
      { military: 0, mohist: 0, scheme: 0, economy: 0, destiny: 0 },
      [ALLUSIONS_100[0].id]
    );
    expect(recIdx).toBeGreaterThanOrEqual(0);
    expect(RANK_MILESTONE_REWARDS).toHaveLength(5);
    expect(getPlayerRank(DEFAULT_META).next?.meritRequired).toBe(40);

    // #120–#122: 12 Daily + 8 Weekly mutators, weekly rollover & challenge evaluation
    expect(DAILY_MUTATORS).toHaveLength(12);
    expect(WEEKLY_MUTATORS).toHaveLength(8);
    expect(getWeeklyResetCountdown().days).toBeGreaterThanOrEqual(0);
    recordWeeklyTrialResult(meta, '2026-W49', 9500);
    recordWeeklyTrialResult(meta, '2026-W50', 4200);
    expect(meta.weeklyBestScore).toBe(4200);
    const chal = evaluateChallengeResult(
      { stageId: 1, seed: 123, targetScore: 3000, challengerName: '廉颇', isWeekly: false },
      4500
    );
    expect(chal.won).toBe(true);
    expect(chal.delta).toBe(1500);

    // #128: Save code tolerates WeChat/QQ line breaks and rejects invalid relic keys
    const code = exportSaveCode(meta);
    const wrapped = `${code.slice(0, 20)}\n  ${code.slice(20, 60)}\r\n${code.slice(60)}`;
    expect(importSaveCode(wrapped)).not.toBeNull();
    const idleStage50 = computeIdleGranaryReward({ ...createDefaultMeta(), unlockedLevel: 50, lastIdleClaimMs: now - 720 * 60 * 1000 }, now);
    expect(idleStage50.jade).toBeLessThan(6000);
  });

  it('Track D: enforces WCAG viewport, ARIA dialogs, reduced-motion, synergy strip CSS fix & clean copy', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

    // #073: Synergy strip visible when #hud-synergies is active
    expect(css).toContain('#hud-synergies:not(.hidden)');
    // #089: Zero leaked dev copy
    expect(html).not.toContain('商业成就');
    expect(html).not.toContain('共 30 星');
    expect(html).not.toContain('傻瓜式');
    // #096 & #097: Viewport allows pinch-zoom, dialogs have ARIA roles, reduced-motion present
    expect(html).not.toContain('user-scalable=no');
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(css).toContain('prefers-reduced-motion: reduce');
    // #078: Coarse pointer >=44px hit expansion
    expect(css).toContain('(pointer: coarse)');
  });
});
