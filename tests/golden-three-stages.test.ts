import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { WAR_EDICTS, type WarEdictId } from '../src/game/edicts';
import { siegeRoadPoint } from '../src/game/siegeRoutes';
import { DEFAULT_META } from '../src/game/storage';
import { War3DEngine, type War3DCallbacks } from '../src/game/war3dEngine';

function battle(stage = 1, callbacks: War3DCallbacks = {}) {
  const engine = new War3DEngine(structuredClone(DEFAULT_META), callbacks);
  engine.setSeed(317);
  engine.startNewRun('baiqi', undefined, stage);
  engine.setAutoBattle(false);
  engine.hero.attackCd = 999;
  return engine;
}

function select(engine: War3DEngine, id: WarEdictId) {
  engine.pendingEdictChoices = WAR_EDICTS.filter(edict => edict.id === id);
  expect(engine.chooseEdict(id)).toBe(true);
}

describe('War Edicts', () => {
  it('offers three unique choices in waves 2 and 3, pauses ticks, and resets across runs', () => {
    const onEdictOffer = vi.fn();
    const engine = battle(1, { onEdictOffer });
    expect(new Set(WAR_EDICTS.map(edict => edict.id)).size).toBe(10);
    for (const edict of WAR_EDICTS) {
      expect(edict.name && edict.icon && edict.summary && edict.tag).toBeTruthy();
      expect(['rare', 'epic', 'legendary']).toContain(edict.rarity);
    }
    expect(engine.interactiveEdicts).toBe(false);
    engine.interactiveEdicts = true;
    engine.triggerNextWaveNow();
    expect(onEdictOffer).not.toHaveBeenCalled();
    engine['startNextWave']();
    const first = engine.pendingEdictChoices!;
    expect(new Set(first.map(edict => edict.id)).size).toBe(3);
    expect(onEdictOffer).toHaveBeenCalledWith(first);
    expect(engine.chooseEdict(WAR_EDICTS.find(edict => !first.includes(edict))!.id)).toBe(false);
    const tick = engine.snapshot().tick;
    engine.step(0.05);
    expect(engine.snapshot().tick).toBe(tick);
    expect(engine.chooseEdict(first[0].id)).toBe(true);
    expect(engine.chooseEdict(first[0].id)).toBe(false);
    engine.step(0.05);
    expect(engine.snapshot().tick).toBe(tick + 1);
    engine['startNextWave']();
    expect(engine.pendingEdictChoices).toHaveLength(3);
    expect(engine.pendingEdictChoices).not.toContain(first[0]);
    engine.startNewRun('baiqi', undefined, 1);
    expect(engine.pendingEdictChoices).toBeNull();
    expect(engine.activeEdicts.size).toBe(0);
  });

  it('fires the extra split bolts at distinct nearby enemies through the tower manager', () => {
    function damagedEnemies(split: boolean) {
      const engine = battle();
      if (split) select(engine, 'split_crossbow');
      const camp = engine.stage.camps[0];
      const cell = camp.waypoints[0];
      expect(engine['towerManager'].deploy({ id: 'test-crossbow', owner: 'player', kind: 'crossbow', cell }).ok).toBe(true);
      for (let i = 0; i < 3; i++) engine['spawnWaveEnemy'](engine.camps[0].id, 'infantry');
      engine['simulation'].step(engine['pendingCommands'].splice(0));
      for (let i = 0; i < 3; i++) engine['evaluateWardspireTowers']();
      return new Set(engine['pendingCommands'].flatMap(command => command.type === 'damage-enemy' ? [command.enemyId] : []));
    }
    expect(damagedEnemies(false).size).toBe(1);
    expect(damagedEnemies(true).size).toBe(3);
  });

  it('shatters and stuns heavy enemies, harvests more gold and fortifies the Keep', () => {
    const engine = battle(2);
    engine.triggerNextWaveNow();
    engine['spawnWaveEnemy'](engine.camps[0].id, 'heavy');
    const heavy = engine.enemies.at(-1)!;
    select(engine, 'shatter_catapult');
    expect(engine['adjustedEnemyDamage'](heavy, 100, 'catapult')).toBe(407);
    expect(heavy.stunTimer).toBe(0.8);
    engine.coins.length = 0;
    select(engine, 'gold_harvest');
    engine['dropCoins'](engine.hero.x, engine.hero.z, 1, 10);
    const gold = engine.gold;
    engine['updateCoins'](0.05);
    expect(engine.gold - gold).toBe(Math.round(15 * engine.getMods().goldGain));
    engine.keepHp = engine.keepMaxHp / 2;
    select(engine, 'keep_aegis');
    expect(engine.keepHp).toBeCloseTo(engine.keepMaxHp * 0.75);
    engine['damageKeep'](100);
    expect(engine.keepHp).toBeCloseTo(engine.keepMaxHp * 0.75 - 70);
  });
});

describe('Golden stage encounters', () => {
  function targetInTrap(engine: War3DEngine) {
    engine['spawnWaveEnemy'](engine.camps[0].id, 'infantry');
    const enemy = engine.enemies.at(-1)!;
    const zone = engine['siegeZones'].at(-1)!;
    Object.assign(enemy, siegeRoadPoint(zone.road, 0.05 / zone.duration));
    engine['updateSiege'](0.05);
    const hits = engine['pendingCommands'].filter(command => command.type === 'damage-enemy' && command.enemyId === enemy.entityId);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ amount: expect.any(Number) });
    return { enemy, hit: hits[0] };
  }

  it('starts with the Hangu boulder trap ready and enforces damage, stun, and cooldown', () => {
    const engine = battle();
    expect(engine.stageTrap?.id).toBe('hangu_boulders');
    expect(engine.triggerStageTrap()).toBe(false);
    engine.triggerNextWaveNow();
    expect(engine.triggerStageTrap()).toBe(true);
    expect(engine.stageTrapCooldown).toBe(18);
    expect(engine.triggerStageTrap()).toBe(false);
    const { enemy, hit } = targetInTrap(engine);
    expect(hit).toMatchObject({ amount: 95 });
    expect(enemy.stunTimer).toBe(1.2);
    expect(engine.consumeSiegeVfxEvents()).toContainEqual(expect.objectContaining({ kind: 'logs', burningBoulders: true }));
    engine['updateSiege'](18);
    expect(engine.triggerStageTrap()).toBe(true);
  });

  it('applies shield resistance and armor shatter, and rewards convoy interception', () => {
    const onVoice = vi.fn();
    const onCombatFeedback = vi.fn();
    const engine = battle(2, { onVoice, onCombatFeedback });
    engine.triggerNextWaveNow();
    engine['spawnWaveEnemy'](engine.camps[0].id, 'heavy');
    const heavy = engine.enemies.at(-1)!;
    expect(engine['adjustedEnemyDamage'](heavy, 100, 'arrow')).toBe(45);
    heavy.hitFlash = 0;
    expect(engine['adjustedEnemyDamage'](heavy, 100, 'catapult')).toBe(220);
    expect(engine['adjustedEnemyDamage'](heavy, 100, 'fire')).toBe(220);
    expect(engine['adjustedEnemyDamage'](heavy, 100, 'cleave')).toBe(220);
    expect(onCombatFeedback.mock.calls.map(call => call[2])).toEqual(['盾抗', '破甲!']);
    const convoy = engine.enemySupplyConvoy!;
    expect(convoy.supplyConvoy).toBe(true);
    const gold = engine.gold;
    engine['queueEnemyDamage'](convoy, convoy.hp + 100);
    engine.step(0.05);
    expect(engine.enemySupplyConvoy).toBeNull();
    expect(engine.supplyCutActive).toBe(true);
    expect(engine.gold - gold).toBe(30);
    expect(engine['siegeEnemyDamageScale']()).toBe(0.75);
    expect(engine['adjustedEnemyDamage'](heavy, 120)).toBe(160);
    expect(onVoice).toHaveBeenCalledExactlyOnceWith('stage2_supply');
  });

  it('sweeps Gudu enemies with a five second slow and chains the bridge oil barrels', () => {
    const onVoice = vi.fn();
    const engine = battle(3, { onVoice });
    engine.triggerNextWaveNow();
    expect(engine.stageTrap?.id).toBe('gudu_sluice');
    expect(engine.triggerStageTrap()).toBe(true);
    expect(engine.stageTrapCooldown).toBe(20);
    const { enemy, hit } = targetInTrap(engine);
    expect(hit).toMatchObject({ amount: 52 });
    expect(enemy.floodSlowTimer).toBe(5);
    engine['updateEnemyTactics'](0.05);
    const barrel = engine.oilBarrels[1];
    Object.assign(enemy, { x: barrel.x, z: barrel.z });
    expect(engine.detonateOilBarrel(barrel.id)).toBe(true);
    engine['updateOilBarrels'](1);
    expect(engine.oilBarrels.filter(item => item.detonated).length).toBeGreaterThan(1);
    expect(enemy.burnTimer).toBeGreaterThan(0);
    expect(enemy.stunTimer).toBeGreaterThan(0);
    expect(onVoice).toHaveBeenCalledExactlyOnceWith('stage3_water');
  });

  it('ships and caches the six voice recordings and the skeletal PBR Bai Qi model', () => {
    const worker = readFileSync('public/sw.js', 'utf8');
    for (const id of ['baiqi_briefing', 'baiqi_ult', 'stage2_supply', 'stage3_water', 'boss_arrive', 'victory_cheer']) {
      const path = `assets/voice/${id}.mp3`;
      expect(readFileSync(`public/${path}`).length).toBeGreaterThan(10_000);
      expect(worker).toContain(`'./${path}?v=5.0.0'`);
    }
    const glb = readFileSync('public/assets/models/hero-baiqi.glb');
    expect(glb.toString('ascii', 0, 4)).toBe('glTF');
    const model = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
    expect(model.skins?.length).toBeGreaterThanOrEqual(1);
    expect(model.nodes.map((node: { name?: string }) => node.name)).toEqual(expect.arrayContaining(
      ['Armature', 'Pelvis', 'Head', 'R_Hand', 'L_Hand']));
    expect(model.animations.map((clip: { name: string }) => clip.name)).toEqual(expect.arrayContaining(['idle', 'run', 'slash']));
    for (const mesh of model.meshes) {
      for (const primitive of mesh.primitives) {
        expect(primitive.attributes.TEXCOORD_0).toBeTypeOf('number');
        expect(primitive.attributes.JOINTS_0).toBeTypeOf('number');
        expect(primitive.attributes.WEIGHTS_0).toBeTypeOf('number');
      }
    }
    expect(worker).toContain("'./assets/models/hero-baiqi.glb?v=5.0.0'");
  });
});
