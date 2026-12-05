import { describe, expect, it, vi } from 'vitest';
import { ALLUSIONS_100 } from '../src/game/allusions100';
import { AudioSystem } from '../src/game/audio';
import { exportSaveCode, importSaveCode } from '../src/game/shareCard';
import { SIEGE_TACTICS } from '../src/game/siegeTactics';
import { DEFAULT_META, DEFAULT_SETTINGS, loadMeta, recordCampaignVictory, type MetaProgress } from '../src/game/storage';
import { STRATAGEMS_36 } from '../src/game/stratagems36';
import {
  GRAND_SIEGE_COST, PAD_CONFIGS, RECRUIT_SQUADS, TICKS_PER_SECOND, War3DEngine,
  type BattleMode, type GeneralId, type RecruitSquad
} from '../src/game/war3dEngine';
import { isPointInWater } from '../src/game/waterNav';

const stages = [1, 5, 10, 15, 22, 30, 35, 42, 48, 50];
const generals: GeneralId[] = ['baiqi', 'sunbin', 'limu'];
const dt = 1 / TICKS_PER_SECOND;

function finiteFields(state: object): boolean {
  return Object.values(state).every(value => {
    if (typeof value === 'number') return Number.isFinite(value);
    return value === null || typeof value !== 'object' || finiteFields(value);
  });
}

function checkState(engine: War3DEngine, tick: number): void {
  const context = `stage ${engine.levelId}, ${engine.mode}, tick ${tick}`;
  if (!Number.isFinite(engine.gold) || engine.gold < 0 || !Number.isFinite(engine.keepHp) ||
      !Number.isFinite(engine.keepMaxHp)) throw new Error(`Invalid keep or economy at ${context}`);
  for (const unit of [engine.hero, ...engine.enemies, ...engine.allies, ...engine.camps]) {
    if (!finiteFields(unit)) throw new Error(`Non-finite entity at ${context}`);
    if (isPointInWater(engine.waterNav, unit.x, unit.z)) {
      throw new Error(`Entity in water (${unit.x}, ${unit.z}) at ${context}`);
    }
  }
}

function findWetClick(engine: War3DEngine) {
  for (let z = -22; z <= 22; z += 0.5) {
    for (let x = -22; x <= 22; x += 0.5) {
      if (isPointInWater(engine.waterNav, x, z)) return { x, z };
    }
  }
}

function play(stage: number, seed: number, general: GeneralId, mode: BattleMode, limit: number) {
  let draft = 0;
  const results: boolean[] = [];
  const engine = new War3DEngine(structuredClone(DEFAULT_META), {
    onAllusionDraft: choices => { draft = choices[seed % choices.length].id; },
    onBattleEnd: victory => { results.push(victory); }
  });
  engine.setSeed(seed);
  engine.startNewRun(general, undefined, stage, mode);
  // Fund the command coverage up front. Spending, refunds and income are real.
  engine.gold = 25_000;
  const manualPad = engine.pads[0];
  const kind = manualPad.allowedKinds[0];
  expect(engine.buildOrUpgradePad(manualPad.id, kind)).toBe(true);
  expect(engine.buildOrUpgradePad(manualPad.id)).toBe(true);
  expect(engine.demolishPad(manualPad.id)).toBeGreaterThan(0);
  for (const pad of engine.pads) {
    const tower = pad.allowedKinds.find(option => option === 'crossbow' || option === 'catapult') ?? pad.allowedKinds[0];
    for (let level = 0; level < 3; level++) expect(engine.buildOrUpgradePad(pad.id, tower)).toBe(true);
  }
  expect(engine.upgradeCityProsperity()).toBe(true);
  expect(engine.feastArmy()).toBe(true);
  expect(engine.forgeWeapons()).toBe(true);
  engine.toggleAutoBattle();
  expect(engine.autoBattle).toBe(false);
  const wet = findWetClick(engine);
  if (wet) {
    engine.issueManualGroundOrder(wet.x, wet.z);
    const rally = engine.manualRallyPoint;
    expect(rally).not.toBeNull();
    expect(isPointInWater(engine.waterNav, rally!.x, rally!.z)).toBe(false);
  } else {
    engine.issueManualGroundOrder(0, 3);
  }
  expect(engine.manualStance).toBe('rally');
  for (const stance of ['assault', 'defend'] as const) {
    engine.setManualStance(stance);
    expect(engine.manualStance).toBe(stance);
  }
  engine.toggleAutoBattle();
  expect(engine.autoBattle).toBe(true);
  engine.paused = true;
  engine.step(dt);
  expect(engine.time).toBe(0);
  expect(engine.forgeWeapons()).toBe(false);
  engine.paused = false;

  expect(engine.launchGrandSiege()).toBe(true);
  engine.triggerNextWaveNow();
  expect(engine.wave).toBe(1);
  const stratagems = STRATAGEMS_36.filter((_, index) => mode === 'campaign' && index % stages.length === stages.indexOf(stage));
  const tactics = SIEGE_TACTICS.filter((_, index) => mode === 'campaign' && index % stages.length === stages.indexOf(stage));
  const successful = new Set<string>();
  let ticks = 0;
  const initialTime = engine.time;
  for (; ticks < limit && !engine.ended; ticks++) {
    if (engine.awaitingDraft) engine.pickAllusion(draft);
    if (ticks === 0) {
      for (const card of stratagems) {
        expect(engine.castStratagem(card.id), card.id).toBe(true);
        successful.add(card.id);
      }
      for (const card of tactics) {
        expect(engine.castTactic(card.id), card.id).toBe(true);
        successful.add(card.id);
      }
    }
    if (ticks % 120 === 0) engine.triggerNextWaveNow();
    if (ticks % 600 === 300) {
      engine.upgradeCityProsperity();
      engine.feastArmy();
      if (engine.forgeLevel < 5) engine.forgeWeapons();
      engine.launchGrandSiege();
    }
    engine.step(dt);
    checkState(engine, ticks + 1);
    engine.consumeSiegeVfxEvents();
    engine.consumeShoutEvents();
    engine.consumeTaxTicks();
  }
  expect(engine.time - initialTime).toBeCloseTo(ticks * dt, 6);
  expect(successful.size).toBe(stratagems.length + tactics.length);
  const save = exportSaveCode(engine.meta);
  expect(importSaveCode(save)).toEqual(engine.meta);
  expect(results).toEqual(engine.ended ? [engine.victory] : []);
  return { ticks, wet: Boolean(wet), phase: engine.phase, wave: engine.wave, chapter: engine.stage.chapter, successful };
}

describe('seeded campaign AI and Endless soak', () => {
  it('finishes ten campaign runs and simulates at least 18,000 fixed ticks', () => {
    const campaigns = stages.map((stage, index) => play(stage, 173 + index * 997, generals[index % generals.length], 'campaign', 7_200));
    for (const [index, result] of campaigns.entries()) {
      expect(result.phase, `stage ${stages[index]}`).toBe('victory');
    }
    expect(new Set(campaigns.map(run => run.chapter)).size).toBe(5);
    expect(campaigns.some(run => run.wet)).toBe(true);
    expect(new Set(campaigns.flatMap(run => [...run.successful])).size).toBe(STRATAGEMS_36.length + SIEGE_TACTICS.length);

    const endless = play(22, 9301, 'limu', 'endless', 18_000);
    expect(endless).toMatchObject({ ticks: 18_000, phase: 'battle' });
    expect(endless.wave).toBeGreaterThanOrEqual(5);
    const total = campaigns.reduce((sum, run) => sum + run.ticks, endless.ticks);
    expect(total).toBeGreaterThan(18_000);
    console.info('AI soak:', stages.map((stage, i) => [stage, campaigns[i].phase, campaigns[i].ticks]),
      { endlessWave: endless.wave, endlessTicks: endless.ticks, total });
  }, 30_000);
});

describe('economy and import boundaries', () => {
  it('rejects zero and one-below-price spending without side effects', () => {
    const engine = new War3DEngine(structuredClone(DEFAULT_META));
    const pad = engine.pads.find(candidate => !candidate.kind)!;
    const kind = pad.allowedKinds[0];
    const { prosperityCost } = engine.getEconomyState();
    if (prosperityCost === undefined) throw new Error('Fresh city has no prosperity upgrade');
    const attempts: Array<[string, number, () => boolean]> = [
      ['build', PAD_CONFIGS[kind].costs[0], () => engine.buildOrUpgradePad(pad.id, kind)],
      ['feast', 35, () => engine.feastArmy()],
      ['forge', engine.forgeCost, () => engine.forgeWeapons()],
      ['prosperity', prosperityCost, () => engine.upgradeCityProsperity()],
      ['grand siege', GRAND_SIEGE_COST, () => engine.launchGrandSiege()],
      ...Object.entries(RECRUIT_SQUADS).map(([id, squad]): [string, number, () => boolean] =>
        [id, squad.cost, () => engine.recruitSquad(id as RecruitSquad)]),
      ...STRATAGEMS_36.map((card): [string, number, () => boolean] =>
        [card.id, card.cost, () => engine.castStratagem(card.id)]),
      ...SIEGE_TACTICS.map((card): [string, number, () => boolean] =>
        [card.id, card.cost, () => engine.castTactic(card.id)])
    ];
    function reject(name: string, cost: number, action: () => boolean) {
      expect(cost, name).toBeGreaterThan(0);
      for (const gold of [0, cost - 1]) {
        engine.gold = gold;
        const before = { snapshot: engine.snapshot(), pads: structuredClone(engine.pads), meta: exportSaveCode(engine.meta) };
        expect(action(), name).toBe(false);
        expect({ snapshot: engine.snapshot(), pads: engine.pads, meta: exportSaveCode(engine.meta) }).toEqual(before);
      }
    }
    for (const attempt of attempts) reject(...attempt);
    engine.gold = PAD_CONFIGS[kind].costs[0];
    expect(engine.buildOrUpgradePad(pad.id, kind)).toBe(true);
    reject('upgrade', PAD_CONFIGS[kind].costs[1], () => engine.buildOrUpgradePad(pad.id));
  });

  it('accounts for every accepted charge and refund in five 50-click bursts', () => {
    const engine = new War3DEngine(structuredClone(DEFAULT_META));
    const pad = engine.pads.find(candidate => !candidate.kind)!;
    const kind = pad.allowedKinds[0];
    const costs = PAD_CONFIGS[kind].costs;
    engine.gold = 2_000;
    const burst = (action: () => boolean | number) => Array.from({ length: 50 }, action);
    expect(burst(() => engine.buildOrUpgradePad(pad.id, kind)).filter(Boolean)).toHaveLength(3);
    const invested = costs.reduce((sum, cost) => sum + cost, 0);
    expect(engine.gold).toBe(2_000 - invested);
    const refund = Math.floor(invested * 0.75);
    expect(burst(() => engine.demolishPad(pad.id))).toEqual([refund, ...Array<number>(49).fill(0)]);
    expect(engine.gold).toBe(2_000 - invested + refund);
    expect(burst(() => engine.feastArmy()).filter(Boolean)).toHaveLength(1);
    expect(burst(() => engine.launchGrandSiege()).filter(Boolean)).toHaveLength(1);
    let expectedGold = 2_000 - invested + refund - 35 - GRAND_SIEGE_COST;
    const forged = burst(() => {
      const cost = engine.forgeCost;
      const accepted = engine.forgeWeapons();
      expect(accepted).toBe(expectedGold >= cost);
      if (accepted) expectedGold -= cost;
      expect(engine.gold).toBe(expectedGold);
      return accepted;
    }).filter(Boolean).length;
    expect(forged).toBeGreaterThan(0);
    expect(forged).toBeLessThan(50);
    expect(engine.forgeLevel).toBe(forged);
  });

  it('rejects corrupted payloads and normalizes legacy storage and settings', () => {
    function encode(raw: string) {
      const bytes = new TextEncoder().encode(raw);
      let hash = 0x811c9dc5;
      for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193);
      return `ZG3D1:${(hash >>> 0).toString(16).padStart(8, '0')}:${btoa(String.fromCharCode(...bytes))}`;
    }
    const [, checksum, payload] = exportSaveCode(DEFAULT_META).split(':');
    for (const input of ['', ' ', '{bad', 'ZG3D1:00000000:!!!!', `ZG3D1:00000000:${payload}`,
      encode('{bad'), encode('{"jade":1e999}'), encode('{"jade":-1e999}'), encode('{"jade":NaN}'),
      encode('{"techLevels":{"shangYangTax":1e999}}'),
      exportSaveCode({ ...DEFAULT_META, jade: NaN }), exportSaveCode({ ...DEFAULT_META, jade: Infinity })]) {
      expect(importSaveCode(input)).toBeNull();
    }
    const random = new War3DEngine(structuredClone(DEFAULT_META));
    random.setSeed(8017);
    const dataLength = payload.replace(/=+$/, '').length;
    for (let sample = 0; sample < 64; sample++) {
      // Alter a full base64 sextet so unused padding bits cannot mask the mutation.
      const position = Math.floor(random.rand() * (dataLength - 1));
      const replacement = payload[position] === 'A' ? 'B' : 'A';
      const corrupted = payload.slice(0, position) + replacement + payload.slice(position + 1);
      expect(importSaveCode(`ZG3D1:${checksum}:${corrupted}`)).toBeNull();
    }
    expect(importSaveCode(encode('{"jade":2,"settings":{"masterVolume":1e999}}'))?.settings).toEqual(DEFAULT_SETTINGS);
    const legacy = [
      { jade: 19, unlockedLevel: 3, discoveredAllusions: [1] },
      { jade: 47, unlockedLevel: 23, graphicsQuality: 'eco', levelStars: { 1: 3 }, settings: { bgmVolume: 0.42 } }
    ];
    for (const [index, save] of legacy.entries()) {
      const settings = { ...DEFAULT_SETTINGS, ...save.settings };
      vi.stubGlobal('localStorage', {
        getItem: (key: string) => key.endsWith(`_v${index + 1}`) ? JSON.stringify(save) : null
      });
      try {
        expect(loadMeta()).toMatchObject({ ...save, settings });
        expect(importSaveCode(encode(JSON.stringify(save)))).toMatchObject({ ...save, settings });
      } finally {
        vi.unstubAllGlobals();
      }
    }
  });
});

it('resets persistent engine state over 20 consecutive dirty lifecycles', () => {
  const meta: MetaProgress = structuredClone(DEFAULT_META);
  const engine = new War3DEngine(meta);
  for (let index = 0; index < 20; index++) {
    const stage = stages[index % stages.length];
    const general = generals[index % generals.length];
    const mode = index % 2 ? 'campaign' : 'endless';
    engine.startNewRun(general, undefined, stage, mode);
    const fresh = new War3DEngine(structuredClone(meta));
    fresh.startNewRun(general, undefined, stage, mode);
    expect(engine.snapshot()).toEqual(fresh.snapshot());
    expect(engine.paused).toBe(false);
    expect(engine.awaitingDraft).toBe(false);
    expect(engine.manualRallyPoint).toBeNull();
    expect(engine.projectiles).toHaveLength(0);
    expect(engine.coins).toHaveLength(fresh.coins.length);
    expect(engine.spawnQueue).toHaveLength(0);
    engine.gold = 500;
    engine.setManualStance('defend');
    engine.issueManualGroundOrder(0, 3);
    expect(engine.forgeWeapons()).toBe(true);
    expect(engine.launchGrandSiege()).toBe(true);
    engine.pickAllusion(ALLUSIONS_100[0].id);
    engine.triggerNextWaveNow();
    for (let tick = 0; tick < 30; tick++) engine.step(dt);
    checkState(engine, 30);
    engine.paused = true;
  }
});

it('caps 500 audio events at 16 concurrent voices and reclaims completed nodes', () => {
  const live = new Set<{ onended: (() => void) | null }>();
  let peak = 0;
  let scheduled = 0;
  const param = () => ({
    value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}
  });
  const connectable = () => ({ connect() {}, disconnect() {} });
  class MockAudioContext {
    currentTime = 1;
    state = 'running';
    sampleRate = 100;
    destination = {};
    createGain() { return { ...connectable(), gain: param() }; }
    createBiquadFilter() { return { ...connectable(), frequency: param(), Q: param() }; }
    createBuffer(_channels: number, frames: number) { return { getChannelData: () => new Float32Array(frames) }; }
    createOscillator() {
      const node = {
        ...connectable(), frequency: param(), onended: null as (() => void) | null,
        start() {
          live.add(node);
          scheduled++;
          peak = Math.max(peak, live.size);
        },
        stop() {},
        disconnect() { live.delete(node); }
      };
      return node;
    }
    createBufferSource() { return this.createOscillator(); }
  }
  vi.stubGlobal('window', { AudioContext: MockAudioContext });
  try {
    const audio = new AudioSystem();
    audio.applySettings({ ...DEFAULT_SETTINGS, masterVolume: 1, sfxVolume: 1 });
    const events = ['ram_hit', 'arrow_volley', 'cheer', 'forge', 'ultimate'];
    for (let i = 0; i < 500; i++) audio.play(events[i % events.length]);
    expect(scheduled).toBe(16);
    expect(peak).toBe(16);
    for (const node of [...live]) node.onended?.();
    expect(live.size).toBe(0);
    audio.play('capture');
    expect(live.size).toBe(3);
    for (const node of [...live]) node.onended?.();
    expect(live.size).toBe(0);
  } finally {
    vi.unstubAllGlobals();
  }
});


it('wins Stages 1–3 in order from stock campaign funding', () => {
  const progress = structuredClone(DEFAULT_META);
  const results: Array<{ level: number; ticks: number; startingGold: number; endingGold: number }> = [];
  let draft = 0;
  const engine = new War3DEngine(progress, {
    onAllusionDraft: choices => { draft = choices[0].id; },
    onBattleEnd: (victory, _stats, jade, _replay, stars) => {
      if (victory) recordCampaignVictory(progress, engine.levelId, stars);
      progress.jade += jade;
    }
  });
  for (const level of [1, 2, 3]) {
    expect(progress.unlockedLevel).toBe(level);
    engine.setSeed(172 + level);
    engine.startNewRun('baiqi', progress, level);
    const startingGold = engine.gold;
    expect(startingGold).toBe(engine.stage.startGold);
    let ticks = 0;
    for (; !engine.ended && ticks < 12_000; ticks++) {
      if (engine.awaitingDraft) engine.pickAllusion(draft);
      engine.step(dt);
      checkState(engine, ticks + 1);
    }
    expect(engine.phase, JSON.stringify(engine.snapshot())).toBe('victory');
    expect(progress.levelStars[level]).toBeGreaterThan(0);
    results.push({ level, ticks, startingGold, endingGold: engine.gold });
  }
  expect(progress.unlockedLevel).toBe(4);
  expect(importSaveCode(exportSaveCode(progress))).toEqual(progress);
  console.info('Stock economy progression:', results);
});
