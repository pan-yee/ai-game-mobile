import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { CAMPAIGNS_50, getCampaignStage } from '../src/game/campaigns50';
import { DialogueManager, type DialogueLine, type DialogueTrigger } from '../src/game/dialogue';
import { LEVEL_SCRIPTS } from '../src/game/levels';
import { DEFAULT_META } from '../src/game/storage';
import { isPointInWater } from '../src/game/waterNav';
import { War3DEngine } from '../src/game/war3dEngine';

const [first, second] = LEVEL_SCRIPTS[1].pre_battle;

describe('campaign dialogue', () => {
  it('preserves queue order and advances at 3.6 seconds of unpaused time', () => {
    const dialogue = new DialogueManager();
    dialogue.enqueue([first]);
    dialogue.update(2, false);
    dialogue.enqueue([second]);
    dialogue.update(10, true);
    expect(dialogue.activeLine).toBe(first);
    expect(dialogue.remainingCount).toBe(2);
    dialogue.update(1.59, false);
    expect(dialogue.activeLine).toBe(first);
    dialogue.update(0.02, false);
    expect(dialogue.activeLine).toBe(second);
    dialogue.update(3.59, false);
    expect(dialogue.activeLine).toBeUndefined();
  });

  it('supports custom durations, manual advance, skip and clear', () => {
    const dialogue = new DialogueManager();
    const shortLine = { ...first, durationSec: 0.4 };
    dialogue.enqueue([shortLine, second, first]);
    dialogue.advance();
    expect(dialogue.activeLine).toBe(second);
    dialogue.skip();
    expect(dialogue.remainingCount).toBe(0);
    dialogue.enqueue([shortLine, second]);
    dialogue.update(0.4, false);
    expect(dialogue.activeLine).toBe(second);
    dialogue.clear();
    expect(dialogue.activeLine).toBeUndefined();
  });

  it('emits opening, flank, low-keep, victory and defeat lines at battle events', () => {
    const events: [DialogueTrigger, readonly DialogueLine[]][] = [];
    const engine = new War3DEngine(structuredClone(DEFAULT_META), {
      onDialogue: (trigger, lines) => events.push([trigger, lines])
    });
    events.length = 0;
    engine.startNewRun('baiqi', undefined, 1);
    expect(events.shift()).toEqual(['pre_battle', LEVEL_SCRIPTS[1].pre_battle]);

    engine.wave = 2;
    engine.triggerNextWaveNow();
    expect(engine.spawnQueue[0]).toMatchObject({ campId: 'camp_han', archetype: 'cavalry' });
    expect(events.shift()).toEqual(['wave_alert', [LEVEL_SCRIPTS[1].wave_alert[3]]]);
    engine.keepHp = engine.keepMaxHp * 0.29;
    engine.step(0.05);
    engine.step(0.05);
    expect(events).toEqual([['wave_alert', [LEVEL_SCRIPTS[1].keep_alert]]]);
    engine['finishBattle'](true);
    expect(events.pop()).toEqual(['victory', [LEVEL_SCRIPTS[1].victory]]);

    engine.startNewRun('sunbin', undefined, 3);
    engine.keepHp = 0;
    engine.step(0.05);
    expect(events.pop()).toEqual(['defeat', [LEVEL_SCRIPTS[3].defeat]]);
  });

  it('covers all 50 stages and ties each authored formation to existing roads', () => {
    expect(Object.keys(LEVEL_SCRIPTS)).toHaveLength(50);
    for (const [id, name, waves, bosses] of [
      [1, '函谷险关 · 拒敌于外', 4, 1],
      [2, '长平岔道 · 断粮截击', 5, 2],
      [3, '古渡水寨 · 火攻连环', 5, 1]
    ] as const) {
      const stage = getCampaignStage(id);
      const script = LEVEL_SCRIPTS[id];
      const roads = stage.camps.map(camp => camp.roadId);
      expect(stage.name).toBe(name);
      expect(script.waves).toHaveLength(waves);
      expect(script.waves.at(-1)?.bossRoads).toHaveLength(bosses);
      expect(script.wave_alert[waves]?.tone).toBe('enemy');
      for (const wave of script.waves) {
        for (const road of [...wave.formation.map(([lane]) => lane), ...wave.bossRoads ?? []]) {
          expect(roads).toContain(road);
        }
      }
    }
    for (const stage of CAMPAIGNS_50.slice(3)) {
      const script = LEVEL_SCRIPTS[stage.id];
      for (const context of [stage.name, stage.eraYear, stage.bossName]) {
        expect(script.pre_battle[0].text).toContain(context);
      }
      expect(script.victory.text).toContain(stage.name);
      expect(script.defeat.text).toContain(stage.name);
      expect(Object.values(script.wave_alert)).toHaveLength(1);
    }
  });
});

function stageWithBarrels(onOilBlast = vi.fn()) {
  const engine = new War3DEngine(structuredClone(DEFAULT_META), { onOilBlast });
  engine.startNewRun('baiqi', undefined, 3);
  engine.setAutoBattle(false);
  engine.hero.attackCd = 30;
  engine['spawnWaveEnemy'](engine.camps[0].id, 'boss');
  engine.step(0.05);
  return { engine, onOilBlast };
}

describe('Stage 3 oil barrels', () => {
  it('applies burst damage, burn and stun in the blast radius and resets on retry', () => {
    const { engine, onOilBlast } = stageWithBarrels();
    expect(engine.oilBarrels).toHaveLength(5);
    expect(engine.oilBarrels.every(barrel => !isPointInWater(engine.waterNav, barrel.x, barrel.z))).toBe(true);
    const [barrel] = engine.oilBarrels;
    engine['spawnWaveEnemy'](engine.camps[1].id, 'boss');
    engine.step(0.05);
    const [near, far] = engine.enemies;
    Object.assign(near, { x: barrel.x + 6.1, z: barrel.z });
    Object.assign(far, { x: barrel.x + 6.3, z: barrel.z });
    const nearHp = near.hp;
    const farHp = far.hp;

    expect(engine.detonateOilBarrel(barrel.id)).toBe(true);
    expect(engine.detonateOilBarrel(barrel.id)).toBe(false);
    expect(engine.detonateOilBarrel('missing')).toBe(false);
    expect(near.burnTimer).toBe(4);
    expect(near.stunTimer).toBeGreaterThan(0);
    expect(far.burnTimer).toBe(0);
    expect(engine.vfx.some(effect => effect.kind === 'oil_blast')).toBe(true);
    expect(onOilBlast).toHaveBeenCalledExactlyOnceWith(barrel.x, barrel.z);
    expect(engine.stats.stratagemsUsed).toBe(1);
    engine.step(0.05);
    expect(engine.enemies[0].hp).toBeLessThanOrEqual(nearHp - 175);
    expect(engine.enemies[1].hp).toBe(farHp);

    engine.startNewRun('baiqi', undefined, 3);
    expect(engine.oilBarrels.every(item => !item.detonated && item.fuseTimer === null)).toBe(true);
    engine.startNewRun('baiqi', undefined, 2);
    expect(engine.oilBarrels).toEqual([]);
  });

  it('schedules neighboring barrels 0.18s apart and freezes fuses on pause', () => {
    const { engine } = stageWithBarrels();
    const [first, center, third, fourth, remote] = engine.oilBarrels;
    engine.detonateOilBarrel(center.id);
    expect(first.fuseTimer).toBeCloseTo(0.18);
    expect(third.fuseTimer).toBeCloseTo(0.36);
    expect(fourth.fuseTimer).toBeNull();
    engine.paused = true;
    engine.step(0.05);
    expect(first.fuseTimer).toBeCloseTo(0.18);
    engine.paused = false;
    for (let i = 0; i < 3; i++) engine.step(0.05);
    expect(first.detonated).toBe(false);
    engine.step(0.05);
    expect(first.detonated).toBe(true);
    expect(third.detonated).toBe(false);
    for (let i = 0; i < 4; i++) engine.step(0.05);
    expect(third.detonated).toBe(true);
    expect(fourth.fuseTimer).toBeCloseTo(0.18);
    for (let i = 0; i < 4; i++) engine.step(0.05);
    expect(fourth.detonated).toBe(true);
    expect(remote.detonated).toBe(false);
  });

  it('uses an untouched barrel only once three hostile targets cluster in range', () => {
    const { engine } = stageWithBarrels();
    const barrel = engine.oilBarrels.at(-1)!;
    engine.setAutoBattle(true);
    engine.gold = 0; // Keep the commander from casting a fire stratagem during this check.
    const spawn = () => engine['spawnWaveEnemy'](engine.camps[1].id, 'heavy');
    const cluster = () => {
      for (const enemy of engine.enemies) Object.assign(enemy, { x: barrel.x, z: barrel.z });
    };
    spawn();
    cluster();
    engine.step(0.05);
    expect(barrel.detonated).toBe(false);
    spawn();
    cluster();
    engine.step(0.05);
    expect(barrel.detonated).toBe(true);
  });

  it('ignites barrels near fire stratagem and hero weapon impacts', () => {
    const { engine } = stageWithBarrels();
    const barrel = engine.oilBarrels[0];
    Object.assign(engine.enemies[0], { x: barrel.x, z: barrel.z });
    expect(engine.castStratagem('chenhuo_dajie')).toBe(true);
    expect(barrel.detonated).toBe(true);

    engine.startNewRun('baiqi', undefined, 3);
    const east = engine.oilBarrels.at(-1)!;
    engine['spawnWaveEnemy'](engine.camps[1].id, 'heavy');
    Object.assign(engine.enemies[0], { x: east.x, z: east.z });
    engine['strikeWithWeapon'](engine.enemies[0], 30);
    expect(east.detonated).toBe(true);
  });
});


describe('battle polish', () => {
  it('cuts attack and armor after the first Stage 2 capture, once per battle', () => {
    const onDialogue = vi.fn();
    const engine = new War3DEngine(structuredClone(DEFAULT_META), { onDialogue });
    engine.startNewRun('baiqi', undefined, 2);
    engine['spawnWaveEnemy'](engine.camps[1].id, 'heavy');
    const enemy = engine.enemies[0];
    expect(engine.supplyCutActive).toBe(false);
    expect(engine['siegeEnemyDamageScale']()).toBe(1);
    expect(engine['adjustedEnemyDamage'](enemy, 120)).toBe(120);

    engine.wave = 2;
    engine['damageCamp'](engine.camps[0], engine.camps[0].hp);
    expect(engine.supplyCutActive).toBe(true);
    expect(engine['siegeEnemyDamageScale']()).toBe(0.75);
    expect(engine['adjustedEnemyDamage'](enemy, 120)).toBe(160);
    expect(onDialogue).toHaveBeenLastCalledWith('wave_alert', [LEVEL_SCRIPTS[2].supplyCut!.line]);
    engine['damageCamp'](engine.camps[1], engine.camps[1].hp);
    expect(onDialogue.mock.calls.filter(([, lines]) => lines[0] === LEVEL_SCRIPTS[2].supplyCut!.line)).toHaveLength(1);

    engine.startNewRun('baiqi', undefined, 2);
    expect(engine.supplyCutActive).toBe(false);
  });

  it.each([
    [0.72, 30, true, 3],
    [0.71, 30, true, 2],
    [1, 999, true, 2],
    [1, 30, false, 2],
    [0.40, 30, true, 2],
    [0.39, 30, true, 1]
  ])('rates a victory with keep ratio %s, elapsed %s and camp clearance %s', (ratio, elapsed, clearCamps, stars) => {
    const onBattleEnd = vi.fn();
    const engine = new War3DEngine(structuredClone(DEFAULT_META), { onBattleEnd });
    engine.keepHp = engine.keepMaxHp * ratio;
    engine.stats.elapsed = elapsed;
    if (clearCamps) {
      engine.wave = 2;
      for (const camp of engine.camps) engine['damageCamp'](camp, camp.hp);
    } else {
      engine['finishBattle'](true);
    }
    expect(onBattleEnd).toHaveBeenCalledExactlyOnceWith(true, expect.objectContaining({
      totalCamps: engine.camps.length,
      campsDestroyed: clearCamps ? engine.camps.length : 0,
      elapsed
    }), expect.any(Number), expect.any(Object), stars);
  });

  it('uses player-facing lobby and battle report labels', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    expect(html.includes('Wardspire 20Hz')).toBe(false);
    expect(html.includes('导出 Wardspire 战报')).toBe(false);
    expect(html).toContain('即时沙盘');
    expect(html).toContain('📜 导出战报');
  });

  it('holds the first countdown and spawn until released or manually started', () => {
    const engine = new War3DEngine(structuredClone(DEFAULT_META));
    expect(engine.preBattleBriefingHold).toBe(false);
    engine.setAutoBattle(false);
    engine.setPreBattleBriefingHold(true);
    const initialPrep = engine.prepTimer;
    for (let tick = 0; tick < 400; tick++) engine.step(0.05);
    expect(engine.prepTimer).toBe(initialPrep);
    expect(engine.wave).toBe(0);
    expect(engine.enemies).toHaveLength(0);

    engine.setPreBattleBriefingHold(false);
    for (let tick = 0; tick < Math.ceil((initialPrep + 2) / 0.05); tick++) engine.step(0.05);
    expect(engine.wave).toBe(1);
    expect(engine.enemies.length + engine.stats.enemiesSlain).toBeGreaterThan(0);

    engine.startNewRun('baiqi', undefined, 1);
    engine.setPreBattleBriefingHold(true);
    engine.triggerNextWaveNow();
    expect(engine.preBattleBriefingHold).toBe(false);
    expect(engine.wave).toBe(1);
  });
});
