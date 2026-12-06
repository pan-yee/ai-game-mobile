import { describe, expect, it } from 'vitest';
import { ALLUSIONS_100 } from '../src/game/allusions100';
import { CAMPAIGNS_50 } from '../src/game/campaigns50';
import { DAILY_MUTATORS, WARRING_RELICS } from '../src/game/retention';
import { STRATAGEMS_36 } from '../src/game/stratagems36';
import type { GeneralId, PadBuildingKind } from '../src/game/war3dEngine';
import { WEEKLY_MUTATORS } from '../src/game/weeklyTrial';
import {
  getAllusionArchetypeProfile,
  getCampSiegeIntel,
  getGeneralStratagemFit,
  getMutatorSvg,
  getPadTacticalAdvice,
  getRelicStarSummary,
  getTowerLevelProfile
} from '../src/game/warringTacticalMatrix';

describe('Wave 17 1,000-item tactical matrix verification', () => {
  it('computes unique tactical advisories for all 500 Campaign Build Pads across Stages 1-50', () => {
    const keys = new Set<string>();
    for (const stage of CAMPAIGNS_50) {
      for (const pad of stage.pads) {
        const advice = getPadTacticalAdvice(stage, pad);
        expect(pad.allowedKinds).toContain(advice.recommendedKind);
        expect(advice.tip.length).toBeGreaterThan(6);
        keys.add(advice.key);
      }
    }
    expect(keys.size).toBe(500);
  });

  it('computes unique siege dossiers for all 167 Enemy Camps across Stages 1-50', () => {
    const keys = new Set<string>();
    for (const stage of CAMPAIGNS_50) {
      for (const camp of stage.camps) {
        const intel = getCampSiegeIntel(stage, camp);
        expect(intel.breachTip).toContain(String(camp.hp));
        expect(intel.counterTower.length).toBeGreaterThan(2);
        keys.add(intel.key);
      }
    }
    expect(keys.size).toBe(167);
  });

  it('computes all 108 General x Stratagem mastery pairings (3 Generals x 36 Stratagems)', () => {
    const generals: GeneralId[] = ['baiqi', 'sunbin', 'limu'];
    const keys = new Set<string>();
    for (const gid of generals) {
      let sCount = 0;
      for (const s of STRATAGEMS_36) {
        const fit = getGeneralStratagemFit(gid, s);
        expect(['S', 'A', 'B']).toContain(fit.grade);
        if (fit.grade === 'S') sCount++;
        keys.add(fit.key);
      }
      expect(sCount).toBeGreaterThanOrEqual(8);
    }
    expect(keys.size).toBe(108);
  });

  it('computes all 100 Allusion archetype & power profiles, 80 Relic star-tier summaries, 21 Tower level profiles, and 10 Mutator SVGs', () => {
    // 100 Allusion archetype profiles
    const allusionIds = new Set<number>();
    for (const a of ALLUSIONS_100) {
      const p = getAllusionArchetypeProfile(a);
      expect(p.powerScore).toBeGreaterThanOrEqual(40);
      allusionIds.add(p.id);
    }
    expect(allusionIds.size).toBe(100);

    // 80 Relic star-tier escalation profiles (16 Relics x 5 stars)
    const relicKeys = new Set<string>();
    for (const r of WARRING_RELICS) {
      for (let star = 1; star <= 5; star++) {
        const sum = getRelicStarSummary(r, star);
        expect(sum.summary).toContain(`★${star}`);
        relicKeys.add(sum.key);
      }
    }
    expect(relicKeys.size).toBe(80);

    // 21 Tower x Level profiles (7 kinds x 3 levels)
    const kinds: PadBuildingKind[] = ['crossbow', 'ballista', 'catapult', 'beacon', 'flamethrower', 'barracks', 'farm'];
    const towerKeys = new Set<string>();
    for (const k of kinds) {
      for (const lv of [1, 2, 3] as const) {
        const tp = getTowerLevelProfile(k, lv);
        expect(tp.tierName.length).toBeGreaterThan(2);
        towerKeys.add(tp.key);
      }
    }
    expect(towerKeys.size).toBe(21);

    // 20 Mutator SVGs (12 Daily + 8 Weekly)
    const mutatorIds = [...DAILY_MUTATORS.map(m => m.id), ...WEEKLY_MUTATORS.map(m => m.id)];
    expect(mutatorIds).toHaveLength(20);
    const uniqueMutators = new Set<string>();
    for (const id of mutatorIds) {
      const icon = getMutatorSvg(id);
      expect(icon).toContain('<svg ');
      uniqueMutators.add(icon);
    }
    expect(uniqueMutators.size).toBe(20);
  });
});
