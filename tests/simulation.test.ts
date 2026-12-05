import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { ALLUSIONS_100, BOND_INFO } from '../src/game/allusions100.ts';
import { CAMPAIGNS_10, CAMPAIGNS_50, TOTAL_CAMPAIGN_STAGES, getCampaignStage } from '../src/game/campaigns10.ts';
import { getRecommendedPower } from '../src/game/campaigns50.ts';
import { LEGACY_STAGES } from '../src/game/campaignTemplates.ts';
import { SIEGE_TACTICS } from '../src/game/siegeTactics.ts';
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
import { ALLIED_CLASSES, ARMY_BURST_ALLOWANCE, ENEMY_ARCHETYPES, GRAND_SIEGE_COST, PAD_CONFIGS, PAD_KIND_LIST, War3DEngine,
  type EnemyArchetype } from '../src/game/war3dEngine.ts';
import { GENERAL_DEFAULT_WEAPONS, HERO_WEAPONS } from '../src/game/weapons.ts';

it('uses in-game notices instead of native alerts', () => {
  const source = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  expect(source).not.toMatch(/\balert\s*\(/);
});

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

describe('City prosperity, occupation and army expansion', () => {
  function newRun() {
    const engine = new War3DEngine(structuredClone(DEFAULT_META));
    engine.autoBattle = false;
    engine.autoUpgrade = false;
    engine.gold = 500;
    engine.prepTimer = 60;
    engine.coins = [];
    return engine;
  }

  function advance(engine: War3DEngine, seconds: number): void {
    for (let tick = 0; tick < Math.round(seconds * 20); tick++) engine.step(0.05);
  }

  it('credits fractional taxes continuously and reports tax feedback every three seconds', () => {
    const engine = newRun();
    const multiplier = engine.getMods().goldGain;
    expect(engine.computeGoldPerSec()).toBeCloseTo(2.4 * multiplier);
    const farm = engine.pads.find(pad => pad.allowedKinds.includes('farm'))!;
    expect(engine.buildOrUpgradePad(farm.id, 'farm')).toBe(true);
    expect(engine.computeGoldPerSec()).toBeCloseTo((2.4 + 1.8) * multiplier);
    expect(engine.upgradeCityProsperity()).toBe(true);
    expect(engine.computeGoldPerSec()).toBeCloseTo((2.4 + 1.8 + 2.2) * multiplier);
    engine.coins = [];
    const before = engine.gold;
    const tax = engine.goldPerSec;
    advance(engine, 1);
    expect(engine.gold).toBe(before + Math.floor(tax));
    expect(engine.consumeTaxTicks()).toEqual([]);
    advance(engine, 2);
    expect(engine.gold).toBe(before + Math.floor(tax * 3));
    expect(engine.enemies).toHaveLength(0);
    expect(engine.consumeTaxTicks()).toEqual([{ x: 0, z: 0, kind: 'tax', amount: Math.floor(tax * 3) }]);
  });

  it('reaches rock-solid readiness with upgraded defenses and leads the vanguard to the nearest city', () => {
    const engine = newRun();
    engine.gold = 2000;
    expect(engine.getFortressReadiness()).toMatchObject({ score: 19, label: '初筑篱落', isRockSolid: false });
    let towers = 0;
    let farms = 0;
    for (const pad of engine.pads) {
      const tower = pad.kind ?? pad.allowedKinds.find(kind => kind !== 'farm' && kind !== 'barracks');
      if (farms < 2 && !pad.kind && pad.allowedKinds.includes('farm')) {
        while (pad.level < 3) expect(engine.buildOrUpgradePad(pad.id, 'farm')).toBe(true);
        farms++;
      } else if (towers < 4 && tower && tower !== 'farm' && tower !== 'barracks') {
        while (pad.level < 3) expect(engine.buildOrUpgradePad(pad.id, tower)).toBe(true);
        towers++;
      }
    }
    expect(engine.recruitSquad('vanguard')).toBe(true);
    expect(engine.getFortressReadiness()).toMatchObject({ score: 90, label: '固若金汤', isRockSolid: true });
    engine.keepHp *= 0.64;
    expect(engine.getFortressReadiness()).toMatchObject({ label: '固若金汤', isRockSolid: false });
    engine.keepHp = engine.keepMaxHp;
    advance(engine, 0.05);
    expect(engine.siegeReadyNotified).toBe(true);
    const nearest = [...engine.camps].sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
    expect(engine.leadArmyToSiege()).toBe(true);
    expect(engine).toMatchObject({ counterAttackMode: true, siegePromptDismissed: true });
    expect(engine.autoIntentText).toContain(nearest.name);
    expect(engine.allies).toHaveLength(17);
    expect(engine.allies.every(troop => troop.siegeCamp === nearest.id)).toBe(true);
    expect(engine.grandSiegeCd).toBeGreaterThan(0);
  });

  it('rallies existing troops without charging gold when a Grand Siege cannot be funded', () => {
    const engine = newRun();
    expect(engine.recruitSquad('vanguard')).toBe(true);
    engine.gold = 0;
    expect(engine.leadArmyToSiege()).toBe(true);
    expect(engine.gold).toBe(0);
    expect(engine.grandSiegeCd).toBe(0);
    expect(engine.allies).toHaveLength(5);
    expect(engine.allies.every(troop => troop.siegeCamp)).toBe(true);
  });

  it('deploys the hero and eight vanguard troops at the focused gate on an explicit order', () => {
    const engine = newRun();
    expect(engine.leadArmyToSiege(true)).toBe(true);
    const camp = engine.camps.find(city => city.id === engine.siegeFocusCampId)!;
    expect(camp).toBeDefined();
    expect(Math.hypot(engine.hero.x - camp.x, engine.hero.z - camp.z)).toBeCloseTo(5.4);
    const staged = engine.allies.filter(troop => Math.hypot(troop.x - camp.x, troop.z - camp.z) < 8.5);
    expect(staged).toHaveLength(8);
    for (const troop of staged) {
      const distance = Math.hypot(troop.x - camp.x, troop.z - camp.z);
      expect(distance).toBeGreaterThanOrEqual(4.8);
      expect(distance).toBeLessThan(7.2);
      expect(troop).toMatchObject({ siegeCamp: camp.id, siegeMarchDelay: 0 });
    }
    expect(engine.consumeSiegeVfxEvents()).toContainEqual(expect.objectContaining({
      kind: 'breach', from: { x: engine.hero.x, z: engine.hero.z }
    }));
  });

  it('keeps automated siege orders off camera and focuses a manually summoned corps', () => {
    const engine = newRun();
    const { x, z } = engine.hero;
    expect(engine.leadArmyToSiege(false)).toBe(true);
    expect(engine.siegeFocusCampId).toBeNull();
    expect(engine.hero).toMatchObject({ x, z });

    const summoned = newRun();
    expect(summoned.launchGrandSiege()).toBe(true);
    expect(summoned.siegeFocusCampId).toBe(summoned.allies[0].siegeCamp);
    const automated = newRun();
    expect(automated.launchGrandSiege(false)).toBe(true);
    expect(automated.siegeFocusCampId).toBeNull();
  });

  it.each([
    ['baiqi', '秦'], ['sunbin', '齊'], ['limu', '趙']
  ] as const)('holds on a captured city flying %s’s banner, %s', (general, char) => {
    const engine = newRun();
    engine.startNewRun(general, structuredClone(DEFAULT_META));
    engine.autoBattle = engine.autoUpgrade = false;
    engine.gold = 500;
    engine.prepTimer = 60;
    expect(engine.leadArmyToSiege(true)).toBe(true);
    const camp = engine.camps.find(city => city.id === engine.siegeFocusCampId)!;
    camp.hp = 1;
    expect(engine.castTactic('siege_tunnel')).toBe(true);
    expect(camp.captured).toBe(true);
    expect(engine.playerFactionChar).toBe(char);
    expect(engine.siegeCaptureHoldTimer).toBeCloseTo(3.2);
    advance(engine, 1);
    expect(engine.siegeFocusCampId).toBe(camp.id);
    advance(engine, 2.2);
    const next = engine.camps.filter(city => !city.captured).sort((a, b) =>
      Math.hypot(a.x - camp.x, a.z - camp.z) - Math.hypot(b.x - camp.x, b.z - camp.z))[0];
    expect(engine.siegeFocusCampId).toBe(next.id);
    engine.focusCameraHome();
    expect(engine.siegeFocusCampId).toBeNull();
    expect(engine.siegeCaptureHoldTimer).toBe(0);
  });

  it('clears a capture hold on return to defense, Home, or a new run', () => {
    const engine = newRun();
    engine.leadArmyToSiege(true);
    const camp = engine.camps.find(city => city.id === engine.siegeFocusCampId)!;
    camp.hp = 1;
    engine.castTactic('siege_tunnel');
    expect(engine.siegeCaptureHoldTimer).toBeGreaterThan(0);
    expect(engine.toggleCounterAttack()).toBe(false);
    expect(engine.siegeFocusCampId).toBeNull();
    expect(engine.siegeCaptureHoldTimer).toBe(0);
    engine.focusCameraOnCamp(camp.id);
    engine.siegeCaptureHoldTimer = 3.2;
    engine.focusCameraHome();
    expect(engine.siegeFocusCampId).toBeNull();
    expect(engine.siegeCaptureHoldTimer).toBe(0);
    engine.focusCameraOnCamp(camp.id);
    engine.startNewRun('limu', structuredClone(DEFAULT_META));
    expect(engine.siegeFocusCampId).toBeNull();
    expect(engine.siegeCaptureHoldTimer).toBe(0);
  });

  it('finishes the last capture hold and restores the Home camera after victory', () => {
    const engine = newRun();
    const [last, ...otherCamps] = engine.camps;
    for (const camp of otherCamps) {
      camp.destroyed = camp.captured = true;
    }
    expect(engine.leadArmyToSiege(true)).toBe(true);
    last.hp = 1;
    expect(engine.castTactic('siege_tunnel')).toBe(true);
    expect(engine.victory).toBe(true);
    advance(engine, 3);
    expect(engine.siegeFocusCampId).toBe(last.id);
    advance(engine, 0.25);
    expect(engine.siegeFocusCampId).toBeNull();
    expect(engine.siegeCaptureHoldTimer).toBe(0);
  });

  it('charges exact squad and prosperity costs and scales existing and newly recruited troops', () => {
    const engine = newRun();
    expect(engine.recruitSquad('vanguard')).toBe(true);
    expect(engine.recruitSquad('cavalry_chariot')).toBe(true);
    expect(engine.recruitSquad('siege_corps')).toBe(true);
    expect(engine.gold).toBe(500 - 24 - 42 - 55);
    expect(engine.allies.map(troop => troop.unitClass)).toEqual([
      'halberdier', 'halberdier', 'halberdier', 'archer', 'archer',
      'cavalry', 'cavalry', 'chariot', 'siege_ram', 'siege_tower', 'mohist_pyro'
    ]);
    const troop = engine.allies[0];
    const { atk, maxHp } = troop;
    const keepMaxHp = engine.keepMaxHp;
    engine.keepHp -= 100;
    expect(engine.upgradeCityProsperity()).toBe(true);
    expect(engine.getEconomyState()).toMatchObject({ cityLevel: 2, armyPopulation: 11, maxArmyCap: 22, prosperityCost: 90 });
    expect(engine.keepMaxHp).toBe(keepMaxHp + 250);
    expect(engine.keepHp).toBe(keepMaxHp + 150);
    expect(troop.atk).toBeCloseTo(atk * 1.18);
    expect(troop.maxHp).toBeCloseTo(maxHp * 1.18);
    expect(engine.recruitSquad('vanguard')).toBe(true);
    expect(engine.allies[11].atk).toBe(Math.round(atk * 1.18));
    expect(engine.upgradeCityProsperity()).toBe(true);
    expect(engine.upgradeCityProsperity()).toBe(true);
    expect(engine.upgradeCityProsperity()).toBe(false);
    expect(engine.getEconomyState()).toMatchObject({ cityLevel: 4, maxArmyCap: 38, gold: 500 - 24 - 42 - 55 - 24 - 50 - 90 - 145 });
  });

  it('allows six extra burst recruits and prevents barracks from filling above standard capacity', () => {
    const engine = newRun();
    for (let squad = 0; squad < 4; squad++) expect(engine.recruitSquad('vanguard')).toBe(true);
    const gold = engine.gold;
    expect(engine.recruitSquad('cavalry_chariot')).toBe(false);
    expect(engine.launchGrandSiege()).toBe(false);
    expect(engine.gold).toBe(gold);
    const barracks = engine.pads.find(pad => pad.allowedKinds.includes('barracks'))!;
    expect(engine.buildOrUpgradePad(barracks.id, 'barracks')).toBe(true);
    expect(engine.getMaxArmyCap()).toBe(18);
    expect(engine.allies).toHaveLength(20);
  });

  it('grants capture loot, tribute, army capacity and a forward garrison after nine seconds', () => {
    const engine = newRun();
    const camp = [...engine.camps].sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
    camp.hp = 1;
    const initialTax = engine.goldPerSec;
    const initialCap = engine.getMaxArmyCap();
    const cost = SIEGE_TACTICS.find(card => card.id === 'siege_tunnel')!.cost;
    expect(engine.castTactic('siege_tunnel')).toBe(true);
    expect(camp).toMatchObject({ destroyed: true, captured: true, garrisonTimer: 9 });
    expect(engine.gold).toBe(500 - cost + 35);
    expect(engine.capturedCitiesCount).toBe(1);
    expect(engine.getMaxArmyCap()).toBe(initialCap + 8);
    expect(engine.goldPerSec).toBeCloseTo(initialTax + (3.2 + engine.stage.id * 0.08) * engine.getMods().goldGain);
    expect(engine.consumeTaxTicks()).toContainEqual({ x: camp.x, z: camp.z, amount: 35, kind: 'capture' });
    advance(engine, 8.95);
    expect(engine.allies.filter(troop => troop.lifeTimer < 0)).toHaveLength(0);
    expect(engine.consumeTaxTicks().some(tick => tick.kind === 'tribute' && tick.amount > 0)).toBe(true);
    advance(engine, 0.05);
    const garrison = engine.allies.find(troop => troop.lifeTimer < 0)!;
    expect(garrison.unitClass).toBe('halberdier');
    expect(Math.hypot(garrison.x - camp.x, garrison.z - camp.z)).toBeLessThan(4);
    expect(engine.camps.find(city => city.id === garrison.siegeCamp)?.captured).toBe(false);
  });

  it('resets occupation and returns the enemy cities after the Endless rebuild interval', () => {
    const engine = newRun();
    engine.mode = 'endless';
    const initialMaxHp = engine.camps.map(camp => camp.maxHp);
    for (const camp of engine.camps) camp.hp = 1;
    expect(engine.castTactic('siege_flood')).toBe(true);
    advance(engine, 3);
    expect(engine.capturedCitiesCount).toBe(engine.camps.length);
    expect(engine.ended).toBe(false);
    advance(engine, 9);
    expect(engine.capturedCitiesCount).toBe(engine.camps.length);
    expect(engine.allies.filter(troop => troop.lifeTimer < 0)).toHaveLength(engine.camps.length);
    advance(engine, 3);
    expect(engine.capturedCitiesCount).toBe(0);
    expect(engine.camps.every(camp => !camp.destroyed && camp.hp > 0)).toBe(true);
    expect(engine.camps.map(camp => camp.maxHp)).toEqual(initialMaxHp.map(hp => Math.round(hp * 1.45)));
    expect(engine.getMaxArmyCap()).toBe(14);
  });

  it('records the final occupation before awarding campaign victory', () => {
    const engine = newRun();
    for (const camp of engine.camps) camp.hp = 1;
    let occupiedAtVictory = 0;
    engine.callbacks.onBattleEnd = () => { occupiedAtVictory = engine.capturedCitiesCount; };
    expect(engine.castTactic('siege_flood')).toBe(true);
    advance(engine, 3);
    expect(engine.victory).toBe(true);
    expect(occupiedAtVictory).toBe(engine.camps.length);
  });

  it('lets the autonomous steward build prosperity, rally an assault and recruit into capacity', () => {
    const engine = newRun();
    engine.autoBattle = true;
    engine.autoUpgrade = true;
    engine.gold = 1000;
    advance(engine, 8);
    expect(engine.cityLevel).toBe(4);
    expect(engine.counterAttackMode).toBe(true);
    expect(engine.allies.some(troop => troop.siegeCamp)).toBe(true);
    expect(engine.getEconomyState().armyPopulation).toBeGreaterThan(12);
    expect(engine.getEconomyState().armyPopulation).toBeLessThanOrEqual(engine.getMaxArmyCap());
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

describe('Manual Commander', () => {
  function advance(engine: War3DEngine, ticks: number): void {
    for (let i = 0; i < ticks; i++) engine.step(0.05);
  }

  function newRun() {
    const meta = structuredClone(DEFAULT_META);
    const engine = new War3DEngine(meta);
    engine.gold = 500;
    engine.prepTimer = 60;
    return { engine, meta };
  }

  it('starts every run in auto mode with no manual orders', () => {
    const { engine, meta } = newRun();
    expect(engine.autoBattle).toBe(true);
    engine.setAutoBattle(false);
    engine.issueManualCampOrder(engine.camps[0].id);
    engine.startNewRun('baiqi', meta);
    expect(engine).toMatchObject({
      autoBattle: true, manualStance: 'follow', manualRallyPoint: null, manualTargetCampId: null
    });
  });

  it('stops a running siege plan, stand-to-build, spending and automatic casts', () => {
    const { engine, meta } = newRun();
    engine.startNewRun('baiqi', meta, 12);
    engine.gold = 500;
    engine.autoUpgrade = false;
    engine.triggerNextWaveNow();
    advance(engine, 200);
    expect(engine.waveActive).toBe(true);
    engine.ended = engine.awaitingDraft = false;
    engine.gold = 500;
    expect(engine.leadArmyToSiege(false)).toBe(true);
    expect(engine.autoPlanWaypoints.length).toBeGreaterThan(0);
    expect(engine.toggleAutoBattle()).toBe(false);
    engine.setAutoBattle(false); // Idempotent
    expect(engine).toMatchObject({ autoPlanWaypoints: [], manualOverrideTimer: 0, manualStance: 'follow' });
    expect(engine.hero).toMatchObject({ moveTargetX: null, moveTargetZ: null });

    const build = vi.spyOn(engine, 'buildOrUpgradePad');
    const expand = vi.spyOn(engine, 'upgradeCityProsperity');
    const recruit = vi.spyOn(engine, 'recruitSquad');
    const ultimate = vi.spyOn(engine, 'castHeroUltimate');
    const stratagem = vi.spyOn(engine, 'castStratagem');
    const tactic = vi.spyOn(engine, 'castTactic');
    const grandSiege = vi.spyOn(engine, 'launchGrandSiege');
    engine.autoUpgrade = true;
    engine.gold = 500;
    engine.heroRage = 100;
    const { x, z } = engine.pads.find(pad => !pad.kind)!;
    Object.assign(engine.hero, { x, z });
    advance(engine, 80);
    expect(engine.hero).toMatchObject({ x, z });
    expect(engine.heroRage).toBe(100);
    for (const action of [build, expand, recruit, ultimate, stratagem, tactic, grandSiege]) {
      expect(action).not.toHaveBeenCalled();
    }
  });

  it('marches the hero and recruited troops to a spread rally formation', () => {
    const { engine } = newRun();
    engine.setAutoBattle(false);
    expect(engine.recruitSquad('vanguard')).toBe(true);
    engine.issueManualGroundOrder(8, -6);
    expect(engine).toMatchObject({ manualStance: 'rally', manualRallyPoint: { x: 8, z: -6 } });
    expect(engine.hero).toMatchObject({ moveTargetX: 8, moveTargetZ: -6 });
    advance(engine, 100);
    expect(Math.hypot(engine.hero.x - 8, engine.hero.z + 6)).toBeLessThan(0.7);
    for (const troop of engine.allies) {
      expect(Math.hypot(troop.x - 8, troop.z + 6)).toBeLessThan(2.5);
    }
    expect(new Set(engine.allies.map(troop => troop.x.toFixed(1))).size).toBe(5);
  });

  it('clamps ground taps and preserves the temporary steering override in auto mode', () => {
    const { engine } = newRun();
    engine.issueManualGroundOrder(80, 80);
    expect(engine).toMatchObject({ autoBattle: true, manualOverrideTimer: 4.5, manualRallyPoint: null });
    expect(engine.hero).toMatchObject({ moveTargetX: 22, moveTargetZ: 22 });
  });

  it('focuses an exact enemy city from a camp order or nearby ground tap and clears it on capture', () => {
    const { engine } = newRun();
    engine.setAutoBattle(false);
    engine.recruitSquad('vanguard');
    const camp = engine.camps[1];
    expect(engine.issueManualCampOrder('unknown')).toBe(false);
    expect(engine.issueManualCampOrder(camp.id)).toBe(true);
    expect(engine).toMatchObject({
      manualStance: 'assault', manualTargetCampId: camp.id, siegeFocusCampId: camp.id, counterAttackMode: true
    });
    expect(engine.allies.every(troop => troop.siegeCamp === camp.id)).toBe(true);
    engine.setManualStance('follow');
    engine.issueManualGroundOrder(camp.x, camp.z);
    expect(engine.manualTargetCampId).toBe(camp.id);
    camp.hp = 1;
    advance(engine, 120);
    expect(camp.captured).toBe(true);
    expect(engine.manualTargetCampId).toBeNull();
    expect(engine.issueManualCampOrder(camp.id)).toBe(false);
  });

  it('changes stances and clears manual orders when autonomous play resumes', () => {
    const { engine } = newRun();
    engine.recruitSquad('vanguard');
    engine.setManualStance('follow');
    expect(engine).toMatchObject({ autoBattle: false, manualStance: 'follow', counterAttackMode: false });
    engine.setManualStance('defend');
    expect(engine).toMatchObject({ manualStance: 'defend', siegeFocusCampId: null });
    advance(engine, 100);
    for (const troop of engine.allies) {
      expect(Math.hypot(troop.x, troop.z)).toBeGreaterThan(7.7);
      expect(Math.hypot(troop.x, troop.z)).toBeLessThan(10.3);
    }
    engine.setManualStance('assault');
    expect(engine).toMatchObject({ manualStance: 'assault', counterAttackMode: true });
    expect(engine.manualTargetCampId).toBeTruthy();
    engine.setAutoBattle(true);
    expect(engine).toMatchObject({ autoBattle: true, manualTargetCampId: null, manualRallyPoint: null });
    engine.setAutoBattle(false);
    engine.issueManualGroundOrder(8, -6);
    expect(engine.manualRallyPoint).not.toBeNull();
    engine.setAutoBattle(true);
    expect(engine.manualRallyPoint).toBeNull();
    const { x, z } = engine.hero;
    advance(engine, 70);
    expect(Math.hypot(engine.hero.x - x, engine.hero.z - z)).toBeGreaterThan(0.7);
    expect(engine.stats.towersBuilt).toBeGreaterThan(0);
  });
});

describe('Warring States equipment and combined arms', () => {
  const newRun = (level = 1) => {
    const engine = new War3DEngine(structuredClone(DEFAULT_META));
    engine.startNewRun('baiqi', structuredClone(DEFAULT_META), level);
    engine.setSeed(722);
    engine.autoBattle = false;
    return engine;
  };

  it('uses the general defaults until the player equips a weapon', () => {
    const engine = newRun();
    for (const [general, weapon] of Object.entries(GENERAL_DEFAULT_WEAPONS)) {
      engine.startNewRun(general as keyof typeof GENERAL_DEFAULT_WEAPONS);
      expect(engine.heroWeaponId).toBe(weapon);
    }
    engine.setHeroWeapon('goujian_sword');
    engine.startNewRun('limu');
    expect(engine.heroWeaponId).toBe('goujian_sword');
  });

  it.each(HERO_WEAPONS)('equips and attacks with $id', weapon => {
    const engine = newRun(6);
    expect(engine.setHeroWeapon(weapon.id)).toBe(true);
    expect(engine.heroWeaponId).toBe(weapon.id);
    engine.triggerNextWaveNow();
    engine.spawnQueue = [
      { delay: 0, campId: engine.camps[0].id, archetype: 'ram' },
      { delay: 0, campId: engine.camps[0].id, archetype: 'heavy' }
    ];
    engine.hero.attackCd = 15;
    for (let i = 0; i < 4; i++) engine.step(0.05);
    const ram = engine.enemies.find(e => e.archetype === 'ram')!;
    engine.hero.x = ram.x;
    engine.hero.z = ram.z - 2;
    engine.hero.attackCd = 0;
    engine.step(0.05);
    expect(ram.hp).toBeLessThan(ram.maxHp);
    expect(engine.projectiles.some(p => p.kind === weapon.projectileStyle)).toBe(true);
    if (weapon.id === 'battle_axe') expect(ram.stunTimer).toBeGreaterThan(0);
    if (weapon.id === 'iron_mace') expect(ram.sunderTimer).toBeGreaterThan(0);
    if (weapon.id === 'ganjiang_twin') expect(ram.slowTimer).toBeGreaterThan(0);
    if (weapon.id === 'mohist_flame' || weapon.id === 'ganjiang_twin') expect(ram.burnTimer).toBeGreaterThan(0);
    if (weapon.id === 'qin_crossbow') expect(engine.projectiles.filter(p => p.kind === 'bolt' && p.startX === engine.hero.x && p.startZ === engine.hero.z)).toHaveLength(3);
  });

  it.each(PAD_KIND_LIST)('builds, upgrades, and activates %s', kind => {
    const engine = newRun(6);
    engine.gold = 1000;
    const pad = engine.pads.find(p => !p.kind && p.allowedKinds.includes(kind))!;
    const goldBefore = engine.gold;
    for (let i = 0; i < 3; i++) expect(engine.buildOrUpgradePad(pad.id, kind)).toBe(true);
    expect(pad.level).toBe(3);
    expect(engine.gold).toBe(goldBefore - PAD_CONFIGS[kind].costs.reduce((sum, cost) => sum + cost, 0));
    if (kind === 'farm') {
      expect(engine.coins.length).toBeGreaterThan(0);
    } else if (kind === 'barracks') {
      expect(new Set(engine.allies.map(a => a.unitClass))).toEqual(new Set(['halberdier', 'archer', 'cavalry', 'chariot', 'mohist_pyro']));
    } else {
      engine.hero.attackCd = 100;
      engine.triggerNextWaveNow();
      const projectile = { crossbow: 'bolt', catapult: 'boulder', beacon: 'beacon',
        ballista: 'siege_bolt', flamethrower: 'flame' }[kind];
      let fired = false;
      for (let i = 0; i < 480 && !fired; i++) {
        engine.step(0.05);
        fired = engine.projectiles.some(p => p.kind === projectile && p.startX === pad.x && p.startZ === pad.z);
      }
      expect(fired).toBe(true);
    }
  });

  it('simulates all eight enemy archetypes alongside a combined-arms squad', () => {
    const engine = newRun(6);
    engine.gold = 1000;
    const barracks = engine.pads.find(p => p.allowedKinds.includes('barracks'))!;
    for (let i = 0; i < 3; i++) expect(engine.buildOrUpgradePad(barracks.id, 'barracks')).toBe(true);
    const archetypes = Object.keys(ENEMY_ARCHETYPES) as EnemyArchetype[];
    engine.triggerNextWaveNow();
    engine.spawnQueue = archetypes.map(archetype => ({ delay: 0, campId: engine.camps[0].id, archetype }));
    for (let i = 0; i < 4; i++) engine.step(0.05);
    expect(new Set(engine.enemies.map(e => e.archetype))).toEqual(new Set(archetypes));
    const ram = engine.enemies.find(e => e.archetype === 'ram')!;
    expect(ram.auraBuff).toBe(true);
    expect(ram.movementSpeed).toBe(Math.round(ENEMY_ARCHETYPES.ram.speed * 1.25));
    for (let i = 0; i < 300 && !engine.ended; i++) {
      if (engine.awaitingDraft) engine.pickAllusion(ALLUSIONS_100[i % ALLUSIONS_100.length].id);
      engine.step(0.05);
    }
    expect(engine.stats.ticks).toBeGreaterThan(200);
    expect(engine.allies.every(a => Number.isFinite(a.hp) && a.range > 0)).toBe(true);
    expect(engine.stats.enemiesSlain > 0 || engine.keepHp < engine.keepMaxHp).toBe(true);
  });
});

describe('50-stage campaign and siege doctrines', () => {
  function siegeRun(level = 12) {
    const engine = new War3DEngine(structuredClone(DEFAULT_META));
    engine.startNewRun('baiqi', structuredClone(DEFAULT_META), level);
    engine.autoBattle = false;
    engine.gold = 500;
    return engine;
  }

  it('increases recommended power at every stage from 800 to 6800', () => {
    expect(getRecommendedPower(1)).toBe(800);
    expect(getRecommendedPower(50)).toBe(6800);
    for (let stageId = 2; stageId <= TOTAL_CAMPAIGN_STAGES; stageId++) {
      expect(getRecommendedPower(stageId)).toBeGreaterThan(getRecommendedPower(stageId - 1));
    }
  });

  it('strengthens early siege and grand-battle camps while retaining defend camp HP', () => {
    for (const legacy of LEGACY_STAGES) {
      const stage = getCampaignStage(legacy.id);
      const hpMultiplier = stage.id >= 2 && stage.battleRole !== 'defend' ? 1.38 : 1;
      expect(stage.camps.map(camp => camp.hp)).toEqual(legacy.camps.map(camp => Math.round(camp.hp * hpMultiplier)));
    }
  });

  it('flags a grand siege blocked only by lack of room for its full roster', () => {
    const engine = siegeRun(2);
    expect(engine.isGrandSiegeCapBlocked()).toBe(false);
    expect(engine.launchGrandSiege()).toBe(true);
    const troop = engine.allies[0];
    const capacity = engine.getMaxArmyCap() + ARMY_BURST_ALLOWANCE;
    const rosterSize = engine.allies.length;
    engine.allies = Array.from({ length: capacity - rosterSize }, () => ({ ...troop }));
    engine.grandSiegeCd = 0;
    engine.gold = GRAND_SIEGE_COST;
    expect(engine.canLaunchGrandSiege()).toBe(true);
    expect(engine.isGrandSiegeCapBlocked()).toBe(false);

    engine.allies.push({ ...troop });
    expect(engine.canLaunchGrandSiege()).toBe(false);
    expect(engine.isGrandSiegeCapBlocked()).toBe(true);
    expect(engine.launchGrandSiege()).toBe(false);
    expect(engine.gold).toBe(GRAND_SIEGE_COST);

    engine.gold--;
    expect(engine.isGrandSiegeCapBlocked()).toBe(false);
    engine.gold++;
    engine.grandSiegeCd = 1;
    expect(engine.isGrandSiegeCapBlocked()).toBe(false);
    engine.grandSiegeCd = 0;
    for (const flag of ['paused', 'ended', 'awaitingDraft'] as const) {
      engine[flag] = true;
      expect(engine.isGrandSiegeCapBlocked()).toBe(false);
      engine[flag] = false;
    }
    for (const camp of engine.camps) camp.destroyed = true;
    expect(engine.isGrandSiegeCapBlocked()).toBe(false);
  });

  it('loads all 50 stages, retaining the original ten and validating each map', () => {
    expect(TOTAL_CAMPAIGN_STAGES).toBe(50);
    expect(CAMPAIGNS_10).toEqual(CAMPAIGNS_50.slice(0, 10));
    expect(CAMPAIGNS_50.map(s => s.id)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
    expect(new Set(CAMPAIGNS_50.map(s => s.name)).size).toBe(50);
    expect(new Set(CAMPAIGNS_50.map(s => s.sceneArchetype)).size).toBe(6);
    expect(new Set(CAMPAIGNS_50.map(s => s.battleRole)).size).toBe(3);
    const engine = siegeRun();
    for (const stage of CAMPAIGNS_50) {
      expect(getCampaignStage(stage.id)).toBe(stage);
      expect(stage.chapter).toBe(Math.ceil(stage.id / 10));
      engine.startNewRun('baiqi', structuredClone(DEFAULT_META), stage.id);
      expect(engine.pathsById.size).toBe(stage.camps.length);
      expect(new Set(engine.pads.map(pad => pad.id)).size).toBe(10);
      for (const camp of stage.camps) {
        expect(camp.waypoints[0]).toEqual({ x: camp.gx, y: camp.gy });
        expect(engine.pathsById.get(camp.roadId)?.totalLength).toBeGreaterThan(0);
      }
      for (const pad of stage.pads) {
        expect(pad.gx).toBeGreaterThanOrEqual(0);
        expect(pad.gx).toBeLessThan(24);
        expect(pad.gy).toBeGreaterThanOrEqual(0);
        expect(pad.gy).toBeLessThan(24);
        expect(pad.allowedKinds.length).toBeGreaterThan(0);
      }
    }
  });

  it('launches all five corps, marches to the fortress, trades volleys and breaches its gate', () => {
    const engine = siegeRun(2);
    expect(Object.keys(ALLIED_CLASSES)).toHaveLength(7);
    expect(engine.launchGrandSiege()).toBe(true);
    expect(engine.allies.map(ally => ally.unitClass)).toEqual([
      'halberdier', 'halberdier', 'halberdier', 'halberdier', 'archer', 'archer', 'archer',
      'cavalry', 'cavalry', 'chariot', 'siege_ram', 'siege_tower'
    ]);
    expect(engine.launchGrandSiege()).toBe(false);
    expect(engine.consumeSiegeVfxEvents().map(event => event.kind)).toEqual(['horn', 'arrow']);
    const camp = engine.camps[0];
    const events = [];
    for (let i = 0; i < 520 && !camp.destroyed; i++) {
      if (engine.awaitingDraft) engine.pickAllusion(ALLUSIONS_100[i % ALLUSIONS_100.length].id);
      engine.step(0.05);
      events.push(...engine.consumeSiegeVfxEvents());
    }
    expect(camp.gateBreached).toBe(true);
    expect(events.some(event => event.kind === 'arrow' && event.from.y === 3.6)).toBe(true);
    expect(events.some(event => event.kind === 'breach')).toBe(true);
    expect(events.some(event => event.kind === 'collapse')).toBe(true);
  });

  it('autonomously dispatches an assault and casts a supporting tactic during a grand battle', () => {
    const engine = siegeRun(12);
    engine.autoBattle = true;
    engine.autoUpgrade = false;
    engine.triggerNextWaveNow();
    engine.step(0.05);
    const kinds = engine.consumeSiegeVfxEvents().map(event => event.kind);
    expect(kinds).toContain('trebuchet');
    expect(kinds).toContain('horn');
    expect(kinds).toContain('morale');
    expect(engine.grandSiegeCd).toBeGreaterThan(0);
    expect(engine.tacticCooldowns.siege_surround_song).toBeGreaterThan(0);
  });

  const expected: Record<string, string> = {
    siege_fire_oxen: 'oxen', siege_ladders: 'horn', siege_fire_rain: 'trebuchet',
    siege_flood: 'flood', siege_tunnel: 'tunnel', siege_surround_song: 'morale',
    def_rolling_logs: 'logs', def_boiling_oil: 'oil', def_arrow_rain: 'arrow',
    def_pit_traps: 'traps', def_smoke_screen: 'smoke', def_mohist_wall: 'barrier'
  };

  it.each(SIEGE_TACTICS)('casts $name, charges gold, emits its effect and runs the simulation', card => {
    const engine = siegeRun();
    engine.keepHp -= 280;
    const initialHp = engine.keepHp;
    const initialCampHp = engine.camps.reduce((hp, camp) => hp + camp.hp, 0);
    expect(engine.castTactic(card.id)).toBe(true);
    expect(engine.gold).toBe(500 - card.cost);
    expect(engine.castTactic(card.id)).toBe(false);
    expect(engine.tacticCooldowns[card.id]).toBe(card.cooldown);
    const events = engine.consumeSiegeVfxEvents().filter(event => event.kind === expected[card.id]);
    expect(events.length).toBeGreaterThan(0);
    if (card.id === 'siege_fire_oxen') expect(engine.fireOxen).toHaveLength(8);
    if (card.id === 'siege_ladders') expect(engine.allies).toHaveLength(7);
    if (card.id === 'siege_tunnel') expect(engine.allies).toHaveLength(4);
    if (card.id === 'siege_fire_rain') expect(events).toHaveLength(16);
    if (card.id === 'def_arrow_rain') expect(events).toHaveLength(36);
    if (card.id === 'def_mohist_wall') expect(engine.keepHp).toBe(initialHp + 220);
    for (let i = 0; i < 70; i++) engine.step(0.05);
    if (['siege_fire_oxen', 'siege_fire_rain', 'siege_flood', 'siege_tunnel'].includes(card.id)) {
      expect(engine.camps.reduce((hp, camp) => hp + camp.hp, 0)).toBeLessThan(initialCampHp);
    }
    expect(engine.tacticCooldowns[card.id]).toBeLessThan(card.cooldown);
  });
});
