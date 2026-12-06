import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { ALLUSIONS_100, BOND_INFO, getRecommendedAllusionIndex } from '../src/game/allusions100.ts';
import { CAMPAIGNS_10, CAMPAIGNS_50, TOTAL_CAMPAIGN_STAGES, getCampaignStage } from '../src/game/campaigns10.ts';
import { computeMeritScore, getPlayerRank, WARRING_RANKS_20 } from '../src/game/ranks20.ts';
import { getWorldPadLabel } from '../src/game/scene3d.ts';
import { exportSaveCode, getVictoryPosterShareText, importSaveCode, renderVictoryPosterDataUrl } from '../src/game/shareCard.ts';
import { getBattleHotkeyButton, isBattleTypingTarget } from '../src/game/battleHotkeys.ts';
import { getRecommendedPower } from '../src/game/campaigns50.ts';
import { getAutoDraftSeconds, LEGACY_STAGES } from '../src/game/campaignTemplates.ts';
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
import { ALLIED_CLASSES, ARMY_BURST_ALLOWANCE, ENEMY_ARCHETYPES, ENDLESS_MUTATORS, GRAND_SIEGE_COST, PAD_CONFIGS, PAD_KIND_LIST, War3DEngine,
  type EnemyArchetype, type GeneralId, type BattleMode } from '../src/game/war3dEngine.ts';
import {
  computeBridgeAwareWaypoints, getBridgeSurfaceHeight, isPointInWater, resolveWaterStep, type WaterPoint
} from '../src/game/waterNav.ts';
import { GENERAL_DEFAULT_WEAPONS, HERO_WEAPONS } from '../src/game/weapons.ts';

describe('first victory and battle controls', () => {
  it.each([1, 2])('wins Stage 1 on a fresh save at %sx', speed => {
    let draftPick = 0;
    const engine = new War3DEngine(structuredClone(DEFAULT_META), {
      onAllusionDraft: choices => { draftPick = choices[getRecommendedAllusionIndex(choices, engine.bondCounts)].id; }
    });
    engine.startNewRun('baiqi');
    engine.setSeed(173);
    engine.speedMult = speed;
    let elapsed = 0;
    while (!engine.ended && elapsed < 90) {
      if (engine.awaitingDraft) {
        elapsed += getAutoDraftSeconds(engine.stage, speed);
        engine.pickAllusion(draftPick);
      }
      engine.stepFrame(0.05);
      elapsed += 0.05;
    }
    expect(engine.phase).toBe('victory');
    elapsed += engine.siegeCaptureHoldTimer;
    expect(elapsed).toBeGreaterThanOrEqual(speed === 1 ? 50 : 25);
    expect(elapsed).toBeLessThanOrEqual(speed === 1 ? 75 : 42);
  });

  it('maps tactical keys to existing controls and ignores typing and repeats', () => {
    expect(['Space', 'KeyM', 'KeyR', 'KeyF'].map(code => getBattleHotkeyButton(code, false))).toEqual([
      'btn-pause', 'btn-auto-battle', 'btn-grand-siege', 'btn-counter-attack'
    ]);
    expect(getBattleHotkeyButton('Space', true)).toBeUndefined();
    expect(getBattleHotkeyButton('KeyQ', false)).toBeUndefined();
    expect(isBattleTypingTarget('input')).toBe(true);
    expect(isBattleTypingTarget('TEXTAREA')).toBe(true);
    expect(isBattleTypingTarget('DIV', true)).toBe(true);
    expect(isBattleTypingTarget('BUTTON')).toBe(false);
  });
});

describe('20-tester roadmap phase one', () => {
  function setup(general: GeneralId = 'baiqi', mode: BattleMode = 'campaign') {
    const sfx = vi.fn();
    const toast = vi.fn();
    const engine = new War3DEngine(structuredClone(DEFAULT_META), { onSfx: sfx, onToast: toast });
    engine.startNewRun(general, undefined, 6, mode);
    engine.setSeed(173);
    engine.setAutoBattle(false);
    engine.gold = 1000;
    return { engine, sfx, toast };
  }

  function spawn(engine: War3DEngine, archetype: EnemyArchetype, count = 1) {
    engine.spawnQueue = Array.from({ length: count }, () => ({ delay: 0, campId: engine.camps[0].id, archetype }));
    engine.wave = Math.max(1, engine.wave);
    engine.waveActive = true;
    engine.hero.attackCd = 10;
    engine.step(0.05);
    engine.step(0.05);
    return engine.enemies.slice(-count);
  }

  it('awards Bai Qi one stack per kill, caps it at +60%, heals on weapon hits, and consumes the Keep shield', () => {
    const { engine } = setup();
    const attack = engine.getMods().heroAtk;
    const [enemy] = spawn(engine, 'heavy');
    engine.hero.hp = engine.hero.maxHp - 30;
    const hp = engine.hero.hp;
    engine['strikeWithWeapon'](enemy, 60);
    const lifeSteal = Math.min(enemy.hp, 60 * 2.2) * 0.04;
    expect(engine.hero.hp - hp).toBeCloseTo(lifeSteal);
    expect(engine.keepShieldEnergy).toBeCloseTo(lifeSteal);
    const keepHp = engine.keepHp;
    engine['damageKeep'](6);
    expect(engine.keepShieldEnergy).toBe(0);
    expect(engine.keepHp).toBeCloseTo(keepHp - (6 - lifeSteal));
    engine['queueEnemyDamage'](enemy, 99999);
    engine.step(0.05);
    expect(engine.baiqiBloodlustStacks).toBe(1);
    expect(engine.getMods().heroAtk / attack).toBeCloseTo(1.025);
    engine.awaitingDraft = false;
    for (const victim of spawn(engine, 'infantry', 26)) engine['queueEnemyDamage'](victim, 99999);
    engine.step(0.05);
    expect(engine.baiqiBloodlustStacks).toBe(24);
    expect(engine.getMods().heroAtk / attack).toBeCloseTo(1.6);
    engine.startNewRun('sunbin');
    expect(engine.baiqiBloodlustStacks).toBe(0);
    expect(engine.keepShieldEnergy).toBe(0);
  });

  it('counts successful Sun Bin cards across both decks and strikes enemies and camps for no bonus cost', () => {
    const { engine, toast } = setup('sunbin');
    const [enemy] = spawn(engine, 'heavy');
    const camp = engine.camps[0];
    engine.hero.x = camp.x;
    engine.hero.z = camp.z;
    const stratagem = STRATAGEMS_36.find(s => s.effectKind === 'shield') ?? STRATAGEMS_36[0];
    const defense = SIEGE_TACTICS.find(tactic => tactic.id === 'def_mohist_wall')!;
    const gold = engine.gold;
    expect(engine.castStratagem(stratagem.id)).toBe(true);
    expect(engine.castStratagem(stratagem.id)).toBe(false);
    expect(engine.sunbinCastCount).toBe(1);
    expect(engine.projectiles.filter(p => p.color === 0x9deaff)).toHaveLength(0);
    const campHp = camp.hp;
    expect(engine.castTactic(defense.id)).toBe(true);
    expect(engine.gold).toBe(gold - stratagem.cost - defense.cost);
    expect(engine.sunbinCastCount).toBe(2);
    expect(engine.projectiles.filter(p => p.kind === 'lightning' && p.color === 0x9deaff)).toHaveLength(3);
    expect(camp.hp).toBeLessThan(campHp);
    expect(engine['pendingCommands'].some(command => command.type === 'damage-enemy' && command.enemyId === enemy.entityId)).toBe(true);
    expect(toast).toHaveBeenCalledWith('奇谋天雷', '天雷连锁！');
  });

  it('boosts Li Mu cavalry and chariots globally, and foot speed inside 9.5 only', () => {
    const { engine } = setup('limu');
    expect(engine.recruitSquad('cavalry_chariot')).toBe(true);
    expect(engine.recruitSquad('vanguard')).toBe(true);
    for (const mounted of engine.allies.filter(a => a.unitClass === 'cavalry' || a.unitClass === 'chariot')) {
      mounted.x = engine.hero.x + 17;
      mounted.chargeDistance = 0;
      expect(engine.allySpeedMultiplier(mounted)).toBe(1.25);
      expect(engine['attackWithAlly'](mounted, 0, 0)).toBeCloseTo(mounted.atk * 1.35);
    }
    const foot = engine.allies.find(a => a.unitClass === 'halberdier')!;
    foot.z = engine.hero.z;
    foot.x = engine.hero.x + 9.5;
    expect(engine.allySpeedMultiplier(foot)).toBe(1.18);
    expect(engine.allyAttackMultiplier(foot)).toBe(1);
    foot.x += 0.01;
    expect(engine.allySpeedMultiplier(foot)).toBe(1);
  });

  it.each(PAD_KIND_LIST)('demolishes all levels of %s, refunds 75%, and frees its cell', kind => {
    const { engine, sfx } = setup();
    const pad = engine.pads.find(p => !p.kind && p.allowedKinds.includes(kind))!;
    for (let i = 0; i < 3; i++) expect(engine.buildOrUpgradePad(pad.id, kind)).toBe(true);
    const original = engine.gold;
    const refund = Math.floor(PAD_CONFIGS[kind].costs.reduce((sum, cost) => sum + cost, 0) * 0.75);
    expect(engine.demolishPad(pad.id)).toBe(refund);
    expect(engine.gold - original).toBe(refund);
    expect(pad).toMatchObject({ kind: null, level: 0, wardspireTowerId: null });
    expect(engine.towerManager.getAtCell({ x: pad.gx, y: pad.gy })).toBeUndefined();
    expect(engine.demolishPad(pad.id)).toBe(0);
    expect(engine.buildOrUpgradePad(pad.id, kind)).toBe(true);
    if (['crossbow', 'catapult', 'beacon'].includes(kind)) expect(pad.wardspireTowerId).toBeTruthy();
    expect(sfx).toHaveBeenCalledWith('sell');
  });

  it('applies 12 seconds of feast speed and attack cadence and rejects unaffordable purchases', () => {
    const { engine } = setup();
    expect(engine.recruitSquad('vanguard')).toBe(true);
    const unit = engine.allies[0];
    engine.gold = 34;
    expect(engine.feastArmy()).toBe(false);
    engine.gold = 35;
    expect(engine.feastArmy()).toBe(true);
    expect(engine.gold).toBe(0);
    expect(engine.armyFeastTimer).toBe(12);
    expect(engine.allySpeedMultiplier(unit)).toBe(1.2);
    unit.attackCd = 1;
    engine['updateAllies'](0.4);
    expect(unit.attackCd).toBeCloseTo(0.5);
    engine.prepTimer = 40;
    for (let i = 0; i < 240; i++) engine.step(0.05);
    expect(engine.armyFeastTimer).toBeCloseTo(0);
    expect(engine.allySpeedMultiplier(unit)).toBe(1);
  });

  it('raises forge prices indefinitely and buffs existing attack and only newly recruited HP', () => {
    const { engine, sfx } = setup();
    expect(engine.recruitSquad('vanguard')).toBe(true);
    const existing = engine.allies[0];
    const hp = existing.maxHp;
    const mods = engine.getMods();
    engine.gold = 100;
    expect(engine.forgeWeapons()).toBe(true);
    expect(engine.forgeCost).toBe(60);
    expect(engine.forgeWeapons()).toBe(true);
    expect(engine.forgeWeapons()).toBe(false);
    expect(engine.forgeCost).toBe(80);
    expect(engine.forgeLevel).toBe(2);
    expect(engine.getMods().heroAtk / mods.heroAtk).toBeCloseTo(1.24);
    expect(engine.getMods().towerDmg / mods.towerDmg).toBeCloseTo(1.24);
    expect(engine['attackWithAlly'](existing, 0, 0)).toBeCloseTo(existing.atk * 1.24);
    expect(existing.maxHp).toBe(hp);
    engine.gold = 5000;
    expect(engine.recruitSquad('vanguard')).toBe(true);
    const trained = engine.allies.slice(5).find(a => a.unitClass === existing.unitClass)!;
    expect(Math.abs(trained.maxHp - hp * 1.2)).toBeLessThan(1.2);
    for (let i = 0; i < 10; i++) expect(engine.forgeWeapons()).toBe(true);
    expect(engine.forgeCost).toBe(280);
    expect(sfx).toHaveBeenCalledWith('forge');
  });

  it('dispatches one road caravan from each occupied city every eight seconds and deposits once at the Keep', () => {
    const { engine, sfx } = setup();
    engine.wave = 2;
    const occupied = engine.camps.slice(0, 2);
    for (const camp of occupied) engine['damageCamp'](camp, camp.hp);
    engine.consumeTaxTicks();
    for (let i = 0; i < 159; i++) engine['updateTaxCaravans'](0.05);
    expect(engine.taxCaravans).toHaveLength(0);
    engine['updateTaxCaravans'](0.05);
    expect(engine.taxCaravans.map(caravan => caravan.fromCampId)).toEqual(occupied.map(camp => camp.id));
    const caravan = engine.taxCaravans[0];
    const start = { x: caravan.x, z: caravan.z };
    const gold = engine.gold;
    for (let i = 0; i < 40; i++) engine['updateTaxCaravans'](0.05);
    expect(Math.hypot(caravan.x - start.x, caravan.z - start.z)).toBeGreaterThan(3);
    expect(engine.gold).toBe(gold);
    for (let i = 0; i < 80; i++) engine['updateTaxCaravans'](0.05);
    expect(engine.taxCaravans).toHaveLength(0);
    expect(Math.hypot(caravan.x, caravan.z)).toBeLessThan(3);
    expect(engine.gold).toBe(gold + occupied.length * caravan.goldValue);
    expect(engine.consumeTaxTicks()).toEqual(occupied.map(() => ({ x: 0, z: 0, amount: caravan.goldValue, kind: 'caravan' })));
    expect(sfx.mock.calls.filter(([id]) => id === 'caravan')).toHaveLength(2);
    for (let i = 0; i < 40; i++) engine['updateTaxCaravans'](0.05);
    expect(engine.taxCaravans).toHaveLength(2);
  });

  it.each(['baiqi', 'sunbin', 'limu'] as const)('queues %s start, ultimate and capture shouts plus a boss-attached reply', general => {
    const { engine } = setup(general);
    const [start] = engine.consumeShoutEvents();
    expect(start.text).toMatch(/^「.+！」$/);
    engine.heroRage = 100;
    expect(engine.castHeroUltimate()).toBe(true);
    const camp = engine.camps[0];
    engine.wave = 2;
    engine['damageCamp'](camp, camp.hp);
    const [ultimate, capture] = engine.consumeShoutEvents();
    expect(new Set([start.text, ultimate.text, capture.text]).size).toBe(3);
    const [boss] = spawn(engine, 'boss');
    expect(engine.consumeShoutEvents()).toEqual([{ bossId: boss.id, text: `「${engine.stage.bossName}：来者何人，敢挡大军！」` }]);
  });

  it('triggers ram hitstop and fortress slow motion on the frame clock', () => {
    const { engine, sfx } = setup();
    const [enemy] = spawn(engine, 'heavy');
    engine.spawnQueue.push({ delay: 20, campId: engine.camps[0].id, archetype: 'infantry' });
    vi.spyOn(engine, 'rand').mockReturnValue(0);
    engine.hero.x = enemy.x;
    engine.hero.z = enemy.z;
    engine.hero.attackCd = 0;
    engine.step(0.05);
    expect(engine.hitstopTimer).toBe(0.04);
    engine.stepFrame(0.04);
    expect(engine.hitstopTimer).toBe(0);
    const camp = engine.camps[0];
    expect(engine.launchGrandSiege()).toBe(true);
    expect(engine.grandSiegeMusicTimer).toBeGreaterThan(0);
    const ram = engine.allies.find(a => a.unitClass === 'siege_ram')!;
    ram.siegeCamp = camp.id;
    const road = engine['siegeRoad'](camp);
    ram.siegeWaypoint = road.length - 1;
    ram.siegeMarchDelay = 0;
    ram.attackCd = 0;
    ram.x = road.at(-1)!.x;
    ram.z = road.at(-1)!.z;
    camp.hp = camp.maxHp * 0.49;
    engine['moveSiegeAlly'](ram, 0.05);
    expect(sfx).toHaveBeenCalledWith('ram_hit');
    expect(engine.hitstopTimer).toBe(0.04);
    expect(camp.gateBreached).toBe(true);
    expect(engine.slowMoTimer).toBe(0.35);
    const elapsed = engine.time;
    for (let i = 0; i < 7; i++) engine.stepFrame(0.05);
    expect(engine.time - elapsed).toBeCloseTo(0.15);
    expect(engine.slowMoTimer).toBeCloseTo(0);
    expect(engine.vfx.some(effect => effect.kind === 'ring')).toBe(true);
  });

  it.each(Object.keys(ENDLESS_MUTATORS) as (keyof typeof ENDLESS_MUTATORS)[])('activates and applies the %s wave-5 mutator, then rerolls at wave 10', mutator => {
    const { engine, toast } = setup('baiqi', 'endless');
    const plain = setup().engine;
    const keys = Object.keys(ENDLESS_MUTATORS);
    vi.spyOn(engine, 'rand').mockReturnValue((keys.indexOf(mutator) + 0.5) / keys.length);
    for (let i = 1; i <= 4; i++) engine['startNextWave']();
    expect(engine.endlessMutator).toBeNull();
    engine['startNextWave']();
    plain.wave = 4;
    plain['startNextWave']();
    expect(plain.endlessMutator).toBeNull();
    expect(engine.snapshot().endlessMutator).toBe(mutator);
    expect(toast).toHaveBeenCalledWith('无尽变异', ENDLESS_MUTATORS[mutator]);
    if (mutator === 'siege_frenzy') {
      expect(engine.spawnQueue).toHaveLength(Math.round(plain.spawnQueue.length * 1.25));
      expect(engine.spawnQueue.filter(e => e.archetype === 'ram').length).toBeGreaterThan(plain.spawnQueue.filter(e => e.archetype === 'ram').length);
    }
    const [archer] = spawn(engine, 'archer');
    const [baseArcher] = spawn(plain, 'archer');
    if (mutator === 'iron_wall') expect(engine['adjustedEnemyDamage'](archer, 100)).toBe(80);
    if (mutator === 'swift_steeds') expect(archer.movementSpeed).toBe(Math.round(baseArcher.movementSpeed * 1.22));
    if (mutator === 'golden_rain') {
      expect(Math.abs(archer.maxHp - baseArcher.maxHp * 1.18)).toBeLessThan(1.2);
      engine.dropCoins(0, 0, 1, 10);
      expect(engine.coins.at(-1)!.value).toBe(14);
    }
    if (mutator === 'flame_arrows') {
      const damage = (battle: War3DEngine, bow: typeof archer) => {
        bow.x = bow.z = bow.attackCd = 0;
        const hp = battle.keepHp;
        battle['updateEnemyTactics'](0.05);
        return hp - battle.keepHp;
      };
      expect(damage(engine, archer)).toBeCloseTo(damage(plain, baseArcher) * 1.3);
    }
    while (engine.wave < 10) engine['startNextWave']();
    expect(engine.endlessMutator).not.toBe(mutator);
  });
});

describe('20-tester roadmap phase two', () => {
  it('defines all twenty ordered military ranks with unique titles and increasing thresholds', () => {
    expect(WARRING_RANKS_20.map(rank => rank.name)).toEqual(
      '公士 上造 簪袅 不更 大夫 官大夫 公大夫 公乘 五大夫 左庶长 右庶长 左更 中更 右更 少上造 大良造 驷车庶长 大庶长 关内侯 彻侯·武安君'.split(' ')
    );
    WARRING_RANKS_20.forEach((rank, index) => {
      expect(rank.tier).toBe(index + 1);
      if (index > 0) expect(rank.meritRequired).toBeGreaterThan(WARRING_RANKS_20[index - 1].meritRequired);
    });
  });

  it('counts all five merit sources, advances at thresholds, and caps at tier 20', () => {
    const meta = structuredClone(DEFAULT_META);
    expect(getPlayerRank(meta)).toMatchObject({ current: { tier: 1 }, next: { tier: 2 }, merit: 6, progressPct: 15 });
    meta.levelStars[1] = 1;
    meta.totalCampsDestroyed = 1;
    expect(computeMeritScore(meta)).toBe(27);
    expect(getPlayerRank(meta).current.tier).toBe(1);
    meta.bestEndlessWave = 2;
    expect(getPlayerRank(meta).current.tier).toBe(2);
    meta.wins = 1;
    meta.discoveredAllusions.push(2);
    expect(computeMeritScore(meta)).toBe(53);
    meta.levelStars[1] = 3;
    meta.discoveredAllusions.push(3);
    meta.totalCampsDestroyed += 2;
    expect(getPlayerRank(meta).current.tier).toBe(3);
    meta.bestEndlessWave = 500;
    expect(getPlayerRank(meta)).toMatchObject({ current: { tier: 20 }, next: null, progressPct: 100 });
  });

  it('awards capture merit once and applies the rank bonus to battle modifiers and account power', () => {
    const meta = structuredClone(DEFAULT_META);
    meta.totalCampsDestroyed = 5;
    const engine = new War3DEngine(meta);
    engine.startNewRun('baiqi', meta, 1);
    const base = engine.getMods();
    const basePower = computeAccountPower(meta);
    const camp = engine.camps[0];
    engine.wave = 2;
    engine['damageCamp'](camp, camp.hp);
    engine['damageCamp'](camp, camp.hp);
    expect(meta.totalCampsDestroyed).toBe(6);
    const { current } = getPlayerRank(meta);
    expect(current.tier).toBe(2);
    expect(engine.getMods().heroAtk).toBeCloseTo(base.heroAtk + current.atkBonus);
    expect(engine.getMods().towerDmg).toBeCloseTo(base.towerDmg + current.atkBonus);
    expect(engine.getMods().goldGain).toBeCloseTo(base.goldGain + current.goldBonus);
    expect(computeAccountPower(meta)).toBe(basePower + current.powerBonus);
  });

  it('round-trips UTF-8 saves and merges fields missing from older saves', () => {
    const meta = structuredClone(DEFAULT_META);
    Object.assign(meta, {
      claimedAchievements: ['攻城🐅'],
      totalCampsDestroyed: 26,
      bestEndlessWave: 14,
      unlockedLevel: 12,
      levelStars: { 1: 3, 11: 2 },
      relicLevels: { relic_hufu: 3 },
      weaponCustomized: true
    });
    meta.dailyProgress.claimedQuestIds = ['每日悬赏'];
    meta.techLevels.crossbowMastery = 3;
    const code = exportSaveCode(meta);
    expect(code).toMatch(/^ZG3D1:[a-f0-9]{8}:/);
    expect(importSaveCode(` \n${code}\n`)).toEqual(meta);
    const legacy = { jade: 318, techLevels: { heroMight: 2 } } as typeof meta;
    expect(importSaveCode(exportSaveCode(legacy))).toEqual({
      ...DEFAULT_META,
      jade: 318,
      techLevels: { ...DEFAULT_META.techLevels, heroMight: 2 }
    });
  });

  it('rejects malformed, corrupted and structurally invalid save codes', () => {
    const code = exportSaveCode(DEFAULT_META);
    const corruption = code.replace(/^ZG3D1:./, prefix => prefix.endsWith('0') ? 'ZG3D1:1' : 'ZG3D1:0');
    expect(importSaveCode(corruption)).toBeNull();
    for (const input of ['bad-data', 'ZG3D1:00000000:!!!', code.replace('ZG3D1:', 'ZG3D2:')]) {
      expect(importSaveCode(input)).toBeNull();
    }
    for (const invalid of [
      null, [], {}, { jade: '150' }, { unlockedLevel: 51 }, { dailyProgress: null },
      { levelStars: { 1: 4 } }, { relicLevels: JSON.parse('{"__proto__":1}') },
      { equippedStratagems: ['constructor', 'prototype', '__proto__'] }
    ]) {
      expect(importSaveCode(exportSaveCode(invalid as typeof DEFAULT_META))).toBeNull();
    }
  });

  it('renders the 720×1080 victory poster with the run details and falls back without a canvas', () => {
    const data = {
      stageName: '长平决战', chapterName: '灭国', faction: '秦', stars: 3, generalName: '白起',
      rankName: '少上造', kills: 120, citiesCaptured: 4, towersBuilt: 9, accountPower: 2020, weaponName: '越王剑'
    };
    expect(renderVictoryPosterDataUrl(data)).toBe('');
    const gradient = { addColorStop: vi.fn() };
    const ctx = {
      createLinearGradient: () => gradient, fillRect: vi.fn(), strokeRect: vi.fn(), save: vi.fn(),
      translate: vi.fn(), scale: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(),
      stroke: vi.fn(), restore: vi.fn(), rotate: vi.fn(), fillText: vi.fn()
    };
    const canvas = {
      width: 0, height: 0, getContext: vi.fn((): typeof ctx | null => ctx),
      toDataURL: vi.fn(() => 'data:image/png;base64,PNG')
    };
    vi.stubGlobal('document', { createElement: () => canvas });
    try {
      expect(renderVictoryPosterDataUrl(data)).toBe('data:image/png;base64,PNG');
      expect(canvas).toMatchObject({ width: 720, height: 1080 });
      expect(canvas.toDataURL).toHaveBeenCalledWith('image/png');
      const labels = ctx.fillText.mock.calls.map(([label]) => label);
      expect(labels).toEqual(expect.arrayContaining([
        '《战国烽火录 3D》· 大捷战报', '秦', '灭国 · 长平决战', '★★★', '白起 · 少上造',
        '斩敌数', '120', '攻占城池', '4', '筑城数', '9', '综合战力', '2020', '神兵 · 越王剑',
        'ai-game-zhanguo-3d.pages.dev · 手机/PC秒开'
      ]));
      ctx.fillText.mockClear();
      const ranked = { ...data, rankTier: 5, rankName: '大夫' };
      expect(renderVictoryPosterDataUrl(ranked)).toBe('data:image/png;base64,PNG');
      expect(ctx.fillText.mock.calls.map(([label]) => label)).toEqual(expect.arrayContaining(['爵', '大夫', '白起']));
      expect(getVictoryPosterShareText(ranked)).toContain('白起 · 大夫 · 3星');
      canvas.getContext.mockReturnValueOnce(null);
      expect(renderVictoryPosterDataUrl(data)).toBe('');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('dims unaffordable distant pads, brightens at the exact boundaries and shortens maxed labels', () => {
    const engine = new War3DEngine(structuredClone(DEFAULT_META));
    engine.startNewRun('baiqi');
    const pad = engine.pads[0];
    pad.kind = null;
    pad.level = 0;
    pad.allowedKinds = ['catapult', 'crossbow'];
    const minCost = Math.min(...pad.allowedKinds.map(kind => engine.getPadCost(pad, kind)!));
    engine.gold = minCost - 1;
    engine.hero.x = pad.x + 6;
    engine.hero.z = pad.z;
    expect(getWorldPadLabel(pad, engine)).toMatchObject({ className: 'world-pad-tag dim-idle' });
    engine.hero.x = pad.x + 5.5;
    expect(getWorldPadLabel(pad, engine).className).toBe('world-pad-tag');
    engine.hero.x = pad.x + 6;
    engine.gold = minCost;
    expect(getWorldPadLabel(pad, engine).className).toBe('world-pad-tag afford');
    pad.kind = 'crossbow';
    pad.level = 3;
    expect(getWorldPadLabel(pad, engine)).toEqual({
      text: `★★★ ${PAD_CONFIGS.crossbow.shortName}`, className: 'world-pad-tag built'
    });
  });

  it('ships the rank and transfer modals, mobile armory, unpinned landscape HUD and newbie expansion controls', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    for (const id of [
      'btn-open-ranks', 'modal-ranks', 'btn-open-save', 'modal-save-transfer', 'btn-share-poster',
      'poster-preview-img', 'btn-armory-pop', 'armory-popover', 'btn-battle-allusions',
      'btn-battle-swap-strat', 'btn-battle-weapon', 'btn-toggle-grid',
      'btn-expand-lobby-modes'
    ]) {
      expect(html.match(new RegExp(`id="${id}"`, 'g'))).toHaveLength(1);
      expect(main).toContain(`'${id}'`);
    }
    expect(css).not.toMatch(/(?:\.hud-right|#btn-camera-mode)\s*\{[^}]*position:\s*sticky/);
    expect(css).toContain('.lobby-newbie-compact .daily-modes-row');
    expect(css).toContain('.lobby-newbie-compact .retention-row');
    expect(css).toContain('.lobby-newbie-compact #campaign-chapters button:not(:first-child)');
    expect(main).toMatch(/meta\.unlockedLevel <= 1 && totalStars === 0 && !lobbyFullExpanded/);
    expect(main.match(/lobbyFullExpanded = true;/g)).toHaveLength(3);
  });
});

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
    engine.wave = 2;
    const [last, ...otherCamps] = engine.camps;
    for (const camp of otherCamps) {
      camp.destroyed = camp.captured = true;
    }
    expect(engine.leadArmyToSiege(true)).toBe(true);
    last.hp = 1;
    expect(engine.castTactic('siege_tunnel')).toBe(true);
    expect(engine.victory).toBe(true);
    advance(engine, 1.15);
    expect(engine.siegeFocusCampId).toBe(last.id);
    advance(engine, 0.05);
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
    const expectedCaravanRate = (14 + engine.stage.id * 0.5) / 8;
    expect(engine.goldPerSec).toBeCloseTo(
      initialTax + (3.2 + engine.stage.id * 0.08) * engine.getMods().goldGain + expectedCaravanRate
    );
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
    engine.wave = 2;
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
    engine.wave = getCampaignStage(1).pacing!.autoAssaultWave;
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
    expect(ACHIEVEMENTS).toHaveLength(33);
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
    expect(DAILY_QUESTS).toHaveLength(7);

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
    expect(dc.stageId).toBeLessThanOrEqual(50);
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

describe('Bridge-only movement and manual guidance', () => {
  function start(stage: number) {
    const engine = new War3DEngine(structuredClone(DEFAULT_META));
    engine.startNewRun('baiqi', undefined, stage);
    engine.setAutoBattle(false);
    engine.prepTimer = 120;
    return engine;
  }

  function expectDrySegment(engine: War3DEngine, a: WaterPoint, b: WaterPoint) {
    for (let i = 0; i <= 10; i++) {
      expect(isPointInWater(engine.waterNav, a.x + (b.x - a.x) * i / 10, a.z + (b.z - a.z) * i / 10)).toBe(false);
    }
  }

  it.each([1, 3, 50])('blocks direct mounted input and slides along the bank on Stage %i', stage => {
    const engine = start(stage);
    const x = 6;
    const z = stage === 3 ? -12 : 10;
    const direction = stage === 3 ? -1 : 1;
    Object.assign(engine.hero, { x, z });
    engine.inputMoveZ = direction;
    for (let i = 0; i < 14; i++) {
      const previous = { ...engine.hero };
      engine.step(0.05);
      expectDrySegment(engine, previous, engine.hero);
    }
    const bankZ = engine.hero.z;
    expect(Math.abs(bankZ - z)).toBeGreaterThan(1);
    expect(isPointInWater(engine.waterNav, engine.hero.x, bankZ + direction * 0.14)).toBe(true);
    engine.inputMoveX = 0.45;
    engine.inputMoveZ = direction * 0.8;
    for (let i = 0; i < 8; i++) {
      const previous = { ...engine.hero };
      engine.step(0.05);
      expectDrySegment(engine, previous, engine.hero);
    }
    expect(engine.hero.x).toBeGreaterThan(x + 1);
  });

  it('sweeps the whole movement segment even when both ends are dry', () => {
    const { waterNav } = start(50);
    expect(isPointInWater(waterNav, 8, 11)).toBe(false);
    expect(isPointInWater(waterNav, 8, 17)).toBe(false);
    expect(resolveWaterStep(waterNav, 8, 11, 8, 17).z).toBeLessThan(12.2);
  });

  it.each(['rally', 'assault'] as const)('marches the hero and troops over the palace bridges on a %s order', order => {
    const engine = start(50);
    Object.assign(engine.hero, { x: 0, z: 0 });
    engine.gold = 999;
    expect(engine.recruitSquad('vanguard')).toBe(true);
    const troops = [...engine.allies];
    const camp = engine.camps[0];
    if (order === 'rally') engine.issueManualGroundOrder(7, 18);
    else expect(engine.issueManualCampOrder(camp.id)).toBe(true);
    const path = engine.getManualGuidancePath();
    expect(path.length).toBeGreaterThan(2);
    const goal = path[path.length - 1];
    const crossed = new Set<object>();
    const marchers = [engine.hero, ...troops];
    for (let i = 0; i < 220; i++) {
      const previous = marchers.map(({ x, z }) => ({ x, z }));
      engine.step(0.05);
      marchers.forEach((unit, j) => {
        expectDrySegment(engine, previous[j], unit);
        if (getBridgeSurfaceHeight(engine.waterNav, unit.x, unit.z) > 0.2) crossed.add(unit);
      });
    }
    expect(crossed.size).toBe(marchers.length);
    expect(Math.hypot(engine.hero.x - goal.x, engine.hero.z - goal.z)).toBeLessThan(0.7);
    for (const troop of troops) {
      expect(Math.max(Math.abs(troop.x), Math.abs(troop.z))).toBeGreaterThan(15);
    }
  });

  it('snaps water taps and gives the guide a dry polyline through the moat', () => {
    const engine = start(50);
    Object.assign(engine.hero, { x: 0, z: 0 });
    expect(isPointInWater(engine.waterNav, 7, 14.75)).toBe(true);
    engine.issueManualGroundOrder(7, 14.75);
    const rally = engine.manualRallyPoint!;
    expect(rally).toEqual(engine.manualOrderPulse);
    expect(rally.x).toBeCloseTo(7);
    expect(rally.z).toBeCloseTo(15.025);
    expect(isPointInWater(engine.waterNav, rally.x, rally.z)).toBe(false);
    const path = engine.getManualGuidancePath();
    expect(path.length).toBeGreaterThan(2);
    expect(path[0]).toEqual({ x: 0, z: 0 });
    expect(path[path.length - 1]).toEqual(rally);
    path.slice(1).forEach((point, i) => expectDrySegment(engine, path[i], point));
    engine.setManualStance('defend');
    Object.assign(engine.hero, rally);
    const returnPath = engine.getManualGuidancePath();
    expect(returnPath.length).toBeGreaterThan(2);
    expect(returnPath[returnPath.length - 1]).toEqual({ x: 0, z: 0 });
    engine.setAutoBattle(true);
    expect(engine.getManualGuidancePath()).toEqual([]);
  });

  it('marches through two moat crossings without riding into the Keep', () => {
    const engine = start(50);
    Object.assign(engine.hero, { x: 0, z: 18 });
    engine.issueManualGroundOrder(0, -18);
    const path = engine.getManualGuidancePath();
    expect(path[path.length - 1]).toEqual({ x: 0, z: -18 });
    path.slice(1).forEach((point, i) => expectDrySegment(engine, path[i], point));
    let insideMoat = false;
    for (let i = 0; i < 160; i++) {
      const previous = { ...engine.hero };
      engine.step(0.05);
      expectDrySegment(engine, previous, engine.hero);
      expect(Math.hypot(engine.hero.x, engine.hero.z)).toBeGreaterThanOrEqual(3.6 - 1e-8);
      insideMoat ||= Math.max(Math.abs(engine.hero.x), Math.abs(engine.hero.z)) < 12.2;
    }
    expect(insideMoat).toBe(true);
    expect(Math.hypot(engine.hero.x, engine.hero.z + 18)).toBeLessThan(0.7);
  });

  it('keeps enemy columns and occupation caravans dry on each simulation step', () => {
    const engine = start(50);
    const camp = engine.camps[0];
    camp.captured = camp.destroyed = true;
    camp.caravanTimer = 7.99;
    engine.triggerNextWaveNow();
    let enemyUsedBridge = false;
    let caravanUsedBridge = false;
    let delivery = false;
    for (let i = 0; i < 140; i++) {
      const previous = new Map([...engine.enemies, ...engine.taxCaravans].map(unit => [unit.id, { x: unit.x, z: unit.z }]));
      engine.step(0.05);
      for (const unit of [...engine.enemies, ...engine.taxCaravans]) expectDrySegment(engine, previous.get(unit.id) ?? unit, unit);
      enemyUsedBridge ||= engine.enemies.some(unit => getBridgeSurfaceHeight(engine.waterNav, unit.x, unit.z) > 0.25);
      caravanUsedBridge ||= engine.taxCaravans.some(unit => getBridgeSurfaceHeight(engine.waterNav, unit.x, unit.z) > 0.25);
      delivery ||= engine.consumeTaxTicks().some(tick => tick.kind === 'caravan');
    }
    expect(enemyUsedBridge).toBe(true);
    expect(caravanUsedBridge).toBe(true);
    expect(delivery).toBe(true);
  });

  it('blocks the coast beside the pier and allows movement along its deck', () => {
    const engine = start(4);
    const nav = engine.waterNav;
    expect(isPointInWater(nav, -28, -19)).toBe(true);
    expect(isPointInWater(nav, -28, -17.4)).toBe(false);
    expectDrySegment(engine, { x: -22, z: -17.4 }, { x: -28, z: -17.4 });
    const blocked = resolveWaterStep(nav, -22, -19, -28, -19);
    expect(blocked.x).toBeGreaterThan(-24);
    expect(isPointInWater(nav, blocked.x, blocked.z)).toBe(false);
  });

  it('routes between exterior banks when a direct segment would cut a moat corner', () => {
    const engine = start(50);
    const from = { x: -16, z: -5 };
    const to = { x: -5, z: -16 };
    const route = computeBridgeAwareWaypoints(engine.waterNav, from.x, from.z, to.x, to.z);
    expect(route.length).toBeGreaterThan(1);
    expect(route[route.length - 1]).toEqual(to);
    route.forEach((point, i) => expectDrySegment(engine, route[i - 1] ?? from, point));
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

  it('increases recommended power at every stage from 900 to 22000', () => {
    expect(getRecommendedPower(1)).toBe(900);
    expect(getRecommendedPower(50)).toBe(22000);
    for (let stageId = 2; stageId <= TOTAL_CAMPAIGN_STAGES; stageId++) {
      expect(getRecommendedPower(stageId)).toBeGreaterThan(getRecommendedPower(stageId - 1));
    }
  });

  it('strengthens early siege and grand-battle camps while retaining defend camp HP', () => {
    for (const legacy of LEGACY_STAGES) {
      const stage = getCampaignStage(legacy.id);
      const hpMultiplier = stage.id === 1 ? 0.72 : stage.battleRole !== 'defend' ? 1.38 : 1;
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
