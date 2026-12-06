import { afterEach, describe, expect, it, vi } from 'vitest';
import { WAR_EDICTS, WAR_SYNERGIES, previewWarSynergy, type WarSynergyId } from '../src/game/edicts';
import { LEVEL_SCRIPTS } from '../src/game/levels';
import { formatVictoryPoster, getVictoryPosterShareText, renderVictoryPosterDataUrl } from '../src/game/posterCard';
import { DAILY_QUESTS, claimDailyQuest, claimDailyQuestChest, countMilitaryRewards, recordDailyQuestProgress } from '../src/game/retention';
import { DEFAULT_META, claimDailySupply, getTodayStr, loadMeta, nextCheckInDay } from '../src/game/storage';
import { War3DEngine, type War3DCallbacks } from '../src/game/war3dEngine';

afterEach(() => vi.unstubAllGlobals());

function battle(stage = 1, callbacks: War3DCallbacks = {}) {
  const engine = new War3DEngine(structuredClone(DEFAULT_META), callbacks);
  engine.setSeed(317);
  engine.startNewRun('sunbin', undefined, stage);
  engine.setAutoBattle(false);
  engine.hero.attackCd = 999;
  return engine;
}

function fuse(engine: War3DEngine, id: WarSynergyId) {
  const synergy = WAR_SYNERGIES.find(entry => entry.id === id)!;
  const [first, second] = synergy.pair;
  engine.pendingEdictChoices = WAR_EDICTS.filter(edict => edict.id === first);
  expect(engine.chooseEdict(first)).toBe(true);
  expect(engine.activeSynergies.has(id)).toBe(false);
  expect(previewWarSynergy(engine.activeEdicts, second)).toEqual(synergy);
  engine.pendingEdictChoices = WAR_EDICTS.filter(edict => edict.id === second);
  expect(engine.chooseEdict(second)).toBe(true);
  expect(engine.activeSynergies.has(id)).toBe(true);
  return synergy;
}

function spawn(engine: War3DEngine, archetype: Parameters<War3DEngine['spawnWaveEnemy']>[1] = 'infantry') {
  engine['spawnWaveEnemy'](engine.camps[0].id, archetype);
  return engine.enemies.at(-1)!;
}

describe('Legendary war edict pairs', () => {
  it.each(WAR_SYNERGIES)('unlocks $id exactly once and resets for a new battle', ({ id, pair }) => {
    const onSynergyUnlocked = vi.fn();
    const onSfx = vi.fn();
    const engine = battle(1, { onSynergyUnlocked, onSfx });
    const synergy = fuse(engine, id);
    expect(onSynergyUnlocked).toHaveBeenCalledExactlyOnceWith(synergy);
    expect(onSfx).toHaveBeenCalledWith('cheer');
    expect(engine.vfx).toContainEqual(expect.objectContaining({ kind: 'ring', radius: 13 }));
    expect(engine.meta.dailyProgress.synergies).toBe(1);
    expect(engine.chooseEdict(pair[1])).toBe(false);
    engine.startNewRun('sunbin', undefined, 2);
    expect(engine.activeSynergies.size).toBe(0);
  });

  it.each([
    ['fire_arrow_rain', 'crossbow', 'bolt'],
    ['meteor_apocalypse', 'catapult', 'boulder']
  ] as const)('%s transforms tower shots and applies AoE fire at impact', (id, kind, projectileKind) => {
    const engine = battle();
    fuse(engine, id);
    const camp = engine.stage.camps[0];
    const pad = engine.pads[0];
    const cell = camp.waypoints[0];
    engine['towerManager'].remove(pad.wardspireTowerId!);
    expect(engine['towerManager'].deploy({ id: 'test-fusion-tower', owner: 'player', kind, cell }).ok).toBe(true);
    Object.assign(pad, { kind, wardspireTowerId: 'test-fusion-tower' });
    const enemy = spawn(engine, 'heavy');
    engine['simulation'].step(engine['pendingCommands'].splice(0));
    for (let i = 0; i < 3; i++) engine['evaluateWardspireTowers']();
    const projectile = engine.projectiles.find(shot => shot.synergy === id && shot.siegeVisual === false)!;
    expect(projectile).toMatchObject({ kind: projectileKind, siegeVisual: false });
    const near = spawn(engine, 'heavy');
    Object.assign(near, { x: projectile.targetX + 1.5, z: projectile.targetZ });
    engine['enemyGridDirty'] = true;
    engine['pendingCommands'].length = 0;
    engine['updateProjectilesAndVfx'](0.6);
    expect(engine.vfx).toContainEqual(expect.objectContaining({ kind: 'ring', x: projectile.targetX }));
    if (kind === 'catapult') expect(near.heavyHitCount).toBeGreaterThan(0);
    engine['updateSiege'](0.05);
    expect(engine.consumeSiegeVfxEvents()).toContainEqual(expect.objectContaining({ kind: 'fire_field' }));
    for (const victim of [enemy, near]) {
      expect(engine['pendingCommands']).toContainEqual(expect.objectContaining({
        type: 'damage-enemy', enemyId: victim.entityId, amount: expect.any(Number)
      }));
    }
  });

  it('extends hero cleaves beyond ordinary reach and gives a non-Bai Qi hero lifesteal and 35% speed', () => {
    const engine = battle();
    const speed = engine.getMods().heroSpeed;
    fuse(engine, 'blood_asura');
    expect(engine.getMods().heroSpeed / speed).toBeCloseTo(1.35);
    const target = spawn(engine, 'heavy');
    const flank = spawn(engine, 'heavy');
    Object.assign(target, { x: engine.hero.x + 2, z: engine.hero.z });
    Object.assign(flank, { x: target.x + 8, z: target.z });
    engine.hero.attackCd = 0;
    engine.hero.hp = 100;
    engine['updateHero'](0.05);
    expect(engine.hero.hp).toBeGreaterThan(100);
    expect(engine['pendingCommands']).toContainEqual(expect.objectContaining({ type: 'damage-enemy', enemyId: flank.entityId }));
    expect(engine.vfx).toContainEqual(expect.objectContaining({ kind: 'ring', x: target.x, color: 0xff244b }));
  });

  it('restores 12 Keep HP on an ally final blow and clamps to maximum HP', () => {
    const engine = battle();
    fuse(engine, 'imperial_aegis');
    engine.keepHp = engine.keepMaxHp - 30;
    const first = spawn(engine, 'heavy');
    const second = spawn(engine, 'heavy');
    engine['queueEnemyDamage'](first, first.hp + 1, false, false, undefined, true);
    engine['queueEnemyDamage'](second, second.hp + 1);
    engine.step(0.05);
    expect(engine.stats.enemiesSlain).toBe(2);
    expect(engine.keepHp).toBe(engine.keepMaxHp - 18);
    engine.keepHp = engine.keepMaxHp - 5;
    const last = spawn(engine, 'heavy');
    engine['queueEnemyDamage'](last, last.hp + 1, false, false, undefined, true);
    engine.step(0.05);
    expect(engine.keepHp).toBe(engine.keepMaxHp);
  });
});

describe('Chapter 1 battlefield mechanics', () => {
  it.each([4, 5])('stage %i spawns sappers and roots a cavalry charge with an 18-second caltrop trap', stage => {
    const engine = battle(stage);
    engine.triggerNextWaveNow();
    expect(engine.spawnQueue.some(entry => entry.archetype === 'sapper')).toBe(true);
    expect(engine.stageTrap?.id).toBe('road_caltrops');
    expect(engine.triggerStageTrap()).toBe(true);
    expect(engine.stageTrapCooldown).toBe(18);
    expect(engine.triggerStageTrap()).toBe(false);
    const horse = spawn(engine, 'cavalry');
    Object.assign(horse, engine.stageTrapPosition);
    engine['updateSiege'](0.05);
    expect(horse.stunTimer).toBeCloseTo(2.6);
    expect(engine['pendingCommands']).toContainEqual(expect.objectContaining({ enemyId: horse.entityId, amount: 125 }));
    expect(engine.consumeSiegeVfxEvents()).toContainEqual(expect.objectContaining({ kind: 'caltrops' }));
    const sapper = spawn(engine, 'sapper');
    const tower = engine.pads.find(pad => pad.kind === 'crossbow')!;
    Object.assign(sapper, { x: tower.x + 0.5, z: tower.z });
    engine['updateEnemyTactics'](0.05);
    expect(engine.towerCooldownSpeed(tower)).toBe(0);
  });

  it.each([6, 7])('stage %i grants +35%% crit in beacon light and during a flare', stage => {
    const engine = battle(stage);
    const beacon = engine.pads[0];
    beacon.kind = 'beacon';
    expect(engine.stageMechanic).toBe('night_fog');
    expect(engine.nightCritBonus(beacon)).toBe(0.35);
    const dark = { x: beacon.x + 9, z: beacon.z };
    expect(engine.nightCritBonus(dark)).toBe(0);
    engine.triggerNextWaveNow();
    expect(engine.stageTrap?.id).toBe('flare_signal');
    expect(engine.triggerStageTrap()).toBe(true);
    expect(engine.stageTrapCooldown).toBe(20);
    expect(engine.nightCritBonus(dark)).toBe(0.35);
    engine['updateSiege'](8);
    expect(engine.nightCritBonus(dark)).toBe(0);
  });

  it.each([8, 9])('stage %i chills unheated towers every 16 seconds and lets a hearth clear it', stage => {
    const engine = battle(stage);
    const tower = engine.pads[0];
    const beacon = engine.pads[1];
    Object.assign(beacon, { kind: 'beacon', x: tower.x + 9, z: tower.z });
    engine.triggerNextWaveNow();
    expect(engine.stageMechanic).toBe('frost_chill');
    engine['updateSiege'](15.95);
    expect(engine.towerCooldownSpeed(tower)).toBe(1);
    engine['updateSiege'](0.05);
    expect(engine.towerCooldownSpeed(tower)).toBe(0.7);
    beacon.x = tower.x + 2;
    expect(engine.towerCooldownSpeed(tower)).toBe(1);
    expect(engine.stageTrap?.id).toBe('hearth_overdrive');
    expect(engine.triggerStageTrap()).toBe(true);
    expect(engine.stageTrapCooldown).toBe(18);
    beacon.x = tower.x + 9;
    expect(engine.towerCooldownSpeed(tower)).toBe(1);
    engine['updateSiege'](16);
    expect(engine.towerCooldownSpeed(tower)).toBe(0.7);
  });

  it('stage 10 rallies the full army for six seconds and the coalition boss changes phases', () => {
    const engine = battle(10);
    engine.triggerNextWaveNow();
    expect(engine.stageTrap?.id).toBe('war_drum_rally');
    expect(engine.triggerStageTrap()).toBe(true);
    expect(engine.stageTrapCooldown).toBe(20);
    expect(engine.armyAttackRate).toBe(1.6);
    expect(engine.towerCooldownSpeed(engine.pads[0])).toBe(1.6);
    engine['updateSiege'](6);
    expect(engine.armyAttackRate).toBe(1);
    const boss = spawn(engine, 'boss');
    engine.step(0.05);
    engine['queueEnemyDamage'](boss, Math.ceil(boss.maxHp * 0.4));
    engine.step(0.05);
    expect(boss.coalitionPhase).toBe(2);
    engine['queueEnemyDamage'](boss, Math.ceil(boss.maxHp * 0.35));
    engine.step(0.05);
    expect(boss.coalitionPhase).toBe(3);
  });
});

describe('Military rewards and victory share', () => {
  const date = (day: number) => new Date(2026, 11, day, 12);

  it('awards a cumulative seven-day novice gift without streak loss, then enters repeating cycle', () => {
    const meta = structuredClone(DEFAULT_META);
    const tickets = meta.tickets;
    const expectedJade = [125, 150, 175, 200, 225, 250, 400];
    for (let day = 1; day <= 7; day++) {
      expect(nextCheckInDay(meta, date(day))).toBe(day);
      expect(claimDailySupply(meta, date(day))).toBe(expectedJade[day - 1]);
      expect(claimDailySupply(meta, date(day))).toBe(0);
    }
    expect(meta.tickets).toBeGreaterThanOrEqual(tickets + 11);
    expect(claimDailySupply(meta, date(8))).toBe(125);
    expect(nextCheckInDay(meta, date(11))).toBe(1);
    expect(claimDailySupply(meta, date(7))).toBe(0);
  });

  it('migrates older saves, tracks seven quest counters with 100-activity cap, and claims each reward only once', () => {
    const meta = structuredClone(DEFAULT_META);
    const raw = JSON.parse(JSON.stringify(meta));
    delete raw.dailyProgress.synergies;
    delete raw.dailyProgress.traps;
    delete raw.dailyProgress.clears;
    raw.dailyProgressDate = getTodayStr();
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(raw), setItem: vi.fn() });
    const loaded = loadMeta();
    expect(loaded.dailyProgress).toMatchObject({ synergies: 0, traps: 0, clears: 0 });
    const counts = { clears: 1, traps: 2, synergies: 1, kills: 80, battles: 2, stratagems: 3, ultimates: 2 } as const;
    for (const counter of Object.keys(counts) as Array<keyof typeof counts>) {
      for (let i = 0; i < counts[counter]; i++) recordDailyQuestProgress(loaded, counter, date(1));
    }
    expect(countMilitaryRewards(loaded, date(1))).toBe(8);
    expect(claimDailyQuestChest(loaded, date(1))).toBe(false);
    const jade = loaded.jade;
    const tickets = loaded.tickets;
    for (const entry of DAILY_QUESTS) {
      expect(claimDailyQuest(loaded, entry.id, date(1))).toEqual(entry);
      expect(claimDailyQuest(loaded, entry.id, date(1))).toBeUndefined();
    }
    expect(claimDailyQuestChest(loaded, date(1))).toBe(true);
    expect(claimDailyQuestChest(loaded, date(1))).toBe(false);
    expect(loaded.jade - jade).toBe(700);
    expect(loaded.tickets - tickets).toBe(10);
    expect(countMilitaryRewards(loaded, date(2))).toBe(1);
    expect(loaded.dailyProgress.kills).toBe(0);
  });

  it('formats real battle stats, sanitizes numeric inputs, and handles unavailable canvas', () => {
    const data = {
      stageName: '函谷决战', chapterName: '灭国', faction: '秦', stars: 8, generalName: '白起',
      rankName: '大夫', kills: 80, citiesCaptured: 3, towersBuilt: 5, accountPower: Infinity,
      weaponName: '越王剑', wave: 3, totalWaves: 5, elapsed: 43.35, synergies: ['火雨连珏']
    };
    expect(formatVictoryPoster(data)).toMatchObject({ stars: 3, wave: '3 / 5', time: '43s', synergyNames: ['火雨连珏'] });
    expect(getVictoryPosterShareText(data)).toContain('推进波次 3 / 5 · 斩敌数 80');
    expect(getVictoryPosterShareText(data)).toContain('传奇羁绊 · 火雨连珏');
    expect(getVictoryPosterShareText(data)).not.toContain('Infinity');
    expect(renderVictoryPosterDataUrl(data)).toBe('');
    vi.stubGlobal('document', { createElement: () => { throw new Error('Canvas blocked'); } });
    expect(renderVictoryPosterDataUrl(data)).toBe('');
  });

  it('assigns chapter-authentic interactive traps and mechanics across all 50 campaign stages', () => {
    for (let id = 1; id <= 50; id++) {
      const script = LEVEL_SCRIPTS[id];
      expect(script, `stage ${id}`).toBeDefined();
      if (id === 2) {
        expect(script.supplyCut).toBeDefined();
      } else {
        expect(script.stageTrap, `stage ${id} should have an interactive stageTrap`).toBeDefined();
      }
      if (id % 10 === 0) {
        expect(script.mechanic, `chapter finale stage ${id}`).toBe('coalition');
        expect(script.stageTrap?.id).toBe('war_drum_rally');
      }
    }
    expect(LEVEL_SCRIPTS[21].mechanic).toBe('frost_chill');
    expect(LEVEL_SCRIPTS[23].stageTrap?.id).toBe('gudu_sluice');
    expect(LEVEL_SCRIPTS[32].mechanic).toBe('night_fog');
    expect(LEVEL_SCRIPTS[50].stageTrap?.id).toBe('war_drum_rally');
  });
});
