import type { WarringAllusion } from './allusions100';
import type { CampaignCampSpec, CampaignPadSpec, CampaignStage } from './campaigns50';
import type { WarringRelic } from './retention';
import type { Stratagem36 } from './stratagems36';
import type { GeneralId, PadBuildingKind } from './war3dEngine';

const svg = (cls: string, body: string) =>
  `<svg class="${cls}" viewBox="0 0 22 22" fill="none" aria-hidden="true">${body}</svg>`;

/** 20 Mutator Bespoke Vector SVGs (12 Daily + 8 Weekly) */
export const MUTATOR_SVGS: Readonly<Record<string, string>> = {
  mut_gold_rush: svg('mut-svg-icon', `<circle cx="11" cy="11" r="7" fill="#e6ae32" stroke="#fff0b0" stroke-width="1.3"/><rect x="8.6" y="8.6" width="4.8" height="4.8" rx="0.6" fill="#2b2012" stroke="#ffe58f" stroke-width="0.9"/>`),
  mut_fire_frenzy: svg('mut-svg-icon', `<rect x="5" y="4" width="12" height="14" rx="2" fill="#3a4c56" stroke="#8de8ff" stroke-width="1.3"/><path d="M8 8.5H14M8 11.5H14M8 14.5H12" stroke="#ffe082" stroke-width="1.4" stroke-linecap="round"/>`),
  mut_rapid_fire: svg('mut-svg-icon', `<path d="M4.5 9.5C7.5 5 14.5 5 17.5 9.5" stroke="#ffe082" stroke-width="1.8" stroke-linecap="round"/><path d="M11 4V18M8.5 7L11 3.8L13.5 7" stroke="#9ef2ff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`),
  mut_allusion_feast: svg('mut-svg-icon', `<path d="M4 6C6.5 5.2 9 5.5 11 7.2C13 5.5 15.5 5.2 18 6V16.5C15.5 15.8 13 16 11 17.5C9 16 6.5 15.8 4 16.5V6Z" fill="#3c5848" stroke="#ffe082" stroke-width="1.3" stroke-linejoin="round"/>`),
  mut_musou_god: svg('mut-svg-icon', `<path d="M6 17.5L16.5 5" stroke="#f2c464" stroke-width="2" stroke-linecap="round"/><path d="M10.5 5.5C14 4.5 17 6.5 18 9.5C15.5 10.2 13.2 9.8 11.5 8.5" fill="#ff5436" stroke="#ffe68c" stroke-width="1.1"/>`),
  mut_boss_parade: svg('mut-svg-icon', `<path d="M4.5 16L6 8L9.5 11.2L11 5.5L12.5 11.2L16 8L17.5 16H4.5Z" fill="#d93829" stroke="#ffe07a" stroke-width="1.3" stroke-linejoin="round"/>`),
  mut_iron_tide: svg('mut-svg-icon', `<path d="M11 3L17.5 6V12C17.5 15.8 14.8 18.2 11 19.5C7.2 18.2 4.5 15.8 4.5 12V6L11 3Z" fill="#4f6b8a" stroke="#ffe082" stroke-width="1.4"/><path d="M8 11H14M11 8V14" stroke="#fff0b8" stroke-width="1.5" stroke-linecap="round"/>`),
  mut_swift_raiders: svg('mut-svg-icon', `<path d="M4 15L9 7.5L13 10.5L17.5 5.5" stroke="#ffe082" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 17.5H17" stroke="#9ef2ff" stroke-width="1.5" stroke-linecap="round"/>`),
  mut_war_economy: svg('mut-svg-icon', `<path d="M11 4V18M5.5 8.5H16.5M7 8.5L5 13.5H9L7 8.5ZM15 8.5L13 13.5H17L15 8.5Z" stroke="#ffe28a" stroke-width="1.4" stroke-linejoin="round"/>`),
  mut_great_wall: svg('mut-svg-icon', `<path d="M4.5 17.5V9H7.5V11H10V9H12V11H14.5V9H17.5V17.5H4.5Z" fill="#5e6870" stroke="#ffe082" stroke-width="1.3"/>`),
  mut_blood_frenzy: svg('mut-svg-icon', `<path d="M5.5 17L16.5 5M16.5 17L5.5 5" stroke="#ff6b52" stroke-width="2" stroke-linecap="round"/><circle cx="11" cy="11" r="2.2" fill="#ffe68c"/>`),
  mut_scholar_council: svg('mut-svg-icon', `<path d="M16 4C10.5 6 7 10.5 5.5 18C10.5 15.5 15 11.5 16 4Z" fill="#63b8d8" stroke="#fff2be" stroke-width="1.3"/><path d="M5.5 18L13.5 8.5" stroke="#ffe082" stroke-width="1.2" stroke-linecap="round"/>`),
  gale_assault: svg('mut-svg-icon', `<path d="M3.5 8.5H14.5C16.5 8.5 17.5 7.2 17.5 6C17.5 4.8 16.5 4 15 4" stroke="#9ef2ff" stroke-width="1.8" stroke-linecap="round"/><path d="M3.5 12.5H17C18.2 12.5 19 13.4 19 14.5C19 15.6 18 16.5 16.5 16.5" stroke="#ffe28a" stroke-width="1.8" stroke-linecap="round"/>`),
  iron_legion: svg('mut-svg-icon', `<path d="M11 3.5L17.5 6.5V11.8C17.5 15.4 14.8 17.8 11 19C7.2 17.8 4.5 15.4 4.5 11.8V6.5L11 3.5Z" fill="#3b5a7a" stroke="#c8ecff" stroke-width="1.4"/>`),
  golden_age: svg('mut-svg-icon', `<circle cx="11" cy="11" r="7" fill="#e6ae32" stroke="#fff2be" stroke-width="1.4"/><path d="M11 6.5V15.5M8 9.5H14M8 12.5H14" stroke="#3a2408" stroke-width="1.3" stroke-linecap="round"/>`),
  siege_storm: svg('mut-svg-icon', `<path d="M11 3.2C12.8 6.2 15.5 8.2 15.2 12.4C15 15.6 13.2 18 11 18C8.6 18 6.8 15.6 7 12.4C7.2 8.8 9.2 6.5 11 3.2Z" fill="#ff5a22" stroke="#ffe27a" stroke-width="1.2"/>`),
  boss_gauntlet: svg('mut-svg-icon', `<path d="M4 16.5L6 7L9.5 10.5L11 4.5L12.5 10.5L16 7L18 16.5H4Z" fill="#8b2654" stroke="#ffe68c" stroke-width="1.4" stroke-linejoin="round"/><circle cx="11" cy="13.2" r="1.6" fill="#ff7662"/>`),
  arcane_volley: svg('mut-svg-icon', `<path d="M12.5 3.5L6.5 12H11L9.5 18.5L16 10H11.5L12.5 3.5Z" fill="#7be0ff" stroke="#ffe47a" stroke-width="1.2" stroke-linejoin="round"/>`),
  titan_bastion: svg('mut-svg-icon', `<polygon points="11,3 18,7 18,15 11,19 4,15 4,7" fill="#4e5968" stroke="#ffe082" stroke-width="1.4"/><rect x="8.5" y="8.5" width="5" height="5" fill="#e0a630"/>`),
  musou_trial: svg('mut-svg-icon', `<circle cx="11" cy="11" r="7.2" fill="#7a1e1a" stroke="#ffe47a" stroke-width="1.4"/><path d="M11 5.5L12.6 9.4L16.5 11L12.6 12.6L11 16.5L9.4 12.6L5.5 11L9.4 9.4L11 5.5Z" fill="#fff09c"/>`)
};

export function getMutatorSvg(id: string): string {
  return MUTATOR_SVGS[id] ?? MUTATOR_SVGS.mut_gold_rush;
}

/** 500 Campaign Build Pad Tactical Advisories (covers every BuildPad across all 50 stages) */
export interface PadTacticalAdvice {
  key: string;
  zoneRole: string;
  recommendedKind: PadBuildingKind;
  recommendedName: string;
  bonusLabel: string;
  tip: string;
}

const PAD_SHORT_NAMES: Readonly<Record<PadBuildingKind, string>> = {
  crossbow: '连弩台',
  ballista: '床弩台',
  catapult: '霹雳车',
  beacon: '烽火台',
  flamethrower: '猛火柜',
  barracks: '锐士兵营',
  farm: '商鞅屯田'
};

export function getPadTacticalAdvice(stage: CampaignStage, pad: Pick<CampaignPadSpec, 'id' | 'gx' | 'gy' | 'elevation' | 'allowedKinds'>): PadTacticalAdvice {
  const distToKeep = Math.hypot(pad.gx - 12, pad.gy - 12);
  let nearestCampDist = Infinity;
  for (const camp of stage.camps) {
    nearestCampDist = Math.min(nearestCampDist, Math.hypot(pad.gx - camp.gx, pad.gy - camp.gy));
  }
  const zoneRole =
    pad.elevation >= 3 ? '制高火力点'
    : nearestCampDist <= 8 ? '前沿封锁位'
    : distToKeep <= 5.5 ? '内城护卫位'
    : stage.hasRiver ? '河岸扼守位'
    : '中军机动位';

  const preferredOrder: PadBuildingKind[] =
    pad.elevation >= 3 ? ['catapult', 'ballista', 'crossbow', 'beacon', 'flamethrower', 'barracks', 'farm']
    : distToKeep <= 5.5 ? ['farm', 'barracks', 'crossbow', 'beacon', 'flamethrower', 'catapult', 'ballista']
    : ['crossbow', 'beacon', 'barracks', 'catapult', 'flamethrower', 'ballista', 'farm'];

  const recommendedKind = preferredOrder.find(k => pad.allowedKinds.includes(k)) ?? pad.allowedKinds[0] ?? 'crossbow';
  const recommendedName = PAD_SHORT_NAMES[recommendedKind];
  const bonusLabel =
    pad.elevation >= 3 ? '高地 z=3 · 伤+30% 射程+28%'
    : pad.elevation === 2 ? '高台 z=2 · 伤+15% 射程+14%'
    : '平地 z=1 · 宜屯田/兵营';

  const tip = `${zoneRole} · 推荐优先建造「${recommendedName}」`;
  return {
    key: `s${stage.id}:${pad.id}`,
    zoneRole,
    recommendedKind,
    recommendedName,
    bonusLabel,
    tip
  };
}

/** 167 Enemy Camp Siege Dossiers (covers every fortified camp across all 50 stages) */
export interface CampSiegeIntel {
  key: string;
  campName: string;
  factionShort: string;
  threatTier: '前哨' | '重垒' | '主力大营';
  counterTower: string;
  breachTip: string;
}

export function getCampSiegeIntel(stage: CampaignStage, camp: CampaignCampSpec): CampSiegeIntel {
  const threatTier = camp.hp >= 900 ? '主力大营' : camp.hp >= 520 ? '重垒' : '前哨';
  const counterTower =
    camp.preferredUnit === 'heavy' || camp.preferredUnit === 'ram' || camp.preferredUnit === 'chariot' ? '霹雳车/床弩'
    : camp.preferredUnit === 'cavalry' || camp.preferredUnit === 'sapper' ? '连弩台/兵营'
    : '烽火台/连弩';
  const breachTip = `${camp.factionShort}军${threatTier}(HP ${camp.hp}) · 克制：${counterTower}`;
  return {
    key: `s${stage.id}:${camp.id}`,
    campName: camp.name,
    factionShort: camp.factionShort,
    threatTier,
    counterTower,
    breachTip
  };
}

/** 108 General × Stratagem Mastery Pairings (3 Generals × 36 Stratagems) */
export interface GeneralStratagemFit {
  key: string;
  grade: 'S' | 'A' | 'B';
  label: string;
  reason: string;
}

const GENERAL_S_KINDS: Readonly<Record<GeneralId, ReadonlySet<Stratagem36['effectKind']>>> = {
  baiqi: new Set(['boss_snipe', 'oxen_charge', 'fire_storm', 'raid_camp']),
  sunbin: new Set(['charm_turncoat', 'chain_bolt', 'fear_slow', 'gold_rain']),
  limu: new Set(['heal_fortify', 'ward_shield', 'tower_overdrive', 'summon_elite'])
};

const GENERAL_A_KINDS: Readonly<Record<GeneralId, ReadonlySet<Stratagem36['effectKind']>>> = {
  baiqi: new Set(['summon_elite', 'chain_bolt', 'tower_overdrive', 'gold_rain']),
  sunbin: new Set(['fire_storm', 'raid_camp', 'boss_snipe', 'ward_shield']),
  limu: new Set(['fear_slow', 'oxen_charge', 'gold_rain', 'raid_camp'])
};

const GENERAL_NAMES: Readonly<Record<GeneralId, string>> = {
  baiqi: '白起',
  sunbin: '孙膑',
  limu: '李牧'
};

export function getGeneralStratagemFit(generalId: GeneralId, stratagem: Stratagem36): GeneralStratagemFit {
  const gName = GENERAL_NAMES[generalId];
  if (GENERAL_S_KINDS[generalId].has(stratagem.effectKind)) {
    return {
      key: `${generalId}:${stratagem.id}`,
      grade: 'S',
      label: `${gName}·S绝配`,
      reason: `高度契合${gName}作战体系，爆发收益拉满`
    };
  }
  if (GENERAL_A_KINDS[generalId].has(stratagem.effectKind)) {
    return {
      key: `${generalId}:${stratagem.id}`,
      grade: 'A',
      label: `${gName}·A良配`,
      reason: `与${gName}防线节奏互补，实战稳健`
    };
  }
  return {
    key: `${generalId}:${stratagem.id}`,
    grade: 'B',
    label: `${gName}·B通用`,
    reason: `通用战术储备，视关卡局势择机装配`
  };
}

/** 100 Allusion Build-Archetype & Power Profiles */
export interface AllusionArchetypeProfile {
  id: number;
  archetype: '输出核心' | '塔防大师' | '理财引擎' | '计谋宗师' | '全能霸业';
  powerScore: number;
}

export function getAllusionArchetypeProfile(a: WarringAllusion): AllusionArchetypeProfile {
  const m = a.mod;
  const archetype =
    a.bond === 'hegemon' ? '全能霸业'
    : m.goldGain || m.buildDiscount ? '理财引擎'
    : m.stratagemCd || m.burnBonus ? '计谋宗师'
    : m.towerDmg || m.towerRate || m.towerRange || m.keepMaxHp ? '塔防大师'
    : '输出核心';

  const rarityBase = a.rarity === '天命' ? 95 : a.rarity === '国士' ? 75 : a.rarity === '奇谋' ? 55 : 40;
  const modCount = Object.values(m).filter(v => typeof v === 'number' && v > 0).length;
  return {
    id: a.id,
    archetype,
    powerScore: rarityBase + modCount * 12
  };
}

/** 80 Relic Star-Tier Escalation Summaries (16 Relics × ★1..★5) */
export interface RelicStarSummary {
  key: string;
  star: number;
  summary: string;
}

export function getRelicStarSummary(relic: WarringRelic, star: number): RelicStarSummary {
  const s = Math.max(1, Math.min(5, Math.round(star)));
  const b = relic.perStar;
  const parts: string[] = [];
  if (b.heroAtk) parts.push(`主公攻+${Math.round(b.heroAtk * s * 100)}%`);
  if (b.towerDmg) parts.push(`塔伤+${Math.round(b.towerDmg * s * 100)}%`);
  if (b.towerRate) parts.push(`射速+${Math.round(b.towerRate * s * 100)}%`);
  if (b.goldGain) parts.push(`刀币+${Math.round(b.goldGain * s * 100)}%`);
  if (b.keepHp) parts.push(`王城+${Math.round(b.keepHp * s)}血`);
  if (b.stratagemCd) parts.push(`冷却-${Math.round(b.stratagemCd * s * 100)}%`);
  if (b.critChance) parts.push(`暴击+${Math.round(b.critChance * s * 100)}%`);
  return {
    key: `${relic.id}:star${s}`,
    star: s,
    summary: `★${s}：${parts.join(' · ')}`
  };
}

/** 21 Tower × Level Combat Profiles (7 Building Kinds × Lv.1..3) */
export interface TowerLevelProfile {
  key: string;
  tierName: string;
  tacticalNote: string;
}

const TOWER_TIER_TITLES: Readonly<Record<PadBuildingKind, readonly [string, string, string]>> = {
  crossbow: ['初阶弩哨', '精锐连弩', '大秦神弩楼'],
  ballista: ['轻型床弩', '重型穿甲弩', '破城神臂床弩'],
  catapult: ['木架投石机', '重型霹雳车', '天雷火石炮'],
  beacon: ['边关烽火', '烈焰烽燧', '赤壁连营火台'],
  flamethrower: ['火油喷筒', '猛火铜柜', '焚城赤龙火柜'],
  barracks: ['乡勇哨营', '大秦锐士兵营', '武安铁壁军营'],
  farm: ['初垦屯田', '商鞅良田', '关中万顷粮仓']
};

export function getTowerLevelProfile(kind: PadBuildingKind, level: 1 | 2 | 3): TowerLevelProfile {
  const tierName = TOWER_TIER_TITLES[kind][level - 1];
  const tacticalNote =
    level === 3 ? '满级巅峰 · 触发金光升阶与最强范围压制'
    : level === 2 ? '中坚火力 · 性价比最高的核心防线等级'
    : '初建成型 · 快速稳住前期敌军路线';
  return {
    key: `${kind}:lv${level}`,
    tierName,
    tacticalNote
  };
}
