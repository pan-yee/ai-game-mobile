import { WAR_EDICTS, previewWarSynergy, type WarSynergy, type WarSynergyId, type WarEdict, type WarEdictId } from './edicts';
import type { VoiceId } from './audio';
import { LEVEL_SCRIPTS } from './levels.ts';
import type { DialogueLine, DialogueTrigger } from './dialogue.ts';
import {
  computeElevationAdvantage,
  createGrid,
  samplePath,
  createPath,
  createSimulation,
  ReplayRecorder,
  SpatialHashGrid,
  TOWER_BASE_STATS,
  WardspireTowerManager,
  type Grid,
  type GridTowerKind,
  type EnemySnapshot,
  type Path,
  type ReplayLog,
  type Simulation,
  type SimulationCommand,
  type TargetingMode
} from '@wardspire/core';
import {
  ALLUSIONS_100,
  BOND_INFO,
  computeAllusionMilestoneBonus,
  type AllusionBond,
  type AllusionRarity,
  type WarringAllusion
} from './allusions100.ts';
import { getCampaignStage, type CampaignStage } from './campaigns10.ts';
import { computeRelicTotals, type DailyMutator } from './retention.ts';
import type { MetaProgress } from './storage.ts';
import { recordDailyQuestProgress } from './retention.ts';
import { getPlayerRank } from './ranks20';
import { STRATAGEM_MAP, type Stratagem36 } from './stratagems36.ts';

import { GENERAL_DEFAULT_WEAPONS, HERO_WEAPON_MAP, isHeroWeaponId, type HeroWeaponId } from './weapons';
import unitData from '../../data/warring-units.json';
import {
  buildWaterNav, computeBridgeAwareWaypoints, isPointInWater, resolveWaterStep, snapOutOfWater,
  type WaterNav, type WaterPoint
} from './waterNav.ts';
import { distanceToSiegeRoad, siegeRoadPoint } from './siegeRoutes.ts';
import { SIEGE_TACTIC_MAP, type SiegePoint, type SiegeVfxEvent } from './siegeTactics.ts';
import siegeData from '../../data/siege-towers.json';
import phaseOne from '../../data/battle-phase-one.json';
import expansionData from '../../data/city-expansion.json';

export const GRID_SIZE = 24;
export const CELL_WORLD = 2.0; // 24 * 2 = 48 world units (-24..+24)
const SPATIAL_GRID_MIN_UNITS = 48;
const CROWD_CELL_SIZE = 0.8;

export const TICKS_PER_SECOND = 20;
export const GRAND_SIEGE_COST = 36;
const SIEGE_COLUMN: EnemyArchetype[] = ['heavy', 'infantry', 'ram', 'archer', 'heavy', 'bannerman'];
const FIXED_DT = 1 / TICKS_PER_SECOND;

export type GeneralId = 'baiqi' | 'sunbin' | 'limu';

export type BattleMode = 'campaign' | 'daily' | 'weekly' | 'endless';
export type ManualArmyStance = 'follow' | 'defend' | 'assault' | 'rally';
export const VICTORY_HOLD_SECONDS = 1.2;

export interface BossHudEntry {
  id: number;
  name: string;
  hp: number;
  maxHp: number;
}

export interface TowerEffectiveStats {
  kind: PadBuildingKind;
  level: number;
  damage: number;
  shots: number;
  intervalSec: number;
  dps: number;
  rangeWorld: number;
  splashWorld: number;
  troopCap: number;
  troopHp: number;
  waveIncome: number;
  goldPerSec: number;
  summaryText: string;
}

const MANUAL_INTENT = '🎖️ 手动指挥 · 点地集结 / 点敌城集火';

export interface TreasureChest3D {
  id: number;
  x: number;
  z: number;
  age: number;
}

export type PadBuildingKind = 'crossbow' | 'catapult' | 'beacon' | 'barracks' | 'farm' | 'ballista' | 'flamethrower';

export type EnemyArchetype = 'infantry' | 'cavalry' | 'chariot' | 'heavy' | 'boss' | 'archer' | 'ram' | 'bannerman' | 'sapper';
export type AllyUnitClass = keyof typeof unitData.allied;
export type RecruitSquad = keyof typeof expansionData.recruitSquads;
const CITY_PROSPERITY_COSTS: readonly (number | undefined)[] = expansionData.prosperityCosts;
export const RECRUIT_SQUADS = expansionData.recruitSquads as Readonly<Record<RecruitSquad, {
  cost: number;
  units: readonly AllyUnitClass[];
}>>;
export const ARMY_BURST_ALLOWANCE = 6;
const GRAND_SIEGE_ROSTER: readonly AllyUnitClass[] = [
  'halberdier', 'halberdier', 'halberdier', 'halberdier', 'archer', 'archer', 'archer',
  'cavalry', 'cavalry', 'chariot', 'siege_ram', 'siege_tower'
];

interface TaxTick {
  x: number;
  z: number;
  amount: number;
  kind: 'tax' | 'tribute' | 'capture' | 'caravan';
}
export const ALLIED_CLASSES = unitData.allied;
export const ENEMY_ARCHETYPES = unitData.enemy;

const ALLY_ROTATION: AllyUnitClass[] = ['halberdier', 'archer', 'cavalry', 'chariot', 'mohist_pyro'];
const BARRACKS_UNLOCKS = [2, 3, 5];
const BARRACKS_CAPACITY = [3, 4, 6];
const SIEGE_TOWERS = siegeData as (PadConfig & {
  kind: 'ballista' | 'flamethrower';
  range: number;
  damage: number;
  interval: number;
})[];
const ARMORED_ENEMIES: readonly EnemyArchetype[] = ['chariot', 'ram', 'heavy', 'boss'];

export interface GeneralProfile {
  id: GeneralId;
  name: string;
  title: string;
  portrait: string;
  color: number;
  heroAtkMult: number;
  heroSpeedMult: number;
  towerRateMult: number;
  goldMult: number;
  skillDesc: string;
  ultimateName: string;
  ultimateIcon: string;
  ultimateDesc: string;
}

export const GENERAL_PROFILES: Record<GeneralId, GeneralProfile> = {
  baiqi: {
    id: 'baiqi',
    name: '白起',
    title: '大秦武安君 · 杀神',
    portrait: './assets/general-baiqi.webp?v=6.0.0',
    color: 0xd93829,
    heroAtkMult: 1.25,
    heroSpeedMult: 1.05,
    towerRateMult: 1.05,
    goldMult: 1.15,
    skillDesc: '杀神血怒 · 每斩一敌攻击+2.5%（至多+60%），命中吸血4%并充能王城护盾',
    ultimateName: '长平杀阵',
    ultimateIcon: '🩸',
    ultimateDesc: '爆发血色剑阵重创周身大范围敌军，直接处决 25% 血以下敌兵并护体 4 秒'
  },
  sunbin: {
    id: 'sunbin',
    name: '孙膑',
    title: '齐国军师 · 兵圣',
    portrait: './assets/general-sunbin.webp?v=6.0.0',
    color: 0x3c8ce7,
    heroAtkMult: 1.08,
    heroSpeedMult: 1.1,
    towerRateMult: 1.22,
    goldMult: 1.12,
    skillDesc: '奇谋天雷 · 每施展两次计策或攻守战法，免费唤下三道连锁天雷',
    ultimateName: '天雷阵图',
    ultimateIcon: '⚡',
    ultimateDesc: '降下 8 道天雷劈杀敌军与敌营，并立刻缩减全部三十六计 50% 冷却'
  },
  limu: {
    id: 'limu',
    name: '李牧',
    title: '大赵武安君 · 军神',
    portrait: './assets/general-limu.webp?v=6.0.0',
    color: 0x2fa4b8,
    heroAtkMult: 1.14,
    heroSpeedMult: 1.24,
    towerRateMult: 1.18,
    goldMult: 1.05,
    skillDesc: '雁门铁骑光环 · 骑兵战车攻击+35%、移速+25%，近身步兵移速+18%',
    ultimateName: '雁门铁骑',
    ultimateIcon: '🐎',
    ultimateDesc: '召来 6 名黄金精英铁骑护驾冲锋，修复王城 160 耐久并获 6 秒金身疾行'
  }
};

export interface PadConfig {
  kind: PadBuildingKind;
  name: string;
  shortName: string;
  icon: string;
  desc: string;
  costs: [number, number, number];
}

export const PAD_CONFIGS: Record<PadBuildingKind, PadConfig> = {
  crossbow: {
    kind: 'crossbow',
    name: '秦机连弩台',
    shortName: '连弩台',
    icon: '🏹',
    desc: '高速齐射破甲连弩，高地 z=3 享射程+28%、伤害+30%',
    costs: [14, 24, 38]
  },
  catapult: {
    kind: 'catapult',
    name: '墨家霹雳车',
    shortName: '霹雳车',
    icon: '☄️',
    desc: '超远抛射烈焰巨石，大范围轰杀敌阵并灼烧',
    costs: [20, 32, 48]
  },
  beacon: {
    kind: 'beacon',
    name: '烽火减速阵',
    shortName: '烽火阵',
    icon: '🔥',
    desc: '范围减速敌军45%并破甲灼烧，高台控场核心',
    costs: [16, 26, 40]
  },
  barracks: {
    kind: 'barracks',
    name: '锐士兵营',
    shortName: '锐士兵营',
    icon: '⚔️',
    desc: '自动训练己方3D步骑出城迎敌，可号令全军反推敌营！',
    costs: [18, 28, 42]
  },
  ballista: SIEGE_TOWERS[0],
  flamethrower: SIEGE_TOWERS[1],
  farm: {
    kind: 'farm',
    name: '商鞅屯田坊',
    shortName: '商鞅屯田',
    icon: '🌾',
    desc: '每波喷涌成堆3D黄金刀币供主公驰骋收割，滚雪球必建',
    costs: [12, 20, 32]
  }
};

export const PAD_KIND_LIST: PadBuildingKind[] = [
  'crossbow',
  'catapult',
  'beacon',
  'barracks',
  'farm',
  'ballista',
  'flamethrower'
];

export type EndlessMutator = keyof typeof phaseOne.endlessMutators;
export const ENDLESS_MUTATORS = phaseOne.endlessMutators;

export interface TaxCaravan {
  id: number;
  fromCampId: string;
  x: number;
  z: number;
  yaw: number;
  goldValue: number;
  progress: number;
  hp: number;
  maxHp: number;
}

export interface ShoutEvent {
  text: string;
  bossId?: number;
}

export interface BuildPad {
  id: string;
  name: string;
  gx: number;
  gy: number;
  x: number;
  z: number; // 3D horizontal Z (maps from grid gy)
  elevation: number; // Wardspire discrete GridCell.z (1..3)
  allowedKinds: PadBuildingKind[];
  kind: PadBuildingKind | null;
  level: number;
  wardspireTowerId: string | null;
  targetMode?: TargetingMode;
  sabotageUntil?: number;
  standProgress: number; // 0..1 Thronefall stand-to-build progress
  fireFlash: number;
  shotCooldown: number;
  aimYaw: number;
  trainIndex: number;
  investedGold: number;
  farmBurstClaimed: boolean;
  totalKills: number;
}

export interface EnemyCamp {
  id: string;
  name: string;
  factionShort: string;
  color: number;
  roadId: string;
  gx: number;
  gy: number;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  captured: boolean;
  campShielded: boolean;
  garrisonTimer: number;
  tributeBank: number;
  caravanTimer?: number;
  hitFlash: number;
  preferredUnit: EnemyArchetype;
  nextVolley: number;
  gateBreached: boolean;
}

export const DEATH_TOPPLE_SECONDS = 0.55;
export const ENEMY_CORPSE_CAPACITY = 24;

export interface EnemyCorpse {
  archetype: EnemyArchetype;
  x: number;
  z: number;
  yaw: number;
  color: number;
  diedAt: number;
}

export interface EnemyUnit {
  recoil?: number;
  isBoss?: boolean;
  crowdSlot?: number;
  heavyHitCount?: number;
  damageCount?: number;
  floodSlowTimer?: number;
  trampleSlowTimer?: number;
  beaconBurnTimer?: number;
  supplyConvoy?: boolean;
  id: number;
  entityId: string; // @wardspire/core EntityId
  archetype: EnemyArchetype;
  factionShort: string;
  color: number;
  roadId: string;
  x: number;
  z: number;
  elevation: number;
  yaw: number;
  hp: number;
  maxHp: number;
  atk: number;
  coinValue: number;
  hitFlash: number;
  burnTimer: number;
  stunTimer: number;
  sunderTimer: number;
  movementSpeed: number;
  auraBuff: boolean;
  slowTimer: number;
  charmTimer: number; // >0 means turned coat by 借刀杀人 / 反间计 / 美人计!
  attackCd: number;
  bossSkillCd?: number;
  bossArchetype?: number;
  coalitionPhase?: number;
  sapperTarget?: BuildPad;
  sapperSpent?: boolean;
  sapperReturning?: boolean;
  siegeSlowTimer?: number;
  slowFactor?: number;
  vulnBonusTimer?: number;
  vulnBonusAmount?: number;
}

export interface AllyUnit {
  crowdSlot?: number;
  unitClass: AllyUnitClass;
  siegeCamp?: string;
  siegeWaypoint?: number;
  siegeMarchDelay?: number;
  formationOffset?: number;
  deployedTroops?: boolean;
  range: number;
  chargeDistance?: number;
  id: number;
  padId: string;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  atk: number;
  speed: number;
  attackCd: number;
  hitFlash: number;
  isElite: boolean;
  lifeTimer: number; // -1 for permanent barracks troop, >0 for summoned guard
}

export interface CoinDrop {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  value: number;
  age: number;
  magnetized: boolean;
}

export interface Projectile3D {
  synergy?: 'fire_arrow_rain' | 'meteor_apocalypse';
  siegeVisual?: boolean;
  id: number;
  kind: 'bolt' | 'boulder' | 'beacon' | 'lightning' | 'slash' | 'wave' | 'flame' | 'siege_bolt';
  startX: number;
  startY: number;
  startZ: number;
  x: number;
  y: number;
  z: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  progress: number;
  duration: number;
  arcHeight: number;
  color: number;
}

export interface FireOx {
  id: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  remaining: number;
  damage: number;
}

export interface VfxBurst {
  id: number;
  x: number;
  y: number;
  z: number;
  color: number;
  radius: number;
  life: number;
  maxLife: number;
  kind: 'explosion' | 'ring' | 'coin' | 'slash' | 'oil_blast';
}

export interface OilBarrel {
  id: string;
  x: number;
  z: number;
  radius: number;
  damage: number;
  detonated: boolean;
  fuseTimer: number | null;
  chainDelay: number;
}

export interface HeroState {
  x: number;
  z: number;
  y: number;
  yaw: number;
  hp: number;
  maxHp: number;
  attackCd: number;
  shieldTimer: number;
  speedBoostTimer: number;
  swingFlash: number;
  moveTargetX: number | null;
  moveTargetZ: number | null;
}

export interface Battle3DStats {
  elapsed: number;
  ticks: number;
  wave: number;
  enemiesSlain: number;
  campsDestroyed: number;
  totalCamps: number;
  towersBuilt: number;
  coinsCollected: number;
  stratagemsUsed: number;
  allusionsPicked: number;
}

export interface War3DCallbacks {
  onDialogue?: (trigger: DialogueTrigger, lines: readonly DialogueLine[]) => void;
  onBattleAlert?: (line: DialogueLine) => void;
  onOilBlast?: (x: number, z: number) => void;
  onSfx?: (sfx: string) => void;
  onAllusionDraft?: (options: WarringAllusion[]) => void;
  onToast?: (tag: string, text: string) => void;
  onBossSpawn?: (bossName: string, maxHp: number) => void;
  onUltimateCast?: (generalName: string, ultName: string, desc: string, heroUltimate?: boolean) => void;
  onSynergyUnlocked?: (synergy: WarSynergy) => void;
  onEdictOffer?: (choices: WarEdict[]) => void;
  onCampCollapse?: (x: number, z: number) => void;
  onStageTrap?: () => void;
  onVoice?: (id: VoiceId) => void;
  onCombatFeedback?: (x: number, z: number, text: string) => void;
  onDamageFloat?: (x: number, z: number, amount: number, isCrit: boolean) => void;
  onBattleEnd?: (
    victory: boolean,
    stats: Battle3DStats,
    rewardJade: number,
    replay: ReplayLog,
    stars: number
  ) => void;
}

export function gridToWorld(gx: number, gy: number): { x: number; z: number } {
  return {
    x: (gx - GRID_SIZE / 2 + 0.5) * CELL_WORLD,
    z: (gy - GRID_SIZE / 2 + 0.5) * CELL_WORLD
  };
}

export function worldToGrid(x: number, z: number): { gx: number; gy: number } {
  return {
    gx: Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(x / CELL_WORLD + GRID_SIZE / 2))),
    gy: Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(z / CELL_WORLD + GRID_SIZE / 2)))
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

type DamageSource = 'arrow' | 'hero_bolt' | 'catapult' | 'beacon' | 'fire' | 'cleave' | 'siege';
export class War3DEngine {
  readonly activeSynergies = new Set<WarSynergyId>();
  private readonly allyDamage = new WeakSet<SimulationCommand>();
  private readonly allyFinishes = new Set<string>();
  private readonly towerDamageOwner = new WeakMap<SimulationCommand, BuildPad>();
  private readonly towerFinishes = new Map<string, BuildPad>();
  private readonly fireFields: { x: number; z: number; radius: number; remaining: number; pulse: number; damage: number }[] = [];
  flareTimer = 0;
  frostTimer = 0;
  private untilFrost = 16;
  warDrumTimer = 0;
  activeEdicts = new Set<WarEdictId>();
  pendingEdictChoices: WarEdict[] | null = null;
  interactiveEdicts = false;
  enemySupplyConvoy: EnemyUnit | null = null;
  stageTrapCooldown = 0;
  readonly enemyCorpses: EnemyCorpse[] = Array.from({ length: ENEMY_CORPSE_CAPACITY }, () => ({
    archetype: 'infantry', x: 0, z: 0, yaw: 0, color: 0, diedAt: -Infinity
  }));
  private nextCorpse = 0;
  coinPickups = 0;
  private stageWaterVoiceAt = -Infinity;

  private edict(id: WarEdictId): boolean {
    return this.activeEdicts.has(id);
  }

  chooseEdict(id: WarEdictId): boolean {
    const choice = this.pendingEdictChoices?.find(offer => offer.id === id);
    if (!choice || this.ended || this.edict(id)) return false;
    const fusion = previewWarSynergy(this.activeEdicts, id);
    this.activeEdicts.add(id);
    this.pendingEdictChoices = null;
    if (id === 'keep_aegis') this.keepHp = Math.min(this.keepMaxHp, this.keepHp + this.keepMaxHp * 0.25);
    if (id === 'iron_vanguard') {
      for (const ally of this.allies) {
        if (ally.hp > 0 && this.isBarracksTroop(ally)) {
          ally.hp *= 1.45;
          ally.maxHp *= 1.45;
        }
      }
    }
    if (id === 'stratagem_master') {
      for (const key of Object.keys(this.stratagemCooldowns)) this.stratagemCooldowns[key] *= 0.7;
    }
    this.spawnVfx(this.hero.x, 0.4, this.hero.z, 0xffd783, 5, 0.8, 'ring');
    this.callbacks.onToast?.('军令已下', choice.name);
    this.callbacks.onVoice?.('edict_chosen');
    if (fusion && !this.activeSynergies.has(fusion.id)) {
      this.activeSynergies.add(fusion.id);
      recordDailyQuestProgress(this.meta, 'synergies');
      this.spawnVfx(this.hero.x, 0.25, this.hero.z, 0xffcc63, 13, 1.15, 'ring');
      this.callbacks.onToast?.('传奇羁绊觉醒', fusion.name);
      this.callbacks.onSfx?.('cheer');
      this.callbacks.onSynergyUnlocked?.(fusion);
    }
    this.callbacks.onSfx?.('capture');
    return true;
  }

  private offerEdicts(): void {
    const pool = WAR_EDICTS.filter(edict => !this.edict(edict.id));
    if (pool.length === 0) return;
    const count = Math.min(3, pool.length);
    const choices: WarEdict[] = [];
    for (let i = 0; i < count; i++) {
      choices.push(pool.splice(Math.floor(this.rand() * pool.length), 1)[0]);
    }
    if (choices.length >= 3 && !choices.some(edict => previewWarSynergy(this.activeEdicts, edict.id))) {
      const partner = pool.find(edict => previewWarSynergy(this.activeEdicts, edict.id));
      if (partner) choices[2] = partner;
    }
    this.pendingEdictChoices = choices;
    this.callbacks.onEdictOffer?.(choices);
  }

  isBarracksTroop(ally: AllyUnit): boolean {
    return this.pads.some(pad => pad.id === ally.padId && pad.kind === 'barracks');
  }

  private cutSupply(): void {
    if (this.supplyCutActive || !this.narrative.supplyCut) return;
    this.supplyCutActive = true;
    this.emitDialogue('wave_alert', [this.narrative.supplyCut.line]);
    this.callbacks.onVoice?.('stage2_supply');
  }

  private get stageTrapRoad(): SiegePoint[] {
    const roadId = this.stageTrap?.roadId;
    const camp = roadId ? this.camps.find(camp => camp.roadId === roadId) : this.camps[0];
    if (!camp) return [];
    return this.enemyWaterRoutes.get(camp.roadId)?.flat() ?? [...this.siegeRoad(camp)].reverse();
  }

  get stageMechanic() {
    return this.mode === 'campaign' ? this.narrative.mechanic : undefined;
  }

  get armyAttackRate(): number {
    return this.warDrumTimer > 0 ? 1.6 : 1;
  }

  static readonly beaconRadius = 8;

  isBeaconLit(point: SiegePoint): boolean {
    return this.pads.some(pad => pad.kind === 'beacon' &&
      (pad.x - point.x) ** 2 + (pad.z - point.z) ** 2 <= War3DEngine.beaconRadius ** 2);
  }

  nightCritBonus(point: SiegePoint): number {
    return this.stageMechanic === 'night_fog' && (this.flareTimer > 0 || this.isBeaconLit(point)) ? 0.35 : 0;
  }

  towerCooldownSpeed(pad: BuildPad): number {
    if ((pad.sabotageUntil ?? 0) > this.time) return 0;
    return this.armyAttackRate * (this.frostTimer > 0 && !this.isBeaconLit(pad) ? 0.7 : 1);
  }

  get stageTrap() {
    return this.mode === 'campaign' ? this.narrative.stageTrap : undefined;
  }

  get stageTrapPosition(): SiegePoint | undefined {
    const road = this.stageTrapRoad;
    return road.length ? siegeRoadPoint(road, 0.24) : undefined;
  }

  triggerStageTrap(): boolean {
    const trap = this.stageTrap;
    if (!trap || !this.canOrderSiege() || this.wave < 1 || this.stageTrapCooldown > 0) return false;
    if (trap.id === 'flare_signal' || trap.id === 'hearth_overdrive' || trap.id === 'war_drum_rally') {
      if (trap.id === 'flare_signal') this.flareTimer = 8;
      if (trap.id === 'hearth_overdrive') this.frostTimer = 0;
      if (trap.id === 'war_drum_rally') this.warDrumTimer = 6;
      const rally = trap.id === 'war_drum_rally';
      for (const radius of [8, 15, 24]) {
        this.spawnVfx(0, 0.25, 0, rally ? 0xf04446 : 0xffc863, radius, 0.55 + radius / 35, 'ring');
      }
      this.callbacks.onSfx?.(rally ? 'drum' : 'fire');
      this.completeStageTrap(trap.cooldown);
      return true;
    }
    const fullRoad = this.stageTrapRoad;
    if (!fullRoad.length) return false;
    if (trap.id === 'road_caltrops') {
      const road = Array.from({ length: 8 }, (_, i) => siegeRoadPoint(fullRoad, 0.24 + i * 0.045));
      this.siegeZones.push({ kind: 'caltrops', road, time: 0, duration: 8, trapHits: new Set() });
      this.emitSiege({ kind: 'caltrops', from: road[0], road });
      this.callbacks.onSfx?.('build');
      this.completeStageTrap(trap.cooldown);
      return true;
    }
    const road = Array.from({ length: 24 }, (_, i) => siegeRoadPoint(fullRoad, 0.24 + i / 23 * 0.66));
    const kind = trap.id === 'hangu_boulders' ? 'logs' : 'flood';
    this.siegeZones.push({ kind, road, time: 0, duration: kind === 'logs' ? 2.4 : 2.8, trapHits: new Set() });
    this.emitSiege({ kind, from: road[0], road, burningBoulders: kind === 'logs' });
    this.callbacks.onSfx?.(kind === 'logs' ? 'boom' : 'fire');
    if (kind === 'flood') this.playWaterVoice();
    else this.callbacks.onVoice?.('stage1_boulders');
    this.completeStageTrap(trap.cooldown);
    return true;
  }

  private completeStageTrap(cooldown: number): void {
    this.stageTrapCooldown = cooldown;
    recordDailyQuestProgress(this.meta, 'traps');
    this.callbacks.onStageTrap?.();
  }

  oilBarrels: OilBarrel[] = [];
  preBattleBriefingHold = false;
  supplyCutActive = false;
  private issuedKeepAlert = false;
  private lastWaveAlert = 0;
  private garrisonReinforcementTimer: number | null = null;

  private get narrative() {
    return LEVEL_SCRIPTS[this.stage.id];
  }

  get hasUpcomingWave(): boolean {
    return this.mode !== 'campaign' || !this.narrative.waves.length || this.wave < this.narrative.waves.length;
  }

  private emitDialogue(trigger: DialogueTrigger, lines: readonly DialogueLine[]): void {
    if (this.mode === 'campaign') this.callbacks.onDialogue?.(trigger, lines);
    else if (trigger === 'wave_alert') for (const line of lines) this.callbacks.onBattleAlert?.(line);
  }

  setPreBattleBriefingHold(hold: boolean): void {
    this.preBattleBriefingHold = hold && this.wave === 0;
  }

  private announceWave(boss = false): void {
    if (this.lastWaveAlert === this.wave) return;
    this.lastWaveAlert = this.wave;
    const line = this.mode === 'campaign' ? this.narrative.wave_alert[this.wave] : undefined;
    if (line) this.emitDialogue('wave_alert', [line]);
    else this.callbacks.onBattleAlert?.({
      ...this.narrative.keep_alert,
      speaker: boss ? this.stage.bossName : '军师',
      title: boss ? '敌军统帅' : '敌袭',
      tone: boss ? 'enemy' : 'advisor',
      text: boss ? '敌将率精锐压境！' : `第 ${this.wave} 波敌军来袭！`
    });
  }

  private playWaterVoice(): void {
    if (this.time - this.stageWaterVoiceAt < 3) return;
    this.stageWaterVoiceAt = this.time;
    this.callbacks.onVoice?.('stage3_water');
  }

  getHostileEnemies(): EnemyUnit[] {
    return this.enemies.filter(e => e.hp > 0 && e.charmTimer <= 0);
  }

  private applyEnemyStun(enemy: EnemyUnit, duration: number): void {
    if (duration <= 0) return;
    const effective = enemy.archetype === 'boss' ? duration * 0.5 : duration;
    enemy.stunTimer = Math.max(enemy.stunTimer, effective);
  }

  detonateOilBarrel(barrelId: string): boolean {
    if (!this.canOrderSiege()) return false;
    const oil = this.edict('oil_inferno');
    const barrel = this.oilBarrels.find(item => item.id === barrelId);
    if (!barrel || barrel.detonated) return false;
    barrel.detonated = true;
    this.stats.stratagemsUsed++;
    barrel.fuseTimer = null;
    const radius = barrel.radius * (oil ? 1.55 : 1);
    for (const enemy of this.getHostileEnemies()) {
      if (Math.hypot(enemy.x - barrel.x, enemy.z - barrel.z) > radius) continue;
      this.queueEnemyDamage(enemy, barrel.damage * (oil ? 1.6 : 1), false, true, 'fire');
      enemy.burnTimer = Math.max(enemy.burnTimer, 4);
      this.applyEnemyStun(enemy, 0.75);
    }

    let delay = barrel.chainDelay;
    for (const neighbor of this.oilBarrels) {
      if (neighbor.detonated || neighbor.fuseTimer !== null ||
          Math.hypot(neighbor.x - barrel.x, neighbor.z - barrel.z) > 7.8 * (oil ? 1.55 : 1)) continue;
      neighbor.fuseTimer = delay;
      delay += barrel.chainDelay;
    }

    this.spawnVfx(barrel.x, 0.85, barrel.z, 0xff772d, radius, 0.65, 'oil_blast');
    this.spawnVfx(barrel.x, 0.12, barrel.z, 0xffbf5e, radius, 0.45, 'ring');
    this.shake = Math.max(this.shake, 0.85);
    this.callbacks.onSfx?.('boom');
    if (this.stage.id === 3) this.playWaterVoice();
    this.callbacks.onOilBlast?.(barrel.x, barrel.z);
    return true;
  }

  private igniteOilNear(x: number, z: number, radius: number): void {
    for (const barrel of this.oilBarrels) {
      if (!barrel.detonated && barrel.fuseTimer === null && Math.hypot(barrel.x - x, barrel.z - z) <= radius) {
        this.detonateOilBarrel(barrel.id);
      }
    }
  }

  private updateOilBarrels(dt: number): void {
    const ready: OilBarrel[] = [];
    for (const barrel of this.oilBarrels) {
      if (barrel.fuseTimer === null) continue;
      barrel.fuseTimer -= dt;
      if (barrel.fuseTimer <= 1e-9) ready.push(barrel);
    }
    for (const barrel of ready) this.detonateOilBarrel(barrel.id);
    if (!this.autoBattle) return;
    const target = this.oilBarrels.find(barrel => {
      if (barrel.detonated || barrel.fuseTimer !== null) return false;
      let clustered = 0;
      for (const enemy of this.enemies) {
        if (enemy.hp > 0 && enemy.charmTimer <= 0 &&
            Math.hypot(enemy.x - barrel.x, enemy.z - barrel.z) <= barrel.radius && ++clustered >= 3) return true;
      }
      return false;
    });
    if (target) this.detonateOilBarrel(target.id);
  }
  // @wardspire/core deterministic foundations
  grid!: Grid;
  simulation!: Simulation;
  towerManager!: WardspireTowerManager;
  replayRecorder!: ReplayRecorder;
  waterNav!: WaterNav;
  pathsById: Map<string, Path> = new Map();

  meta: MetaProgress;
  generalId: GeneralId = 'baiqi';

  get heroWeaponId(): HeroWeaponId {
    const equipped = this.meta.equippedWeapon;
    return isHeroWeaponId(equipped) && (this.meta.weaponCustomized || equipped !== 'goujian_sword')
      ? equipped : GENERAL_DEFAULT_WEAPONS[this.generalId];
  }

  setHeroWeapon(id: HeroWeaponId): boolean {
    if (!isHeroWeaponId(id)) return false;
    this.meta.equippedWeapon = id;
    this.meta.weaponCustomized = true;
    return true;
  }
  levelId = 1;
  mode: BattleMode = 'campaign';
  activeMutators: DailyMutator[] = [];
  stage: CampaignStage = getCampaignStage(1);
  private callbacks: War3DCallbacks;

  // Game resources & royal keep
  gold = 42;
  keepHp = 1000;
  keepMaxHp = 1000;
  cityLevel = 1;
  siegePromptDismissed = false;
  siegeReadyNotified = false;
  siegeFocusCampId: string | null = null;
  siegeCaptureHoldTimer = 0;

  get playerFactionChar(): string {
    return { baiqi: '秦', sunbin: '齊', limu: '趙' }[this.generalId];
  }

  focusCameraHome(): void {
    this.siegeFocusCampId = null;
    this.siegeCaptureHoldTimer = 0;
  }

  focusCameraOnCamp(campId: string): void {
    this.siegeFocusCampId = campId;
  }

  private ledSiege = false;
  private passiveGoldBank = 0;
  private homeTaxBank = 0;
  private taxTimer = 0;
  private endlessOccupationTimer = 0;
  private garrisonRotation = 0;
  private taxTicks: TaxTick[] = [];
  keepHitFlash = 0;

  // Hero & controls
  hero: HeroState = {
    x: 0,
    z: 4.5,
    y: 0,
    yaw: 0,
    hp: 320,
    maxHp: 320,
    attackCd: 0,
    shieldTimer: 0,
    speedBoostTimer: 0,
    swingFlash: 0,
    moveTargetX: null,
    moveTargetZ: null
  };
  inputMoveX = 0;
  inputMoveZ = 0;

  // World entities
  pads: BuildPad[] = [];
  camps: EnemyCamp[] = [];
  enemies: EnemyUnit[] = [];
  enemyByEntityId: Map<string, EnemyUnit> = new Map();
  allies: AllyUnit[] = [];
  private readonly enemyGrid = new SpatialHashGrid<EnemyUnit>(4);
  private readonly allyGrid = new SpatialHashGrid<AllyUnit>(4);
  private readonly standardGrid = new SpatialHashGrid<EnemyUnit>(5.2);
  private readonly enemyNeighbors: EnemyUnit[] = [];
  private readonly defenseTargets: EnemyUnit[] = [];
  private readonly crowdGrid = new SpatialHashGrid<EnemyUnit | AllyUnit>(CROWD_CELL_SIZE);
  private readonly enemySnapshots = new Map<string, EnemySnapshot>();
  private enemyGridDirty = true;
  private enemyGridPopulated = false;
  private readonly activeStandards: EnemyUnit[] = [];
  private readonly crowdCellX = new Int32Array(SPATIAL_GRID_MIN_UNITS);
  private readonly crowdCellZ = new Int32Array(SPATIAL_GRID_MIN_UNITS);
  coins: CoinDrop[] = [];
  projectiles: Projectile3D[] = [];
  fireOxen: FireOx[] = [];
  vfx: VfxBurst[] = [];
  treasureChests: TreasureChest3D[] = [];
  feverTimer = 0;
  baiqiBloodlustStacks = 0;
  keepShieldEnergy = 0;
  sunbinCastCount = 0;
  forgeLevel = 0;
  armyFeastTimer = 0;
  hitstopTimer = 0;
  slowMoTimer = 0;
  grandSiegeMusicTimer = 0;
  endlessMutator: EndlessMutator | null = null;
  taxCaravans: TaxCaravan[] = [];
  shoutEvents: ShoutEvent[] = [];

  get forgeCost(): number { return 40 + this.forgeLevel * 20; }
  get forgeAttackMultiplier(): number { return 1 + this.forgeLevel * 0.12; }
  get forgeRecruitHealthMultiplier(): number { return 1 + this.forgeLevel * 0.10; }

  private queueShout(event: ShoutEvent): void {
    this.shoutEvents.push(event);
    if (this.shoutEvents.length > 2) this.shoutEvents.shift();
  }

  private shout(phase: 0 | 1 | 2): void {
    this.queueShout({ text: `「${phaseOne.battleCries[this.generalId][phase]}」` });
  }

  consumeShoutEvents(): ShoutEvent[] {
    return this.shoutEvents.splice(0);
  }

  allySpeedMultiplier(a: AllyUnit): number {
    const feast = this.armyFeastTimer > 0 ? 1.2 : 1;
    if (this.generalId !== 'limu') return feast;
    if (a.unitClass === 'cavalry' || a.unitClass === 'chariot') return feast * 1.25;
    const foot = a.unitClass !== 'siege_ram' && a.unitClass !== 'siege_tower';
    return feast * (foot && Math.hypot(a.x - this.hero.x, a.z - this.hero.z) <= 9.5 ? 1.18 : 1);
  }

  allyAttackMultiplier(a: AllyUnit): number {
    const mounted = a.unitClass === 'cavalry' || a.unitClass === 'chariot';
    const lv1Infantry = a.unitClass === 'halberdier' && !a.isElite;
    const limuMult = this.generalId === 'limu'
      ? (mounted ? 1.35 : lv1Infantry ? 1.15 : 1)
      : 1;
    const stratMult = this.towerOverdriveTimer > 0 ? 1 + this.stratagemAllyDmgBonus : 1;
    return this.forgeAttackMultiplier * limuMult * stratMult;
  }

  private damageKeep(amount: number): void {
    if (this.keepInvulnTimer > 0) return;
    if (this.edict('keep_aegis')) amount *= 0.7;
    const absorbed = Math.min(this.keepShieldEnergy, amount);
    this.keepShieldEnergy -= absorbed;
    this.keepHp = Math.max(0, this.keepHp - (amount - absorbed));
  }

  damageHero(amount: number): void {
    if (this.ended || this.heroRespawnTimer > 0 || this.hero.shieldTimer > 0 || !Number.isFinite(amount) || amount <= 0) return;
    const armor = HERO_WEAPON_MAP[this.heroWeaponId].armorBonus;
    const effective = amount * (1 - armor) * (this.edict('keep_aegis') ? 0.85 : 1);
    this.hero.hp = Math.max(0, this.hero.hp - effective);
    if (this.hero.hp <= 0) {
      this.hero.hp = 0;
      this.heroRespawnTimer = 8;
      this.hero.moveTargetX = null;
      this.hero.moveTargetZ = null;
      this.autoPlanWaypoints = [];
      this.hero.x = 0;
      this.hero.z = 4.8;
      this.spawnVfx(this.hero.x, 1.0, this.hero.z, 0xff4938, 3.6, 0.6, 'ring');
      this.callbacks.onSfx?.('alarm');
      this.callbacks.onToast?.('主公重伤', '主公负伤撤回王城休整，8 秒后重返沙场！');
    }
  }

  private bloodlustHeal(damage: number): void {
    const baiqi = this.generalId === 'baiqi';
    const steal = (baiqi ? 0.04 : 0) + (this.activeSynergies.has('blood_asura') ? 0.12 : 0);
    this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + damage * steal);
    if (baiqi) this.keepShieldEnergy = Math.min(this.keepMaxHp, this.keepShieldEnergy + damage * 0.04);
  }

  private triggerSunbinChain(): void {
    if (this.generalId !== 'sunbin' || ++this.sunbinCastCount % 2 !== 0) return;
    const targets = [
      ...this.enemies.filter(e => e.hp > 0 && e.charmTimer <= 0).map(enemy => ({ enemy, camp: undefined, x: enemy.x, z: enemy.z })),
      ...this.camps.filter(c => !c.destroyed).map(camp => ({ enemy: undefined, camp, x: camp.x, z: camp.z }))
    ];
    const distance = (p: SiegePoint) => Math.hypot(p.x - this.hero.x, p.z - this.hero.z);
    targets.sort((a, b) => distance(a) - distance(b));
    const damage = 115 * this.getMods().heroAtk;
    for (let i = 0; i < 3 && targets.length > 0; i++) {
      const target = targets[i % targets.length];
      this.launchProjectile('lightning', target.x - 0.8 + i * 0.8, 9 + i, target.z, target.x, target.z, 0x9deaff);
      if (target.enemy) this.queueEnemyDamage(target.enemy, damage);
      if (target.camp) this.damageCamp(target.camp, damage);
    }
    this.callbacks.onSfx?.('crit');
    this.callbacks.onToast?.('奇谋天雷', '天雷连锁！');
  }

  // Active state
  wave = 0;
  waveActive = false;
  prepTimer = 9;
  spawnQueue: Array<{ delay: number; campId: string; archetype: EnemyArchetype }> = [];
  spawnElapsed = 0;
  counterAttackMode = false; // Toggle: ALL allies charge out to smash Enemy Camps!
  selectedPadId: string | null = null;
  paused = false;
  awaitingDraft = false;
  ended = false;
  victory = false;
  get phase(): 'battle' | 'victory' | 'defeat' {
    return this.ended ? (this.victory ? 'victory' : 'defeat') : 'battle';
  }
  speedMult = 1;
  time = 0;
  shake = 0;

  // 36 Stratagems & Hero Musou runtime
  grandSiegeCd = 0;
  tacticCooldowns: Record<string, number> = {};
  private siegeVfxEvents: SiegeVfxEvent[] = [];
  private siegeImpacts: { remaining: number; apply: () => void }[] = [];
  private siegeZones: { kind: 'logs' | 'oil' | 'traps' | 'flood' | 'caltrops'; road: SiegePoint[]; time: number; duration: number; camp?: EnemyCamp; trapHits?: Set<number>; logPushed?: Set<number> }[] = [];
  private enemyWaterRoutes = new Map<string, WaterPoint[][]>();
  private caravanWaterRoutes = new Map<string, WaterPoint[]>();
  private siegeRoads = new Map<string, SiegePoint[]>();
  private nextSiegeOrder = 0;
  private siegeSmokeTimer = 0;
  private siegePowerTimer = 0;
  private siegeBarrierTimer = 0;
  keepInvulnTimer = 0;
  heroRespawnTimer = 0;
  stratagemCooldowns: Record<string, number> = {};
  towerOverdriveTimer = 0;
  private stratagemTowerRateMult = 1;
  private stratagemTowerDmgBonus = 0;
  private stratagemAllyDmgBonus = 0;
  private stratagemTowerRangeBonus = 0;
  private stratagemCritBonus = 0;
  private stratagemCritMult = 1;
  private stratagemArmorPierceTimer = 0;
  private stratagemHeroAtkTimer = 0;
  private stratagemHeroAtkBonus = 0;
  private stratagemAtkSpeedTimer = 0;
  private stratagemAtkSpeedBonus = 0;
  private stratagemSpeedBoostMult = 1.45;
  private stratagemCritTimer = 0;
  doubleLootTimer = 0;
  globalFearTimer = 0;
  heroRage = 55;
  killCombo = 0;
  killComboTimer = 0;
  activeBosses: BossHudEntry[] = [];
  activeBoss: { name: string; hp: number; maxHp: number } | null = null;

  // Autonomous Commander, Auto-Upgrade Steward & Path-Planning AI (ON by default!)
  autoBattle = true;
  manualStance: ManualArmyStance = 'follow';
  manualOrderPulse: WaterPoint | null = null;
  manualRallyPoint: { x: number; z: number } | null = null;
  manualTargetCampId: string | null = null;
  autoUpgrade = true;
  manualOverrideTimer = 0;
  autoIntentText = '巡城备战 · 搜集刀币';
  autoPlanWaypoints: Array<{ x: number; z: number }> = [];
  private autoTargetPadId: string | null = null;
  private autoTargetPadKind: PadBuildingKind | null = null;
  private autoDecisionCd = 0;
  private autoUpgradeCd = 1.6;

  // 100 Allusions active run deck + bond counts
  activeAllusions: WarringAllusion[] = [];
  bondCounts: Record<AllusionBond, number> = {
    military: 0,
    defense: 0,
    economy: 0,
    scheme: 0,
    hegemon: 0
  };

  stats: Battle3DStats = {
    elapsed: 0,
    ticks: 0,
    wave: 0,
    enemiesSlain: 0,
    campsDestroyed: 0,
    totalCamps: 0,
    towersBuilt: 0,
    coinsCollected: 0,
    stratagemsUsed: 0,
    allusionsPicked: 0
  };

  private nextId = 1;
  private rng = 2026;
  private tickAcc = 0;
  private stepping = false;
  private pendingVictory = false;
  private pendingCommands: SimulationCommand[] = [];

  constructor(meta: MetaProgress, callbacks: War3DCallbacks = {}) {
    this.meta = meta;
    this.callbacks = callbacks;
    this.startNewRun('baiqi', meta);
  }

  setSeed(seed: number): void {
    this.rng = (Math.floor(seed) || 1) >>> 0;
  }

  rand(): number {
    let t = (this.rng += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private fisherYatesShuffle<T>(items: readonly T[]): T[] {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  private rollAllusionDraft(count = 3): WarringAllusion[] {
    const pickedIds = new Set(this.activeAllusions.map(a => a.id));
    const pool = ALLUSIONS_100.filter(a => !pickedIds.has(a.id));
    if (pool.length <= count) return this.fisherYatesShuffle(pool);

    // Wave-scaled rarity weights (#112)
    const weights: Record<AllusionRarity, number> =
      this.wave <= 2
        ? { 良策: 55, 奇谋: 30, 国士: 12, 天命: 3 }
        : this.wave <= 4
          ? { 良策: 35, 奇谋: 35, 国士: 22, 天命: 8 }
          : { 良策: 20, 奇谋: 32, 国士: 30, 天命: 18 };

    const discovered = new Set(this.meta.discoveredAllusions || []);
    const remaining = [...pool];
    const selected: WarringAllusion[] = [];

    const pickWeighted = (candidates: WarringAllusion[]): WarringAllusion | undefined => {
      if (candidates.length === 0) return undefined;
      let total = 0;
      for (const item of candidates) total += weights[item.rarity] ?? 10;
      let roll = this.rand() * total;
      for (const item of candidates) {
        roll -= weights[item.rarity] ?? 10;
        if (roll <= 0) return item;
      }
      return candidates[candidates.length - 1];
    };

    // 60% guarantee of including at least 1 undiscovered NEW allusion when available (#112)
    const undiscovered = remaining.filter(a => !discovered.has(a.id));
    if (undiscovered.length > 0 && this.rand() < 0.6) {
      const newCard = pickWeighted(undiscovered);
      if (newCard) {
        selected.push(newCard);
        const idx = remaining.indexOf(newCard);
        if (idx >= 0) remaining.splice(idx, 1);
      }
    }

    while (selected.length < count && remaining.length > 0) {
      const chosen = pickWeighted(remaining);
      if (!chosen) break;
      selected.push(chosen);
      const idx = remaining.indexOf(chosen);
      if (idx >= 0) remaining.splice(idx, 1);
    }

    return this.fisherYatesShuffle(selected);
  }

  getMods() {
    const rank = getPlayerRank(this.meta).current;
    const g = GENERAL_PROFILES[this.generalId];
    const tech = this.meta.techLevels;
    const relic = computeRelicTotals(this.meta.relicLevels);
    const milestoneAtk = computeAllusionMilestoneBonus(this.meta).armyAtkBonus;
    // Smooth diminishing returns above +120% relic stacks (#067)
    const softRelic = (val: number, threshold = 1.2): number =>
      val <= threshold ? val : threshold + Math.log1p((val - threshold) * 2) * 0.5;
    const relicHeroAtk = softRelic(relic.heroAtk);
    const relicTowerDmg = softRelic(relic.towerDmg);
    const relicTowerRate = softRelic(relic.towerRate);
    const relicGoldGain = softRelic(relic.goldGain);

    let heroAtk = g.heroAtkMult * (1 + tech.heroMight * 0.12 + relicHeroAtk) + rank.atkBonus + milestoneAtk;
    let heroSpeed = g.heroSpeedMult;
    let towerDmg = 1 + tech.crossbowMastery * 0.12 + relicTowerDmg + rank.atkBonus + milestoneAtk;
    let towerRate = g.towerRateMult * (1 + tech.moziFortify * 0.08 + relicTowerRate);
    let towerRange = 1;
    let buildDiscount = 0;
    let goldGain = g.goldMult * (1 + tech.shangYangTax * 0.12 + relicGoldGain) + rank.goldBonus;
    let allyPower = 1 + tech.heroMight * 0.12 + relicHeroAtk * 0.6 + milestoneAtk;
    let stratagemCd = (this.generalId === 'sunbin' ? 0.18 : 0) + relic.stratagemCd;
    let critChance = 0.08 + relic.critChance;
    let critDmgBonus = relic.critDmgBonus;
    const stratagemPowerBonus = relic.stratagemPowerBonus;
    let burnBonus = 0;

    // Daily / Weekly Challenge Mutators!
    for (const mut of this.activeMutators) {
      if (mut.heroAtkMult) heroAtk *= mut.heroAtkMult;
      if (mut.towerRateMult) towerRate *= mut.towerRateMult;
      if (mut.goldMult) goldGain *= mut.goldMult;
      if (mut.stratagemCdBonus) stratagemCd += mut.stratagemCdBonus;
    }

    // 15-Kill FEVER MODE (战意沸腾)!
    if (this.feverTimer > 0) {
      towerRate *= 1.45;
      heroSpeed *= 1.2;
      goldGain *= 1.5;
      critChance += 0.25;
    }

    for (const a of this.activeAllusions) {
      if (a.mod.heroAtk) heroAtk += a.mod.heroAtk;
      if (a.mod.heroSpeed) heroSpeed += a.mod.heroSpeed;
      if (a.mod.towerDmg) towerDmg += a.mod.towerDmg;
      if (a.mod.towerRate) towerRate += a.mod.towerRate;
      if (a.mod.towerRange) towerRange += a.mod.towerRange;
      if (a.mod.buildDiscount) buildDiscount += a.mod.buildDiscount;
      if (a.mod.goldGain) goldGain += a.mod.goldGain;
      if (a.mod.allyPower) allyPower += a.mod.allyPower;
      if (a.mod.stratagemCd) stratagemCd += a.mod.stratagemCd;
      if (a.mod.critChance) critChance += a.mod.critChance;
      if (a.mod.burnBonus) burnBonus += a.mod.burnBonus;
    }

    // Bond Synergies! (2-piece early mini-bond + 3-piece & 6-piece major breakpoints)
    if (this.bondCounts.military >= 3) {
      heroAtk += 0.25;
      allyPower += 0.25;
    } else if (this.bondCounts.military >= 2) {
      heroAtk += 0.10;
      allyPower += 0.10;
    }
    if (this.bondCounts.defense >= 3) towerRate += 0.25;
    else if (this.bondCounts.defense >= 2) towerRate += 0.10;
    if (this.bondCounts.economy >= 3) goldGain += 0.35;
    else if (this.bondCounts.economy >= 2) goldGain += 0.12;
    if (this.bondCounts.economy >= 6) buildDiscount += 0.25;
    if (this.bondCounts.scheme >= 3) stratagemCd += 0.25;
    else if (this.bondCounts.scheme >= 2) stratagemCd += 0.12;
    if (this.bondCounts.hegemon >= 6) {
      heroAtk += 0.3;
      towerDmg += 0.3;
      allyPower += 0.3;
    } else if (this.bondCounts.hegemon >= 2) {
      heroAtk += 0.08;
      towerDmg += 0.08;
      allyPower += 0.08;
    }

    if (this.towerOverdriveTimer > 0) {
      towerRate *= Math.max(1, this.stratagemTowerRateMult);
      towerDmg *= 1 + this.stratagemTowerDmgBonus;
      towerRange *= 1 + this.stratagemTowerRangeBonus;
      heroAtk *= 1.2 + this.stratagemTowerDmgBonus * 0.35;
      critChance += this.stratagemCritBonus;
      if (this.stratagemCritMult > 1) {
        critDmgBonus += Math.max(0, this.stratagemCritMult - 1.85);
      }
    }
    if (this.stratagemCritTimer > 0) {
      critChance += 0.2;
    }
    if (this.stratagemHeroAtkTimer > 0) {
      heroAtk *= 1 + this.stratagemHeroAtkBonus;
    }
    if (this.hero.speedBoostTimer > 0) {
      heroSpeed *= this.stratagemSpeedBoostMult;
    }
    if (this.doubleLootTimer > 0) {
      goldGain *= 2.0;
    }

    return {
      heroAtk: heroAtk * this.forgeAttackMultiplier * (this.generalId === 'baiqi' ? 1 + this.baiqiBloodlustStacks * 0.025 : 1),
      heroSpeed: heroSpeed * (this.activeSynergies.has('blood_asura') ? 1.35 : 1),
      towerDmg: towerDmg * this.forgeAttackMultiplier,
      towerRate: towerRate * (this.siegeSmokeTimer > 0 ? 1.35 : 1),
      towerRange,
      buildDiscount: Math.min(0.5, buildDiscount),
      goldGain,
      allyPower: allyPower * this.cityArmyMultiplier,
      stratagemCd: Math.min(0.6, stratagemCd),
      critChance: Math.min(0.75, critChance),
      critDmgBonus,
      stratagemPowerBonus,
      burnBonus
    };
  }

  startNewRun(
    generalId: GeneralId,
    metaOverride?: MetaProgress,
    levelId = 1,
    mode: BattleMode = 'campaign',
    dailyMutators: DailyMutator[] = [],
    seed?: number
  ): void {
    if (seed !== undefined && Number.isFinite(seed)) {
      this.setSeed(seed);
    }
    if (metaOverride) this.meta = metaOverride;
    this.generalId = generalId;
    this.mode = mode;
    this.activeMutators = [...dailyMutators];
    this.stage = getCampaignStage(levelId);
    this.levelId = this.stage.id;
    this.issuedKeepAlert = false;
    this.lastWaveAlert = 0;

    this.enemies = [];
    for (const corpse of this.enemyCorpses) corpse.diedAt = -Infinity;
    this.nextCorpse = 0;
    this.enemyByEntityId.clear();
    this.enemyGrid.clear();
    this.enemyGridPopulated = false;
    this.enemyGridDirty = true;
    this.enemySnapshots.clear();
    this.allyGrid.clear();
    this.standardGrid.clear();
    this.activeStandards.length = 0;
    this.crowdGrid.clear();
    this.enemyNeighbors.length = this.defenseTargets.length = 0;
    this.allies = [];
    this.coins = [];
    this.projectiles = [];
    this.fireOxen = [];
    this.vfx = [];
    this.treasureChests = [];
    this.feverTimer = 0;
    this.baiqiBloodlustStacks = this.keepShieldEnergy = this.sunbinCastCount = 0;
    this.armyFeastTimer = this.forgeLevel = this.hitstopTimer = this.slowMoTimer = this.grandSiegeMusicTimer = 0;
    this.endlessMutator = null;
    this.taxCaravans.length = this.shoutEvents.length = 0;
    this.shout(0);
    this.pendingCommands = [];
    this.activeAllusions = [];
    this.preBattleBriefingHold = false;
    this.garrisonReinforcementTimer = null;
    this.supplyCutActive = false;
    this.activeEdicts.clear();
    this.activeSynergies.clear();
    this.allyFinishes.clear();
    this.towerFinishes.clear();
    this.fireFields.length = 0;
    this.flareTimer = 0;
    this.frostTimer = 0;
    this.untilFrost = 16;
    this.warDrumTimer = 0;
    this.pendingEdictChoices = null;
    this.enemySupplyConvoy = null;
    this.stageTrapCooldown = 0;
    this.coinPickups = 0;
    this.stageWaterVoiceAt = -Infinity;
    this.bondCounts = { military: 0, defense: 0, economy: 0, scheme: 0, hegemon: 0 };
    this.stratagemCooldowns = {};
    this.tacticCooldowns = {};
    this.grandSiegeCd = this.nextSiegeOrder = this.siegeSmokeTimer = this.siegePowerTimer = this.siegeBarrierTimer = 0;
    this.keepInvulnTimer = this.heroRespawnTimer = 0;
    this.stratagemTowerRateMult = 1;
    this.stratagemTowerDmgBonus = this.stratagemAllyDmgBonus = this.stratagemTowerRangeBonus = 0;
    this.stratagemCritBonus = 0;
    this.stratagemCritMult = 1;
    this.stratagemArmorPierceTimer = this.stratagemHeroAtkTimer = this.stratagemHeroAtkBonus = 0;
    this.stratagemAtkSpeedTimer = this.stratagemAtkSpeedBonus = this.stratagemCritTimer = 0;
    this.stratagemSpeedBoostMult = 1.45;
    this.siegeVfxEvents.length = this.siegeImpacts.length = this.siegeZones.length = 0;
    this.siegeRoads.clear();
    this.enemyWaterRoutes.clear();
    this.caravanWaterRoutes.clear();

    this.wave = 0;
    this.waveActive = false;
    this.prepTimer = this.stage.pacing?.initialPrep ?? 5;
    this.spawnQueue = [];
    this.spawnElapsed = 0;
    this.counterAttackMode = false;
    this.cityLevel = 1;
    this.siegePromptDismissed = this.siegeReadyNotified = this.ledSiege = false;
    this.focusCameraHome();
    this.passiveGoldBank = this.homeTaxBank = this.taxTimer = this.endlessOccupationTimer = this.garrisonRotation = 0;
    this.taxTicks.length = 0;
    this.selectedPadId = null;
    this.paused = false;
    this.speedMult = 1;
    this.inputMoveX = this.inputMoveZ = 0;
    this.pendingVictory = false;
    this.awaitingDraft = false;
    this.ended = false;
    this.victory = false;
    this.time = 0;
    this.shake = 0;
    this.tickAcc = 0;
    this.towerOverdriveTimer = 0;
    this.doubleLootTimer = 0;
    this.globalFearTimer = 0;
    this.heroRage = 55;
    this.killCombo = 0;
    this.killComboTimer = 0;
    this.activeBosses = [];
    this.activeBoss = null;
    this.autoBattle = true;
    this.manualOrderPulse = null;
    this.manualStance = 'follow';
    this.manualRallyPoint = null;
    this.manualTargetCampId = null;
    this.manualOverrideTimer = 0;
    this.autoIntentText = '智能规划：搜集刀币与抢筑高台';
    this.autoPlanWaypoints = [];
    this.autoTargetPadId = null;
    this.autoTargetPadKind = null;
    this.autoDecisionCd = 0;
    this.autoUpgradeCd = 1.6;

    const tech = this.meta.techLevels;
    const relic = computeRelicTotals(this.meta.relicLevels);
    const mutGoldBonus = this.activeMutators.reduce((a, m) => a + (m.startGoldBonus || 0), 0);
    this.gold = this.stage.startGold + tech.shangYangTax * 15 + mutGoldBonus;
    this.keepMaxHp = 1000 + tech.moziFortify * 150 + relic.keepHp + (generalId === 'limu' ? 200 : 0);
    this.keepHp = this.keepMaxHp;
    this.keepHitFlash = 0;

    const heroMaxHp = 420 + this.stage.id * 8 + tech.moziFortify * 20;
    this.hero = {
      x: 0,
      z: 5.2,
      y: 0,
      yaw: 0,
      hp: heroMaxHp,
      maxHp: heroMaxHp,
      attackCd: 0,
      shieldTimer: 0,
      speedBoostTimer: 0,
      swingFlash: 0,
      moveTargetX: null,
      moveTargetZ: null
    };

    this.stats = {
      elapsed: 0,
      ticks: 0,
      wave: 0,
      enemiesSlain: 0,
      campsDestroyed: 0,
      totalCamps: this.stage.camps.length,
      towersBuilt: 0,
      coinsCollected: 0,
      stratagemsUsed: 0,
      allusionsPicked: 0
    };

    // 1. Build Wardspire 24x24 Discrete Elevation Grid (z = 0..3) from Stage config
    const elevations = new Array<number>(GRID_SIZE * GRID_SIZE).fill(1);
    for (let gy = 0; gy < GRID_SIZE; gy++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        const dCenter = Math.hypot(gx - 11.5, gy - 11.5);
        let z = 1;
        if (dCenter <= 3.0) z = 2;
        if (this.stage.hasRiver && gx + gy >= 28 && gx <= 12 && gy >= 16) z = 0;
        elevations[gy * GRID_SIZE + gx] = z;
      }
    }

    for (const p of this.stage.pads) {
      elevations[p.gy * GRID_SIZE + p.gx] = p.elevation;
    }

    const gridRes = createGrid({ width: GRID_SIZE, height: GRID_SIZE, elevations });
    if (!gridRes.ok) throw new Error(`Wardspire createGrid error: ${gridRes.error.code}`);
    this.grid = gridRes.value;
    this.towerManager = new WardspireTowerManager(this.grid);
    this.replayRecorder = new ReplayRecorder(TICKS_PER_SECOND);

    this.pads = this.stage.pads.map((p) => {
      const w = gridToWorld(p.gx, p.gy);
      return {
        ...p,
        x: w.x,
        z: w.z,
        kind: null,
        level: 0,
        wardspireTowerId: null,
        standProgress: 0,
        fireFlash: 0,
        shotCooldown: 0,
        aimYaw: 0,
        trainIndex: 0,
        investedGold: 0,
        farmBurstClaimed: false,
        totalKills: 0
      };
    });

    // 2. Stage-specific Outer Warring States Siege Camps (2..4 destructible camps!)
    this.camps = this.stage.camps.map((c) => {
      const w = gridToWorld(c.gx, c.gy);
      return {
        id: c.id,
        name: c.name,
        factionShort: c.factionShort,
        color: c.color,
        roadId: c.roadId,
        gx: c.gx,
        gy: c.gy,
        x: w.x,
        z: w.z,
        hp: c.hp,
        maxHp: c.hp,
        destroyed: false,
        captured: false,
        campShielded: this.mode === 'campaign',
        garrisonTimer: 0,
        tributeBank: 0,
        hitFlash: 0,
        nextVolley: 0,
        gateBreached: false,
        preferredUnit: c.preferredUnit
      };
    });

    // 3. Build Validated Wardspire Paths with distance-proportional segmentLengths
    this.pathsById.clear();
    const paths: Path[] = [];
    for (const c of this.stage.camps) {
      const segLens: number[] = [];
      for (let i = 0; i < c.waypoints.length - 1; i++) {
        const a = c.waypoints[i];
        const b = c.waypoints[i + 1];
        segLens.push(Math.max(250, Math.round(Math.hypot(b.x - a.x, b.y - a.y) * 320)));
      }
      const pRes = createPath(this.grid, {
        id: c.roadId,
        cells: c.waypoints,
        segmentLengths: segLens
      });
      if (!pRes.ok) throw new Error(`Wardspire createPath failed: ${pRes.error.code}`);
      this.pathsById.set(c.roadId, pRes.value);
      this.siegeRoads.set(c.roadId, [{ x: 0, z: 0 }, ...c.waypoints.map(cell => gridToWorld(cell.x, cell.y)).reverse()]);
      paths.push(pRes.value);
    }

    this.waterNav = buildWaterNav(this.stage, paths.map(path => path.waypoints.map(p => gridToWorld(p.x, p.y))));
    this.oilBarrels = this.mode === 'campaign' ? this.narrative.barrels.map(({ id, x, z }) => ({
      id, ...this.dryPoint({ x, z }), radius: 6.2, damage: 180, detonated: false, fuseTimer: null, chainDelay: 0.18
    })) : [];
    if (this.waterNav.regions.length) {
      // Keep Wardspire's path distances and arrival timing. Only the world-space
      // interpolation of a segment changes when it meets a bank.
      for (const path of paths) {
        const road = path.waypoints.map(p => this.dryPoint(gridToWorld(p.x, p.y)));
        this.enemyWaterRoutes.set(path.id, road.slice(1).map((end, i) => [road[i], ...this.waterRoute(road[i], end)]));
        const home = { x: 0, z: 0 };
        const returnRoad = [home, ...road.slice().reverse()];
        this.caravanWaterRoutes.set(path.id, [home, ...returnRoad.slice(1).flatMap((end, i) => this.waterRoute(returnRoad[i], end))]);
      }
    }

    const simRes = createSimulation({
      grid: this.grid,
      paths,
      ticksPerSecond: TICKS_PER_SECOND
    });
    if (!simRes.ok) throw new Error(`Wardspire createSimulation failed: ${simRes.error.code}`);
    this.simulation = simRes.value;

    // Give player 1 starter high-ground Crossbow Tower + welcome golden coins + 1 starter Golden Chest!
    this.buildOrUpgradePad(this.pads[0].id, 'crossbow', true);
    this.dropCoins(0, 3.2, 6, 2);
    this.spawnTreasureChest();

    // Daily / Weekly Mutator: free starting allusions (Fisher-Yates shuffled)!
    const freeAllusions = this.activeMutators.reduce((a, m) => a + (m.freeAllusions || 0), 0);
    if (freeAllusions > 0) {
      const picks = this.fisherYatesShuffle(ALLUSIONS_100).slice(0, freeAllusions);
      for (const a of picks) this.pickAllusion(a.id);
      this.awaitingDraft = false;
      this.prepTimer = this.stage.pacing?.initialPrep ?? 5;
    }

    const modeTag =
      this.mode === 'weekly'
        ? '周赛秘境'
        : this.mode === 'daily'
          ? '今日奇局'
          : this.mode === 'endless'
            ? '无尽烽火'
            : `第${this.stage.id}关`;
    const mutNames = this.activeMutators.map((m) => m.name).filter(Boolean).join(' × ');
    this.callbacks.onToast?.(
      modeTag,
      this.mode === 'weekly'
        ? (mutNames ? `🏆 周赛词缀生效：${mutNames}！` : `🏆 周赛秘境：${this.stage.name}`)
        : this.mode === 'daily'
          ? (mutNames ? `🗓️ 词条生效：${mutNames}！` : `🗓️ 今日奇局：${this.stage.name}`)
          : this.mode === 'endless'
            ? '♾️ 无尽守城模式：敌营无限再生，冲击最高波次与海量虎符！'
            : `【${this.stage.name}】${this.stage.subtitle}`
    );
    this.emitDialogue('pre_battle', this.narrative.pre_battle);
  }

  setAutoUpgrade(enabled: boolean): void {
    this.autoUpgrade = enabled;
    this.callbacks.onSfx?.('ui');
    this.callbacks.onToast?.('自动筑城', enabled ? '已开启自动筑城与征兵' : '已关闭自动筑城（保留刀币手动建造）');
  }

  toggleAutoUpgrade(): boolean {
    this.setAutoUpgrade(!this.autoUpgrade);
    return this.autoUpgrade;
  }

  getTowerEffectiveStats(
    pad: BuildPad,
    level = Math.max(1, pad.level || 1),
    kindOverride?: PadBuildingKind
  ): TowerEffectiveStats {
    const kind = kindOverride ?? pad.kind ?? pad.allowedKinds[0];
    const lv = clamp(Math.round(level), 1, 3);
    const mods = this.getMods();
    const elev = computeElevationAdvantage(pad.elevation, 1);
    const mohistElevMult = this.bondCounts.defense >= 6 && pad.elevation >= 2
      ? 1 + (elev.damageMultiplier - 1) * 2
      : elev.damageMultiplier;

    if (kind === 'crossbow' || kind === 'catapult' || kind === 'beacon') {
      const base = TOWER_BASE_STATS[kind];
      const shots = kind === 'crossbow' ? lv + (this.wave >= 4 ? 1 : 0) : 1;
      const damage = Math.max(1, Math.round((base.damage + (lv - 1) * base.damagePerLevel) * mohistElevMult * mods.towerDmg));
      const cdTicks = Math.max(5, Math.round((base.cooldownTicks - (lv - 1) * 2) / Math.max(0.25, mods.towerRate)));
      const intervalSec = Number((cdTicks / TICKS_PER_SECOND).toFixed(2));
      const dps = Number(((damage * shots) / Math.max(0.1, intervalSec)).toFixed(1));
      const rangeWorld = Number(((base.rangeCells + (lv - 1) * 0.65) * mods.towerRange * elev.rangeMultiplier * CELL_WORLD).toFixed(1));
      const splashWorld = base.splashCells > 0
        ? Number(((base.splashCells + (lv - 1) * 0.32) * 1.15 * (kind === 'beacon' && this.edict('wildfire_beacon') ? 1.4 : 1) * CELL_WORLD).toFixed(1))
        : 0;
      const tag = kind === 'crossbow'
        ? `伤${damage}×${shots} · ${intervalSec}s`
        : kind === 'catapult'
          ? `炮伤${damage} · 溅射${splashWorld}格`
          : `灼伤${damage} · 减速破甲`;
      return { kind, level: lv, damage, shots, intervalSec, dps, rangeWorld, splashWorld, troopCap: 0, troopHp: 0, waveIncome: 0, goldPerSec: 0, summaryText: tag };
    }

    if (kind === 'ballista' || kind === 'flamethrower') {
      const flame = kind === 'flamethrower';
      const spec = SIEGE_TOWERS[flame ? 1 : 0];
      const shots = flame ? 5 : 3;
      const damage = Math.max(1, Math.round(spec.damage * (1 + (lv - 1) * 0.48) * mohistElevMult * mods.towerDmg));
      const intervalSec = Number((Math.max(0.25, (spec.interval * (1 - (lv - 1) * 0.10)) / Math.max(0.25, mods.towerRate))).toFixed(2));
      const dps = Number((damage / Math.max(0.1, intervalSec)).toFixed(1));
      const rangeWorld = Number(((spec.range + (lv - 1) * 1.2) * mods.towerRange * elev.rangeMultiplier).toFixed(1));
      const tag = flame ? `猛火${damage} · 扇燃${shots}敌` : `穿甲${damage} · 贯${shots}敌`;
      return { kind, level: lv, damage, shots, intervalSec, dps, rangeWorld, splashWorld: flame ? 2.4 : 0, troopCap: 0, troopHp: 0, waveIncome: 0, goldPerSec: 0, summaryText: tag };
    }

    if (kind === 'barracks') {
      const troopCap = BARRACKS_CAPACITY[lv - 1] ?? 3;
      const troopHp = Math.round((75 + lv * 30) * mods.allyPower * this.forgeRecruitHealthMultiplier * (this.edict('iron_vanguard') ? 1.45 : 1));
      return {
        kind, level: lv, damage: Math.round((14 + lv * 6) * mods.allyPower), shots: 1, intervalSec: 0.65, dps: 0,
        rangeWorld: 6, splashWorld: 0, troopCap, troopHp, waveIncome: 0, goldPerSec: 0,
        summaryText: `锐士${troopCap}名 · 血${troopHp}`
      };
    }

    // farm
    const harvestMult = mods.goldGain * (this.edict('gold_harvest') ? 1.5 : 1);
    const waveIncome = Math.round((4 + lv * 3) * (2 + lv) * harvestMult);
    const goldPerSec = Number((1.8 * lv * harvestMult).toFixed(1));
    return {
      kind: 'farm', level: lv, damage: 0, shots: 0, intervalSec: 0, dps: 0,
      rangeWorld: 0, splashWorld: 0, troopCap: 0, troopHp: 0, waveIncome, goldPerSec,
      summaryText: `+${goldPerSec}金/秒 · 波产${waveIncome}🪙`
    };
  }

  getPadCost(pad: BuildPad, kind?: PadBuildingKind): number | null {
    const k = pad.kind ?? kind;
    if (!k || pad.level >= 3) return null;
    const raw = PAD_CONFIGS[k].costs[pad.level];
    return Math.max(4, Math.round(raw * (1 - this.getMods().buildDiscount)));
  }

  buildOrUpgradePad(padId: string, kind?: PadBuildingKind, free = false): boolean {
    if (!this.canOrderSiege()) return false;
    const pad = this.pads.find((p) => p.id === padId);
    if (!pad) return false;
    const targetKind = pad.kind ?? kind ?? pad.allowedKinds[0];
    if (!pad.allowedKinds.includes(targetKind)) return false;

    const cost = this.getPadCost(pad, targetKind);
    if (cost === null) return false;
    if (!free && !this.canAfford(cost)) return false;

    const isWardspireTower =
      targetKind === 'crossbow' || targetKind === 'catapult' || targetKind === 'beacon';
    const isSiegeTower = targetKind === 'ballista' || targetKind === 'flamethrower';

    if (!pad.kind) {
      if (isWardspireTower) {
        const tid = `wt_${pad.id}_${this.nextId++}`;
        const initialMode: TargetingMode = targetKind === 'catapult' ? 'strongest' : 'first';
        const res = this.towerManager.deploy({
          id: tid,
          owner: 'player',
          kind: targetKind as GridTowerKind,
          cell: { x: pad.gx, y: pad.gy },
          level: 1,
          targeting: initialMode
        });
        if (!res.ok) return false;
        pad.wardspireTowerId = tid;
        pad.targetMode = initialMode;
      } else if (isSiegeTower) {
        pad.targetMode = targetKind === 'ballista' ? 'strongest' : 'first';
      }
      pad.kind = targetKind;
      pad.level = 1;
      if (targetKind === 'barracks') {
        this.spawnBarracksSquad(pad);
      } else if (targetKind === 'farm' && !pad.farmBurstClaimed) {
        pad.farmBurstClaimed = true;
        this.dropCoins(pad.x, pad.z, 5, 2);
      }
    } else {
      if (pad.wardspireTowerId && !this.towerManager.upgrade(pad.wardspireTowerId).ok) return false;
      pad.level += 1;
      if (targetKind === 'barracks') {
        this.spawnBarracksSquad(pad);
      } else if (targetKind === 'farm' && !pad.farmBurstClaimed) {
        pad.farmBurstClaimed = true;
        this.dropCoins(pad.x, pad.z, 6, 2);
      }
    }

    if (!free) {
      this.gold -= cost;
      pad.investedGold += cost;
    }
    pad.fireFlash = 1;
    pad.standProgress = 0;
    this.stats.towersBuilt += 1;
    this.spawnVfx(pad.x, pad.elevation * 0.8 + 0.5, pad.z, 0xffe07a, 2.4, 0.45, 'ring');
    if (!free) {
      this.callbacks.onSfx?.('build');
      const elev = computeElevationAdvantage(pad.elevation, 1);
      const pct = Math.round((elev.damageMultiplier - 1) * 100);
      this.callbacks.onToast?.(
        '筑城',
        `${pad.name}建成「${PAD_CONFIGS[targetKind].shortName} Lv.${pad.level}」${pct > 0 && (isWardspireTower || isSiegeTower) ? `（高地+${pct}%伤）` : ''}`
      );
    }
    return true;
  }

  getDemolitionRefund(pad: BuildPad): number {
    if (!pad.kind) return 0;
    return Math.floor(pad.investedGold * 0.75);
  }

  demolishPad(padId: string): number {
    const pad = this.pads.find(p => p.id === padId);
    if (!pad?.kind || this.ended || this.paused || this.awaitingDraft) return 0;
    const refund = this.getDemolitionRefund(pad);
    if (pad.wardspireTowerId) this.towerManager.remove(pad.wardspireTowerId);
    for (const troop of this.allies) {
      if (troop.padId === pad.id) {
        troop.padId = 'summon';
        troop.lifeTimer = troop.lifeTimer < 0 ? 8 : Math.min(troop.lifeTimer, 8);
      }
    }
    pad.kind = pad.wardspireTowerId = null;
    pad.targetMode = undefined;
    pad.sabotageUntil = 0;
    pad.investedGold = 0;
    pad.totalKills = 0;
    pad.level = pad.standProgress = pad.fireFlash = pad.shotCooldown = pad.aimYaw = pad.trainIndex = 0;
    this.gold += refund;
    this.callbacks.onSfx?.('sell');
    this.callbacks.onToast?.('拆除', `${pad.name} · 返还 ${refund}🪙`);
    return refund;
  }

  cyclePadTargeting(padId: string): TargetingMode | null {
    const pad = this.pads.find(p => p.id === padId);
    if (!pad?.kind) return null;
    const supportsTargeting = Boolean(pad.wardspireTowerId) || pad.kind === 'ballista' || pad.kind === 'flamethrower';
    if (!supportsTargeting) return null;
    const order: TargetingMode[] = ['first', 'strongest', 'weakest', 'closest'];
    const defaultMode: TargetingMode = pad.kind === 'catapult' || pad.kind === 'ballista' ? 'strongest' : 'first';
    const current = pad.targetMode ?? defaultMode;
    const next = order[(order.indexOf(current) + 1) % order.length];
    if (pad.wardspireTowerId && !this.towerManager.setTargeting(pad.wardspireTowerId, next)) return null;
    pad.targetMode = next;
    return next;
  }

  feastArmy(): boolean {
    if (!this.canOrderSiege() || this.armyFeastTimer > 0 || !this.canAfford(35)) return false;
    this.gold -= 35;
    this.armyFeastTimer = 12;
    this.callbacks.onSfx?.('cheer');
    this.callbacks.onToast?.('犒赏三军', '全军振奋 12 秒！');
    return true;
  }

  forgeWeapons(): boolean {
    if (!this.canOrderSiege() || !this.canAfford(this.forgeCost)) return false;
    this.gold -= this.forgeCost;
    this.forgeLevel++;
    this.callbacks.onSfx?.('forge');
    this.callbacks.onToast?.('兵器锻造', `Lv.${this.forgeLevel} · 全军攻击提升`);
    return true;
  }

  private spawnBarracksSquad(pad: BuildPad): void {
    const roster = this.allies.filter(a => a.padId === pad.id && a.hp > 0);
    const present = new Set(roster.map(a => a.unitClass));
    const choices = ALLY_ROTATION.slice(0, BARRACKS_UNLOCKS[pad.level - 1]);
    const toAdd = Math.min(this.getMaxArmyCap() - this.getArmyPopulation(), BARRACKS_CAPACITY[pad.level - 1] - roster.length);
    const mods = this.getMods();
    for (let i = 0; i < toAdd; i++) {
      const ang = this.rand() * Math.PI * 2;
      const unitClass = choices.find(kind => !present.has(kind)) ?? choices[pad.trainIndex++ % choices.length];
      present.add(unitClass);
      const role = ALLIED_CLASSES[unitClass];
      const hp = Math.round((75 + pad.level * 30) * mods.allyPower * role.hp * this.forgeRecruitHealthMultiplier * (this.edict('iron_vanguard') ? 1.45 : 1));
      this.allies.push({
        unitClass,
        range: role.range,
        id: this.nextId++,
        padId: pad.id,
        ...this.dryPoint({ x: pad.x + Math.cos(ang) * 1.4, z: pad.z + Math.sin(ang) * 1.4 }),
        yaw: 0,
        hp,
        maxHp: hp,
        atk: Math.round((14 + pad.level * 6) * mods.allyPower * role.attack),
        speed: role.speed,
        attackCd: 0.2,
        hitFlash: 0,
        isElite: pad.level >= 2,
        lifeTimer: -1
      });
    }
  }

  triggerNextWaveNow(): void {
    if (this.waveActive || this.ended || this.awaitingDraft || this.pendingEdictChoices || this.endlessOccupationTimer > 0 || !this.hasUpcomingWave) return;
    this.setPreBattleBriefingHold(false);
    this.prepTimer = 0;
    this.startNextWave();
  }

  toggleCounterAttack(): boolean {
    if (!this.autoBattle) {
      this.setManualStance(this.counterAttackMode ? 'defend' : 'assault');
      return this.counterAttackMode;
    }
    this.counterAttackMode = !this.counterAttackMode;
    if (!this.counterAttackMode) this.focusCameraHome();
    if (!this.counterAttackMode && this.ledSiege) {
      this.ledSiege = false;
      this.autoPlanWaypoints = [];
      this.hero.moveTargetX = this.hero.moveTargetZ = null;
      this.autoIntentText = '召回先锋：回防王城';
      for (const troop of this.allies) troop.siegeCamp = undefined;
    }
    this.callbacks.onSfx?.('horn');
    this.callbacks.onToast?.(
      this.counterAttackMode ? '总攻' : '回防',
      this.counterAttackMode
        ? '全军听令！锐士出城反攻敌国前哨大营！'
        : '全军回防王城要冲，固守高台防线！'
    );
    return this.counterAttackMode;
  }

  toggleAutoBattle(): boolean {
    this.setAutoBattle(!this.autoBattle);
    return this.autoBattle;
  }

  setAutoBattle(enabled: boolean): void {
    if (this.autoBattle === enabled) return;
    this.autoBattle = enabled;
    this.manualOverrideTimer = 0;
    this.autoPlanWaypoints = [];
    this.autoTargetPadId = this.autoTargetPadKind = null;
    this.ledSiege = this.counterAttackMode = false;
    this.hero.moveTargetX = this.hero.moveTargetZ = null;
    this.manualOrderPulse = null;
    this.manualStance = 'follow';
    this.manualRallyPoint = null;
    this.manualTargetCampId = null;
    for (const troop of this.allies) troop.siegeCamp = undefined;
    this.focusCameraHome();
    if (enabled) {
      this.autoDecisionCd = 0;
      this.autoIntentText = '智能巡战已接管';
    } else {
      this.autoIntentText = MANUAL_INTENT;
      for (const pad of this.pads) pad.standProgress = 0;
    }
    this.callbacks.onSfx?.('ui');
    this.callbacks.onToast?.(
      enabled ? '自动作战' : '手动指挥',
      enabled ? '🤖 已恢复自主路线与作战' : MANUAL_INTENT
    );
  }

  setManualStance(stance: ManualArmyStance): void {
    this.setAutoBattle(false);
    this.manualStance = stance;
    if (stance === 'assault') {
      const camp = this.camps.find(c => c.id === this.manualTargetCampId && !c.destroyed)
        ?? this.nearestEnemyCity(this.hero.x, this.hero.z);
      if (camp && this.issueManualCampOrder(camp.id)) return;
      this.manualTargetCampId = null;
      this.manualRallyPoint = null;
      this.counterAttackMode = true;
      this.callbacks.onToast?.('全军破城', '当前没有可进攻的敌城');
    } else {
      this.manualRallyPoint = stance === 'rally' ? this.manualRallyPoint ?? { x: this.hero.x, z: this.hero.z } : null;
      this.manualTargetCampId = null;
      this.counterAttackMode = this.ledSiege = false;
      this.hero.moveTargetX = this.hero.moveTargetZ = null;
      for (const troop of this.allies) troop.siegeCamp = undefined;
      this.focusCameraHome();
      this.callbacks.onToast?.('手动指挥', stance === 'defend'
        ? '🛡️ 固守本城：全军回防王城！'
        : stance === 'rally' ? '🚩 全军前往集结点！' : '🚩 随我冲锋：全军护卫主公！');
    }
    this.callbacks.onSfx?.('march');
  }

  issueManualGroundOrder(x: number, z: number): void {
    x = clamp(x, -22, 22);
    z = clamp(z, -22, 22);
    const camp = this.nearestEnemyCity(x, z);
    if (camp && !isPointInWater(this.waterNav, x, z) && Math.hypot(camp.x - x, camp.z - z) <= 4.6) {
      this.issueManualCampOrder(camp.id);
      return;
    }
    ({ x, z } = this.dryPoint({ x, z }));
    if (this.autoBattle) {
      this.notifyManualControl();
    } else {
      this.manualOrderPulse = { x, z };
      this.manualStance = 'rally';
      this.manualRallyPoint = { x, z };
      this.manualTargetCampId = null;
      this.counterAttackMode = this.ledSiege = false;
      for (const troop of this.allies) troop.siegeCamp = undefined;
      this.focusCameraHome();
      this.callbacks.onToast?.('手动指挥', '🚩 全军前往集结点！');
    }
    this.hero.moveTargetX = x;
    this.hero.moveTargetZ = z;
    this.callbacks.onSfx?.('march');
  }

  issueManualCampOrder(campId: string): boolean {
    const camp = this.camps.find(c => c.id === campId && !c.destroyed);
    if (!camp) return false;
    if (this.autoBattle) this.notifyManualControl();
    this.manualTargetCampId = camp.id;
    this.manualStance = 'assault';
    this.manualRallyPoint = null;
    this.counterAttackMode = true;
    for (const troop of this.allies) {
      if (troop.hp > 0) this.assignManualSiegeTroop(troop, camp);
    }
    const approach = this.manualCampDestination(camp);
    this.hero.moveTargetX = approach.x;
    this.hero.moveTargetZ = approach.z;
    if (!this.autoBattle) {
      this.manualOrderPulse = this.dryPoint(camp);
      this.siegeCaptureHoldTimer = 0;
      this.focusCameraOnCamp(camp.id);
    }
    this.callbacks.onSfx?.('horn');
    this.callbacks.onToast?.('手动指挥', `🎯 全军集火：总攻「${camp.name}」！`);
    return true;
  }

  private assignManualSiegeTroop(troop: AllyUnit, camp: EnemyCamp): void {
    troop.siegeCamp = camp.id;
    troop.siegeWaypoint = this.siegeRoad(camp).length - 1;
    troop.siegeMarchDelay = 0;
  }

  notifyManualControl(duration = 4.5): void {
    this.manualOverrideTimer = duration;
    this.autoPlanWaypoints = [];
    this.autoIntentText = '手动接管中…';
  }

  get capturedCitiesCount(): number {
    return this.camps.filter(camp => camp.captured).length;
  }

  get goldPerSec(): number {
    return this.computeGoldPerSec();
  }

  private get cityArmyMultiplier(): number {
    return 1 + (this.cityLevel - 1) * 0.18;
  }

  private getArmyPopulation(): number {
    let population = 0;
    for (const troop of this.allies) if (troop.hp > 0) population++;
    return population;
  }

  private homeTaxRate(): number {
    let rate = 2.4 + (this.cityLevel - 1) * 2.2;
    for (const pad of this.pads) if (pad.kind === 'farm' && (pad.sabotageUntil ?? 0) <= this.time) rate += 1.8 * pad.level * (this.edict('gold_harvest') ? 1.5 : 1);
    return rate;
  }

  private tributeRate(): number {
    return 3.2 + this.stage.id * 0.08;
  }

  private caravanRatePerCity(): number {
    return (14 + this.stage.id * 0.5) / 8;
  }

  computeGoldPerSec(): number {
    return (this.homeTaxRate() + this.capturedCitiesCount * this.tributeRate()) * this.getMods().goldGain
      + this.capturedCitiesCount * this.caravanRatePerCity();
  }

  getMaxArmyCap(): number {
    let capacity = 14 + (this.cityLevel - 1) * 8 + this.capturedCitiesCount * 8;
    for (const pad of this.pads) if (pad.kind === 'barracks') capacity += pad.level * 4;
    return capacity;
  }

  getEconomyState() {
    return {
      cityLevel: this.cityLevel, capturedCitiesCount: this.capturedCitiesCount,
      totalCities: this.camps.length, goldPerSec: this.goldPerSec,
      armyPopulation: this.getArmyPopulation(), maxArmyCap: this.getMaxArmyCap(),
      prosperityCost: CITY_PROSPERITY_COSTS[this.cityLevel - 1],
      gold: this.gold
    };
  }

  getFortressReadiness(): { score: number; label: string; isRockSolid: boolean; reason: string } {
    let defense = 0;
    let economy = (this.cityLevel - 1) * 5;
    let army = this.getArmyPopulation() * 2;
    for (const pad of this.pads) {
      if (pad.kind === 'farm') economy += pad.level * 5;
      else if (pad.kind === 'barracks') army += pad.level * 4;
      else if (pad.kind) defense += 5 + pad.level * 4;
    }
    const hpRatio = clamp(this.keepHp / this.keepMaxHp, 0, 1);
    const points = [Math.min(45, defense), Math.min(25, economy), Math.min(20, army), Math.round(hpRatio * 10)];
    const score = points.reduce((total, value) => total + value, 0);
    const label = score < 35 ? '初筑篱落' : score < 60 ? '壁垒森严' : score < 80 ? '金城汤池' : '固若金汤';
    const isRockSolid = score >= 80 && hpRatio >= 0.65 && this.camps.some(camp => !camp.destroyed);
    const reason = `防御 ${points[0]}/45 · 经济 ${points[1]}/25 · 兵力 ${points[2]}/20 · 王城 ${Math.round(hpRatio * 100)}%`;
    return { score, label, isRockSolid, reason };
  }

  recruitSquad(kind: RecruitSquad): boolean {
    if (!this.canOrderSiege() || !Object.hasOwn(RECRUIT_SQUADS, kind)) return false;
    const squad = RECRUIT_SQUADS[kind];
    if (!this.canAfford(squad.cost) || this.getArmyPopulation() + squad.units.length > this.getMaxArmyCap() + ARMY_BURST_ALLOWANCE) return false;
    this.gold -= squad.cost;
    squad.units.forEach((unitClass, index) => {
      const angle = index * Math.PI * 2 / squad.units.length;
      this.summonGuardsAround(Math.cos(angle) * 2.4 - 2.2, Math.sin(angle) * 2.4, 1, -1, unitClass);
    });
    return true;
  }

  upgradeCityProsperity(): boolean {
    const cost = CITY_PROSPERITY_COSTS[this.cityLevel - 1];
    if (!this.canOrderSiege() || cost === undefined || !this.canAfford(cost)) return false;
    this.gold -= cost;
    const previousMultiplier = this.cityArmyMultiplier;
    this.cityLevel++;
    const growth = this.cityArmyMultiplier / previousMultiplier;
    this.keepMaxHp += 250;
    this.keepHp += 250;
    for (const troop of this.allies) {
      troop.hp *= growth;
      troop.maxHp *= growth;
      troop.atk *= growth;
    }
    return true;
  }

  consumeTaxTicks(): TaxTick[] {
    return this.taxTicks.splice(0);
  }

  private queueTaxTick(tick: TaxTick): void {
    if (this.taxTicks.length < 64) this.taxTicks.push(tick);
  }

  private nearestEnemyCity(x: number, z: number): EnemyCamp | undefined {
    let nearest: EnemyCamp | undefined;
    let best = Infinity;
    for (const camp of this.camps) {
      if (camp.destroyed) continue;
      const distance = (camp.x - x) ** 2 + (camp.z - z) ** 2;
      if (distance >= best) continue;
      nearest = camp;
      best = distance;
    }
    return nearest;
  }

  private targetHeroSiege(camp: EnemyCamp): void {
    const point = this.manualCampDestination(camp);
    this.autoPlanWaypoints = this.autoBattle ? this.buildSafeRoute(point.x, point.z) : [];
    const destination = this.autoPlanWaypoints[0] ?? point;
    this.hero.moveTargetX = destination.x;
    this.hero.moveTargetZ = destination.z;
    this.autoTargetPadId = this.autoTargetPadKind = null;
    this.autoIntentText = `亲率先锋：直取「${camp.name}」`;
  }

  leadArmyToSiege(dismissPrompt = true): boolean {
    const camp = this.nearestEnemyCity(this.hero.x, this.hero.z);
    if (!camp || !this.canOrderSiege()) return false;
    this.launchGrandSiegeAt(camp);
    this.counterAttackMode = this.ledSiege = true;
    if (dismissPrompt) {
      this.siegePromptDismissed = true;
      this.deployAtSiegeGate(camp);
    }
    this.manualOverrideTimer = 0;
    this.targetHeroSiege(camp);
    if (!this.autoBattle) {
      this.manualStance = 'assault';
      this.manualRallyPoint = null;
      this.manualTargetCampId = camp.id;
    }
    for (const troop of this.allies) {
      if (troop.hp <= 0 || troop.siegeCamp === camp.id) continue;
      troop.siegeCamp = camp.id;
      troop.siegeWaypoint = this.siegeRoad(camp).length - 1;
    }
    this.callbacks.onSfx?.('drum');
    return true;
  }

  private deployAtSiegeGate(camp: EnemyCamp): void {
    const distance = Math.hypot(camp.x, camp.z) || 1;
    const dx = -camp.x / distance;
    const dz = -camp.z / distance;
    const pointAt = (depth: number, lateral: number) => ({
      x: clamp(camp.x + dx * depth - dz * lateral, -20, 20),
      z: clamp(camp.z + dz * depth + dx * lateral, -20, 20)
    });
    const approach = this.dryPoint(pointAt(5.4, 0));
    this.hero.x = approach.x;
    this.hero.z = approach.z;

    const eligible: AllyUnitClass[] = ['siege_ram', 'siege_tower', 'halberdier', 'archer', 'cavalry', 'chariot'];
    const vanguard = this.allies.filter(troop => troop.hp > 0 && eligible.includes(troop.unitClass))
      .sort((a, b) => Math.hypot(a.x - camp.x, a.z - camp.z) - Math.hypot(b.x - camp.x, b.z - camp.z))
      .slice(0, 8);
    vanguard.forEach((troop, index) => {
      const point = this.dryPoint(pointAt(index < 4 ? 4.8 : 6.7, (index % 4 - 1.5) * 1.25));
      troop.x = point.x;
      troop.z = point.z;
      troop.yaw = Math.atan2(-dx, -dz);
      troop.siegeCamp = camp.id;
      troop.siegeWaypoint = this.siegeRoad(camp).length - 1;
      troop.siegeMarchDelay = 0;
    });
    this.siegeCaptureHoldTimer = 0;
    this.focusCameraOnCamp(camp.id);
    this.emitSiege({ kind: 'horn', from: approach });
    this.emitSiege({ kind: 'breach', from: approach, count: 22 });
    this.callbacks.onSfx?.('horn');
  }

  consumeSiegeVfxEvents(): SiegeVfxEvent[] {
    return this.siegeVfxEvents.splice(0);
  }

  private emitSiege(event: SiegeVfxEvent): void {
    if (this.siegeVfxEvents.length < 128) this.siegeVfxEvents.push(event);
  }

  private siegeRoad(camp: EnemyCamp): SiegePoint[] {
    return this.siegeRoads.get(camp.roadId)!;
  }

  private dispatchSiege(units: readonly AllyUnitClass[], camp: EnemyCamp, breach = false): void {
    const road = this.siegeRoad(camp);
    const origin = breach ? this.fortressGate(camp, 4.3) : road[0];
    const available = Math.max(0, this.getMaxArmyCap() + ARMY_BURST_ALLOWANCE - this.getArmyPopulation());
    for (const [i, unitClass] of units.slice(0, available).entries()) {
      this.summonGuardsAround(origin.x, origin.z, 1, 65, unitClass);
      const unit = this.allies[this.allies.length - 1];
      Object.assign(unit, this.dryPoint({
        x: origin.x + (i % 4 - 1.5) * 0.8, z: origin.z + (Math.floor(i / 4) - 1) * 0.8
      }));
      unit.siegeCamp = camp.id;
      unit.siegeWaypoint = breach ? road.length - 1 : 1;
      unit.formationOffset = (i % 4 - 1.5) * (unitClass === 'cavalry' ? 0.92 : 0.61);
      unit.siegeMarchDelay = breach ? 0 : Math.floor(i / 4) * 0.34;
    }
  }

  canLaunchGrandSiege(): boolean {
    return this.isGrandSiegeReady() && this.hasRoomForGrandSiege();
  }

  isGrandSiegeCapBlocked(): boolean {
    return this.isGrandSiegeReady() && !this.hasRoomForGrandSiege();
  }

  private isGrandSiegeReady(): boolean {
    return this.canOrderSiege() && this.grandSiegeCd <= 0 && this.canAfford(GRAND_SIEGE_COST) &&
      this.camps.some(camp => !camp.destroyed);
  }

  private hasRoomForGrandSiege(): boolean {
    return this.getArmyPopulation() + GRAND_SIEGE_ROSTER.length <= this.getMaxArmyCap() + ARMY_BURST_ALLOWANCE;
  }

  launchGrandSiege(focusCamera = true): boolean {
    const camp = this.camps.find(c => !c.destroyed);
    if (!camp || !this.launchGrandSiegeAt(camp)) return false;
    if (focusCamera) {
      if (!this.autoBattle) return this.issueManualCampOrder(camp.id);
      this.siegeCaptureHoldTimer = 0;
      this.focusCameraOnCamp(camp.id);
    }
    return true;
  }

  private launchGrandSiegeAt(camp: EnemyCamp): boolean {
    if (!this.canLaunchGrandSiege()) return false;
    this.grandSiegeCd = 28;
    this.grandSiegeMusicTimer = 12;
    this.gold -= GRAND_SIEGE_COST;
    this.dispatchSiege(GRAND_SIEGE_ROSTER, camp);
    this.emitSiege({ kind: 'horn', from: { x: 0, z: 0 } });
    this.emitSiege({ kind: 'arrow', from: { x: 0, z: 0, y: 2.5 }, to: this.siegeRoad(camp)[4], count: 12 });
    this.callbacks.onSfx?.('horn');
    this.callbacks.onSfx?.('arrow_volley');
    return true;
  }

  private canOrderSiege(): boolean {
    return !this.ended && !this.paused && !this.awaitingDraft && !this.pendingEdictChoices && this.keepHp > 0;
  }

  private canAfford(cost: number): boolean {
    return Number.isFinite(this.gold) && this.gold >= cost && Number.isFinite(cost) && cost >= 0;
  }

  castTactic(id: string): boolean {
    const card = Object.hasOwn(SIEGE_TACTIC_MAP, id) ? SIEGE_TACTIC_MAP[id] : undefined;
    const camps = this.camps.filter(c => !c.destroyed);
    if (!card || !this.canOrderSiege() || !this.canAfford(card.cost) || (this.tacticCooldowns[id] ?? 0) > 0 ||
      (card.doctrine === 'siege' && !camps.length) ||
      (id === 'siege_ladders' && this.getArmyPopulation() + 7 > this.getMaxArmyCap() + ARMY_BURST_ALLOWANCE)) return false;
    const mods = this.getMods();
    const master = this.edict('stratagem_master');
    this.gold -= card.cost;
    if (this.activeSynergies.has('wealth_and_guile')) {
      this.gold += Math.round(card.cost * 0.3);
      this.doubleLootTimer = Math.max(this.doubleLootTimer, 5);
    }
    this.stats.stratagemsUsed++;
    recordDailyQuestProgress(this.meta, 'stratagems');
    this.tacticCooldowns[id] = Math.max(4, card.cooldown * (1 - mods.stratagemCd)) * (master ? 0.7 : 1);
    const home = { x: 0, z: 0 };
    const nearest = this.nearestEnemyCity(this.hero.x, this.hero.z);
    const enemies = this.getHostileEnemies();
    const stageScale = (1 + (this.stage.id - 1) * 0.04) * (0.7 + 0.3 * mods.heroAtk);
    const damageNear = (point: SiegePoint, radius: number, damage: number, stun: number) => {
      for (const e of this.getHostileEnemies()) {
        if (Math.hypot(e.x - point.x, e.z - point.z) > radius) continue;
        this.queueEnemyDamage(e, damage, false, true);
        this.applyEnemyStun(e, stun);
      }
    };
    switch (id) {
      case 'siege_fire_oxen':
        for (let i = 0; i < 8; i++) {
          const camp = camps[i % camps.length];
          const length = Math.hypot(camp.x, camp.z);
          const x = -camp.z / length * (i - 3.5) * 0.55;
          const z = camp.x / length * (i - 3.5) * 0.55;
          this.fireOxen.push({
            id: this.nextId++, x, z,
            vx: (camp.x - x) / 2, vz: (camp.z - z) / 2,
            yaw: Math.atan2(camp.x - x, camp.z - z),
            remaining: 2.2,
            damage: Math.round(145 * stageScale)
          });
        }
        this.emitSiege({ kind: 'oxen', from: home });
        break;
      case 'siege_flood':
        for (const camp of camps) {
          const road = this.siegeRoad(camp);
          this.emitSiege({ kind: 'flood', from: home, to: camp, road });
          this.siegeZones.push({ kind: 'flood', road, time: 0, duration: 2.8, camp });
        }
        break;
      case 'siege_tunnel':
        this.dispatchSiege(Array<AllyUnitClass>(4).fill('halberdier'), nearest!, true);
        this.emitSiege({ kind: 'tunnel', from: nearest! });
        damageNear(nearest!, 5, Math.round(95 * stageScale), 1.2);
        this.damageCamp(nearest!, Math.round(nearest!.maxHp * 0.18 + 45));
        break;
      case 'siege_ladders':
        this.dispatchSiege(['siege_tower', 'siege_tower', 'siege_ram', 'halberdier', 'halberdier', 'halberdier', 'halberdier'], nearest!);
        this.emitSiege({ kind: 'horn', from: home });
        break;
      case 'siege_fire_rain': {
        const stonesPerCamp = Math.max(1, Math.ceil(16 / camps.length));
        for (let i = 0; i < 16; i++) {
          const camp = camps[i % camps.length];
          const point = { x: camp.x + (this.rand() - 0.5) * 7, z: camp.z + (this.rand() - 0.5) * 7 };
          this.emitSiege({ kind: 'trebuchet', from: { ...home, y: 2 }, to: point });
          const perStoneCampDmg = Math.round((camp.maxHp * 0.16) / stonesPerCamp + 8);
          this.siegeImpacts.push({ remaining: 1.35, apply: () => {
            damageNear(point, 3.8, Math.round(75 * stageScale), 0.35);
            this.igniteOilNear(point.x, point.z, 3.8);
            this.damageCamp(camp, perStoneCampDmg);
          } });
        }
        break;
      }
      case 'siege_surround_song':
        this.siegePowerTimer = 8;
        for (const camp of camps) {
          this.emitSiege({ kind: 'morale', from: camp });
          for (const e of enemies) {
            if (Math.hypot(e.x - camp.x, e.z - camp.z) < 9 && e.archetype !== 'boss') e.charmTimer = 8;
          }
        }
        break;
      case 'def_rolling_logs':
      case 'def_boiling_oil':
      case 'def_pit_traps':
      case 'def_smoke_screen': {
        const kind = id === 'def_rolling_logs' ? 'logs' : id === 'def_boiling_oil' ? 'oil' : id === 'def_pit_traps' ? 'traps' : 'smoke';
        for (const camp of this.camps) {
          const road = this.siegeRoad(camp).slice(0, 5);
          this.emitSiege({ kind, from: home, to: road[road.length - 1], road });
          if (kind !== 'smoke') {
            this.siegeZones.push({
              kind, road, time: 0,
              duration: kind === 'logs' ? 2.4 : kind === 'traps' ? 9 : 7,
              logPushed: kind === 'logs' ? new Set() : undefined
            });
          }
        }
        if (kind === 'smoke') this.siegeSmokeTimer = 7;
        break;
      }
      case 'def_arrow_rain': {
        const hitCounts = new Map<number, number>();
        const arrowDmg = Math.round((24 + this.stage.id * 1.1) * (0.7 + 0.3 * mods.heroAtk));
        for (let i = 0; i < 36; i++) {
          const target = enemies.length > 0 ? enemies[i % enemies.length] : undefined;
          const point = target ? { x: target.x, z: target.z } : this.siegeRoad(this.camps[i % this.camps.length])[3];
          this.emitSiege({ kind: 'arrow', from: { ...home, y: 2.5 }, to: point });
          if (target) {
            const hits = hitCounts.get(target.id) ?? 0;
            if (hits < 4) {
              hitCounts.set(target.id, hits + 1);
              this.queueEnemyDamage(target, arrowDmg, false, false, 'arrow');
            }
          }
        }
        break;
      }
      case 'def_mohist_wall':
        this.keepHp = Math.min(this.keepMaxHp, this.keepHp + 220);
        this.siegeBarrierTimer = 5;
        this.emitSiege({ kind: 'barrier', from: home });
        damageNear(home, 9, Math.round(115 * stageScale), 2);
        for (const e of enemies) if (Math.hypot(e.x, e.z) < 9) this.pushEnemyBack(e, 600);
        break;
    }
    this.callbacks.onSfx?.(id === 'def_arrow_rain' ? 'arrow_volley' : 'horn');
    this.triggerSunbinChain();
    return true;
  }

  private updateSiege(dt: number): void {
    const tickTimer = (time: number) => time > dt + 1e-8 ? time - dt : 0;
    this.stageTrapCooldown = tickTimer(this.stageTrapCooldown);
    this.flareTimer = tickTimer(this.flareTimer);
    this.warDrumTimer = tickTimer(this.warDrumTimer);
    this.frostTimer = tickTimer(this.frostTimer);
    if (this.stageMechanic === 'frost_chill' && this.wave > 0) {
      this.untilFrost -= dt;
      if (this.untilFrost <= 1e-8) {
        this.untilFrost += 16;
        this.frostTimer = 8;
        this.spawnVfx(0, 0.3, 0, 0xa9e7ff, 30, 1.2, 'ring');
        this.callbacks.onToast?.('寒霜冷潮', '未受烽火庇护的防御塔攻速降低 30%。');
      }
    }
    this.updateFireFields(dt);
    this.grandSiegeCd = Math.max(0, this.grandSiegeCd - dt);
    this.siegeSmokeTimer = Math.max(0, this.siegeSmokeTimer - dt);
    this.siegePowerTimer = Math.max(0, this.siegePowerTimer - dt);
    this.siegeBarrierTimer = Math.max(0, this.siegeBarrierTimer - dt);
    for (const id of Object.keys(this.tacticCooldowns)) this.tacticCooldowns[id] = Math.max(0, this.tacticCooldowns[id] - dt);

    for (let i = this.siegeImpacts.length - 1; i >= 0; i--) {
      const impact = this.siegeImpacts[i];
      impact.remaining -= dt;
      if (impact.remaining > 0) continue;
      this.siegeImpacts.splice(i, 1);
      impact.apply();
    }
    for (let i = this.siegeZones.length - 1; i >= 0; i--) {
      const zone = this.siegeZones[i];
      zone.time += dt;
      const moving = zone.kind === 'flood' || zone.kind === 'logs';
      const front = siegeRoadPoint(zone.road, zone.time / zone.duration);
      for (const e of this.enemies) {
        if (e.hp <= 0 || e.charmTimer > 0) continue;
        const caltrops = zone.kind === 'caltrops';
        if (caltrops && e.archetype !== 'cavalry' && e.archetype !== 'chariot' && e.archetype !== 'sapper') continue;
        const near = moving ? Math.hypot(e.x - front.x, e.z - front.z) < 3.6 :
          distanceToSiegeRoad(zone.road, e) < 2.8;
        if (!near) continue;
        if (zone.trapHits) {
          if (zone.trapHits.has(e.id)) continue;
          zone.trapHits.add(e.id);
          const isArmoredOrBoss = e.archetype === 'boss' || e.archetype === 'heavy' || e.archetype === 'ram';
          const boulderDmg = zone.kind === 'logs'
            ? (isArmoredOrBoss ? Math.round(95 + e.maxHp * 0.18) : 95)
            : caltrops ? 125 : 52;
          this.queueEnemyDamage(e, boulderDmg, zone.kind === 'logs' && e.archetype === 'boss', true);
          if (caltrops) this.applyEnemyStun(e, 2.6);
          else if (zone.kind === 'logs') {
            this.applyEnemyStun(e, isArmoredOrBoss ? 2.1 : 1.2);
            this.pushEnemyBack(e, 540);
          } else e.floodSlowTimer = 5;
        } else if (zone.kind === 'traps') {
          e.siegeSlowTimer = 0.6;
          const mounted = e.archetype === 'cavalry' || e.archetype === 'chariot';
          this.queueEnemyDamage(e, (mounted ? 135 : 45) * dt);
          if (mounted) {
            e.sunderTimer = Math.max(e.sunderTimer, 2.5);
          }
        } else {
          this.queueEnemyDamage(e, (zone.kind === 'oil' ? 68 : 175) * dt, false, false, zone.kind === 'oil' ? 'fire' : undefined);
          if (zone.kind === 'oil') e.burnTimer = Math.max(e.burnTimer, 0.8);
          if (zone.kind === 'logs' && zone.logPushed && !zone.logPushed.has(e.id)) {
            zone.logPushed.add(e.id);
            this.pushEnemyBack(e, 480);
          }
        }
      }
      if (zone.time >= zone.duration) {
        if (zone.camp) this.damageCamp(zone.camp, Math.round(zone.camp.maxHp * 0.15 + 35));
        this.siegeZones.splice(i, 1);
      }
    }

    for (const camp of this.camps) {
      camp.hitFlash = Math.max(0, camp.hitFlash - dt * 4);
      camp.campShielded = !camp.destroyed && this.mode === 'campaign' && this.wave <= 1;
      if (camp.destroyed || this.time < camp.nextVolley) continue;
      // Camp garrison retaliates against ANY hostile ally or Hero within 11 units (#064)
      const targetAlly = this.allies.find(a => a.hp > 0 && Math.hypot(a.x - camp.x, a.z - camp.z) < 11);
      const heroInRange = !targetAlly && this.heroRespawnTimer <= 0 && Math.hypot(this.hero.x - camp.x, this.hero.z - camp.z) < 11;
      if (!targetAlly && !heroInRange) continue;
      camp.nextVolley = this.time + (camp.gateBreached ? 3.4 : this.stage.battleRole === 'siege' ? 1.65 : 1.85);
      this.callbacks.onSfx?.('arrow_volley');
      const garrisonDmg = (this.endlessMutator === 'flame_arrows' ? 1.3 : 1) * (targetAlly ? 23 : 15) * this.stage.enemyAtkScale * this.siegeEnemyDamageScale();
      let targetX = this.hero.x;
      let targetZ = this.hero.z;
      if (targetAlly) {
        targetAlly.hp -= garrisonDmg;
        targetAlly.hitFlash = 1;
        targetX = targetAlly.x;
        targetZ = targetAlly.z;
      } else {
        this.damageHero(garrisonDmg);
      }
      const front = this.fortressGate(camp);
      const dx = (front.x - camp.x) / 2.35;
      const dz = (front.z - camp.z) / 2.35;
      for (const side of [-1, 1]) {
        this.emitSiege({
          kind: 'arrow', from: { x: front.x - dz * side * 1.83, z: front.z + dx * side * 1.83, y: 3.6 },
          to: { x: targetX, z: targetZ }, count: 2
        });
      }
    }

    if (!this.autoBattle || !this.waveActive || this.wave < 1 || this.stage.id < 3 || this.time < this.nextSiegeOrder) return;
    this.nextSiegeOrder = this.time + 2;
    const pressure = this.enemies.filter(e => e.hp > 0 && e.charmTimer <= 0 && Math.hypot(e.x, e.z) < 10).length;
    if (pressure >= 4 && this.gold >= 26) {
      const order = this.keepHp < this.keepMaxHp - 220 ? ['def_mohist_wall', 'def_rolling_logs'] : ['def_boiling_oil', 'def_arrow_rain', 'def_rolling_logs'];
      order.some(id => this.castTactic(id));
    } else if (this.stage.battleRole !== 'defend') {
      if (this.gold >= GRAND_SIEGE_COST + 12) this.launchGrandSiege(false);
      if (this.gold >= 42 && this.allies.some(a => a.siegeCamp && a.hp > 0)) {
        ['siege_surround_song', 'siege_fire_rain', 'siege_ladders'].some(id => this.castTactic(id));
      }
    }
  }

  private pushEnemyBack(enemy: EnemyUnit, distance: number): void {
    const resistant = enemy.archetype === 'ram' || enemy.archetype === 'boss';
    const effective = Math.max(0, Math.round(distance * (resistant ? 0.45 : 1)));
    this.pendingCommands.push({ type: 'push-enemy-back', enemyId: enemy.entityId, distance: effective });
    enemy.stunTimer = Math.max(enemy.stunTimer, resistant ? 0.25 : 0.45);
    enemy.recoil = Math.max(enemy.recoil ?? 0, resistant ? 0.4 : 0.78);
  }

  private moveSiegeAlly(a: AllyUnit, dt: number): void {
    if ((a.siegeMarchDelay ?? 0) > 0) {
      a.siegeMarchDelay = Math.max(0, (a.siegeMarchDelay ?? 0) - dt);
      return;
    }
    const camp = this.camps.find(c => c.id === a.siegeCamp && !c.destroyed);
    if (!camp) {
      const next = this.nearestEnemyCity(a.x, a.z);
      if (next) {
        a.siegeCamp = next.id;
        a.siegeWaypoint = this.siegeRoad(next).length - 1;
      }
      return;
    }
    const index = a.siegeWaypoint ?? 0;
    const road = this.siegeRoad(camp);
    const atGate = index >= road.length - 1;
    const point = road[Math.min(index, road.length - 1)];
    const previous = road[Math.max(0, index - 1)];
    const length = Math.hypot(point.x - previous.x, point.z - previous.z) || 1;
    const offset = atGate ? 0 : a.formationOffset ?? 0;
    const target = this.dryPoint({
      x: point.x - (point.z - previous.z) / length * offset,
      z: point.z + (point.x - previous.x) / length * offset
    });
    const dx = target.x - a.x;
    const dz = target.z - a.z;
    const distance = Math.hypot(dx, dz);
    if (distance > 0.01) a.yaw = Math.atan2(dx, dz);
    if (atGate && distance <= Math.max(a.range, 2.6)) {
      if (a.attackCd > 0) return;
      const ram = a.unitClass === 'siege_ram';
      const tower = a.unitClass === 'siege_tower';
      if (ram) {
        this.hitstopTimer = 0.04;
        this.callbacks.onSfx?.('ram_hit');
        this.emitSiege({ kind: 'breach', from: this.fortressGate(camp), count: 10 });
      }
      if (tower) this.callbacks.onSfx?.('arrow_volley');
      if (tower || a.unitClass === 'archer') {
        this.emitSiege({ kind: 'arrow', from: { x: a.x, z: a.z, y: tower ? 4 : 1.4 }, to: { x: camp.x, z: camp.z, y: 2.5 }, count: tower ? 4 : 1 });
      }
      this.damageCamp(camp, a.atk * this.allyAttackMultiplier(a) * (ram ? 4 : tower ? 2 : 1) * (this.siegePowerTimer > 0 ? 1.4 : 1));
      a.attackCd = ram ? 1.8 : 1.05;
      if (tower && !a.deployedTroops && !camp.destroyed) {
        a.deployedTroops = true;
        this.dispatchSiege(['halberdier', 'halberdier'], camp, true);
      }
      return;
    }
    if (distance < 0.27) {
      a.siegeWaypoint = index + 1;
      return;
    }

    // The column holds its heading around turns. Ranged escorts fire while advancing.
    if (a.unitClass !== 'siege_ram' && a.attackCd <= 0) {
      const enemy = this.findNearestEnemy(a.x, a.z, a.range,
        e => e.hp > 0 && e.charmTimer <= 0 && (e.x - a.x) ** 2 + (e.z - a.z) ** 2 < a.range ** 2);
      if (enemy) {
        this.queueEnemyDamage(enemy, this.attackWithAlly(a, enemy.x, enemy.z), false, false, this.allyDamageSource(a), true);
        a.attackCd = 0.8;
      }
    }
    const speed = (index < 3 ? Math.min(a.speed, 4.6) : a.speed) * this.allySpeedMultiplier(a);
    if (a.unitClass === 'cavalry') a.chargeDistance = (a.chargeDistance ?? 0) + speed * dt;
    a.yaw = this.marchStep(a, target, speed * dt);
  }

  private dryPoint(point: WaterPoint): WaterPoint {
    return snapOutOfWater(this.waterNav, point.x, point.z);
  }

  private waterRoute(from: WaterPoint, to: WaterPoint): WaterPoint[] {
    return computeBridgeAwareWaypoints(this.waterNav, from.x, from.z, to.x, to.z);
  }

  private heroRoute(from: WaterPoint, target: WaterPoint): WaterPoint[] {
    const route = this.waterRoute(from, target);
    const result: WaterPoint[] = [];
    let a = from;
    for (const b of route) {
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      if (length > 0 && Math.hypot(a.x, a.z) >= 3.6 && Math.hypot(b.x, b.z) >= 3.6) {
        const dx = (b.x - a.x) / length;
        const dz = (b.z - a.z) / length;
        const closest = -(a.x * dx + a.z * dz);
        const lateral = a.z * dx - a.x * dz;
        if (closest > 0 && closest < length && Math.abs(lateral) < 3.6) {
          // Some bridge routes enter and leave the courtyard on opposite
          // sides. Follow the Keep's perimeter instead of steering into it.
          const offset = (lateral < 0 ? -4.3 : 4.3) - lateral;
          for (const d of [Math.max(0, closest - 4.3), Math.min(length, closest + 4.3)]) {
            result.push({ x: a.x + dx * d - dz * offset, z: a.z + dz * d + dx * offset });
          }
        }
      }
      result.push(b);
      a = b;
    }
    if (result.length === route.length) return route;
    return result.flatMap((point, i) => this.waterRoute(result[i - 1] ?? from, point));
  }

  private marchStep(unit: WaterPoint, target: WaterPoint, travel: number): number {
    const from = this.dryPoint(unit);
    const next = this.waterRoute(from, target)[0] ?? from;
    const dx = next.x - from.x;
    const dz = next.z - from.z;
    const fraction = Math.min(1, travel / (Math.hypot(dx, dz) || 1));
    Object.assign(unit, resolveWaterStep(this.waterNav, from.x, from.z,
      from.x + dx * fraction, from.z + dz * fraction));
    return Math.atan2(dx, dz);
  }

  private followRoadSample(unit: WaterPoint, point: WaterPoint): void {
    const step = resolveWaterStep(this.waterNav, unit.x, unit.z, point.x, point.z);
    if (step.x === point.x && step.z === point.z) {
      Object.assign(unit, step);
    } else {
      // Sampling a road can skip a bend in one tick. Advance towards that
      // sample along the route so the visible step cannot cut the bank.
      this.marchStep(unit, point, Math.hypot(point.x - unit.x, point.z - unit.z));
    }
  }

  private manualCampDestination(camp: EnemyCamp): WaterPoint {
    // A gate approach can lie across the moat from its fortress.
    const gate = this.dryPoint(this.fortressGate(camp, 3.8));
    const route = this.waterRoute(gate, this.dryPoint(camp));
    return route.length === 1 ? gate : this.dryPoint(camp);
  }

  getManualGuidancePath(): WaterPoint[] {
    if (this.autoBattle) return [];
    const camp = this.camps.find(c => c.id === this.manualTargetCampId && !c.destroyed)
      ?? (this.manualStance === 'assault' ? this.nearestEnemyCity(this.hero.x, this.hero.z) : undefined);
    const target = camp ? this.manualCampDestination(camp)
      : this.manualStance === 'defend' ? { x: 0, z: 0 } : this.manualRallyPoint;
    if (!target) return [];
    const from = this.dryPoint(this.hero);
    const route = this.heroRoute(from, target);
    return route.length ? [from, ...route] : [];
  }

  private fortressGate(camp: EnemyCamp, offset = 2.35): SiegePoint {
    const road = this.siegeRoad(camp);
    const front = road[road.length - 2];
    const span = Math.hypot(front.x - camp.x, front.z - camp.z);
    return { x: camp.x + (front.x - camp.x) * offset / span, z: camp.z + (front.z - camp.z) * offset / span };
  }

  castStratagem(stratagemId: string): boolean {
    if (!this.canOrderSiege()) return false;
    const s = Object.hasOwn(STRATAGEM_MAP, stratagemId) ? STRATAGEM_MAP[stratagemId] : undefined;
    if (!s) return false;
    const cd = this.stratagemCooldowns[stratagemId] ?? 0;
    if (cd > 0 || !this.canAfford(s.cost)) return false;

    const mods = this.getMods();
    const master = this.edict('stratagem_master');
    this.gold -= s.cost;
    if (this.activeSynergies.has('wealth_and_guile')) {
      this.gold += Math.round(s.cost * 0.3);
      this.doubleLootTimer = Math.max(this.doubleLootTimer, 5);
    }
    this.stratagemCooldowns[stratagemId] = Math.max(4, s.cooldown * (1 - mods.stratagemCd)) * (master ? 0.7 : 1);
    this.stats.stratagemsUsed += 1;
    this.meta.totalStratagems = (this.meta.totalStratagems || 0) + 1;
    recordDailyQuestProgress(this.meta, 'stratagems');

    const durationIsPower = s.effectKind === 'tower_overdrive' || s.effectKind === 'ward_shield';
    this.executeStratagemEffect(
      master ? { ...s, power: s.power * 1.3, duration: s.duration * (durationIsPower ? 1.3 : 1) } : s,
      mods
    );
    this.triggerSunbinChain();

    // 纵横诡道 6-bond synergy bonus: trigger bonus Fire Storm!
    if (this.bondCounts.scheme >= 6 && s.effectKind !== 'fire_storm') {
      const stageScale = (1 + (this.stage.id - 1) * 0.04) * (0.65 + 0.35 * mods.heroAtk) * (1 + mods.stratagemPowerBonus);
      this.triggerFireStorm(55 * stageScale * (1 + mods.burnBonus));
    }

    this.callbacks.onToast?.(`三十六计`, `施展【${s.name}】—— ${s.quote}`);
    return true;
  }

  castHeroUltimate(): boolean {
    if (!this.canOrderSiege() || this.heroRage < 100) return false;
    this.heroRage = 0;
    this.shout(1);
    this.meta.totalUltimates = (this.meta.totalUltimates || 0) + 1;
    recordDailyQuestProgress(this.meta, 'ultimates');
    const g = GENERAL_PROFILES[this.generalId];
    const mods = this.getMods();

    if (this.generalId === 'baiqi') {
      const baseDmg = Math.round(135 * mods.heroAtk);
      this.hero.shieldTimer = Math.max(this.hero.shieldTimer, 4.5);
      this.spawnVfx(this.hero.x, 0.9, this.hero.z, 0xe03a2b, 9.5, 0.7, 'ring');
      this.spawnVfx(this.hero.x, 1.4, this.hero.z, 0xff5a36, 5.5, 0.55, 'explosion');
      for (const e of this.getHostileEnemies()) {
        if (Math.hypot(e.x - this.hero.x, e.z - this.hero.z) <= 10.5) {
          // Bosses take 2.2x crit damage under 25% HP instead of instant execution (#057)
          const lowHp = e.hp <= e.maxHp * 0.25;
          const dmg = lowHp ? (e.archetype === 'boss' ? Math.round(baseDmg * 2.2) : e.hp + 50) : baseDmg;
          this.queueEnemyDamage(e, dmg, true, lowHp);
          this.callbacks.onDamageFloat?.(e.x, e.z, dmg, true);
        }
      }
      for (const c of this.camps) {
        if (!c.destroyed && Math.hypot(c.x - this.hero.x, c.z - this.hero.z) <= 10.5) {
          this.damageCamp(c, Math.round(120 * mods.heroAtk), true);
        }
      }
    } else if (this.generalId === 'sunbin') {
      const boltDmg = Math.round(125 * mods.heroAtk);
      const targets = this.getHostileEnemies().slice(0, 8);
      for (const e of targets) {
        this.queueEnemyDamage(e, boltDmg);
        this.callbacks.onDamageFloat?.(e.x, e.z, boltDmg, true);
        this.projectiles.push({
          id: this.nextId++,
          kind: 'lightning',
          startX: e.x,
          startY: 16,
          startZ: e.z,
          x: e.x,
          y: 16,
          z: e.z,
          targetX: e.x,
          targetY: 0.6,
          targetZ: e.z,
          progress: 0,
          duration: 0.24,
          arcHeight: 0,
          color: 0x7ef0ff
        });
        this.spawnVfx(e.x, 0.9, e.z, 0x7ef0ff, 3.2, 0.5, 'explosion');
      }
      const aliveCamp = this.camps.find((c) => !c.destroyed);
      if (aliveCamp) {
        this.damageCamp(aliveCamp, Math.round(140 * mods.heroAtk));
        this.spawnVfx(aliveCamp.x, 1.5, aliveCamp.z, 0x7ef0ff, 4.2, 0.6, 'explosion');
      }
      for (const k of Object.keys(this.stratagemCooldowns)) {
        this.stratagemCooldowns[k] *= 0.5;
      }
    } else {
      this.summonGuardsAround(this.hero.x, this.hero.z, 6, 18, 'cavalry');
      this.keepHp = Math.min(this.keepMaxHp, this.keepHp + 160);
      this.hero.shieldTimer = Math.max(this.hero.shieldTimer, 6);
      this.hero.speedBoostTimer = Math.max(this.hero.speedBoostTimer, 6);
      this.spawnVfx(this.hero.x, 1.0, this.hero.z, 0xffd859, 6.8, 0.65, 'ring');
    }

    this.shake = Math.max(this.shake, 0.95);
    this.hitstopTimer = 0.055;
    this.callbacks.onVoice?.(`${this.generalId}_ult`);
    this.callbacks.onSfx?.('ultimate');
    this.callbacks.onUltimateCast?.(g.name, g.ultimateName, g.ultimateDesc, true);
    this.callbacks.onToast?.('主公无双', `🔥 ${g.name}施展【${g.ultimateName}】！${g.ultimateDesc}`);
    return true;
  }

  private addFireField(x: number, z: number, radius: number, remaining: number, damage: number): void {
    // Merge/refresh nearby fire fields & cap active fields <= 12 (#053)
    const nearby = this.fireFields.find(f => Math.hypot(f.x - x, f.z - z) <= 2.2);
    if (nearby) {
      nearby.remaining = Math.max(nearby.remaining, remaining);
      nearby.radius = Math.max(nearby.radius, radius);
      nearby.damage = Math.max(nearby.damage, damage);
      return;
    }
    if (this.fireFields.length >= 12) {
      let oldestIdx = 0;
      for (let i = 1; i < this.fireFields.length; i++) {
        if (this.fireFields[i].remaining < this.fireFields[oldestIdx].remaining) oldestIdx = i;
      }
      this.fireFields.splice(oldestIdx, 1);
    }
    this.fireFields.push({ x, z, radius, remaining, pulse: 0, damage });
  }

  private executeStratagemEffect(s: Stratagem36, mods: ReturnType<War3DEngine['getMods']>): void {
    const sm = s.mods ?? {};
    const burnBonus = mods.burnBonus;
    const dmgScale = (1 + (this.stage.id - 1) * 0.045) * (0.65 + 0.35 * mods.heroAtk) * (1 + mods.stratagemPowerBonus);

    switch (s.effectKind) {
      case 'fire_storm': {
        this.doubleLootTimer = Math.max(this.doubleLootTimer, s.duration);
        this.triggerFireStorm(s.power * dmgScale * (1 + burnBonus));
        if (sm.spawnFireFields) {
          for (let i = 0; i < sm.spawnFireFields; i++) {
            const ang = (Math.PI * 2 * i) / sm.spawnFireFields;
            this.addFireField(Math.cos(ang) * 7.5, Math.sin(ang) * 7.5, 4.4, s.duration, Math.round(16 * mods.towerDmg));
          }
        }
        this.callbacks.onSfx?.('fire');
        break;
      }
      case 'raid_camp': {
        const aliveCamps = this.camps.filter((c) => !c.destroyed).sort((a, b) => a.hp - b.hp);
        if (aliveCamps.length > 0) {
          const targets = sm.allCamps ? aliveCamps : [aliveCamps[0]];
          const perCampScale = sm.allCamps ? 0.65 : 1;
          for (const target of targets) {
            this.damageCamp(target, Math.round(s.power * dmgScale * perCampScale));
            this.spawnVfx(target.x, 1.5, target.z, 0xff8b3d, 4.5, 0.65, 'explosion');
          }
          if (sm.dropCoins) {
            this.dropCoins(targets[0].x, targets[0].z, sm.dropCoins, 2);
          } else if (!sm.allCamps) {
            this.summonGuardsAround(targets[0].x, targets[0].z, 4, s.duration + 6);
          }
          if (sm.delayReinforce) {
            for (const entry of this.spawnQueue) entry.delay += sm.delayReinforce;
          }
        } else {
          this.triggerFireStorm(s.power * 0.6 * dmgScale);
        }
        this.shake = Math.max(this.shake, 0.8);
        this.callbacks.onSfx?.('boom');
        break;
      }
      case 'charm_turncoat': {
        // Bosses are immune to charm (#061)
        const candidates = this.getHostileEnemies()
          .filter((e) => e.archetype !== 'boss')
          .sort((a, b) => b.hp - a.hp)
          .slice(0, Math.round(s.power));
        for (const e of candidates) {
          e.charmTimer = s.duration;
          if (sm.burnSec) e.burnTimer = Math.max(e.burnTimer, sm.burnSec);
          this.spawnVfx(e.x, 1.2, e.z, 0xd48cff, 2.2, 0.5, 'ring');
        }
        if (sm.sunderSec) {
          for (const e of this.getHostileEnemies()) {
            e.sunderTimer = Math.max(e.sunderTimer, sm.sunderSec);
          }
        }
        this.callbacks.onSfx?.('horn');
        break;
      }
      case 'heal_fortify': {
        const healAmt = Math.round(s.power * (1 + mods.stratagemPowerBonus));
        this.keepHp = Math.min(this.keepMaxHp, this.keepHp + healAmt);
        this.hero.hp = this.hero.maxHp;
        if (this.heroRespawnTimer > 0) this.heroRespawnTimer = 0;
        if (sm.clearSabotage) {
          for (const pad of this.pads) pad.sabotageUntil = 0;
        }
        if (sm.towerRateMult) {
          this.towerOverdriveTimer = Math.max(this.towerOverdriveTimer, s.duration * 0.75);
          this.stratagemTowerRateMult = Math.max(this.stratagemTowerRateMult, sm.towerRateMult);
        }
        if (sm.knockbackNearKeep) {
          for (const e of this.getHostileEnemies()) {
            if (Math.hypot(e.x, e.z) <= 9.5) this.pushEnemyBack(e, sm.knockbackNearKeep);
          }
        }
        if (sm.heroAtkBonus) {
          this.stratagemHeroAtkTimer = Math.max(this.stratagemHeroAtkTimer, s.duration);
          this.stratagemHeroAtkBonus = Math.max(this.stratagemHeroAtkBonus, sm.heroAtkBonus);
        }
        this.spawnVfx(0, 2, 0, 0x7ef5a8, 6.0, 0.7, 'ring');
        this.callbacks.onSfx?.('build');
        break;
      }
      case 'gold_rain': {
        // Modest coin drop + double-loot kill-bounty buff (no free-gold printing #051)
        this.doubleLootTimer = Math.max(this.doubleLootTimer, s.duration);
        const dropCount = sm.dropCoins ?? 4;
        this.dropCoins(this.hero.x, this.hero.z, dropCount, 2);
        if (sm.critChanceBonus) {
          this.stratagemCritTimer = Math.max(this.stratagemCritTimer, s.duration);
        }
        this.callbacks.onSfx?.('capture');
        break;
      }
      case 'fear_slow': {
        this.globalFearTimer = Math.max(this.globalFearTimer, s.duration);
        const slowFactor = Math.max(0.3, 1 - (sm.slowPct ?? 0.45));
        for (const e of this.getHostileEnemies()) {
          e.slowTimer = Math.max(e.slowTimer, s.duration);
          e.slowFactor = e.slowFactor ? Math.min(e.slowFactor, slowFactor) : slowFactor;
          if (sm.vulnBonus) {
            e.vulnBonusTimer = Math.max(e.vulnBonusTimer ?? 0, s.duration);
            e.vulnBonusAmount = Math.max(e.vulnBonusAmount ?? 0, sm.vulnBonus);
          }
          if (sm.sunderSec) e.sunderTimer = Math.max(e.sunderTimer, sm.sunderSec);
          if (sm.knockback) this.pushEnemyBack(e, sm.knockback);
          if (sm.stunSec) this.applyEnemyStun(e, sm.stunSec);
          this.queueEnemyDamage(e, Math.round(s.power * 0.45 * dmgScale));
          this.spawnVfx(e.x, 0.8, e.z, 0x67d8ef, 1.8, 0.4, 'ring');
        }
        this.callbacks.onSfx?.('drum');
        break;
      }
      case 'summon_elite': {
        const count = Math.round(s.power);
        const beforeLen = this.allies.length;
        this.summonGuardsAround(this.hero.x, this.hero.z, count, s.duration);
        for (let i = beforeLen; i < this.allies.length; i++) {
          const ally = this.allies[i];
          if (sm.hpMult) {
            ally.hp = Math.round(ally.hp * sm.hpMult);
            ally.maxHp = Math.round(ally.maxHp * sm.hpMult);
          }
          if (sm.atkMult) ally.atk = Math.round(ally.atk * sm.atkMult);
        }
        this.callbacks.onSfx?.('horn');
        break;
      }
      case 'chain_bolt': {
        const boltLimit = sm.boltCount ?? 10;
        const targets = this.getHostileEnemies().slice(0, boltLimit);
        let prevX = this.hero.x;
        let prevZ = this.hero.z;
        const boltDmg = Math.round(s.power * dmgScale);
        for (const e of targets) {
          this.queueEnemyDamage(e, boltDmg, false, Boolean(sm.armorPierce), sm.armorPierce ? 'catapult' : sm.burnSec ? 'fire' : undefined);
          if (sm.sunderSec) e.sunderTimer = Math.max(e.sunderTimer, sm.sunderSec);
          if (sm.stunSec) this.applyEnemyStun(e, sm.stunSec);
          if (sm.burnSec) e.burnTimer = Math.max(e.burnTimer, sm.burnSec);
          if (sm.splashRadius) {
            for (const other of this.getHostileEnemies()) {
              if (other.id !== e.id && Math.hypot(other.x - e.x, other.z - e.z) <= sm.splashRadius) {
                this.queueEnemyDamage(other, Math.round(boltDmg * 0.45), false, false, sm.burnSec ? 'fire' : undefined);
              }
            }
          }
          this.projectiles.push({
            id: this.nextId++,
            kind: 'lightning',
            startX: prevX,
            startY: 1.6,
            startZ: prevZ,
            x: prevX,
            y: 1.6,
            z: prevZ,
            targetX: e.x,
            targetY: 1.0,
            targetZ: e.z,
            progress: 0,
            duration: 0.25,
            arcHeight: 1.2,
            color: sm.burnSec ? 0xff9b4a : 0x9ef0ff
          });
          prevX = e.x;
          prevZ = e.z;
        }
        this.shake = Math.max(this.shake, 0.55);
        this.callbacks.onSfx?.('boom');
        break;
      }
      case 'boss_snipe': {
        const sorted = this.getHostileEnemies().sort((a, b) => b.hp - a.hp);
        if (sorted[0]) {
          const t = sorted[0];
          const snipeDmg = Math.round(s.power * dmgScale * (sm.critMult ?? 1));
          this.queueEnemyDamage(t, snipeDmg, false, true, sm.armorPierce ? 'catapult' : undefined);
          if (sm.stunSec) this.applyEnemyStun(t, sm.stunSec);
          this.callbacks.onDamageFloat?.(t.x, t.z, snipeDmg, true);
          this.spawnVfx(t.x, 1.5, t.z, 0xffd859, 4.2, 0.6, 'explosion');
          this.shake = Math.max(this.shake, 0.75);
        }
        this.callbacks.onSfx?.('boom');
        break;
      }
      case 'oxen_charge': {
        const count = Math.max(5, Math.round(s.power / 20));
        for (let i = 0; i < count; i++) {
          const ang = (Math.PI * 2 * i) / count + this.rand() * 0.25;
          this.fireOxen.push({
            id: this.nextId++,
            x: Math.cos(ang) * 2.5,
            z: Math.sin(ang) * 2.5,
            vx: Math.cos(ang) * 14,
            vz: Math.sin(ang) * 14,
            yaw: Math.atan2(Math.cos(ang), Math.sin(ang)),
            remaining: s.duration,
            damage: s.power * dmgScale * (1 + burnBonus)
          });
        }
        if (sm.forceCounterAttack && this.camps.some(c => !c.destroyed)) {
          this.counterAttackMode = true;
        }
        this.shake = Math.max(this.shake, 0.7);
        this.callbacks.onSfx?.('fire');
        break;
      }
      case 'tower_overdrive': {
        this.towerOverdriveTimer = Math.max(this.towerOverdriveTimer, s.duration);
        this.stratagemTowerRateMult = Math.max(this.stratagemTowerRateMult, sm.towerRateMult ?? Math.max(1.5, s.power));
        if (sm.towerDmgBonus) this.stratagemTowerDmgBonus = Math.max(this.stratagemTowerDmgBonus, sm.towerDmgBonus);
        if (sm.allyDmgBonus) this.stratagemAllyDmgBonus = Math.max(this.stratagemAllyDmgBonus, sm.allyDmgBonus);
        if (sm.towerRangeBonus) this.stratagemTowerRangeBonus = Math.max(this.stratagemTowerRangeBonus, sm.towerRangeBonus);
        if (sm.critChanceBonus) this.stratagemCritBonus = Math.max(this.stratagemCritBonus, sm.critChanceBonus);
        if (sm.critMult) this.stratagemCritMult = Math.max(this.stratagemCritMult, sm.critMult);
        if (sm.armorPierce) this.stratagemArmorPierceTimer = Math.max(this.stratagemArmorPierceTimer, s.duration);
        this.spawnVfx(0, 1.5, 0, 0xffd859, 8.0, 0.6, 'ring');
        this.callbacks.onSfx?.('drum');
        break;
      }
      case 'ward_shield': {
        this.hero.hp = this.hero.maxHp;
        if (this.heroRespawnTimer > 0) this.heroRespawnTimer = 0;
        this.hero.shieldTimer = Math.max(this.hero.shieldTimer, s.duration);
        if (sm.keepShield) {
          this.keepInvulnTimer = Math.max(this.keepInvulnTimer, s.duration);
        }
        if (sm.atkSpeedBonus) {
          this.stratagemAtkSpeedTimer = Math.max(this.stratagemAtkSpeedTimer, s.duration);
          this.stratagemAtkSpeedBonus = Math.max(this.stratagemAtkSpeedBonus, sm.atkSpeedBonus);
        }
        if (sm.speedBonus || s.power >= 1.6) {
          this.hero.speedBoostTimer = Math.max(this.hero.speedBoostTimer, s.duration);
          this.stratagemSpeedBoostMult = Math.max(this.stratagemSpeedBoostMult, 1 + (sm.speedBonus ?? 0.45));
        }
        if (sm.returnKeep || s.id === 'zouwei_shangji') {
          this.hero.x = 0;
          this.hero.z = 5.0;
        }
        if (sm.magnetCoins || s.id === 'zouwei_shangji') {
          for (const c of this.coins) c.magnetized = true;
        }
        this.spawnVfx(this.hero.x, 1.2, this.hero.z, 0xffe484, 3.2, 0.6, 'ring');
        this.callbacks.onSfx?.('horn');
        break;
      }
    }
  }

  private triggerFireStorm(dmg: number): void {
    this.shake = Math.max(this.shake, 0.75);
    const oil = this.edict('oil_inferno');
    const radius = 2.8 * (oil ? 1.55 : 1);
    for (const e of this.getHostileEnemies()) {
      this.queueEnemyDamage(e, dmg * (oil ? 1.6 : 1), false, false, 'fire');
      e.burnTimer = Math.max(e.burnTimer, 4.5);
      this.spawnVfx(e.x, 1.0, e.z, 0xff5a1f, radius, 0.55, 'explosion');
      this.igniteOilNear(e.x, e.z, radius);
    }
    for (let i = 0; i < 6; i++) {
      const ang = (Math.PI * 2 * i) / 6;
      const x = Math.cos(ang) * 9;
      const z = Math.sin(ang) * 9;
      this.spawnVfx(x, 1.2, z, 0xff7b29, 3.5, 0.6, 'explosion');
      this.igniteOilNear(x, z, 3.5);
    }
  }

  private summonGuardsAround(cx: number, cz: number, count: number, life: number, selectedClass?: AllyUnitClass): void {
    const mods = this.getMods();
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count;
      const unitClass = selectedClass ?? ALLY_ROTATION[i % ALLY_ROTATION.length];
      const role = ALLIED_CLASSES[unitClass];
      this.allies.push({
        unitClass,
        range: role.range,
        id: this.nextId++,
        padId: 'summon',
        ...this.dryPoint({ x: clamp(cx + Math.cos(ang) * 2.2, -21, 21), z: clamp(cz + Math.sin(ang) * 2.2, -21, 21) }),
        yaw: 0,
        hp: Math.round(130 * mods.allyPower * role.hp * this.forgeRecruitHealthMultiplier),
        maxHp: Math.round(130 * mods.allyPower * role.hp * this.forgeRecruitHealthMultiplier),
        atk: Math.round(24 * mods.allyPower * role.attack),
        speed: role.speed,
        attackCd: 0.15,
        hitFlash: 0,
        isElite: true,
        lifeTimer: life
      });
    }
  }

  pickAllusion(allusionId: number): void {
    const a = ALLUSIONS_100.find((x) => x.id === allusionId);
    if (!a) return;
    this.activeAllusions.push(a);
    this.bondCounts[a.bond] += 1;
    this.stats.allusionsPicked = this.activeAllusions.length;

    if (a.mod.keepMaxHp) {
      this.keepMaxHp += a.mod.keepMaxHp;
      this.keepHp = Math.min(this.keepMaxHp, this.keepHp + a.mod.keepMaxHp);
    }
    if (this.bondCounts.hegemon === 3 && a.bond === 'hegemon') {
      this.keepMaxHp += 400;
      this.keepHp = Math.min(this.keepMaxHp, this.keepHp + 400);
    }

    if (!this.meta.discoveredAllusions.includes(a.id)) {
      this.meta.discoveredAllusions.push(a.id);
    }

    this.awaitingDraft = false;
    this.prepTimer = this.stage.pacing?.wavePrep ?? 7;
    this.callbacks.onSfx?.('victory');
    this.callbacks.onToast?.(
      '典故生效',
      `习得【${a.name}】（${BOND_INFO[a.bond].name} ${this.bondCounts[a.bond]}件）· ${a.effectDesc}`
    );
  }

  setEquippedStratagems(ids: [string, string, string]): void {
    this.meta.equippedStratagems = ids;
  }

  dropCoins(x: number, z: number, count: number, valuePerCoin = 2): void {
    for (let i = 0; i < count; i++) {
      const ang = this.rand() * Math.PI * 2;
      const spd = 2.0 + this.rand() * 3.8;
      this.coins.push({
        id: this.nextId++,
        x,
        y: 1.0,
        z,
        vx: Math.cos(ang) * spd,
        vy: 4.5 + this.rand() * 3.0,
        vz: Math.sin(ang) * spd,
        value: valuePerCoin * (this.endlessMutator === 'golden_rain' ? 1.4 : 1),
        age: 0,
        magnetized: false
      });
    }
  }

  private adjustedEnemyDamage(e: EnemyUnit, rawDmg: number, source?: DamageSource, heroHit = false): number {
    const heavy = e.archetype === 'heavy';
    const siegeEngine = e.archetype === 'chariot' || e.archetype === 'ram';
    const piercing = this.stratagemArmorPierceTimer > 0;
    if (heavy && source === 'arrow' && !piercing) {
      rawDmg *= this.stage.id === 1 ? 0.6 : 0.45;
      if (e.hitFlash <= 0.4) {
        this.callbacks.onCombatFeedback?.(e.x, e.z, '盾抗');
        this.callbacks.onSfx?.('clash');
      }
    } else if (heavy && source === 'hero_bolt' && !piercing) {
      // Decoupled qin_crossbow hero bolts take gentle 0.85x vs heavy (#056)
      rawDmg *= 0.85;
    } else if (siegeEngine && source === 'arrow' && !piercing) {
      // Chariot / ram have 0.70x arrow resistance (#062)
      rawDmg *= 0.7;
    } else if (heavy && (source === 'catapult' || source === 'cleave' || source === 'fire' || source === 'beacon')) {
      rawDmg *= this.stage.id === 1 ? 2.0 : 2.2;
      if (e.hitFlash <= 0.4) this.callbacks.onCombatFeedback?.(e.x, e.z, '破甲!');
    }
    if (source === 'catapult' && this.edict('shatter_catapult') && ARMORED_ENEMIES.includes(e.archetype)) {
      rawDmg *= 1.85;
      this.applyEnemyStun(e, 0.8);
    }
    if ((heroHit || source === 'cleave' || source === 'siege' || source === 'hero_bolt') && this.edict('cavalry_trample')) {
      rawDmg *= 1.3;
      e.trampleSlowTimer = 2;
      this.spawnVfx(e.x, 0.2, e.z, 0xe8a66b, 1.6, 0.24, 'ring');
    }
    e.hitFlash = 1;
    e.damageCount = (e.damageCount ?? 0) + 1;
    const armor = (this.endlessMutator === 'iron_wall' ? 1.25 : 1) * this.enemySupplyMultiplier;
    const vulnMult = (e.sunderTimer > 0 ? 1.3 : 1) * ((e.vulnBonusTimer ?? 0) > 0 ? 1 + (e.vulnBonusAmount ?? 0) : 1);
    return Math.max(1, Math.round(rawDmg * vulnMult / armor));
  }

  private queueEnemyDamage(e: EnemyUnit, rawDmg: number, heroHit = false, heavyHit = false, source?: DamageSource, allyHit = false, sourcePad?: BuildPad): void {
    const dmg = this.adjustedEnemyDamage(e, rawDmg, source, heroHit);
    if (heroHit && (this.generalId === 'baiqi' || this.activeSynergies.has('blood_asura'))) {
      const queued = this.pendingCommands.reduce((sum, command) =>
        command.type === 'damage-enemy' && command.enemyId === e.entityId ? sum + command.amount : sum, 0);
      this.bloodlustHeal(Math.max(0, Math.min(e.hp - queued, dmg)));
    }
    const command = { type: 'damage-enemy', enemyId: e.entityId, amount: dmg } as const;
    if (allyHit && this.activeSynergies.has('imperial_aegis')) this.allyDamage.add(command);
    if (sourcePad) this.towerDamageOwner.set(command, sourcePad);
    this.pendingCommands.push(command);
    e.hitFlash = 1;
    if (heavyHit || heroHit || source === 'catapult') {
      e.recoil = Math.max(e.recoil ?? 0, e.isBoss || e.archetype === 'boss' ? 0.26 : heavyHit ? 0.72 : 0.42);
    }
    if (heavyHit) e.heavyHitCount = (e.heavyHitCount ?? 0) + 1;
  }

  private damageCamp(camp: EnemyCamp, dmg: number, heroHit = false): void {
    if (this.ended || camp.destroyed || !Number.isFinite(dmg) || dmg <= 0) return;
    const fortified = this.mode === 'campaign' && this.wave <= 1;
    camp.campShielded = fortified;
    const floor = fortified && this.camps.every(other => other === camp || other.destroyed)
      ? Math.max(1, Math.ceil(camp.maxHp * 0.12))
      : 0;
    const incoming = fortified ? Math.min(dmg * 0.45, camp.maxHp * 0.18) : dmg;
    const dealt = Math.min(incoming, Math.max(0, camp.hp - floor));
    if (dealt <= 0) {
      if (floor > 0 && camp.hp <= floor && this.wave >= 1 && this.garrisonReinforcementTimer === null) {
        this.garrisonReinforcementTimer = 2.2;
        this.spawnWaveEnemy(camp.id, 'infantry');
        this.spawnWaveEnemy(camp.id, 'heavy');
        this.spawnWaveEnemy(camp.id, 'archer');
        this.callbacks.onToast?.('敌营坚墙', '营寨铁壁！守军出击，第二波援军杀到！');
      }
      return;
    }
    if (heroHit) this.bloodlustHeal(dealt);
    camp.hp = Math.max(floor, camp.hp - dealt);
    // Only trigger reinforcement timer on wave >= 1, never wave === 0 (#064)
    if (floor > 0 && camp.hp === floor && this.wave >= 1 && this.garrisonReinforcementTimer === null) {
      this.garrisonReinforcementTimer = 2.2;
      this.spawnWaveEnemy(camp.id, 'infantry');
      this.spawnWaveEnemy(camp.id, 'heavy');
      this.spawnWaveEnemy(camp.id, 'archer');
      this.callbacks.onToast?.('敌营坚墙', '营寨铁壁！守军出击，第二波援军杀到！');
    }
    camp.hitFlash = 1;
    if (!camp.gateBreached && camp.hp <= camp.maxHp * 0.48) {
      camp.gateBreached = true;
      this.hitstopTimer = 0.04;
      this.slowMoTimer = 0.35;
      const gate = this.fortressGate(camp);
      this.spawnVfx(gate.x, 0.35, gate.z, 0xffaf58, 4.8, 0.65, 'ring');
      this.emitSiege({ kind: 'breach', from: this.fortressGate(camp), count: 22 });
    }
    if (camp.hp <= 0) {
      camp.destroyed = true;
      camp.captured = true;
      camp.campShielded = false;
      camp.caravanTimer = 0;
      this.shout(2);
      this.slowMoTimer = 0.35;
      this.spawnVfx(camp.x, 0.35, camp.z, 0xffd378, 8, 0.8, 'ring');
      if (this.manualTargetCampId === camp.id) this.manualTargetCampId = null;
      if (this.siegeFocusCampId === camp.id) this.siegeCaptureHoldTimer = 3.2;
      camp.garrisonTimer = 9;
      this.gold += 35;
      this.queueTaxTick({ x: camp.x, z: camp.z, amount: 35, kind: 'capture' });
      this.emitSiege({ kind: 'collapse', from: camp });
      this.callbacks.onCampCollapse?.(camp.x, camp.z);
      this.stats.campsDestroyed += 1;
      if (this.narrative.supplyCut && !this.enemySupplyConvoy) this.cutSupply();
      this.meta.totalCampsDestroyed = (this.meta.totalCampsDestroyed ?? 0) + 1;
      this.shake = Math.max(this.shake, 1.0);
      this.spawnVfx(camp.x, 1.8, camp.z, 0xff6d2e, 5.5, 0.8, 'explosion');
      this.dropCoins(camp.x, camp.z, 18, 3);
      this.callbacks.onSfx?.('cheer');
      this.callbacks.onToast?.('占城战利品', `已攻克「${camp.name}」，城楼改悬「${this.playerFactionChar}」字大旗！缴获 35 刀币！`);

      if (this.camps.every((c) => c.destroyed)) {
        if (this.mode === 'endless') {
          this.gold += 55;
          this.meta.tickets = (this.meta.tickets || 0) + 1;
          this.callbacks.onToast?.('无尽破营', '♾️ 荡平全图敌营！获赠 +55 刀币与 +1 虎符，敌军正重构更强营寨！');
          this.endlessOccupationTimer = 12;
        } else {
          this.siegeFocusCampId = camp.id;
          this.siegeCaptureHoldTimer = VICTORY_HOLD_SECONDS;
          if (this.stepping) this.pendingVictory = true;
          else this.finishBattle(true);
        }
      }
    }
  }

  private updateTaxCaravans(dt: number): void {
    for (const camp of this.camps) {
      if (!camp.captured) continue;
      camp.caravanTimer = (camp.caravanTimer ?? 0) + dt;
      if (camp.caravanTimer + 1e-9 < 8) continue;
      camp.caravanTimer -= 8;
      const caravanHp = 90 + this.stage.id * 4;
      this.taxCaravans.push({
        id: this.nextId++, fromCampId: camp.id, ...this.dryPoint(camp), yaw: 0,
        goldValue: 14 + this.stage.id * 0.5, progress: 0, hp: caravanHp, maxHp: caravanHp
      });
    }
    for (let i = this.taxCaravans.length - 1; i >= 0; i--) {
      const caravan = this.taxCaravans[i];
      const camp = this.camps.find(c => c.id === caravan.fromCampId)!;
      // Hostile enemies along the lane can intercept and loot tax caravans (#067)
      let looted = false;
      for (const e of this.enemies) {
        if (e.hp <= 0 || e.charmTimer > 0) continue;
        if (Math.hypot(e.x - caravan.x, e.z - caravan.z) <= 2.2) {
          caravan.hp -= Math.max(8, e.atk) * dt * 1.4;
          if (caravan.hp <= 0) {
            looted = true;
            this.spawnVfx(caravan.x, 0.8, caravan.z, 0xff5a36, 2.6, 0.45, 'explosion');
            this.callbacks.onToast?.('商队遇袭', '敌军劫掠了运粮商队，请及时清扫官道！');
            this.taxCaravans.splice(i, 1);
            break;
          }
        }
      }
      if (looted) continue;

      caravan.progress = Math.min(1, caravan.progress + dt / 6);
      const road = this.caravanWaterRoutes.get(camp.roadId) ?? this.siegeRoad(camp);
      const point = siegeRoadPoint(road, 1 - caravan.progress);
      const { x, z } = caravan;
      this.followRoadSample(caravan, point);
      caravan.yaw = Math.atan2(caravan.x - x, caravan.z - z);
      if (Math.hypot(caravan.x, caravan.z) >= 3) continue;
      this.gold += caravan.goldValue;
      this.queueTaxTick({ x: 0, z: 0, amount: caravan.goldValue, kind: 'caravan' });
      this.callbacks.onSfx?.('caravan');
      this.taxCaravans.splice(i, 1);
    }
  }

  private updateEconomy(dt: number): void {
    this.updateTaxCaravans(dt);
    const goldMultiplier = this.getMods().goldGain;
    const homeTax = this.homeTaxRate() * goldMultiplier * dt;
    const tribute = this.tributeRate() * goldMultiplier * dt;
    this.homeTaxBank += homeTax;
    this.passiveGoldBank += homeTax;
    this.taxTimer += dt;
    const showTax = this.taxTimer >= 3 - 1e-9;
    if (showTax) {
      this.taxTimer -= 3;
      this.queueTaxTick({ x: 0, z: 0, amount: Math.floor(this.homeTaxBank), kind: 'tax' });
      this.homeTaxBank %= 1;
    }
    for (const camp of this.camps) {
      if (!camp.captured) continue;
      this.passiveGoldBank += tribute;
      camp.tributeBank += tribute;
      if (showTax) {
        this.queueTaxTick({ x: camp.x, z: camp.z, amount: Math.floor(camp.tributeBank), kind: 'tribute' });
        camp.tributeBank %= 1;
      }
      camp.garrisonTimer = Math.max(0, camp.garrisonTimer - dt);
      if (camp.garrisonTimer > 1e-9 || this.getArmyPopulation() >= this.getMaxArmyCap()) continue;
      const target = this.nearestEnemyCity(camp.x, camp.z) ?? (this.mode === 'endless' ? camp : undefined);
      if (!target) continue;
      const gate = this.fortressGate(camp, 3.2);
      const classes = ['halberdier', 'archer', 'cavalry'] as const;
      this.summonGuardsAround(gate.x - 2.2, gate.z, 1, -1, classes[this.garrisonRotation++ % classes.length]);
      const troop = this.allies[this.allies.length - 1];
      troop.siegeCamp = target.id;
      troop.siegeWaypoint = this.siegeRoad(target).length - 1;
      camp.garrisonTimer = 9;
    }
    const coins = Math.floor(this.passiveGoldBank);
    this.gold += coins;
    this.passiveGoldBank -= coins;
    if (this.endlessOccupationTimer > 0) {
      this.endlessOccupationTimer -= dt;
      if (this.endlessOccupationTimer <= 1e-9) {
        this.endlessOccupationTimer = 0;
        for (const camp of this.camps) {
          camp.maxHp = Math.round(camp.maxHp * 1.45);
          camp.hp = camp.maxHp;
          camp.destroyed = camp.captured = camp.gateBreached = false;
          camp.tributeBank = camp.garrisonTimer = 0;
        }
      }
    }
  }

  stepFrame(rawDt: number): void {
    const realDt = Math.max(0, Math.min(rawDt, 0.05));
    this.hitstopTimer = Math.max(0, this.hitstopTimer - realDt);
    if (!this.ended && (this.paused || this.awaitingDraft || this.pendingEdictChoices)) return;
    const slowTime = Math.min(realDt, this.slowMoTimer);
    this.slowMoTimer = Math.max(0, this.slowMoTimer - realDt);
    this.step(this.ended ? realDt : realDt - slowTime * 0.58);
  }

  step(rawDt: number): void {
    if (this.ended) {
      this.updateSiegeCameraHold(Math.max(0, Math.min(rawDt, 0.05)));
      return;
    }
    if (this.paused || this.awaitingDraft || this.pendingEdictChoices) return;
    const scaled = Math.min(rawDt, 0.05) * this.speedMult;
    if (!Number.isFinite(scaled) || scaled <= 0) return;

    this.tickAcc += scaled;
    let guard = 0;
    while (this.tickAcc >= FIXED_DT && guard < 6 && !this.ended && !this.awaitingDraft && !this.pendingEdictChoices) {
      this.tickAcc -= FIXED_DT;
      this.stepping = true;
      try {
        this.stepFixed(FIXED_DT);
      } finally {
        this.stepping = false;
      }
      guard++;
    }
  }

  private updateSiegeCameraHold(dt: number): void {
    if (this.siegeCaptureHoldTimer <= 0) return;
    this.siegeCaptureHoldTimer = Math.max(0, this.siegeCaptureHoldTimer - dt);
    if (this.siegeCaptureHoldTimer > 1e-9) return;
    this.siegeCaptureHoldTimer = 0;
    const captured = this.camps.find(camp => camp.id === this.siegeFocusCampId);
    if (!captured?.captured) return;
    const next = this.ledSiege && this.counterAttackMode
      ? this.nearestEnemyCity(captured.x, captured.z) : undefined;
    this.siegeFocusCampId = next?.id ?? null;
  }

  private get canAutoAssault(): boolean {
    return this.mode !== 'campaign' || this.wave >= (this.stage.pacing?.autoAssaultWave ?? 0);
  }

  private stepFixed(dt: number): void {
    this.updateSiegeCameraHold(dt);
    this.time += dt;
    if (!this.preBattleBriefingHold) this.stats.elapsed += dt;
    this.shake = Math.max(0, this.shake - dt * 2.5);
    this.keepHitFlash = Math.max(0, this.keepHitFlash - dt * 3);
    this.keepInvulnTimer = Math.max(0, this.keepInvulnTimer - dt);
    const hadOverdrive = this.towerOverdriveTimer > 0;
    this.towerOverdriveTimer = Math.max(0, this.towerOverdriveTimer - dt);
    if (hadOverdrive && this.towerOverdriveTimer <= 0) {
      this.stratagemTowerRateMult = 1;
      this.stratagemTowerDmgBonus = 0;
      this.stratagemAllyDmgBonus = 0;
      this.stratagemTowerRangeBonus = 0;
      this.stratagemCritBonus = 0;
      this.stratagemCritMult = 1;
    }
    this.stratagemArmorPierceTimer = Math.max(0, this.stratagemArmorPierceTimer - dt);
    this.stratagemHeroAtkTimer = Math.max(0, this.stratagemHeroAtkTimer - dt);
    if (this.stratagemHeroAtkTimer <= 0) this.stratagemHeroAtkBonus = 0;
    this.stratagemAtkSpeedTimer = Math.max(0, this.stratagemAtkSpeedTimer - dt);
    if (this.stratagemAtkSpeedTimer <= 0) this.stratagemAtkSpeedBonus = 0;
    this.stratagemCritTimer = Math.max(0, this.stratagemCritTimer - dt);
    this.doubleLootTimer = Math.max(0, this.doubleLootTimer - dt);
    this.globalFearTimer = Math.max(0, this.globalFearTimer - dt);
    this.feverTimer = Math.max(0, this.feverTimer - dt);
    this.armyFeastTimer = this.armyFeastTimer > dt + 1e-9 ? this.armyFeastTimer - dt : 0;
    this.grandSiegeMusicTimer = Math.max(0, this.grandSiegeMusicTimer - dt);
    if (!this.preBattleBriefingHold) {
      this.updateEconomy(dt);
      this.updateTreasureChests(dt);
    }
    if (!this.siegeReadyNotified && !this.siegePromptDismissed && this.getFortressReadiness().isRockSolid) {
      this.siegeReadyNotified = true;
    }
    if (this.autoBattle && this.autoUpgrade && this.manualOverrideTimer <= 0 && !this.preBattleBriefingHold) {
      this.autoUpgradeCd -= dt;
      if (this.autoUpgradeCd <= 0) {
        this.autoUpgradeCd = 1.75;
        const expand = this.gold > 65 || this.getFortressReadiness().isRockSolid;
        const plan = this.getBestBuildRecommendation();
        // Steward auto-builds/upgrades when gold comfortably covers it (keeps hero moving smoothly!)
        if (plan && this.gold >= plan.cost) {
          this.buildOrUpgradePad(plan.pad.id, plan.kind);
        }
        const builtCount = this.pads.filter(p => p.kind !== null).length;
        if (builtCount >= 4 && this.forgeLevel < 5 && this.gold >= this.forgeCost + 45) {
          this.forgeWeapons();
        }
        if (expand) {
          if (!this.upgradeCityProsperity()) {
            const space = this.getMaxArmyCap() - this.getArmyPopulation();
            if (space >= 3 && this.ledSiege && this.gold >= RECRUIT_SQUADS.siege_corps.cost) this.recruitSquad('siege_corps');
            else if (space >= 5) this.recruitSquad('vanguard');
            else if (space >= 3) this.recruitSquad('cavalry_chariot');
          }
          if (this.canAutoAssault && !this.ledSiege && (this.getArmyPopulation() > 0 || this.gold >= GRAND_SIEGE_COST)) this.leadArmyToSiege(false);
        }
      }
    }
    if (this.waveActive) {
      this.heroRage = Math.min(100, this.heroRage + dt * 1.8);
    }
    if (this.killComboTimer > 0) {
      this.killComboTimer -= dt;
      if (this.killComboTimer <= 0) this.killCombo = 0;
    }

    for (const k of Object.keys(this.stratagemCooldowns)) {
      this.stratagemCooldowns[k] = Math.max(0, this.stratagemCooldowns[k] - dt);
    }

    this.enemyGridDirty = true;
    if (this.oilBarrels.length) this.updateOilBarrels(dt);
    // 1. Update Hero movement, Thronefall stand-to-build, auto-combat & coin magnet!
    this.updateHero(dt);

    // 2. Update Coins physics & pickup (frozen during pre-battle briefing hold)
    if (!this.preBattleBriefingHold) this.updateCoins(dt);

    // 3. Evaluate @wardspire/core Highland Towers
    this.evaluateWardspireTowers();
    this.updateSiegeTowers(dt);
    this.updateSiege(dt);
    if (this.ended) return;
    this.updateEnemyTactics(dt);

    // 4. Step @wardspire/core deterministic 20Hz Simulation!
    const cmds = this.pendingCommands.splice(0, this.pendingCommands.length);
    this.allyFinishes.clear();
    this.towerFinishes.clear();
    {
      const remaining = new Map<string, number>();
      const trackAlly = this.activeSynergies.has('imperial_aegis');
      for (const command of cmds) {
        if (command.type !== 'damage-enemy') continue;
        const hp = remaining.get(command.enemyId) ?? this.enemyByEntityId.get(command.enemyId)?.hp ?? 0;
        if (hp <= 0) continue;
        remaining.set(command.enemyId, hp - command.amount);
        if (command.amount >= hp) {
          if (trackAlly && this.allyDamage.has(command)) this.allyFinishes.add(command.enemyId);
          const pad = this.towerDamageOwner.get(command);
          if (pad) this.towerFinishes.set(command.enemyId, pad);
        }
      }
    }
    const frameRes = this.simulation.step(cmds);
    if (!frameRes.ok) {
      this.finishBattle(false);
      return;
    }
    const frame = frameRes.value;
    this.stats.ticks = frame.tick;
    this.replayRecorder.recordTick(frame.tick, cmds);

    // 5. Sync EnemyUnits from Wardspire Snapshot & Events
    this.syncEnemiesFromWardspire(frame.snapshot, frame.events, dt);
    this.enemyGridDirty = true;

    // 6. Update Friendly Barracks Soldiers & Fire Oxen
    this.updateAllies(dt);
    this.updateCrowdSpacing();
    this.updateFireOxen(dt);

    // 7. Update Projectiles & VFX
    this.updateProjectilesAndVfx(dt);

    // 8. Wave Director
    if (this.keepHp > 0 && !this.pendingVictory) this.updateWaveDirector(dt);

    // 9. Keep survival check
    if (this.keepHp > 0 && this.keepHp < this.keepMaxHp * 0.3 && !this.issuedKeepAlert && !this.pendingVictory) {
      this.issuedKeepAlert = true;
      this.emitDialogue('wave_alert', [this.narrative.keep_alert]);
    }
    if (this.keepHp <= 0) {
      this.finishBattle(false);
    } else if (this.pendingVictory) {
      this.finishBattle(true);
    }
  }

  private get useSpatialGrid(): boolean {
    return this.enemies.length + this.allies.length >= SPATIAL_GRID_MIN_UNITS;
  }

  private rebuildEnemyGrid(): void {
    if (!this.enemyGridDirty && this.enemyGridPopulated) return;
    this.enemyGridDirty = false;
    this.enemyGridPopulated = true;
    this.enemyGrid.clear();
    for (const enemy of this.enemies) if (enemy.hp > 0) this.enemyGrid.insert(enemy);
  }

  private get indexedEnemies(): SpatialHashGrid<EnemyUnit> | undefined {
    if (this.useSpatialGrid) {
      this.rebuildEnemyGrid();
      return this.enemyGrid;
    }
    if (this.enemyGridPopulated) {
      this.enemyGrid.clear();
      this.enemyGridPopulated = false;
    }
  }

  private findNearestEnemy(x: number, z: number, radius: number, predicate: (enemy: EnemyUnit) => boolean) {
    const grid = this.indexedEnemies;
    return grid ? grid.findNearest(x, z, radius, predicate)
      : this.findNearestUnit(this.enemies, x, z, radius, predicate);
  }

  private findNearestUnit<T extends EnemyUnit | AllyUnit>(
    units: readonly T[], x: number, z: number, radius: number, predicate: (unit: T) => boolean
  ): T | undefined {
    let nearest: T | undefined;
    let best = radius * radius;
    for (const unit of units) {
      const distance = (unit.x - x) ** 2 + (unit.z - z) ** 2;
      if (distance <= best && (!nearest || distance < best) && unit.hp > 0 && predicate(unit)) {
        nearest = unit;
        best = distance;
      }
    }
    return nearest;
  }

  private queryEnemies(x: number, z: number, radius: number, out: EnemyUnit[]): EnemyUnit[] {
    const grid = this.indexedEnemies;
    if (grid) return grid.queryRadius(x, z, radius, out);
    out.length = 0;
    const radiusSquared = radius * radius;
    for (const enemy of this.enemies) {
      if (enemy.hp > 0 && (enemy.x - x) ** 2 + (enemy.z - z) ** 2 <= radiusSquared) out.push(enemy);
    }
    return out;
  }

  private updateCrowdSpacing(): void {
    this.crowdGrid.clear();
    if (this.useSpatialGrid) {
      for (const enemy of this.enemies) enemy.crowdSlot = this.crowdGrid.insert(enemy);
      for (const ally of this.allies) ally.crowdSlot = this.crowdGrid.insert(ally);
      return;
    }
    const enemyCount = this.enemies.length;
    const total = enemyCount + this.allies.length;
    for (let i = 0; i < total; i++) {
      const unit = i < enemyCount ? this.enemies[i] : this.allies[i - enemyCount];
      const x = Math.floor(unit.x / CROWD_CELL_SIZE);
      const z = Math.floor(unit.z / CROWD_CELL_SIZE);
      let slot = 0;
      for (let j = 0; j < i; j++) {
        if (this.crowdCellX[j] === x && this.crowdCellZ[j] === z) slot++;
      }
      this.crowdCellX[i] = x;
      this.crowdCellZ[i] = z;
      unit.crowdSlot = slot;
    }
  }

  private updateHero(dt: number): void {
    const mods = this.getMods();
    this.hero.attackCd = Math.max(0, this.hero.attackCd - dt * this.armyAttackRate);
    this.hero.shieldTimer = Math.max(0, this.hero.shieldTimer - dt);
    this.hero.speedBoostTimer = Math.max(0, this.hero.speedBoostTimer - dt);
    if (this.hero.speedBoostTimer <= 0) this.stratagemSpeedBoostMult = 1.45;
    this.hero.swingFlash = Math.max(0, this.hero.swingFlash - dt * 4);

    // Wounded hero respawn recovery at Keep (#040)
    if (this.heroRespawnTimer > 0) {
      this.heroRespawnTimer = Math.max(0, this.heroRespawnTimer - dt);
      this.hero.x = 0;
      this.hero.z = 4.8;
      this.hero.hp = Math.round(this.hero.maxHp * (1 - this.heroRespawnTimer / 8));
      if (this.heroRespawnTimer <= 0) {
        this.hero.hp = this.hero.maxHp;
        this.hero.shieldTimer = Math.max(this.hero.shieldTimer, 2);
        this.spawnVfx(this.hero.x, 1.0, this.hero.z, 0xffe484, 3.2, 0.5, 'ring');
        this.callbacks.onToast?.('主公复出', '主公伤愈重返战阵！');
      }
      return;
    }

    // Gentle HP regen only when out of immediate melee danger (#040)
    if (this.hero.hp < this.hero.maxHp) {
      const inDanger = this.enemies.some(e => e.hp > 0 && e.charmTimer <= 0 && Math.hypot(e.x - this.hero.x, e.z - this.hero.z) < 5);
      if (!inDanger) {
        this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + dt * 6);
      }
    }

    let waypointDistance = Infinity;
    let vx = this.inputMoveX;
    let vz = this.inputMoveZ;
    if (Math.hypot(vx, vz) > 0.05) {
      this.hero.moveTargetX = null;
      this.hero.moveTargetZ = null;
      if (this.autoBattle) {
        this.notifyManualControl();
        this.autoIntentText = '手动操马中…';
      }
    } else {
      if (this.manualOverrideTimer > 0) {
        this.manualOverrideTimer = Math.max(0, this.manualOverrideTimer - dt);
      }
      if (this.autoBattle && this.manualOverrideTimer <= 0 && !this.preBattleBriefingHold) {
        const siegeTarget = this.ledSiege && this.counterAttackMode ? this.nearestEnemyCity(this.hero.x, this.hero.z) : undefined;
        if (siegeTarget) {
          this.autoDecisionCd -= dt;
          if (this.autoDecisionCd <= 0) {
            this.autoDecisionCd = 0.35;
            this.targetHeroSiege(siegeTarget);
          }
        } else {
          this.updateAutoCommander(dt);
        }
      }

      if (this.hero.moveTargetX !== null && this.hero.moveTargetZ !== null) {
        const route = this.heroRoute(this.hero, { x: this.hero.moveTargetX, z: this.hero.moveTargetZ });
        const next = route[0];
        const dx = next ? next.x - this.hero.x : 0;
        const dz = next ? next.z - this.hero.z : 0;
        const d = Math.hypot(dx, dz);
        if (route.length <= 1 && d < 0.65) {
          this.hero.moveTargetX = null;
          this.hero.moveTargetZ = null;
          if (this.autoBattle && this.autoPlanWaypoints.length > 1) {
            this.autoPlanWaypoints.shift();
            this.hero.moveTargetX = this.autoPlanWaypoints[0].x;
            this.hero.moveTargetZ = this.autoPlanWaypoints[0].z;
          }
        } else if (d > 0) {
          waypointDistance = d;
          vx = dx / d;
          vz = dz / d;
        }
      }
    }

    const len = Math.hypot(vx, vz);
    if (len > 0.01) {
      const speed = 9.2 * mods.heroSpeed;
      const nx = vx / Math.max(1, len);
      const nz = vz / Math.max(1, len);
      const travel = Math.min(speed * dt, waypointDistance);
      let nextX = clamp(this.hero.x + nx * travel, -22, 22);
      let nextZ = clamp(this.hero.z + nz * travel, -22, 22);
      const keepDist = Math.hypot(nextX, nextZ);
      if (keepDist < 3.6 && keepDist > 0.01) {
        nextX = (nextX / keepDist) * 3.6;
        nextZ = (nextZ / keepDist) * 3.6;
      }
      Object.assign(this.hero, resolveWaterStep(this.waterNav, this.hero.x, this.hero.z, nextX, nextZ));
      this.hero.yaw = Math.atan2(nx, nz);
    }

    const gCell = worldToGrid(this.hero.x, this.hero.z);
    const cell = this.grid.cellAt({ x: gCell.gx, y: gCell.gy });
    this.hero.y = (cell?.z ?? 1) * 0.65;

    // Thronefall-style stand-on-pad auto-build / upgrade + Hero field repair of sabotaged towers (#059, #063)!
    for (const pad of this.pads) {
      pad.fireFlash = Math.max(0, pad.fireFlash - dt * 3);
      const d = Math.hypot(this.hero.x - pad.x, this.hero.z - pad.z);
      // Hero standing near a sabotaged tower repairs it in 2s (#063)
      if ((pad.sabotageUntil ?? 0) > this.time && d < 2.6) {
        pad.sabotageUntil = Math.max(this.time, (pad.sabotageUntil ?? this.time) - dt * 2.5);
        if (pad.sabotageUntil <= this.time) {
          this.spawnVfx(pad.x, pad.elevation * 0.8 + 0.5, pad.z, 0x7ef5a8, 2.6, 0.45, 'ring');
          this.callbacks.onCombatFeedback?.(pad.x, pad.z, '抢修完成!');
          this.callbacks.onSfx?.('build');
        }
      }
      const preferredKind =
        this.autoBattle && pad.id === this.autoTargetPadId && this.autoTargetPadKind
          ? this.autoTargetPadKind
          : undefined;
      const cost = this.getPadCost(pad, preferredKind);
      // In auto mode: build or upgrade; in manual mode: allow stand-to-upgrade on already-built pads when stationary (#059)
      const allowStandCharge = this.autoBattle || (pad.kind !== null && len < 0.05);
      if (allowStandCharge && d < 2.35 && cost !== null && this.gold >= cost) {
        pad.standProgress = Math.min(1, pad.standProgress + dt * 1.65);
        if (pad.standProgress >= 1) {
          this.buildOrUpgradePad(pad.id, preferredKind);
          if (pad.id === this.autoTargetPadId) {
            this.autoTargetPadId = null;
            this.autoTargetPadKind = null;
            this.autoDecisionCd = 0;
          }
        }
      } else {
        pad.standProgress = Math.max(0, pad.standProgress - dt * 2.5);
      }
    }

    // Hero auto-combat: strike nearest enemy or enemy camp within 6.4 + rangeBonus units!
    if (this.hero.attackCd <= 0) {
      const weapon = HERO_WEAPON_MAP[this.heroWeaponId];
      const range = 6.4 + weapon.rangeBonus;
      const nearestEnemy = this.findNearestEnemy(this.hero.x, this.hero.z, range,
        e => e.hp > 0 && e.charmTimer <= 0 && (e.x - this.hero.x) ** 2 + (e.z - this.hero.z) ** 2 < range * range);

      const atkRateMult = mods.heroSpeed * weapon.rateMult * (this.edict('baiqi_frenzy') ? 1.3 : 1) * (1 + this.stratagemAtkSpeedBonus);
      const rawInterval = 0.42 / Math.max(0.25, atkRateMult);
      const effectiveInterval = Math.max(0.12, rawInterval);
      // Convert overflow attack speed beyond 0.12s floor into +8% damage per +10% overflow (#045)
      const overflowDmgMult = rawInterval < 0.12 ? 1 + ((0.12 / rawInterval) - 1) * 0.8 : 1;
      const critMult = 1.85 + mods.critDmgBonus;

      if (nearestEnemy) {
        const isCrit = this.rand() < mods.critChance + weapon.critBonus + this.nightCritBonus(this.hero) + (this.edict('baiqi_frenzy') ? 0.2 : 0);
        const dmg = Math.round(28 * mods.heroAtk * weapon.atkMult * overflowDmgMult * (isCrit ? critMult : 1));
        if (isCrit) this.hitstopTimer = 0.04;
        this.strikeWithWeapon(nearestEnemy, dmg, isCrit);
        this.callbacks.onDamageFloat?.(nearestEnemy.x, nearestEnemy.z, dmg, isCrit);
        this.hero.attackCd = effectiveInterval;
        this.hero.swingFlash = 1;
        this.hero.yaw = Math.atan2(nearestEnemy.x - this.hero.x, nearestEnemy.z - this.hero.z);

        // Bai Qi Frenzy / Blood Asura cleave wave on swing!
        if (this.edict('baiqi_frenzy')) {
          const asura = this.activeSynergies.has('blood_asura');
          const cleaveRadius = asura ? 10 : 3.4 * 1.45;
          if (asura) {
            this.spawnVfx(nearestEnemy.x, 0.35, nearestEnemy.z, 0xff244b, cleaveRadius, 0.58, 'ring');
            this.spawnVfx(nearestEnemy.x, 0.85, nearestEnemy.z, 0xff4264, cleaveRadius * 0.8, 0.48, 'slash');
          }
          for (const other of this.queryEnemies(nearestEnemy.x, nearestEnemy.z, cleaveRadius, this.enemyNeighbors)) {
            if (other.id !== nearestEnemy.id && other.hp > 0 && other.charmTimer <= 0 && Math.hypot(other.x - nearestEnemy.x, other.z - nearestEnemy.z) < cleaveRadius) {
              this.queueEnemyDamage(other, Math.round(dmg * (asura ? 0.9 : 0.55)), true, isCrit, 'cleave');
            }
          }
        }

        this.callbacks.onSfx?.(isCrit ? 'crit' : 'bolt');
      } else {
        // Attack nearby Enemy Camp directly!
        const camp = this.camps.find(
          (c) => !c.destroyed && Math.hypot(c.x - this.hero.x, c.z - this.hero.z) < 6.8 + weapon.rangeBonus
        );
        if (camp) {
          const nightCrit = this.nightCritBonus(this.hero);
          const critical = nightCrit > 0 && this.rand() < nightCrit;
          const dmg = Math.round(32 * mods.heroAtk * weapon.atkMult * overflowDmgMult * (critical ? critMult : 1));
          this.igniteOilNear(camp.x, camp.z, 2.4);
          this.damageCamp(camp, dmg, true);
          this.hero.attackCd = effectiveInterval;
          this.hero.yaw = Math.atan2(camp.x - this.hero.x, camp.z - this.hero.z);
          this.hero.swingFlash = 1;
          this.launchProjectile(weapon.projectileStyle, this.hero.x, this.hero.y + 1.4, this.hero.z, camp.x, camp.z, weapon.colorHex);
          this.callbacks.onSfx?.('clash');
        }
      }
    }
  }

  private launchProjectile(
    kind: Projectile3D['kind'], x: number, y: number, z: number,
    targetX: number, targetZ: number, color: number, targetY = 1, synergy?: Projectile3D['synergy']
  ): void {
    this.projectiles.push({
      id: this.nextId++, kind, synergy, startX: x, startY: y, startZ: z, x, y, z,
      targetX, targetY, targetZ, progress: 0, duration: synergy === 'meteor_apocalypse' ? 0.52 : kind === 'lightning' ? 0.12 : 0.24,
      arcHeight: synergy === 'meteor_apocalypse' ? 6 : kind === 'flame' ? 0.55 : 0.08, color
    });
  }

  private strikeWithWeapon(first: EnemyUnit, damage: number, isCrit = false): void {
    const id = this.heroWeaponId;
    const weapon = HERO_WEAPON_MAP[id];
    const targets = new Set([first]);
    let source = { x: this.hero.x, y: this.hero.y + 1.4, z: this.hero.z };
    let target: EnemyUnit | undefined = first;
    let shotCount = 0;
    const yaw = Math.atan2(first.x - source.x, first.z - source.z);
    for (let i = 0; target && i < weapon.cleaveCount; i++) {
      const hit: EnemyUnit = target;
      shotCount++;
      const siege = hit.archetype === 'chariot' || hit.archetype === 'ram';
      if (id === 'battle_axe' && siege) this.applyEnemyStun(hit, 1.15);
      this.queueEnemyDamage(hit, damage * (i ? 0.65 : 1) * (id === 'battle_axe' && siege ? 1.8 : 1), true, isCrit, id === 'qin_crossbow' ? 'hero_bolt' : id === 'mohist_flame' ? 'fire' : 'cleave');
      this.igniteOilNear(hit.x, hit.z, 2.4);
      if (id === 'iron_mace') {
        hit.sunderTimer = 4;
        if (i === 0) this.spawnVfx(hit.x, 0.35, hit.z, 0xe1d898, 2.8, 0.32, 'ring');
      }
      if (id === 'mohist_flame' || id === 'ganjiang_twin') hit.burnTimer = Math.max(hit.burnTimer, 3);
      if (id === 'ganjiang_twin') hit.slowTimer = Math.max(hit.slowTimer, 2.3);
      this.launchProjectile(weapon.projectileStyle, source.x, source.y, source.z, hit.x, hit.z, weapon.colorHex);
      if (id === 'ganjiang_twin') this.launchProjectile('flame', source.x, source.y + 0.2, source.z, hit.x, hit.z, 0xff6938);
      if (id === 'thunder_scroll') source = { x: hit.x, y: 1, z: hit.z };
      const nearby = this.enemies.filter(e => !targets.has(e) && e.hp > 0 && e.charmTimer <= 0 &&
        Math.hypot(e.x - hit.x, e.z - hit.z) <= (id === 'thunder_scroll' ? 5 : 3) * (this.edict('baiqi_frenzy') ? 1.45 : 1) &&
        (id !== 'qin_crossbow' || Math.cos(Math.atan2(e.x - source.x, e.z - source.z) - yaw) >= 0.88) &&
        (id === 'thunder_scroll' || Math.hypot(e.x - this.hero.x, e.z - this.hero.z) <= 6.4 + weapon.rangeBonus));
      target = nearby.sort((a, b) => Math.hypot(a.x - hit.x, a.z - hit.z) - Math.hypot(b.x - hit.x, b.z - hit.z))[0];
      if (target) targets.add(target);
    }
    if (id === 'qin_crossbow') {
      const length = Math.hypot(first.x - source.x, first.z - source.z);
      for (let i = shotCount; i < weapon.cleaveCount; i++) {
        const spread = yaw + (i === 1 ? -0.23 : 0.23);
        this.launchProjectile('bolt', source.x, source.y, source.z,
          source.x + Math.sin(spread) * length, source.z + Math.cos(spread) * length, weapon.colorHex);
      }
    }
  }

  private allyDamageSource(ally: AllyUnit): DamageSource | undefined {
    if (ally.unitClass === 'mohist_pyro') return 'fire';
    if (ally.siegeCamp || ['siege_ram', 'siege_tower', 'chariot', 'cavalry'].includes(ally.unitClass)) return 'siege';
    return undefined;
  }

  private attackWithAlly(a: AllyUnit, x: number, z: number): number {
    const charging = a.unitClass === 'cavalry' && (a.chargeDistance ?? 0) >= 2.4;
    a.chargeDistance = 0;
    if (a.unitClass === 'archer' || a.unitClass === 'mohist_pyro' || a.unitClass === 'siege_tower') {
      const flame = a.unitClass === 'mohist_pyro';
      if (flame) this.launchProjectile('flame', a.x, 1.15, a.z, x, z, 0xff6528);
      else this.emitSiege({ kind: 'arrow', from: { x: a.x, z: a.z, y: a.unitClass === 'siege_tower' ? 4 : 1.15 }, to: { x, z } });
    } else {
      this.spawnVfx(x, 0.9, z, 0xffe484, a.unitClass === 'chariot' || charging ? 2.6 : 1.2, 0.22, 'slash');
    }
    return a.atk * this.allyAttackMultiplier(a) * (charging ? 1.65 : 1);
  }

  private updateSiegeTowers(dt: number): void {
    const mods = this.getMods();
    const snap = this.simulation.snapshot();
    const pathDistById = new Map<string, number>();
    for (const se of snap.enemies) pathDistById.set(se.id, se.pathDistance);

    for (const pad of this.pads) {
      if (pad.kind !== 'ballista' && pad.kind !== 'flamethrower') continue;
      const speed = this.towerCooldownSpeed(pad);
      pad.shotCooldown -= dt * speed;
      if (pad.shotCooldown > 0 || speed === 0) continue;
      const flame = pad.kind === 'flamethrower';
      const spec = SIEGE_TOWERS[flame ? 1 : 0];
      const elev = computeElevationAdvantage(pad.elevation, 1);
      // Apply elevation range multiplier (+28% on high ground) (#048)
      const range = (spec.range + (pad.level - 1) * 1.2) * mods.towerRange * elev.rangeMultiplier;
      const targetMode = pad.targetMode ?? (flame ? 'first' : 'strongest');
      const candidates = this.queryEnemies(pad.x, pad.z, range, this.enemyNeighbors)
        .filter(e => e.hp > 0 && e.charmTimer <= 0).map(e => ({
          e, x: e.x - pad.x, z: e.z - pad.z, distance: Math.hypot(e.x - pad.x, e.z - pad.z),
          pathDist: pathDistById.get(e.entityId) ?? 0
        })).filter(e => e.distance > 0.01);
      candidates.sort((a, b) => {
        if (targetMode === 'strongest') return b.e.hp - a.e.hp || a.distance - b.distance;
        if (targetMode === 'weakest') return a.e.hp - b.e.hp || a.distance - b.distance;
        if (targetMode === 'closest') return a.distance - b.distance || a.e.id - b.e.id;
        return b.pathDist - a.pathDist || a.distance - b.distance;
      });
      const first = candidates[0];
      if (!first) continue;
      const nx = first.x / first.distance;
      const nz = first.z / first.distance;
      const targets = candidates.filter(e => {
        const ahead = e.x * nx + e.z * nz;
        return ahead > 0 && (flame ? ahead / e.distance >= 0.78 : Math.abs(e.x * nz - e.z * nx) <= 0.85);
      }).slice(0, flame ? 5 : 3);
      pad.aimYaw = Math.atan2(nx, nz);
      pad.fireFlash = 1;
      // Scale attack interval faster at Lv2/Lv3 (#048)
      pad.shotCooldown = Math.max(0.25, (spec.interval * (1 - (pad.level - 1) * 0.10)) / Math.max(0.25, mods.towerRate));
      const bonusCrit = this.nightCritBonus(pad) + (this.towerOverdriveTimer > 0 ? this.stratagemCritBonus : 0);
      const critical = bonusCrit > 0 && this.rand() < bonusCrit;
      const critMult = 1.85 + mods.critDmgBonus;
      const firstElev = computeElevationAdvantage(pad.elevation, first.e.elevation);
      // 6-piece Mohist doubles elevation damage bonus across ALL tower kinds (#048, #055)
      const mohistElevMult = this.bondCounts.defense >= 6 && firstElev.deltaZ > 0
        ? 1 + (firstElev.damageMultiplier - 1) * 2
        : firstElev.damageMultiplier;
      const damage = (critical ? critMult : 1) * spec.damage * (1 + (pad.level - 1) * 0.48) * mods.towerDmg * mohistElevMult;
      const muzzleY = (pad.elevation >= 3 ? 1.45 : 0.38) + 1.12 + pad.level * 0.13;
      for (const { e } of targets) {
        this.queueEnemyDamage(e, damage * (!flame && ARMORED_ENEMIES.includes(e.archetype) ? 1.6 : 1), false, !flame, flame ? 'fire' : undefined, false, pad);
        if (flame) {
          e.burnTimer = Math.max(e.burnTimer, 3.4);
          this.igniteOilNear(e.x, e.z, 2.4);
          this.launchProjectile('flame', pad.x, muzzleY, pad.z, e.x, e.z, 0xff621f);
        }
      }
      if (!flame) this.launchProjectile('siege_bolt', pad.x, muzzleY, pad.z,
        pad.x + nx * range, pad.z + nz * range, 0xffb142);
      this.callbacks.onSfx?.(flame ? 'catapult' : 'bolt');
    }
  }

  private get enemySupplyMultiplier(): number {
    return this.supplyCutActive ? this.narrative.supplyCut?.multiplier ?? 1 : 1;
  }

  private siegeEnemyDamageScale(): number {
    // globalFearTimer reduces enemy attack damage by 25% (#051)
    return (this.siegeSmokeTimer > 0 ? 0.45 : 1) * (this.globalFearTimer > 0 ? 0.75 : 1) * this.enemySupplyMultiplier;
  }

  private getKeepGuardArmor(): number {
    return Math.hypot(this.hero.x, this.hero.z) < 8 ? HERO_WEAPON_MAP[this.heroWeaponId].armorBonus : 0;
  }

  private updateEnemyTactics(dt: number): void {
    this.standardGrid.clear();
    this.allyGrid.clear();
    const indexed = this.useSpatialGrid;
    const alive = (unit: AllyUnit) => unit.hp > 0;
    this.activeStandards.length = 0;
    if (indexed) for (const a of this.allies) if (alive(a)) this.allyGrid.insert(a);
    for (const e of this.enemies) {
      if (e.archetype !== 'bannerman' || e.charmTimer > 0 || e.hp <= 0) continue;
      if (indexed) this.standardGrid.insert(e);
      else this.activeStandards.push(e);
    }
    const mutSpeedMult = this.activeMutators.reduce((a, m) => a * (m.enemySpeedMult || 1), 1);
    const engagedCounts = new Map<number, number>();
    const meleeBlockers = this.allies.filter(a => a.hp > 0 && a.range <= 3.0);

    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      const otherStandard = (b: EnemyUnit) =>
        b !== e && (b.x - e.x) ** 2 + (b.z - e.z) ** 2 < 5.2 ** 2;
      e.auraBuff = e.charmTimer <= 0 && (indexed
        ? this.standardGrid.findNearest(e.x, e.z, 5.2, otherStandard)
        : this.findNearestUnit(this.activeStandards, e.x, e.z, 5.2, otherStandard)) !== undefined;
      const baseSpeed = ENEMY_ARCHETYPES[e.archetype].speed * (e.supplyConvoy ? 0.47 : 1) * (this.endlessMutator === 'swift_steeds' ? 1.22 : 1) * mutSpeedMult;
      e.siegeSlowTimer = Math.max(0, (e.siegeSlowTimer ?? 0) - dt);
      const slowMult = e.slowTimer > 0 ? (e.slowFactor ?? 0.55) : 1;
      const fearSlow = this.globalFearTimer > 0 ? 0.8 : 1;
      let speed = Math.round(baseSpeed * (e.auraBuff ? 1.25 : 1) * slowMult * fearSlow * (e.siegeSlowTimer > 0 ? 0.45 : 1) *
        ((e.floodSlowTimer ?? 0) > 0 ? 0.5 : 1) * ((e.trampleSlowTimer ?? 0) > 0 ? 0.65 : 1));
      // Boss minimum 0.40x speed floor (#061)
      if (e.archetype === 'boss') {
        speed = Math.max(Math.round(baseSpeed * 0.4), speed);
      }
      if (e.stunTimer > 0) speed = 0;

      if (e.archetype === 'sapper' && !e.sapperSpent && e.charmTimer <= 0 && e.stunTimer <= 0) {
        const vulnerable = (pad: BuildPad) => pad.kind && pad.kind !== 'barracks' &&
          (pad.sabotageUntil ?? 0) <= this.time;
        if (!e.sapperTarget || !vulnerable(e.sapperTarget)) {
          let best = 7;
          e.sapperTarget = undefined;
          for (const pad of this.pads) {
            const distance = Math.hypot(e.x - pad.x, e.z - pad.z);
            if (distance >= best || !vulnerable(pad)) continue;
            best = distance;
            e.sapperTarget = pad;
          }
        }
        if (e.sapperTarget) {
          speed = 0;
          const pad = e.sapperTarget;
          if (Math.hypot(e.x - pad.x, e.z - pad.z) < 1.35) {
            // 7s sabotage + smooth walk back to road waypoint (#063)
            pad.sabotageUntil = this.time + 7;
            e.sapperSpent = true;
            e.sapperTarget = undefined;
            e.sapperReturning = true;
            this.spawnVfx(pad.x, 0.85, pad.z, 0xff7540, 3.4, 0.5, 'explosion');
            this.callbacks.onCombatFeedback?.(pad.x, pad.z, '工兵破坏(7s)');
            this.callbacks.onSfx?.('boom');
          }
        }
      }
      if (e.sapperReturning) {
        speed = 0;
      }

      if (e.charmTimer <= 0 && e.stunTimer <= 0 && !e.sapperTarget && !e.sapperReturning) {
        const ranged = e.archetype === 'archer';
        const range = ranged ? 7 : 2.15;
        let ally = ranged || e.attackCd <= dt
          ? indexed ? this.allyGrid.findNearest(e.x, e.z, range, alive)
            : this.findNearestUnit(this.allies, e.x, e.z, range, alive)
          : undefined;

        // Real melee engagement blocking (#042): up to 2 melee enemies engaged per friendly melee blocker
        if (!ranged && meleeBlockers.length > 0) {
          let blocker: AllyUnit | undefined;
          let bestDist = 2.15;
          for (const b of meleeBlockers) {
            if ((engagedCounts.get(b.id) ?? 0) >= 2) continue;
            const d = Math.hypot(b.x - e.x, b.z - e.z);
            if (d <= bestDist) {
              bestDist = d;
              blocker = b;
            }
          }
          if (blocker) {
            engagedCounts.set(blocker.id, (engagedCounts.get(blocker.id) ?? 0) + 1);
            ally = blocker;
            if (e.archetype === 'chariot' || e.archetype === 'ram' || e.archetype === 'boss') {
              speed = Math.round(speed * 0.5);
              if (e.archetype === 'boss') speed = Math.max(Math.round(baseSpeed * 0.4), speed);
            } else {
              speed = 0;
            }
          }
        }

        const heroInRange = !ally && this.heroRespawnTimer <= 0 && Math.hypot(this.hero.x - e.x, this.hero.z - e.z) <= (ranged ? 7 : 1.9);
        const keepInRange = ranged && Math.hypot(e.x, e.z) <= range;
        if (ranged && (ally || heroInRange || keepInRange)) speed = 0;
        e.attackCd -= dt;
        if (e.attackCd <= 0 && (ally || heroInRange || keepInRange)) {
          const damage = e.atk * (ranged && this.endlessMutator === 'flame_arrows' ? 1.3 : 1) * this.siegeEnemyDamageScale() * (e.auraBuff ? 1.25 : 1);
          if (ally) {
            ally.hp -= damage;
            if (!ranged && this.edict('iron_vanguard') && this.isBarracksTroop(ally)) this.queueEnemyDamage(e, damage * 0.25, false, false, undefined, true);
            ally.hitFlash = 1;
          } else if (heroInRange) {
            // Real incoming damage to Hero HP (#040)
            this.damageHero(damage * 0.45);
          } else if (this.keepInvulnTimer <= 0) {
            this.damageKeep(damage * (1 - this.getKeepGuardArmor()) * (this.siegeBarrierTimer > 0 ? 0.35 : 1));
            this.keepHitFlash = 1;
          }
          if (ranged) {
            const x = ally?.x ?? (heroInRange ? this.hero.x : 0);
            const z = ally?.z ?? (heroInRange ? this.hero.z : 0);
            e.yaw = Math.atan2(x - e.x, z - e.z);
            this.emitSiege({ kind: 'arrow', from: { x: e.x, z: e.z, y: 1.2 }, to: { x, z } });
          }
          e.attackCd = ranged ? 1.3 : 0.9;
        }
      }
      if (speed !== e.movementSpeed) {
        this.pendingCommands.push({ type: 'set-enemy-speed', enemyId: e.entityId, speed });
        e.movementSpeed = speed;
      }
      if (e.archetype === 'bannerman' && e.charmTimer <= 0 && this.simulation.tick % 42 === e.id % 42) {
        this.spawnVfx(e.x, 0.15, e.z, 0xffc45d, 5.2, 0.55, 'ring');
      }
    }
  }

  private buildSafeRoute(tx: number, tz: number): Array<{ x: number; z: number }> {
    const sx = this.hero.x;
    const sz = this.hero.z;
    const dx = tx - sx;
    const dz = tz - sz;
    const len = Math.hypot(dx, dz);
    if (len < 0.8) return [{ x: tx, z: tz }];

    const tProj = clamp(-(sx * dx + sz * dz) / (len * len), 0, 1);
    const closestX = sx + dx * tProj;
    const closestZ = sz + dz * tProj;
    const closestDist = Math.hypot(closestX, closestZ);

    if (closestDist < 4.5 && len > 3.5) {
      const perpX = -dz / len;
      const perpZ = dx / len;
      const sign = closestX * perpX + closestZ * perpZ >= 0 ? 1 : -1;
      const wpX = clamp(perpX * sign * 5.6, -20, 20);
      const wpZ = clamp(perpZ * sign * 5.6, -20, 20);
      return [
        { x: wpX, z: wpZ },
        { x: tx, z: tz }
      ];
    }
    return [{ x: tx, z: tz }];
  }

  /** Public foolproof 1-tap helper: returns the single best next build/upgrade recommendation */
  getBestBuildRecommendation(newDefense = false): {
    pad: BuildPad;
    kind: PadBuildingKind;
    cost: number;
    shortLabel: string;
    label: string;
  } | null {
    const farmCount = this.pads.filter((p) => p.kind === 'farm').length;
    const barracksCount = this.pads.filter((p) => p.kind === 'barracks').length;
    const towerCount = this.pads.filter(
      (p) => p.kind !== null && p.kind !== 'farm' && p.kind !== 'barracks'
    ).length;

    const candidates: Array<{ pad: BuildPad; kind: PadBuildingKind; cost: number; score: number }> = [];

    for (const pad of this.pads) {
      if (pad.level >= 3 || (newDefense && pad.kind !== null)) continue;
      if (!pad.kind) {
        for (const k of pad.allowedKinds) {
          if (newDefense && (k === 'farm' || k === 'barracks')) continue;
          const cost = this.getPadCost(pad, k);
          if (cost === null) continue;
          let score = 10;
          if (k === 'farm' && farmCount < 2) score += farmCount === 0 ? 85 : 42;
          if (pad.elevation >= 3 && (k !== 'farm' && k !== 'barracks')) {
            score += 75 - towerCount * 6;
            if (k === 'catapult' && towerCount === 1) score += 12;
            if (k === 'beacon' && towerCount === 2) score += 12;
            if (k === 'ballista') {
              score += towerCount >= 2 ? 14 : 6;
              if (this.enemies.some(e => ARMORED_ENEMIES.includes(e.archetype))) score += 16;
            }
          }
          if (k === 'flamethrower' && pad.elevation === 2) score += 42 - towerCount * 3;
          if (k === 'barracks' && barracksCount < 2) score += barracksCount === 0 ? 68 : 35;
          if (this.gold >= cost) score += 30;
          score -= Math.hypot(pad.x - this.hero.x, pad.z - this.hero.z) * 0.35;
          candidates.push({ pad, kind: k, cost, score });
        }
      } else {
        const cost = this.getPadCost(pad, pad.kind);
        if (cost === null) continue;
        let score = 48 + (pad.elevation >= 3 ? 20 : 0) - pad.level * 8;
        if (this.gold >= cost) score += 30;
        score -= Math.hypot(pad.x - this.hero.x, pad.z - this.hero.z) * 0.3;
        candidates.push({ pad, kind: pad.kind, cost, score });
      }
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];
    const cfg = PAD_CONFIGS[best.kind];
    const verb = best.pad.kind ? '升' : '建';
    return {
      pad: best.pad,
      kind: best.kind,
      cost: best.cost,
      shortLabel: `${verb}${cfg.shortName}`,
      label: `${best.pad.kind ? '升级' : '抢筑'}${cfg.shortName}（${best.pad.name}）`
    };
  }

  quickBestBuildOrUpgrade(newDefense = false): boolean {
    const rec = this.getBestBuildRecommendation(newDefense);
    if (!rec || this.gold < rec.cost) return false;
    return this.buildOrUpgradePad(rec.pad.id, rec.kind);
  }

  private pickOptimalAutoPad(): { pad: BuildPad; kind: PadBuildingKind; label: string } | null {
    const rec = this.getBestBuildRecommendation();
    if (!rec || this.gold < rec.cost) return null;
    return { pad: rec.pad, kind: rec.kind, label: rec.label };
  }

  private shouldAutoCastStratagem(s: Stratagem36, liveEnemies: EnemyUnit[]): boolean {
    switch (s.effectKind) {
      case 'heal_fortify':
        return this.keepHp < this.keepMaxHp * 0.8 || this.hero.hp < this.hero.maxHp * 0.55;
      case 'boss_snipe':
        return this.activeBosses.length > 0 || liveEnemies.some(e => e.archetype === 'boss' || e.archetype === 'ram' || e.archetype === 'chariot' || e.hp >= 220);
      case 'ward_shield':
        return this.hero.hp < this.hero.maxHp * 0.65 || liveEnemies.some(e => Math.hypot(e.x, e.z) <= 8);
      case 'raid_camp':
        return this.camps.some(c => !c.destroyed);
      case 'charm_turncoat':
        return liveEnemies.filter(e => e.archetype !== 'boss').length >= 4;
      case 'gold_rain':
        return liveEnemies.length >= 4;
      default:
        return liveEnemies.length >= 5 || this.activeBosses.length > 0;
    }
  }

  private updateAutoCommander(dt: number): void {
    this.autoDecisionCd -= dt;
    if (this.autoDecisionCd > 0) return;
    this.autoDecisionCd = 0.35;

    const liveEnemies = this.getHostileEnemies();
    if (this.heroRage >= 100 && (liveEnemies.length >= 4 || this.activeBoss !== null)) {
      this.castHeroUltimate();
    }

    // Smart Auto AI stageTrap trigger (#060)
    const trap = this.stageTrap;
    if (trap && this.wave >= 1 && this.stageTrapCooldown <= 0) {
      let shouldFireTrap = false;
      if (trap.id === 'hearth_overdrive') {
        shouldFireTrap = this.frostTimer > 0;
      } else if (trap.id === 'flare_signal') {
        shouldFireTrap = liveEnemies.length >= 4;
      } else if (trap.id === 'war_drum_rally') {
        shouldFireTrap = liveEnemies.length >= 6 || this.activeBosses.length > 0;
      } else {
        const trapPos = this.stageTrapPosition;
        if (trapPos) {
          const clustered = liveEnemies.filter(e => Math.hypot(e.x - trapPos.x, e.z - trapPos.z) <= 6.5).length;
          shouldFireTrap = clustered >= 3;
        }
      }
      if (shouldFireTrap) this.triggerStageTrap();
    }

    if ((liveEnemies.length >= 4 || this.activeBoss !== null) && this.gold >= 38) {
      for (const sid of this.meta.equippedStratagems) {
        const s = STRATAGEM_MAP[sid];
        if (s && this.shouldAutoCastStratagem(s, liveEnemies) && this.castStratagem(sid)) break;
      }
    }

    const aliveCamps = this.camps.filter((c) => !c.destroyed);
    const builtCount = this.pads.filter((p) => p.kind !== null).length;
    if (this.canAutoAssault && !this.counterAttackMode && aliveCamps.length > 0 && builtCount >= 3 && this.allies.length >= 2 && liveEnemies.length <= 5) {
      this.counterAttackMode = true;
    } else if (this.counterAttackMode && this.keepHp < this.keepMaxHp * 0.45 && liveEnemies.length >= 8) {
      this.counterAttackMode = false;
    }

    const urgentEnemies = [...liveEnemies].sort(
      (a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)
    );
    if (urgentEnemies[0] && Math.hypot(urgentEnemies[0].x, urgentEnemies[0].z) < 9.8) {
      const target = urgentEnemies[0];
      const d = Math.hypot(target.x - this.hero.x, target.z - this.hero.z);
      const standX = target.x + ((this.hero.x - target.x) / (d || 1)) * 3.8;
      const standZ = target.z + ((this.hero.z - target.z) / (d || 1)) * 3.8;
      this.autoPlanWaypoints = this.buildSafeRoute(clamp(standX, -20, 20), clamp(standZ, -20, 20));
      this.hero.moveTargetX = this.autoPlanWaypoints[0].x;
      this.hero.moveTargetZ = this.autoPlanWaypoints[0].z;
      this.autoIntentText = '紧急回防：拦截逼近王城的敌军';
      return;
    }

    // Priority 2: Smash 3D Battlefield Golden Treasure Chest for massive coin fountain + rage!
    if (this.treasureChests.length > 0) {
      const ch = this.treasureChests[0];
      this.autoPlanWaypoints = this.buildSafeRoute(ch.x, ch.z);
      this.hero.moveTargetX = this.autoPlanWaypoints[0].x;
      this.hero.moveTargetZ = this.autoPlanWaypoints[0].z;
      this.autoIntentText = '奇遇规划：疾驰劈开黄金宝箱！';
      return;
    }

    const padPlan = this.pickOptimalAutoPad();
    if (padPlan) {
      this.autoTargetPadId = padPlan.pad.id;
      this.autoTargetPadKind = padPlan.kind;
      this.autoPlanWaypoints = this.buildSafeRoute(padPlan.pad.x, padPlan.pad.z);
      this.hero.moveTargetX = this.autoPlanWaypoints[0].x;
      this.hero.moveTargetZ = this.autoPlanWaypoints[0].z;
      this.autoIntentText = `筑城规划：${padPlan.label}`;
      return;
    }

    if (this.coins.length > 0) {
      let bestCoin = this.coins[0];
      let bestD = Infinity;
      for (const c of this.coins) {
        const d = Math.hypot(c.x - this.hero.x, c.z - this.hero.z);
        if (d < bestD) {
          bestD = d;
          bestCoin = c;
        }
      }
      this.autoPlanWaypoints = this.buildSafeRoute(bestCoin.x, bestCoin.z);
      this.hero.moveTargetX = this.autoPlanWaypoints[0].x;
      this.hero.moveTargetZ = this.autoPlanWaypoints[0].z;
      this.autoIntentText = `经济规划：驰骋收割 ${this.coins.length} 枚黄金刀币`;
      return;
    }

    if (urgentEnemies[0]) {
      const target = urgentEnemies[0];
      const ang = Math.atan2(target.z, target.x);
      const interceptX = clamp(target.x - Math.cos(ang) * 4.2, -20, 20);
      const interceptZ = clamp(target.z - Math.sin(ang) * 4.2, -20, 20);
      this.autoPlanWaypoints = this.buildSafeRoute(interceptX, interceptZ);
      this.hero.moveTargetX = this.autoPlanWaypoints[0].x;
      this.hero.moveTargetZ = this.autoPlanWaypoints[0].z;
      this.autoIntentText = `前线督战：迎击${target.factionShort}军先锋`;
      return;
    }

    if (aliveCamps.length > 0 && (this.canAutoAssault || this.counterAttackMode)) {
      const weakestCamp = [...aliveCamps].sort((a, b) => a.hp - b.hp)[0];
      const len = Math.hypot(weakestCamp.x, weakestCamp.z) || 1;
      const siegeX = weakestCamp.x - (weakestCamp.x / len) * 4.8;
      const siegeZ = weakestCamp.z - (weakestCamp.z / len) * 4.8;
      this.autoPlanWaypoints = this.buildSafeRoute(siegeX, siegeZ);
      this.hero.moveTargetX = this.autoPlanWaypoints[0].x;
      this.hero.moveTargetZ = this.autoPlanWaypoints[0].z;
      this.autoIntentText = `全军反攻：直捣「${weakestCamp.name}」`;
      return;
    }

    this.autoPlanWaypoints = [];
    this.autoIntentText = '巡守王城要冲';
  }

  private spawnTreasureChest(): void {
    if (this.treasureChests.length >= 2) return;
    const ang = this.rand() * Math.PI * 2;
    const r = 6.5 + this.rand() * 5.2;
    this.treasureChests.push({
      id: this.nextId++,
      x: clamp(Math.cos(ang) * r, -16, 16),
      z: clamp(Math.sin(ang) * r, -16, 16),
      age: 0
    });
  }

  private updateTreasureChests(dt: number): void {
    for (let i = this.treasureChests.length - 1; i >= 0; i--) {
      const ch = this.treasureChests[i];
      ch.age += dt;
      const d = Math.hypot(this.hero.x - ch.x, this.hero.z - ch.z);
      if (d < 2.4) {
        this.treasureChests.splice(i, 1);
        this.dropCoins(ch.x, ch.z, 14, 2);
        this.heroRage = Math.min(100, this.heroRage + 35);
        this.spawnVfx(ch.x, 1.2, ch.z, 0xffe066, 4.5, 0.6, 'explosion');
        this.shake = Math.max(this.shake, 0.5);
        this.callbacks.onSfx?.('capture');
        this.callbacks.onToast?.('黄金宝箱', '🎁 劈开战场空投黄金宝箱！爆出 14 枚刀币喷泉 + 35% 无双怒气！');
      }
    }
  }

  private updateCoins(dt: number): void {
    const mods = this.getMods();
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.age += dt;
      const dx = this.hero.x - c.x;
      const dz = this.hero.z - c.z;
      const d = Math.hypot(dx, dz);

      if (d < 6.2 || c.age > 9) c.magnetized = true;

      if (c.magnetized) {
        const pull = 18 * dt;
        c.x += (dx / (d || 1)) * pull;
        c.z += (dz / (d || 1)) * pull;
        c.y = Math.max(0.8, c.y + (1.2 - c.y) * dt * 8);
        if (d < 1.1) {
          const gain = Math.max(1, Math.round(c.value * mods.goldGain * (this.edict('gold_harvest') ? 1.5 : 1)));
          this.gold += gain;
          this.stats.coinsCollected += gain;
          this.meta.totalCoins = (this.meta.totalCoins || 0) + gain;
          this.heroRage = Math.min(100, this.heroRage + 3);
          this.coins.splice(i, 1);
          this.coinPickups++;
          continue;
        }
      } else {
        c.x = clamp(c.x + c.vx * dt, -22, 22);
        c.z = clamp(c.z + c.vz * dt, -22, 22);
        c.vx *= 0.9;
        c.vz *= 0.9;
        c.vy -= 14 * dt;
        c.y += c.vy * dt;
        if (c.y < 0.35) {
          c.y = 0.35;
          c.vy = Math.abs(c.vy) > 1.2 ? -c.vy * 0.42 : 0;
        }
      }
    }
  }

  private evaluateWardspireTowers(): void {
    if (this.towerManager.size === 0) return;
    const snap = this.simulation.snapshot();
    const mods = this.getMods();

    const candidates = snap.enemies
      .map((enemy) => {
        const u = this.enemyByEntityId.get(enemy.id);
        if (!u || u.hp <= 0 || u.charmTimer > 0) return null;
        return {
          enemy: u.archetype === 'sapper' ? {
            ...enemy,
            position: { x: u.x / CELL_WORLD + GRID_SIZE / 2 - 0.5, y: u.z / CELL_WORLD + GRID_SIZE / 2 - 0.5, z: enemy.position.z }
          } : enemy,
          faction: 'enemy',
          hostileTo: () => true
        };
      })
      .filter((c): c is NonNullable<typeof c> => c !== null);

    const padsByTower = new Map<string, BuildPad>();
    for (const pad of this.pads) {
      if (pad.wardspireTowerId) padsByTower.set(pad.wardspireTowerId, pad);
    }
    const towerSpeed = (id: string) => {
      const pad = padsByTower.get(id);
      return pad ? this.towerCooldownSpeed(pad) : 1;
    };
    const critMult = 1.85 + mods.critDmgBonus;
    const { commands, attacks } = this.towerManager.stepTick(
      this.simulation.tick + 1,
      candidates,
      (_owner, tower) => {
        const pad = padsByTower.get(tower.id);
        const bonusCrit = (pad ? this.nightCritBonus(pad) : 0) + (this.towerOverdriveTimer > 0 ? this.stratagemCritBonus : 0);
        const critical = bonusCrit > 0 && this.rand() < bonusCrit;
        // 6-piece Mohist doubles elevation advantage on high-ground pads (#055)
        const mohistBonus = this.bondCounts.defense >= 6 && pad && pad.elevation >= 2
          ? (1 + (computeElevationAdvantage(pad.elevation, 1).damageMultiplier - 1) * 2) / computeElevationAdvantage(pad.elevation, 1).damageMultiplier
          : 1;
        return {
          rangeMult: mods.towerRange,
          rateMult: mods.towerRate,
          damageMult:
            (critical ? critMult : 1) * mods.towerDmg * mohistBonus,
          extraBolts: this.wave >= 4 ? 1 : 0,
          splashMult: 1.15,
          splitBolts: this.edict('split_crossbow') ? 2 : 0,
          beaconSplashMult: this.edict('wildfire_beacon') ? 1.4 : 1,
          onDamage: (kind, id, damage) => {
            const unit = this.enemyByEntityId.get(id);
            if (!unit) return damage;
            if (kind === 'beacon') {
              if (this.edict('wildfire_beacon')) {
                unit.beaconBurnTimer = 3;
                unit.burnTimer = Math.max(unit.burnTimer, unit.beaconBurnTimer);
              }
            }
            return this.adjustedEnemyDamage(unit, damage, kind === 'crossbow' ? 'arrow' : kind);
          }
        };
      },
      towerSpeed
    );

    // Map Wardspire tower commands back to their BuildPad for kill attribution (#050)
    let cmdCursor = 0;
    for (const atk of attacks) {
      const pad = padsByTower.get(atk.towerId);
      const hitCount = atk.hitEnemyIds.length;
      for (let h = 0; h < hitCount && cmdCursor < commands.length; h++, cmdCursor++) {
        if (pad) this.towerDamageOwner.set(commands[cmdCursor], pad);
      }
    }
    this.pendingCommands.push(...commands);

    if (this.edict('shatter_catapult')) {
      for (const pad of this.pads) {
        if (pad.kind !== 'catapult') continue;
        pad.shotCooldown = Math.max(0, pad.shotCooldown - FIXED_DT * this.towerCooldownSpeed(pad));
        if (attacks.some(attack => attack.towerId === pad.wardspireTowerId)) {
          pad.shotCooldown = 1.8;
          continue;
        }
        if (pad.shotCooldown > 0 || this.towerCooldownSpeed(pad) === 0) continue;
        const camp = this.nearestEnemyCity(pad.x, pad.z);
        // Restrict auto-camp bombardment to counter-attack mode or range <= 12 units with 0.65x camp factor (#054)
        const dist = camp ? Math.hypot(camp.x - pad.x, camp.z - pad.z) : Infinity;
        if (!camp || (!this.counterAttackMode && dist > 12) || dist > 18 * mods.towerRange) continue;
        pad.shotCooldown = 1.8 / mods.towerRate;
        pad.fireFlash = 1;
        if (this.activeSynergies.has('meteor_apocalypse')) {
          this.launchProjectile('boulder', pad.x, 2.4, pad.z, camp.x, camp.z, 0xff5225, 0.4, 'meteor_apocalypse');
        } else {
          this.emitSiege({ kind: 'trebuchet', from: { x: pad.x, z: pad.z, y: 2.4 }, to: camp });
        }
        const nightCrit = this.nightCritBonus(pad);
        const critical = nightCrit > 0 && this.rand() < nightCrit;
        this.damageCamp(camp, (42 + (pad.level - 1) * 14) * mods.towerDmg * 0.65 * (critical ? critMult : 1));
      }
    }

    for (const atk of attacks) {
      const pad = padsByTower.get(atk.towerId);
      const target = this.enemyByEntityId.get(atk.targetId);
      if (!pad || !target) continue;
      pad.fireFlash = 1;

      // Apply slow, burn & beacon sunder to ALL splash-hit enemies via hitEnemyIds (#049)
      for (const hitId of atk.hitEnemyIds) {
        const hitUnit = this.enemyByEntityId.get(hitId);
        if (!hitUnit) continue;
        if (atk.slowTicks > 0) hitUnit.slowTimer = Math.max(hitUnit.slowTimer, atk.slowTicks / TICKS_PER_SECOND);
        if (atk.burnTicks > 0) hitUnit.burnTimer = Math.max(hitUnit.burnTimer, atk.burnTicks / TICKS_PER_SECOND);
        if (atk.kind === 'beacon') hitUnit.sunderTimer = Math.max(hitUnit.sunderTimer, 2.5);
      }

      const fusion = atk.kind === 'catapult' && this.activeSynergies.has('meteor_apocalypse') ? 'meteor_apocalypse' :
        atk.kind === 'crossbow' && this.activeSynergies.has('fire_arrow_rain') ? 'fire_arrow_rain' : undefined;
      if (atk.kind === 'catapult') target.heavyHitCount = (target.heavyHitCount ?? 0) + 1;
      if (!fusion && (atk.kind === 'catapult' || atk.kind === 'crossbow')) {
        this.emitSiege({
          kind: atk.kind === 'catapult' ? 'trebuchet' : 'arrow',
          from: { x: pad.x, z: pad.z, y: pad.elevation * 0.75 + 2.4 },
          to: { x: target.x, z: target.z, y: target.elevation * 0.65 + 0.24 }
        });
      }
      this.projectiles.push({
        synergy: fusion,
        siegeVisual: !fusion && (atk.kind === 'catapult' || atk.kind === 'crossbow'),
        id: this.nextId++,
        kind: atk.kind === 'crossbow' ? 'bolt' : atk.kind === 'catapult' ? 'boulder' : 'beacon',
        startX: pad.x,
        startY: pad.elevation * 0.75 + 2.4,
        startZ: pad.z,
        x: pad.x,
        y: pad.elevation * 0.75 + 2.4,
        z: pad.z,
        targetX: target.x,
        targetY: target.elevation * 0.65 + 0.8,
        targetZ: target.z,
        progress: 0,
        duration: atk.kind === 'catapult' ? 0.45 : 0.18,
        arcHeight: atk.kind === 'catapult' ? 5.2 : 1,
        color: fusion === 'fire_arrow_rain' ? 0xffba47 : atk.kind === 'catapult' ? 0xff6422 : atk.kind === 'beacon' ? 0xff9d3b : 0xffe478
      });

      this.callbacks.onSfx?.(atk.kind === 'catapult' ? 'catapult' : 'bolt');
    }
  }

  private syncEnemiesFromWardspire(
    snapshot: ReturnType<Simulation['snapshot']>,
    events: readonly any[],
    dt: number
  ): void {
    const snapMap = this.enemySnapshots;
    snapMap.clear();
    for (const snapshotEnemy of snapshot.enemies) snapMap.set(snapshotEnemy.id, snapshotEnemy);

    for (const ev of events) {
      if (ev.type === 'enemy-defeated') {
        const u = this.enemyByEntityId.get(ev.enemyId);
        this.stats.enemiesSlain += 1;
        // Record tower kill stats (#050)
        const killerPad = this.towerFinishes.get(ev.enemyId);
        if (killerPad) {
          killerPad.totalKills += 1;
          if (killerPad.wardspireTowerId) this.towerManager.recordKill(killerPad.wardspireTowerId);
        }
        if (this.allyFinishes.has(ev.enemyId) && this.keepHp < this.keepMaxHp && this.keepHp > 0) {
          this.keepHp = Math.min(this.keepMaxHp, this.keepHp + 12);
          this.spawnVfx(0, 0.7, 0, 0xffd165, 3.5, 0.4, 'ring');
        }
        if (u) {
          // 6-piece Military (强兵锐士): kill triggers AoE sword-wave (#055)
          if (this.bondCounts.military >= 6) {
            const waveRadius = 4.2;
            const waveDmg = Math.round(28 * this.getMods().heroAtk * 0.75);
            this.spawnVfx(u.x, 0.65, u.z, 0xef5340, waveRadius, 0.38, 'slash');
            for (const other of this.getHostileEnemies()) {
              if (other.id !== u.id && Math.hypot(other.x - u.x, other.z - u.z) <= waveRadius) {
                this.queueEnemyDamage(other, waveDmg, true, false, 'cleave');
              }
            }
          }
          const corpse = this.enemyCorpses[this.nextCorpse];
          this.nextCorpse = (this.nextCorpse + 1) % ENEMY_CORPSE_CAPACITY;
          corpse.archetype = u.archetype;
          corpse.x = u.x;
          corpse.z = u.z;
          corpse.yaw = u.yaw;
          corpse.color = u.color;
          corpse.diedAt = this.time;
          if (u === this.enemySupplyConvoy) {
            this.enemySupplyConvoy = null;
            this.gold += 30;
            this.cutSupply();
            this.callbacks.onToast?.('断敌粮道 +30 刀币', '敌军攻防 -25%');
            this.spawnVfx(u.x, 0.6, u.z, 0xffce70, 3.5, 0.7, 'explosion');
          }
          if (this.generalId === 'baiqi') this.baiqiBloodlustStacks = Math.min(24, this.baiqiBloodlustStacks + 1);
          this.meta.totalKills = (this.meta.totalKills || 0) + 1;
          recordDailyQuestProgress(this.meta, 'kills');
          this.heroRage = Math.min(100, this.heroRage + (u.archetype === 'boss' ? 25 : 7));
          this.killCombo += 1;
          this.killComboTimer = 4.2;
          if (this.killCombo > 0 && this.killCombo % 15 === 0) {
            this.feverTimer = 8.5;
            this.dropCoins(this.hero.x, this.hero.z, 8, 2);
            this.shake = Math.max(this.shake, 0.65);
            this.callbacks.onSfx?.('ultimate');
            this.callbacks.onUltimateCast?.(
              '全军沸腾',
              `🔥 ${this.killCombo} 连斩 · 战意沸腾！`,
              '8 秒全塔攻速 +45%、爆币 +50%、暴击 +25%！'
            );
          } else if (this.killCombo === 10 || this.killCombo === 25) {
            this.dropCoins(this.hero.x, this.hero.z, 5, 2);
            this.callbacks.onToast?.('连斩赏金', `🔥 ${this.killCombo} 连斩！额外掉落黄金刀币！`);
          }
          const coinCount = u.archetype === 'boss' ? 14 : u.archetype === 'chariot' ? 4 : 2;
          this.dropCoins(u.x, u.z, coinCount, u.coinValue);
          this.spawnVfx(u.x, 0.8, u.z, 0xffcc66, u.archetype === 'boss' ? 4.8 : 1.8, 0.45, 'explosion');
          if (u.archetype === 'boss') {
            this.shake = Math.max(this.shake, 0.9);
            this.callbacks.onSfx?.('capture');
            this.callbacks.onToast?.('斩将夺旗', `🏆 斩杀敌军统帅【${this.stage.bossName}】，爆出满地黄金刀币！`);
          }
          u.hp = 0;
        }
        this.enemyByEntityId.delete(ev.enemyId);
      } else if (ev.type === 'enemy-reached-goal') {
        const u = this.enemyByEntityId.get(ev.enemyId);
        if (u && u !== this.enemySupplyConvoy && u.hp > 0 && u.charmTimer <= 0) {
          // Decoupled keepInvulnTimer protects the Keep (#040)
          if (this.keepInvulnTimer <= 0) {
            if (u.archetype === 'ram') {
              this.hitstopTimer = 0.04;
              this.callbacks.onSfx?.('ram_hit');
              this.emitSiege({ kind: 'breach', from: { x: u.x, z: u.z } });
            }
            this.damageKeep(u.atk * this.siegeEnemyDamageScale() * (this.siegeBarrierTimer > 0 ? 0.35 : 1) * (u.archetype === 'ram' ? 5.5 : 2.2) * (u.auraBuff ? 1.25 : 1) * (1 - this.getKeepGuardArmor()));
            this.keepHitFlash = 1;
            this.shake = Math.max(this.shake, 0.6);
            this.callbacks.onSfx?.('alarm');
          }
          u.hp = 0;
        }
        this.enemyByEntityId.delete(ev.enemyId);
      } else if (ev.type === 'enemy-damaged') {
        const u = this.enemyByEntityId.get(ev.enemyId);
        if (u) {
          u.hp = ev.remainingHitPoints;
          u.hitFlash = 1;
        }
      }
    }

    const burnMult = 1 + this.getMods().burnBonus;
    for (let i = 0, count = this.enemies.length; i < count; i++) {
      const u = this.enemies[i];
      const ws = snapMap.get(u.entityId);
      if (!ws || u.hp <= 0) {
        u.hp = 0;
        continue;
      }
      let w = gridToWorld(ws.position.x, ws.position.y);
      const routes = this.enemyWaterRoutes.get(u.roadId);
      if (routes) {
        const path = this.pathsById.get(u.roadId)!;
        const sample = samplePath(path, ws.pathDistance);
        if (sample.ok) {
          const segment = path.segments[sample.value.segmentIndex];
          const route = routes[segment.index];
          w = siegeRoadPoint(route, (ws.pathDistance - segment.startDistance) / segment.length);
        }
      }
      const { x, z } = u;
      if (u.sapperTarget && u.stunTimer <= 0 && u.charmTimer <= 0) {
        const dx = u.sapperTarget.x - x;
        const dz = u.sapperTarget.z - z;
        const part = Math.min(1, dt * 5 / (Math.hypot(dx, dz) || 1));
        this.followRoadSample(u, { x: x + dx * part, z: z + dz * part });
      } else if (u.sapperReturning) {
        // Smoothly walk back toward road waypoint w; resume road follow when within 0.5u (#063)
        const dx = w.x - x;
        const dz = w.z - z;
        const dist = Math.hypot(dx, dz);
        if (dist <= 0.5) {
          u.sapperReturning = false;
          this.followRoadSample(u, w);
        } else {
          const part = Math.min(1, dt * 5 / dist);
          this.followRoadSample(u, { x: x + dx * part, z: z + dz * part });
        }
      } else if (!u.sapperTarget) {
        this.followRoadSample(u, w);
      }
      const dx = u.x - x;
      const dz = u.z - z;
      if (Math.hypot(dx, dz) > 0.01) {
        u.yaw = Math.atan2(dx, dz);
      }
      u.elevation = ws.position.z;
      u.hp = ws.hitPoints;
      u.hitFlash = Math.max(0, u.hitFlash - dt * 4);
      if (u.recoil) u.recoil = Math.max(0, u.recoil - dt * 4.8);
      u.stunTimer = Math.max(0, u.stunTimer - dt);
      u.sunderTimer = Math.max(0, u.sunderTimer - dt);
      u.slowTimer = Math.max(0, u.slowTimer - dt);
      if (u.slowTimer <= 0) u.slowFactor = undefined;
      u.vulnBonusTimer = Math.max(0, (u.vulnBonusTimer ?? 0) - dt);
      if (u.vulnBonusTimer <= 0) u.vulnBonusAmount = undefined;
      // Bosses are permanently immune to charm (#061)
      u.charmTimer = u.archetype === 'boss' ? 0 : Math.max(0, u.charmTimer - dt);

      u.floodSlowTimer = Math.max(0, (u.floodSlowTimer ?? 0) - dt);
      u.trampleSlowTimer = Math.max(0, (u.trampleSlowTimer ?? 0) - dt);
      u.beaconBurnTimer = Math.max(0, (u.beaconBurnTimer ?? 0) - dt);
      if (u.burnTimer > 0) {
        u.burnTimer -= dt;
        if (this.simulation.tick % 5 === 0) {
          this.queueEnemyDamage(u, 3 * burnMult * ((u.beaconBurnTimer ?? 0) > 0 && this.edict('wildfire_beacon') ? 1.35 : 1), false, false, 'fire');
        }
      }

      // Boss General Chapter Archetype Skills (#040, #061)
      if (u.archetype === 'boss') {
        if (this.stageMechanic === 'coalition') {
          const phase = u.hp <= u.maxHp / 3 ? 3 : u.hp <= u.maxHp * 2 / 3 ? 2 : 1;
          if (phase > (u.coalitionPhase ?? 1)) {
            u.coalitionPhase = phase;
            u.bossSkillCd = Math.min(u.bossSkillCd ?? 6.5, 1.8);
            this.spawnVfx(u.x, 0.35, u.z, 0xff3f4b, 10, 0.7, 'ring');
            this.callbacks.onToast?.('合纵军变阵', phase === 2 ? '诸军合围，骑兵增援！' : '背水一战，敌将加快擂鼓！');
            const camp = this.camps.find(c => c.roadId === u.roadId) ?? this.camps[0];
            this.spawnWaveEnemy(camp.id, phase === 2 ? 'cavalry' : 'bannerman');
          }
        }
        u.bossSkillCd = (u.bossSkillCd ?? 6.5) - dt;
        if (u.bossSkillCd <= 0) {
          u.bossSkillCd = u.coalitionPhase === 3 ? 5.5 : 8.5;
          const arch = u.bossArchetype ?? ((this.stage.chapter - 1) % 4);
          const skillDmg = Math.round(32 * this.stage.enemyAtkScale * this.siegeEnemyDamageScale());
          const campId = this.camps.find((c) => c.roadId === u.roadId)?.id ?? this.camps[0].id;
          let skillText = '擂鼓号令！先登死士，随我突阵！';

          // Deal real Boss skill damage to nearby allies & Hero (#040)
          const hitNearbyFriendlies = (cx: number, cz: number, radius: number, dmg: number) => {
            for (const a of this.allies) {
              if (a.hp > 0 && Math.hypot(a.x - cx, a.z - cz) <= radius) {
                a.hp -= dmg;
                a.hitFlash = 1;
              }
            }
            if (this.heroRespawnTimer <= 0 && Math.hypot(this.hero.x - cx, this.hero.z - cz) <= radius) {
              this.damageHero(dmg * 0.9);
            }
          };

          if (arch === 0) {
            // Chapter 1: Trample Charge (铁骑突阵)
            this.spawnVfx(u.x, 1.0, u.z, 0xff4938, 5.5, 0.65, 'ring');
            hitNearbyFriendlies(u.x, u.z, 5.5, skillDmg);
            this.spawnWaveEnemy(campId, 'cavalry');
            this.spawnWaveEnemy(campId, 'infantry');
            skillText = '铁骑突阵！先登死士，随我冲垮敌阵！';
          } else if (arch === 1) {
            // Chapter 2: Iron Shield Wall (铁壁军阵)
            this.spawnVfx(u.x, 1.0, u.z, 0x8fa8ff, 6.0, 0.65, 'ring');
            hitNearbyFriendlies(u.x, u.z, 4.8, skillDmg * 0.85);
            this.spawnWaveEnemy(campId, 'heavy');
            this.spawnWaveEnemy(campId, 'infantry');
            skillText = '铁壁合围！重甲盾阵，稳步推进！';
          } else if (arch === 2) {
            // Chapter 3: Fire Boulder Volley (烈焰礌石)
            this.spawnVfx(u.x, 1.2, u.z, 0xff7b29, 6.2, 0.65, 'explosion');
            const targetPt = this.heroRespawnTimer <= 0 ? { x: this.hero.x, z: this.hero.z } : { x: 0, z: 0 };
            for (let b = 0; b < 3; b++) {
              const bx = targetPt.x + (b - 1) * 2.2;
              const bz = targetPt.z + (b - 1) * 1.4;
              this.emitSiege({ kind: 'trebuchet', from: { x: u.x, z: u.z, y: 2.2 }, to: { x: bx, z: bz } });
              hitNearbyFriendlies(bx, bz, 3.2, skillDmg * 0.65);
            }
            this.spawnWaveEnemy(campId, 'archer');
            skillText = '烈焰礌石！火石齐发，焚毁守阵！';
          } else {
            // Chapter 4+: War-Drum Frenzy (战鼓狂潮)
            this.spawnVfx(u.x, 1.0, u.z, 0xffc45d, 7.5, 0.7, 'ring');
            hitNearbyFriendlies(u.x, u.z, 5.2, skillDmg * 0.9);
            this.spawnWaveEnemy(campId, 'bannerman');
            this.spawnWaveEnemy(campId, 'cavalry');
            skillText = '战鼓狂潮！全军振奋，踏平王城！';
          }

          this.shake = Math.max(this.shake, 0.45);
          this.callbacks.onSfx?.('drum');
          this.callbacks.onBattleAlert?.({
            ...this.narrative.keep_alert,
            speaker: this.stage.bossName,
            title: '敌将技',
            tone: 'enemy',
            text: skillText
          });
        }
      }

      // Charmed turncoat attacks nearest fellow enemy!
      if (u.charmTimer > 0) {
        u.attackCd -= dt * this.armyAttackRate;
        if (u.attackCd <= 0) {
          const victim = this.enemies.find(
            (o) => o.id !== u.id && o.hp > 0 && o.charmTimer <= 0 && Math.hypot(o.x - u.x, o.z - u.z) < 5.5
          );
          if (victim) {
            this.queueEnemyDamage(victim, Math.round(u.atk * 1.4 * this.enemySupplyMultiplier), false, false, undefined, true);
            this.spawnVfx(victim.x, 1.0, victim.z, 0xd48cff, 1.5, 0.25, 'slash');
            u.attackCd = 0.7;
          }
        }
      }
    }

    if (this.enemySupplyConvoy && !this.enemyByEntityId.has(this.enemySupplyConvoy.entityId)) this.enemySupplyConvoy = null;
    let remaining = 0;
    const liveBosses: BossHudEntry[] = [];
    for (const enemy of this.enemies) {
      if (enemy.hp <= 0 || !this.enemyByEntityId.has(enemy.entityId)) continue;
      this.enemies[remaining++] = enemy;
      if (enemy.archetype === 'boss') {
        liveBosses.push({
          id: enemy.id,
          name: this.stage.bossName,
          hp: Math.round(enemy.hp),
          maxHp: enemy.maxHp
        });
      }
    }
    this.enemies.length = remaining;
    this.activeBosses = liveBosses;
    this.activeBoss = liveBosses[0]
      ? { name: liveBosses[0].name, hp: liveBosses[0].hp, maxHp: liveBosses[0].maxHp }
      : null;
  }

  private updateAllies(dt: number): void {
    if (this.allies.length === 0) return;
    const manual = !this.autoBattle;
    const orderedCamp = this.camps.find(c => c.id === this.manualTargetCampId && !c.destroyed);
    if (!orderedCamp) this.manualTargetCampId = null;
    let assaultCamp = manual && this.manualStance === 'assault'
      ? orderedCamp ?? this.nearestEnemyCity(this.hero.x, this.hero.z) : undefined;
    const defending = manual && this.manualStance === 'defend';
    const anchor = defending ? { x: 0, z: 0 } : this.manualRallyPoint ?? this.hero;
    if (manual) this.queryEnemies(anchor.x, anchor.z, defending ? 11 : 7.5, this.defenseTargets);
    for (let i = this.allies.length - 1; i >= 0; i--) {
      const a = this.allies[i];
      if (a.hp <= 0) {
        this.allies.splice(i, 1);
        continue;
      }
      a.hitFlash = Math.max(0, a.hitFlash - dt * 4);
      a.attackCd = Math.max(0, a.attackCd - dt * this.armyAttackRate * (this.armyFeastTimer > 0 ? 1.25 : 1));
      if (a.lifeTimer > 0) {
        a.lifeTimer -= dt;
        if (a.lifeTimer <= 0) {
          this.allies.splice(i, 1);
          continue;
        }
      }

      if (assaultCamp?.destroyed) assaultCamp = this.nearestEnemyCity(this.hero.x, this.hero.z);
      if (assaultCamp) {
        if (a.siegeCamp !== assaultCamp.id) this.assignManualSiegeTroop(a, assaultCamp);
        this.moveSiegeAlly(a, dt);
        continue;
      }
      if (!manual && a.siegeCamp) {
        this.moveSiegeAlly(a, dt);
        continue;
      }

      // Pick target: enemy units first, OR Enemy Camps in counter-attack mode!
      let targetX = 0;
      let targetZ = 0;
      let nearestEnemy: EnemyUnit | null = null;
      const range = this.counterAttackMode ? 8 : 16;
      let bestDistanceSquared = manual ? Infinity : range * range;

      const targets = manual ? this.defenseTargets : this.queryEnemies(a.x, a.z, range, this.enemyNeighbors);
      for (const e of targets) {
        if (e.hp <= 0 || e.charmTimer > 0) continue;
        const distanceSquared = (e.x - a.x) ** 2 + (e.z - a.z) ** 2;
        if (distanceSquared < bestDistanceSquared ||
            (distanceSquared === bestDistanceSquared && nearestEnemy && e.id < nearestEnemy.id)) {
          bestDistanceSquared = distanceSquared;
          nearestEnemy = e;
        }
      }
      // Manual mode self-defense fallback within 6 world units if shared defenseTargets is empty (#059)
      if (!nearestEnemy && manual) {
        bestDistanceSquared = 36;
        for (const e of this.queryEnemies(a.x, a.z, 6, this.enemyNeighbors)) {
          if (e.hp <= 0 || e.charmTimer > 0) continue;
          const distanceSquared = (e.x - a.x) ** 2 + (e.z - a.z) ** 2;
          if (distanceSquared < bestDistanceSquared ||
              (distanceSquared === bestDistanceSquared && nearestEnemy && e.id < nearestEnemy.id)) {
            bestDistanceSquared = distanceSquared;
            nearestEnemy = e;
          }
        }
      }

      if (nearestEnemy) {
        targetX = nearestEnemy.x;
        targetZ = nearestEnemy.z;
        if (bestDistanceSquared < a.range * a.range) {
          a.yaw = Math.atan2(targetX - a.x, targetZ - a.z);
          if (a.attackCd <= 0) {
            this.queueEnemyDamage(nearestEnemy, this.attackWithAlly(a, targetX, targetZ), false, a.unitClass === 'siege_ram', this.allyDamageSource(a), true);
            if (a.unitClass === 'chariot' || a.unitClass === 'mohist_pyro') {
              const radius = a.unitClass === 'chariot' ? 1.9 : 2.4;
              for (const e of this.queryEnemies(targetX, targetZ, radius, this.enemyNeighbors)) {
                if (e.hp <= 0 || e.charmTimer > 0) continue;
                if (e !== nearestEnemy) this.queueEnemyDamage(e, a.atk * this.allyAttackMultiplier(a) * 0.55, false, false, undefined, true);
                if (a.unitClass === 'mohist_pyro') e.burnTimer = Math.max(e.burnTimer, 2);
              }
            }
            a.attackCd = 0.65;
          }
          continue;
        }
      } else if (manual) {
        if (defending) {
          const angle = i * Math.PI * (3 - Math.sqrt(5));
          const radius = 8 + (i % 3);
          targetX = Math.cos(angle) * radius;
          targetZ = Math.sin(angle) * radius;
        } else {
          const row = Math.floor(i / 5);
          const columns = Math.min(5, this.allies.length - row * 5);
          const halfWidth = (columns - 1) * 0.55;
          const halfDepth = (Math.ceil(this.allies.length / 5) - 1) * 0.55;
          targetX = clamp(anchor.x, -22 + halfWidth, 22 - halfWidth) - halfWidth + (i % 5) * 1.1;
          targetZ = clamp(anchor.z, -22 + halfDepth, 22 - halfDepth) - halfDepth + row * 1.1;
        }
        if (Math.hypot(targetX - a.x, targetZ - a.z) < 0.25) continue;
      } else if (this.counterAttackMode) {
        const camp = this.camps
          .filter((c) => !c.destroyed)
          .sort((c1, c2) => Math.hypot(c1.x - a.x, c1.z - a.z) - Math.hypot(c2.x - a.x, c2.z - a.z))[0];
        if (camp) {
          targetX = camp.x;
          targetZ = camp.z;
          const dc = Math.hypot(camp.x - a.x, camp.z - a.z);
          if (dc < Math.max(2.6, a.range)) {
            a.yaw = Math.atan2(targetX - a.x, targetZ - a.z);
            if (a.attackCd <= 0) {
              this.damageCamp(camp, this.attackWithAlly(a, camp.x, camp.z));
              a.attackCd = 0.7;
            }
            continue;
          }
        } else {
          continue;
        }
      } else {
        // Spread idle troops into a crisp disciplined guard ring cleanly outside any barracks plinth
        const pad = this.pads.find((p) => p.id === a.padId);
        const slotAngle = (a.id * 2.39996) % (Math.PI * 2);
        const ringR = 2.4 + (a.id % 2) * 1.05;
        targetX = (pad ? pad.x : this.hero.x) + Math.cos(slotAngle) * ringR;
        targetZ = (pad ? pad.z : this.hero.z) + Math.sin(slotAngle) * ringR;
        if (Math.hypot(targetX - a.x, targetZ - a.z) < 0.75) continue;
      }

      const speed = a.speed * this.allySpeedMultiplier(a);
      if (a.unitClass === 'cavalry') {
        a.chargeDistance = nearestEnemy || this.counterAttackMode ? (a.chargeDistance ?? 0) + speed * dt : 0;
      }
      a.yaw = this.marchStep(a, { x: clamp(targetX, -22, 22), z: clamp(targetZ, -22, 22) }, speed * dt);
    }
  }

  private updateFireOxen(dt: number): void {
    if (this.fireOxen.length === 0) return;
    const oil = this.edict('oil_inferno');
    const radius = 2.8 * (oil ? 1.55 : 1);
    for (let i = this.fireOxen.length - 1; i >= 0; i--) {
      const ox = this.fireOxen[i];
      ox.remaining -= dt;
      ox.x += ox.vx * dt;
      ox.z += ox.vz * dt;
      this.igniteOilNear(ox.x, ox.z, 3.4 * (oil ? 1.55 : 1));

      for (const e of this.queryEnemies(ox.x, ox.z, radius, this.enemyNeighbors)) {
        if (e.hp > 0 && e.charmTimer <= 0 && Math.hypot(e.x - ox.x, e.z - ox.z) < radius) {
          this.queueEnemyDamage(e, ox.damage * dt * 5 * (oil ? 1.6 : 1), false, false, 'fire');
          e.burnTimer = Math.max(e.burnTimer, 3.5);
        }
      }
      for (const c of this.camps) {
        if (!c.destroyed && Math.hypot(c.x - ox.x, c.z - ox.z) < 3.4 * (oil ? 1.55 : 1)) {
          this.damageCamp(c, ox.damage * dt * 3 * (oil ? 1.6 : 1));
        }
      }

      if (ox.remaining <= 0 || Math.abs(ox.x) > 24 || Math.abs(ox.z) > 24) {
        this.fireOxen.splice(i, 1);
      }
    }
  }

  private igniteSynergyImpact(p: Projectile3D): void {
    const meteor = p.synergy === 'meteor_apocalypse';
    const radius = meteor ? 6.5 : 3.6;
    const towerDmgMult = this.getMods().towerDmg;
    this.spawnVfx(p.targetX, 0.25, p.targetZ, meteor ? 0xff4526 : 0xffb747, radius * 1.7, 0.65, 'ring');
    this.spawnVfx(p.targetX, 0.5, p.targetZ, 0xff6c25, radius * 0.72, 0.52, 'explosion');
    if (meteor) {
      for (const enemy of this.queryEnemies(p.targetX, p.targetZ, radius, this.enemyNeighbors)) {
        if (enemy.hp <= 0 || enemy.charmTimer > 0 || Math.hypot(enemy.x - p.targetX, enemy.z - p.targetZ) > radius) continue;
        this.queueEnemyDamage(enemy, Math.round(42 * towerDmgMult), false, true, 'fire');
        this.pushEnemyBack(enemy, 520);
      }
      this.shake = Math.max(this.shake, 0.35);
    }
    this.igniteOilNear(p.targetX, p.targetZ, radius);
    this.addFireField(p.targetX, p.targetZ, radius, meteor ? 4 : 2, Math.round((meteor ? 18 : 12) * towerDmgMult));
    this.callbacks.onSfx?.(meteor ? 'boom' : 'fire');
  }

  private updateFireFields(dt: number): void {
    for (let i = this.fireFields.length - 1; i >= 0; i--) {
      const field = this.fireFields[i];
      field.remaining -= dt;
      if (field.remaining <= 1e-8) {
        this.fireFields.splice(i, 1);
        continue;
      }
      field.pulse -= dt;
      if (field.pulse > 1e-8) continue;
      field.pulse += 0.5;
      this.emitSiege({ kind: 'fire_field', from: field, radius: field.radius });
      for (const enemy of this.queryEnemies(field.x, field.z, field.radius, this.enemyNeighbors)) {
        if (enemy.hp > 0 && enemy.charmTimer <= 0 && Math.hypot(enemy.x - field.x, enemy.z - field.z) <= field.radius) {
          this.queueEnemyDamage(enemy, field.damage, false, false, 'fire');
        }
      }
    }
  }

  private updateProjectilesAndVfx(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.progress += dt / p.duration;
      const t = clamp(p.progress, 0, 1);
      p.x = p.startX + (p.targetX - p.startX) * t;
      p.z = p.startZ + (p.targetZ - p.startZ) * t;
      p.y = p.startY + (p.targetY - p.startY) * t + Math.sin(t * Math.PI) * p.arcHeight;
      if (p.progress >= 1) {
        if (p.synergy) this.igniteSynergyImpact(p);
        if (p.kind === 'beacon') this.igniteOilNear(p.targetX, p.targetZ, 2.8);
        this.projectiles.splice(i, 1);
      }
    }

    for (let i = this.vfx.length - 1; i >= 0; i--) {
      const v = this.vfx[i];
      v.life += dt;
      if (v.life >= v.maxLife) this.vfx.splice(i, 1);
    }
  }

  private updateWaveDirector(dt: number): void {
    if (this.preBattleBriefingHold) return;
    if (!this.waveActive) {
      if (this.endlessOccupationTimer > 0 || !this.hasUpcomingWave) return;
      this.prepTimer -= dt;
      if (this.prepTimer <= 0) {
        this.startNextWave();
      }
      return;
    }

    this.spawnElapsed += dt;
    while (this.spawnQueue.length > 0 && this.spawnQueue[0].delay <= this.spawnElapsed) {
      const item = this.spawnQueue.shift()!;
      this.spawnWaveEnemy(item.campId, item.archetype);
    }

    if (this.wave === 1 && this.garrisonReinforcementTimer !== null) {
      this.garrisonReinforcementTimer -= dt;
      if (this.garrisonReinforcementTimer <= 1e-9) {
        this.garrisonReinforcementTimer = null;
        // Reinforcements arrive alongside any troops still marching in from Wave 1.
        const remaining = this.spawnQueue.map(entry => ({ ...entry, delay: entry.delay - this.spawnElapsed }));
        this.startNextWave();
        const vanguard = this.spawnQueue.shift();
        if (vanguard) this.spawnWaveEnemy(vanguard.campId, vanguard.archetype);
        this.spawnQueue.push(...remaining);
        this.spawnQueue.sort((a, b) => a.delay - b.delay);
      }
      return;
    }

    // Wave complete when queue empty and all enemies eliminated!
    if (this.spawnQueue.length === 0 && this.enemies.length === 0) {
      this.waveActive = false;
      // Harvest Farms + replenish Barracks!
      for (const pad of this.pads) {
        if (pad.kind === 'farm') {
          this.dropCoins(pad.x, pad.z, 4 + pad.level * 3, 2 + pad.level);
        } else if (pad.kind === 'barracks') {
          this.spawnBarracksSquad(pad);
        }
      }
      if (this.bondCounts.hegemon >= 3) {
        this.keepHp = Math.min(this.keepMaxHp, this.keepHp + 160);
      }

      // Differentiate battleRole (#066): in 'defend' stages, surviving and clearing all planned waves grants Victory!
      const plannedWaves = this.narrative.waves.length || (3 + Math.floor(this.stage.chapter / 2));
      if (this.mode === 'campaign' && this.stage.battleRole === 'defend' && this.wave >= plannedWaves) {
        this.pendingVictory = true;
        return;
      }

      // Offer 3 Roguelike Allusions via Fisher-Yates + wave rarity weights + 60% NEW guarantee (#112)
      const shuffled = this.rollAllusionDraft(3);
      if (shuffled.length > 0) {
        this.awaitingDraft = true;
        this.callbacks.onAllusionDraft?.(shuffled);
      } else {
        this.prepTimer = this.stage.pacing?.wavePrep ?? 7;
      }
    }
  }

  private startNextWave(): void {
    this.wave += 1;
    const rollMutation = this.mode === 'endless' && this.wave % 5 === 0;
    if (rollMutation) {
      const available = (Object.keys(ENDLESS_MUTATORS) as EndlessMutator[]).filter(id => id !== this.endlessMutator);
      this.endlessMutator = available[Math.floor(this.rand() * available.length)];
    }
    this.stats.wave = this.wave;
    this.waveActive = true;
    this.spawnElapsed = 0;
    this.spawnQueue = [];

    // Li Mu starts Wave 1 with 2 escort light cavalry (#057)
    if (this.wave === 1 && this.generalId === 'limu') {
      this.summonGuardsAround(this.hero.x, this.hero.z, 2, -1, 'cavalry');
    }

    // 'siege' stages grant a starting vanguard siege squad at Wave 1 (#066)
    if (this.wave === 1 && this.stage.battleRole === 'siege') {
      const nearest = this.nearestEnemyCity(this.hero.x, this.hero.z);
      if (nearest) {
        this.dispatchSiege(['halberdier', 'halberdier', 'archer', 'siege_ram'], nearest);
      }
    }

    const activeCamps = this.camps.filter((c) => !c.destroyed);
    const sourceCamps = activeCamps.length > 0 ? activeCamps : [this.camps[0]];
    const isSiegeRole = this.stage.battleRole === 'siege';
    const grandBattle = this.stage.battleRole === 'grand_battle';
    const assault = isSiegeRole || grandBattle;
    const openingSiege = assault && this.stage.id === 2;
    const frenzy = this.endlessMutator === 'siege_frenzy';
    // Moderated rush density on 'siege' stages (#066)
    const totalCount = Math.round((this.stage.waveBaseCount + this.wave * 4 + (grandBattle ? 10 : isSiegeRole ? 3 : 0)) * (frenzy ? 1.25 : 1));
    const scripted = this.mode === 'campaign' ? this.narrative.waves[this.wave - 1] : undefined;
    const campByRoad = new Map(sourceCamps.map(camp => [camp.roadId, camp]));

    let lastMinionDelay = 0.4;
    for (let i = 0; i < totalCount; i++) {
      const entry = scripted?.formation[i % scripted.formation.length];
      const camp = (entry && campByRoad.get(entry[0])) || sourceCamps[i % sourceCamps.length];
      let archetype: EnemyArchetype = 'infantry';
      if (i % 2 === 1 && (this.wave >= 2 || this.stage.id >= 3)) {
        archetype = camp.preferredUnit;
      } else if (i % 4 === 2 && this.wave >= 2) {
        archetype = 'heavy';
      }
      if ((i + 1) % 7 === 0) archetype = 'archer';
      if (this.wave >= 2 && (i + 1) % 11 === 0) archetype = 'bannerman';
      if ((this.wave >= 3 || this.stage.id >= 5) && (i + 1) % 13 === 0) archetype = 'ram';

      const columnIndex = openingSiege ? i - 4 : i;
      if (assault && columnIndex >= 0 && columnIndex % 8 < SIEGE_COLUMN.length) {
        archetype = SIEGE_COLUMN[columnIndex % 8];
      }
      if (frenzy && (i + 1) % 5 === 0) archetype = 'ram';
      if (entry) archetype = entry[1];
      if (this.stageMechanic === 'sappers' && (i + 1) % 9 === 0) archetype = 'sapper';
      const delay = assault && columnIndex >= 0
        ? (openingSiege ? 3.8 : 0.4) + columnIndex * (isSiegeRole ? 0.36 : 0.28)
        : 0.4 + i * Math.max(0.28, 0.9 - this.wave * 0.05) * (this.stage.pacing?.spawnIntervalMultiplier ?? 1);
      lastMinionDelay = Math.max(lastMinionDelay, delay);
      this.spawnQueue.push({
        delay,
        campId: camp.id,
        archetype
      });
    }

    if (assault) {
      for (const camp of grandBattle ? activeCamps : activeCamps.slice(0, 1)) {
        this.emitSiege({ kind: 'trebuchet', from: { x: camp.x, z: camp.z, y: 2 }, to: { x: 0, z: 0 } });
        this.siegeImpacts.push({ remaining: 1.35, apply: () => {
          if (this.keepInvulnTimer <= 0) {
            this.damageKeep(18 * this.stage.enemyAtkScale * this.siegeEnemyDamageScale() * (this.siegeBarrierTimer > 0 ? 0.35 : 1));
            this.keepHitFlash = 1;
          }
        } });
      }
    }

    // Spawn a 3D Golden Supply Chest every wave for exciting mid-battle looting!
    this.spawnTreasureChest();

    // Every 2nd/3rd wave (or EVERY wave with bossEveryWave mutator) spawns Boss General!
    const bossEveryWave = this.activeMutators.some((m) => m.bossEveryWave);
    const bossFreq = bossEveryWave ? 1 : this.stage.id >= 8 ? 2 : 3;
    const bossRoads = scripted ? scripted.bossRoads ?? []
      : this.wave % bossFreq === 0 ? [sourceCamps[0].roadId] : [];
    const hasBoss = bossRoads.length > 0;
    // Anchor Boss spawn delay to lastMinionDelay * 0.85 (#061)
    const bossBaseDelay = Math.max(1.2, lastMinionDelay * 0.85);
    const bossCamps = new Set(bossRoads.map(road => campByRoad.get(road) ?? sourceCamps[0]));
    for (const [index, camp] of [...bossCamps].entries()) {
      this.spawnQueue.push({
        delay: bossBaseDelay + index * 0.36,
        campId: camp.id,
        archetype: 'boss'
      });
    }

    this.spawnQueue.sort((a, b) => a.delay - b.delay);
    if (this.mode === 'campaign' && this.narrative.supplyCut && this.wave === 1 && !this.supplyCutActive) {
      const route = sourceCamps.find(camp => camp.roadId === 'road_south') ?? sourceCamps[0];
      this.spawnWaveEnemy(route.id, 'infantry', true);
    }
    if (!hasBoss) this.announceWave();
    // Offer Edicts in Campaign waves 2/3/5 AND Daily/Weekly/Endless every 3 waves (#053)
    const shouldOfferEdict = this.interactiveEdicts && !this.ended && (
      this.mode === 'campaign'
        ? (this.wave === 2 || this.wave === 3 || this.wave === 5)
        : (this.wave > 0 && this.wave % 3 === 0)
    );
    if (shouldOfferEdict) this.offerEdicts();
    this.callbacks.onSfx?.('horn');
    if (rollMutation && this.endlessMutator) this.callbacks.onToast?.('无尽变异', ENDLESS_MUTATORS[this.endlessMutator]);
  }

  private spawnWaveEnemy(campId: string, archetype: EnemyArchetype, supplyConvoy = false): void {
    const camp = this.camps.find(c => c.id === campId && !c.destroyed) ?? this.camps.find(c => !c.destroyed);
    if (!camp) return;
    const mutHpMult = this.activeMutators.reduce((a, m) => a * (m.enemyHpMult || 1), 1);
    const mutSpeedMult = this.activeMutators.reduce((a, m) => a * (m.enemySpeedMult || 1), 1);
    const scale = (1 + (this.wave - 1) * 0.22) * this.stage.enemyHpScale * mutHpMult * (this.endlessMutator === 'golden_rain' ? 1.18 : 1);
    // The opening troops are a screening force while the palisades still stand.
    const screeningForce = this.mode === 'campaign' && this.wave <= 1 ? 0.72 : 1;
    const atkScale = (1 + (this.wave - 1) * 0.12) * this.stage.enemyAtkScale * screeningForce;

    const st = ENEMY_ARCHETYPES[archetype];
    const bossStage1Boost = this.mode === 'campaign' && this.stage.id === 1 && archetype === 'boss' ? 1.65 : 1;
    const hp = Math.round(st.hp * scale * bossStage1Boost * (supplyConvoy ? 1.45 : 1));
    const speed = Math.round(st.speed * (supplyConvoy ? 0.47 : 1) * (this.endlessMutator === 'swift_steeds' ? 1.22 : 1) * mutSpeedMult);
    const id = this.nextId++;
    const entityId = `ws_e_${id}`;

    this.pendingCommands.push({
      type: 'spawn-enemy',
      enemyId: entityId,
      pathId: camp.roadId,
      hitPoints: hp,
      movementPerTick: speed
    });

    const unit: EnemyUnit = {
      id,
      entityId,
      archetype,
      supplyConvoy,
      factionShort: camp.factionShort,
      color: camp.color,
      roadId: camp.roadId,
      ...this.dryPoint(camp),
      elevation: 1,
      yaw: 0,
      hp,
      maxHp: hp,
      atk: supplyConvoy ? 0 : Math.round(st.atk * atkScale),
      coinValue: st.coin,
      hitFlash: 0,
      burnTimer: 0,
      stunTimer: 0,
      sunderTimer: 0,
      movementSpeed: speed,
      auraBuff: false,
      slowTimer: 0,
      charmTimer: 0,
      attackCd: 0.4,
      bossSkillCd: archetype === 'boss' ? 6.5 : undefined,
      bossArchetype: archetype === 'boss' ? (this.stage.chapter <= 4 ? this.stage.chapter - 1 : this.stage.id % 4) : undefined
    };
    this.enemies.push(unit);
    if (supplyConvoy) this.enemySupplyConvoy = unit;
    this.enemyByEntityId.set(entityId, unit);
    if (archetype === 'boss') {
      this.announceWave(true);
      this.queueShout({ text: `「${this.stage.bossName}：来者何人，敢挡大军！」`, bossId: id });
      this.callbacks.onSfx?.('boss');
      this.callbacks.onVoice?.('boss_arrive');
      this.callbacks.onBossSpawn?.(this.stage.bossName, hp);
    }
  }

  private spawnVfx(
    x: number,
    y: number,
    z: number,
    color: number,
    radius: number,
    maxLife: number,
    kind: VfxBurst['kind']
  ): void {
    this.vfx.push({ id: this.nextId++, x, y, z, color, radius, life: 0, maxLife, kind });
  }

  private finishBattle(victory: boolean): void {
    if (this.ended) return;
    victory = victory && this.keepHp > 0;
    this.pendingVictory = false;
    if (!victory) this.siegeCaptureHoldTimer = 0;
    this.ended = true;
    this.victory = victory;
    const hpRatio = this.keepHp / Math.max(1, this.keepMaxHp);
    const allCampsCleared = this.stats.campsDestroyed === this.stats.totalCamps;
    // Recalibrated parTime eliminating impossible 65s 3-star cutoffs (#066)
    const parTime = 90 + this.stats.totalCamps * 30 + Math.floor(this.stage.id * 0.8);
    const stars = !victory ? 0
      : allCampsCleared && hpRatio >= 0.72 && this.stats.elapsed <= parTime ? 3
      : hpRatio >= 0.40 ? 2 : 1;
    this.stats.allusionsPicked = this.activeAllusions.length;
    const rewardJade = victory
      ? this.stage.rewardJade + this.wave * 18 + stars * 25
      : 35 + this.wave * 14 + this.stats.campsDestroyed * 25;
    // Daily quest progress hooks across Campaign/Daily/Weekly/Endless (#098)
    recordDailyQuestProgress(this.meta, 'battles');
    if (victory && (this.mode === 'campaign' || this.mode === 'daily' || this.mode === 'weekly')) {
      recordDailyQuestProgress(this.meta, 'clears');
    }
    if (victory) this.callbacks.onVoice?.('victory_cheer');
    this.callbacks.onSfx?.(victory ? 'victory' : 'defeat');
    this.emitDialogue(victory ? 'victory' : 'defeat', [victory ? this.narrative.victory : this.narrative.defeat]);
    this.callbacks.onBattleEnd?.(
      victory,
      { ...this.stats },
      rewardJade,
      this.replayRecorder.exportLog(),
      stars
    );
  }

  snapshot() {
    return {
      engine: 'Wardspire Core + CoinKeep 3D Pack',
      mode: this.mode,
      phase: this.phase,
      levelId: this.levelId,
      stageName: this.stage.name,
      biome: this.stage.theme.name,
      general: this.generalId,
      tick: this.simulation.tick,
      wave: this.wave,
      endlessMutator: this.endlessMutator,
      forgeLevel: this.forgeLevel,
      armyFeastTimer: this.armyFeastTimer,
      baiqiBloodlustStacks: this.baiqiBloodlustStacks,
      sunbinCastCount: this.sunbinCastCount,
      keepShieldEnergy: this.keepShieldEnergy,
      keepInvulnTimer: this.keepInvulnTimer,
      heroRespawnTimer: this.heroRespawnTimer,
      caravansCount: this.taxCaravans.length,
      gold: this.gold,
      keepHp: Math.round(this.keepHp),
      keepMaxHp: this.keepMaxHp,
      enemiesCount: this.enemies.length,
      shieldbearers: this.enemies.filter(enemy => enemy.archetype === 'heavy').length,
      supplyConvoy: this.enemySupplyConvoy !== null,
      oilBarrelsRemaining: this.oilBarrels.filter(barrel => !barrel.detonated).length,
      wardspireEntities: this.simulation.snapshot().enemies.length,
      alliesCount: this.allies.length,
      towersBuilt: this.stats.towersBuilt,
      campsAlive: this.camps.filter((c) => !c.destroyed).length,
      campsTotal: this.camps.length,
      heroRage: Math.round(this.heroRage),
      feverActive: this.feverTimer > 0,
      chestsOnField: this.treasureChests.length,
      killCombo: this.killCombo,
      autoBattle: this.autoBattle,
      autoUpgrade: this.autoUpgrade,
      autoIntent: this.autoIntentText,
      autoPlanWaypoints: this.autoPlanWaypoints.length,
      stageMechanic: this.stageMechanic,
      activeSynergies: [...this.activeSynergies],
      activeBoss: this.activeBoss ? { ...this.activeBoss } : null,
      activeBosses: this.activeBosses.map(b => ({ ...b })),
      activeAllusions: this.activeAllusions.length,
      discoveredAllusions: this.meta.discoveredAllusions.length,
      stats: { ...this.stats }
    };
  }
}
