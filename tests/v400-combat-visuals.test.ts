import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { isRegularSoldier, SoldierBatcher } from '../src/game/soldierBatch3d';
import { DEFAULT_META } from '../src/game/storage';
import { DEATH_TOPPLE_SECONDS, ENEMY_CORPSE_CAPACITY, War3DEngine } from '../src/game/war3dEngine';

describe('v6.0.0 commercial assets', () => {
  it('ships and pre-caches all five skeletal PBR GLBs and twelve voice lines', () => {
    const sw = readFileSync('public/sw.js', 'utf8');
    expect(JSON.parse(readFileSync('package.json', 'utf8')).version).toBe('6.0.0');
    expect(sw).toContain('zhanguo-3d-v6.0.0');
    for (const name of ['hero-baiqi', 'hero-sunbin', 'hero-limu', 'boss-general', 'keep-qin']) {
      const path = `assets/models/${name}.glb`;
      const bytes = readFileSync('public/' + path);
      expect(bytes.toString('ascii', 0, 4)).toBe('glTF');
      const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
      expect(json.images.length).toBeGreaterThanOrEqual(3);
      expect(json.meshes.some((mesh: { primitives: { attributes: Record<string, number> }[] }) =>
        mesh.primitives.some(part => 'TEXCOORD_0' in part.attributes && 'NORMAL' in part.attributes))).toBe(true);
      if (name !== 'keep-qin') {
        expect(json.skins?.length).toBeGreaterThanOrEqual(1);
        const clips = json.animations.map((clip: { name: string }) => clip.name.toLowerCase());
        expect(clips).toEqual(expect.arrayContaining(['idle', 'run']));
        expect(clips.some((c: string) => ['slash', 'chop', 'cast_a_spell'].includes(c))).toBe(true);
        const nodes = json.nodes.map((node: { name?: string }) => node.name);
        expect(nodes).toEqual(expect.arrayContaining(['Armature', 'Pelvis', 'Head', 'R_Hand', 'L_Hand']));
      }
      expect(sw).toContain(`'./${path}?v=6.0.0'`);
    }
    const voices = ['baiqi_briefing', 'baiqi_ult', 'sunbin_briefing', 'sunbin_ult', 'limu_briefing', 'limu_ult',
      'stage1_boulders', 'stage2_supply', 'stage3_water', 'edict_chosen', 'boss_arrive', 'victory_cheer'];
    for (const name of voices) {
      const path = `assets/voice/${name}.mp3`;
      expect(readFileSync('public/' + path).length).toBeGreaterThan(1000);
      expect(sw).toContain(`'./${path}?v=6.0.0'`);
    }
  });

  it('updates a single expandable GPU batch per regular model, keeping tint and flash separate', () => {
    const scene = new THREE.Scene();
    const batch = new SoldierBatcher(scene);
    batch.begin();
    for (let i = 0; i < 40; i++) batch.add('heavy', i ? 0x603f2d : 0xaf2020, i, 0, 0, 0, i === 0 ? 1 : 0, 1, 0, i * 0.5, i === 0 ? 0.85 : 0, i === 0 ? 0.5 : 0);
    batch.finish();
    expect(batch.count).toBe(40);
    expect(scene.children).toHaveLength(1);
    const mesh = scene.children[0] as THREE.InstancedMesh;
    expect(mesh.isInstancedMesh).toBe(true);
    expect(mesh.count).toBe(40);
    const color = new THREE.Color();
    mesh.getColorAt(0, color);
    expect(color.getHex()).toBe(0xaf2020);
    const effect = mesh.geometry.getAttribute('soldierEffect');
    const action = mesh.geometry.getAttribute('soldierAction');
    expect(effect.getX(0)).toBe(1);
    expect(effect.getX(39)).toBe(0);
    expect(effect.getZ(2)).toBeCloseTo(1.0, 5);
    expect(effect.getW(0)).toBeCloseTo(0.85, 5);
    expect(effect.getW(39)).toBe(0);
    expect(action.getX(0)).toBeCloseTo(0.5, 5);
    expect(action.getX(39)).toBe(0);
    batch.begin();
    batch.finish();
    expect(mesh.visible).toBe(false);
    expect(isRegularSoldier('cavalry')).toBe(true);
    for (const kind of ['boss', 'ram', 'chariot', 'siege_tower', 'siege_ram'] as const) {
      expect(isRegularSoldier(kind)).toBe(false);
    }
  });

  it('adds and decays heavy recoil, then recycles bounded death entries and clears them on restart', () => {
    const engine = new War3DEngine(structuredClone(DEFAULT_META), {});
    engine.startNewRun('baiqi', undefined, 1);
    engine.setAutoBattle(false);
    engine.hero.attackCd = 999;
    const camp = engine.camps[0];
    const pool = [...engine.enemyCorpses];
    engine['spawnWaveEnemy'](camp.id, 'infantry');
    const enemy = engine.enemies[0];
    engine['queueEnemyDamage'](enemy, 1, false, true, 'catapult');
    expect(enemy.recoil).toBeGreaterThan(0.5);
    for (let i = 0; i < 5; i++) engine.step(0.05);
    expect(enemy.recoil).toBe(0);

    for (let i = 0; i < ENEMY_CORPSE_CAPACITY + 3; i++) engine['spawnWaveEnemy'](camp.id, 'infantry');
    for (const target of engine.enemies) engine['queueEnemyDamage'](target, target.maxHp * 10, true, true);
    for (let i = 0; i < 5; i++) engine.step(0.05);
    expect(engine.enemies).toHaveLength(0);
    expect(DEATH_TOPPLE_SECONDS).toBe(0.55);
    expect(engine.enemyCorpses).toHaveLength(24);
    expect(engine.enemyCorpses.every((corpse, i) => corpse === pool[i] &&
      engine.time - corpse.diedAt < DEATH_TOPPLE_SECONDS)).toBe(true);
    engine.startNewRun('limu', undefined, 2);
    expect(engine.enemyCorpses.every(corpse => corpse.diedAt === -Infinity)).toBe(true);
  });

  it.each(['baiqi', 'sunbin', 'limu'] as const)('dispatches the %s voice on ultimate', general => {
    const onVoice = vi.fn();
    const engine = new War3DEngine(structuredClone(DEFAULT_META), { onVoice });
    engine.startNewRun(general, undefined, 1);
    engine.heroRage = 100;
    expect(engine.castHeroUltimate()).toBe(true);
    expect(onVoice).toHaveBeenCalledWith(`${general}_ult`);
  });
});
