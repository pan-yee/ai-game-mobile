import { canClaimDaily, ensureDailyReset, saveMeta, type MetaProgress } from './storage.ts';
import { getPlayerRank } from './ranks20';

export type RelicRarity = '良器' | '珍宝' | '绝世' | '传国';

export interface RelicBonus {
  heroAtk?: number;
  towerDmg?: number;
  towerRate?: number;
  goldGain?: number;
  keepHp?: number;
  stratagemCd?: number;
  critChance?: number;
}

export interface WarringRelic {
  readonly id: string;
  readonly name: string;
  readonly icon: string;
  readonly rarity: RelicRarity;
  readonly color: string;
  readonly desc: string;
  readonly perStar: RelicBonus;
}

/** Single source of truth for relic drop rates (#106) */
export const RELIC_DROP_RATES: Readonly<Record<RelicRarity, number>> = {
  传国: 0.06,
  绝世: 0.16,
  珍宝: 0.32,
  良器: 0.46
};

/** Pity-slot drop rates when 5-pull small pity triggers (#105/#106) */
export const RELIC_PITY_SLOT_RATES: Readonly<Record<RelicRarity, number>> = {
  传国: 0.06,
  绝世: 0.39,
  珍宝: 0.55,
  良器: 0
};

export const RELIC_PITY_THRESHOLDS = {
  epic: 5,
  orange: 15,
  red: 40
} as const;

export const RELIC_ESSENCE_REFUND: Readonly<Record<RelicRarity, number>> = {
  传国: 50,
  绝世: 25,
  珍宝: 12,
  良器: 6
};

export const RELIC_ESSENCE_EXCHANGE_COST: Readonly<Record<RelicRarity, number>> = {
  传国: 120,
  绝世: 60,
  珍宝: 30,
  良器: 15
};

export const WARRING_RELICS: readonly WarringRelic[] = [
  // 传国 (Red - 6%)
  {
    id: 'relic_heshibi',
    name: '和氏璧·传国玉玺',
    icon: '👑',
    rarity: '传国',
    color: '#ff4d4f',
    desc: '全军全塔伤害+14%，刀币收益+12%（每星递增）',
    perStar: { heroAtk: 0.14, towerDmg: 0.14, goldGain: 0.12 }
  },
  {
    id: 'relic_jiuding',
    name: '九鼎镇国印',
    icon: '🏺',
    rarity: '传国',
    color: '#ff4d4f',
    desc: '王城耐久+260，全塔射速+12%，暴击+6%',
    perStar: { keepHp: 260, towerRate: 0.12, critChance: 0.06 }
  },
  // 绝世 (Orange - 16%)
  {
    id: 'relic_goujian',
    name: '越王勾践剑',
    icon: '🗡️',
    rarity: '绝世',
    color: '#ff9d2e',
    desc: '主公伤害+14%，暴击率+6%',
    perStar: { heroAtk: 0.14, critChance: 0.06 }
  },
  {
    id: 'relic_sunzi',
    name: '孙子兵法竹简',
    icon: '📜',
    rarity: '绝世',
    color: '#ff9d2e',
    desc: '三十六计冷却-7%，全塔攻速+9%',
    perStar: { stratagemCd: 0.07, towerRate: 0.09 }
  },
  {
    id: 'relic_mozi_bow',
    name: '墨子连弩秘图',
    icon: '🏹',
    rarity: '绝世',
    color: '#ff9d2e',
    desc: '防御塔伤害+14%，射速+8%',
    perStar: { towerDmg: 0.14, towerRate: 0.08 }
  },
  {
    id: 'relic_shangyang_measure',
    name: '商鞅铜方升',
    icon: '⚖️',
    rarity: '绝世',
    color: '#ff9d2e',
    desc: '刀币拾取收益+16%，王城耐久+120',
    perStar: { goldGain: 0.16, keepHp: 120 }
  },
  // 珍宝 (Purple - 32%)
  {
    id: 'relic_ganjiang',
    name: '干将莫邪双剑',
    icon: '⚔️',
    rarity: '珍宝',
    color: '#c07aff',
    desc: '主公攻击+10%，暴击+4%',
    perStar: { heroAtk: 0.1, critChance: 0.04 }
  },
  {
    id: 'relic_hufu',
    name: '杜虎符金印',
    icon: '🐅',
    rarity: '珍宝',
    color: '#c07aff',
    desc: '三十六计冷却-5%，主公攻击+8%',
    perStar: { stratagemCd: 0.05, heroAtk: 0.08 }
  },
  {
    id: 'relic_bianzhong',
    name: '曾侯乙编钟',
    icon: '🔔',
    rarity: '珍宝',
    color: '#c07aff',
    desc: '全塔射速+9%，王城耐久+100',
    perStar: { towerRate: 0.09, keepHp: 100 }
  },
  {
    id: 'relic_guigu',
    name: '鬼谷纵横策',
    icon: '🪶',
    rarity: '珍宝',
    color: '#c07aff',
    desc: '计策冷却-6%，刀币收益+8%',
    perStar: { stratagemCd: 0.06, goldGain: 0.08 }
  },
  {
    id: 'relic_luban',
    name: '公输云梯图',
    icon: '🧱',
    rarity: '珍宝',
    color: '#c07aff',
    desc: '防御塔伤害+10%，王城耐久+100',
    perStar: { towerDmg: 0.1, keepHp: 100 }
  },
  // 良器 (Blue - 46%)
  {
    id: 'relic_taie',
    name: '太阿青铜剑',
    icon: '🔪',
    rarity: '良器',
    color: '#57b8ff',
    desc: '主公伤害+7%',
    perStar: { heroAtk: 0.07 }
  },
  {
    id: 'relic_qinnu',
    name: '秦机望山弩',
    icon: '🎯',
    rarity: '良器',
    color: '#57b8ff',
    desc: '防御塔伤害+7%',
    perStar: { towerDmg: 0.07 }
  },
  {
    id: 'relic_daobi',
    name: '齐法化金刀币',
    icon: '🪙',
    rarity: '良器',
    color: '#57b8ff',
    desc: '刀币收益+9%',
    perStar: { goldGain: 0.09 }
  },
  {
    id: 'relic_zhangu',
    name: '楚军青铜战鼓',
    icon: '🥁',
    rarity: '良器',
    color: '#57b8ff',
    desc: '全塔射速+6%',
    perStar: { towerRate: 0.06 }
  },
  {
    id: 'relic_dun',
    name: '魏武卒重盾',
    icon: '🛡️',
    rarity: '良器',
    color: '#57b8ff',
    desc: '王城最大耐久+90',
    perStar: { keepHp: 90 }
  }
];

export const RELIC_MAP: Record<string, WarringRelic> = Object.fromEntries(
  WARRING_RELICS.map((r) => [r.id, r])
);

export interface RelicTotals {
  heroAtk: number;
  towerDmg: number;
  towerRate: number;
  goldGain: number;
  keepHp: number;
  stratagemCd: number;
  critChance: number;
  rawStratagemCd: number;
  rawCritChance: number;
  critDmgBonus: number;
  stratagemPowerBonus: number;
}

export function computeRelicTotals(relicLevels: Record<string, number>): RelicTotals {
  let heroAtk = 0;
  let towerDmg = 0;
  let towerRate = 0;
  let goldGain = 0;
  let keepHp = 0;
  let rawStratagemCd = 0;
  let rawCritChance = 0;

  for (const [id, lv] of Object.entries(relicLevels || {})) {
    if (!lv || lv <= 0) continue;
    const r = RELIC_MAP[id];
    if (!r) continue;
    if (r.perStar.heroAtk) heroAtk += r.perStar.heroAtk * lv;
    if (r.perStar.towerDmg) towerDmg += r.perStar.towerDmg * lv;
    if (r.perStar.towerRate) towerRate += r.perStar.towerRate * lv;
    if (r.perStar.goldGain) goldGain += r.perStar.goldGain * lv;
    if (r.perStar.keepHp) keepHp += r.perStar.keepHp * lv;
    if (r.perStar.stratagemCd) rawStratagemCd += r.perStar.stratagemCd * lv;
    if (r.perStar.critChance) rawCritChance += r.perStar.critChance * lv;
  }

  // Convert excess critChance (>35%) into critDmgBonus (1:1.5) & excess stratagemCd (>35%) into stratagemPowerBonus (1:1.2) (#108)
  const stratagemCd = Math.min(0.35, rawStratagemCd);
  const critChance = Math.min(0.35, rawCritChance);
  const excessCrit = Math.max(0, rawCritChance - 0.35);
  const excessCd = Math.max(0, rawStratagemCd - 0.35);
  const critDmgBonus = Number((excessCrit * 1.5).toFixed(4));
  const stratagemPowerBonus = Number((excessCd * 1.2).toFixed(4));

  return {
    heroAtk,
    towerDmg,
    towerRate,
    goldGain,
    keepHp,
    stratagemCd,
    critChance,
    rawStratagemCd,
    rawCritChance,
    critDmgBonus,
    stratagemPowerBonus
  };
}

export function computeAccountPower(meta: MetaProgress): number {
  const techSum =
    meta.techLevels.crossbowMastery +
    meta.techLevels.heroMight +
    meta.techLevels.shangYangTax +
    meta.techLevels.moziFortify;
  const relicStars = Object.values(meta.relicLevels || {}).reduce((a, b) => a + b, 0);
  const stageStars = Object.values(meta.levelStars || {}).reduce((a, b) => a + b, 0);
  return 900
    + techSum * 160
    + relicStars * 115
    + stageStars * 35
    + meta.discoveredAllusions.length * 15
    + getPlayerRank(meta).current.powerBonus;
}

export interface PullResult {
  relic: WarringRelic;
  newLevel: number;
  isNew: boolean;
  refundJade: number;
  refundEssence: number;
  pityTriggered?: 'epic' | 'orange' | 'red';
}

export interface RelicPityStatus {
  epicCount: number;
  epicRemaining: number;
  orangeCount: number;
  orangeRemaining: number;
  redCount: number;
  redRemaining: number;
  essence: number;
}

export function getRelicPityStatus(meta: MetaProgress): RelicPityStatus {
  const epicCount = Math.max(0, meta.relicPityEpic ?? 0);
  const orangeCount = Math.max(0, meta.relicPityOrange ?? 0);
  const redCount = Math.max(0, meta.relicPityRed ?? 0);
  return {
    epicCount,
    epicRemaining: Math.max(1, RELIC_PITY_THRESHOLDS.epic - epicCount),
    orangeCount,
    orangeRemaining: Math.max(1, RELIC_PITY_THRESHOLDS.orange - orangeCount),
    redCount,
    redRemaining: Math.max(1, RELIC_PITY_THRESHOLDS.red - redCount),
    essence: Math.max(0, meta.relicEssence ?? 0)
  };
}

export interface RelicPullPayment {
  count: 1 | 5;
  ticketsUsed: number;
  jadeCost: number;
  canAfford: boolean;
  usesJade: boolean;
  label: string;
}

export function computeRelicPullPayment(meta: MetaProgress, count: 1 | 5): RelicPullPayment {
  const availableTickets = Math.max(0, Math.floor(meta.tickets || 0));
  const ticketsUsed = Math.min(availableTickets, count);
  const missing = count - ticketsUsed;
  const jadePerMissing = count === 5 ? 90 : 100;
  const jadeCost = missing * jadePerMissing;
  const canAfford = (meta.jade || 0) >= jadeCost;
  const usesJade = jadeCost > 0;
  const label =
    ticketsUsed > 0 && jadeCost > 0
      ? `${ticketsUsed}虎符 + ${jadeCost}和氏璧`
      : ticketsUsed > 0
        ? `${ticketsUsed}虎符`
        : `${jadeCost}和氏璧`;
  return { count, ticketsUsed, jadeCost, canAfford, usesJade, label };
}

export function payForRelicPull(meta: MetaProgress, count: 1 | 5): RelicPullPayment | null {
  const payment = computeRelicPullPayment(meta, count);
  if (!payment.canAfford) return null;
  meta.tickets -= payment.ticketsUsed;
  meta.jade -= payment.jadeCost;
  return payment;
}

export function pullRelics(meta: MetaProgress, count: 1 | 5): PullResult[] {
  const byRarity: Record<RelicRarity, WarringRelic[]> = {
    传国: WARRING_RELICS.filter((r) => r.rarity === '传国'),
    绝世: WARRING_RELICS.filter((r) => r.rarity === '绝世'),
    珍宝: WARRING_RELICS.filter((r) => r.rarity === '珍宝'),
    良器: WARRING_RELICS.filter((r) => r.rarity === '良器')
  };

  meta.relicPityEpic = Math.max(0, meta.relicPityEpic ?? 0);
  meta.relicPityOrange = Math.max(0, meta.relicPityOrange ?? 0);
  meta.relicPityRed = Math.max(0, meta.relicPityRed ?? 0);
  meta.relicEssence = Math.max(0, meta.relicEssence ?? 0);

  const redCutoff = RELIC_DROP_RATES['传国'];
  const orangeCutoff = redCutoff + RELIC_DROP_RATES['绝世'];
  const epicCutoff = orangeCutoff + RELIC_DROP_RATES['珍宝'];

  const pityOrangeCutoff = RELIC_PITY_SLOT_RATES['传国'] + RELIC_PITY_SLOT_RATES['绝世'];

  const results: PullResult[] = [];
  for (let i = 0; i < count; i++) {
    meta.relicPityEpic += 1;
    meta.relicPityOrange += 1;
    meta.relicPityRed += 1;

    const roll = Math.random();
    let rarity: RelicRarity = '良器';
    let pityTriggered: 'epic' | 'orange' | 'red' | undefined;

    if (meta.relicPityRed >= RELIC_PITY_THRESHOLDS.red) {
      rarity = '传国';
      pityTriggered = 'red';
    } else if (meta.relicPityOrange >= RELIC_PITY_THRESHOLDS.orange) {
      rarity = roll < redCutoff ? '传国' : '绝世';
      pityTriggered = 'orange';
    } else if (meta.relicPityEpic >= RELIC_PITY_THRESHOLDS.epic || (count === 5 && i === 4)) {
      if (roll < RELIC_PITY_SLOT_RATES['传国']) rarity = '传国';
      else if (roll < pityOrangeCutoff) rarity = '绝世';
      else rarity = '珍宝';
      if (meta.relicPityEpic >= RELIC_PITY_THRESHOLDS.epic) pityTriggered = 'epic';
    } else {
      if (roll < redCutoff) rarity = '传国';
      else if (roll < orangeCutoff) rarity = '绝世';
      else if (roll < epicCutoff) rarity = '珍宝';
      else rarity = '良器';
    }

    if (rarity === '传国') {
      meta.relicPityRed = 0;
      meta.relicPityOrange = 0;
      meta.relicPityEpic = 0;
    } else if (rarity === '绝世') {
      meta.relicPityOrange = 0;
      meta.relicPityEpic = 0;
    } else if (rarity === '珍宝') {
      meta.relicPityEpic = 0;
    }

    // Prioritize non-maxed relics within the rolled rarity tier (#107)
    const pool = byRarity[rarity];
    const unmaxed = pool.filter((r) => (meta.relicLevels[r.id] || 0) < 5);
    const activePool = unmaxed.length > 0 ? unmaxed : pool;
    const relic = activePool[Math.floor(Math.random() * activePool.length)];
    const prev = meta.relicLevels[relic.id] || 0;
    const isNew = prev === 0;
    let newLevel = prev;
    let refundJade = 0;
    let refundEssence = 0;
    if (prev < 5) {
      newLevel = prev + 1;
      meta.relicLevels[relic.id] = newLevel;
    } else {
      refundJade = rarity === '传国' ? 180 : rarity === '绝世' ? 100 : 50;
      refundEssence = RELIC_ESSENCE_REFUND[rarity];
      meta.jade += refundJade;
      meta.relicEssence += refundEssence;
    }
    results.push({
      relic,
      newLevel,
      isNew,
      refundJade,
      refundEssence,
      ...(pityTriggered ? { pityTriggered } : {})
    });
  }
  return results;
}

export function exchangeEssenceForRelic(
  meta: MetaProgress,
  relicId: string
): {
  ok: boolean;
  reason?: 'invalid_relic' | 'already_maxed' | 'insufficient_essence';
  relic?: WarringRelic;
  newLevel?: number;
  cost?: number;
} {
  const relic = RELIC_MAP[relicId];
  if (!relic) return { ok: false, reason: 'invalid_relic' };
  const prev = meta.relicLevels[relicId] || 0;
  if (prev >= 5) return { ok: false, reason: 'already_maxed', relic };
  const cost = RELIC_ESSENCE_EXCHANGE_COST[relic.rarity];
  const currentEssence = Math.max(0, meta.relicEssence ?? 0);
  if (currentEssence < cost) {
    return { ok: false, reason: 'insufficient_essence', relic, cost };
  }
  meta.relicEssence = currentEssence - cost;
  meta.relicLevels[relicId] = prev + 1;
  saveMeta(meta);
  return { ok: true, relic, newLevel: prev + 1, cost };
}

// ==================== DAILY CHALLENGE WITH WILD MUTATORS ====================
export interface DailyMutator {
  readonly id: string;
  readonly name: string;
  readonly icon: string;
  readonly desc: string;
  readonly category?: 'buff' | 'challenge';
  readonly startGoldBonus?: number;
  readonly goldMult?: number;
  readonly towerRateMult?: number;
  readonly heroAtkMult?: number;
  readonly stratagemCdBonus?: number;
  readonly enemyHpMult?: number;
  readonly enemySpeedMult?: number;
  readonly freeAllusions?: number;
  readonly bossEveryWave?: boolean;
}

export const DAILY_MUTATORS: readonly DailyMutator[] = [
  // Original 6 mutators (IDs preserved)
  {
    id: 'mut_gold_rush',
    name: '黄金满地',
    icon: '🪙',
    category: 'buff',
    desc: '开局直赠 +80 刀币，全图拾币收益翻倍！',
    startGoldBonus: 80,
    goldMult: 2.0
  },
  {
    id: 'mut_fire_frenzy',
    name: '奇谋狂潮',
    icon: '📜',
    category: 'buff',
    desc: '三十六计冷却缩减 45%，计策连发爽翻天！',
    stratagemCdBonus: 0.45
  },
  {
    id: 'mut_rapid_fire',
    name: '万弩齐发',
    icon: '🏹',
    category: 'challenge',
    desc: '所有高台塔攻速 +55%，敌军血量 +25%！',
    towerRateMult: 1.55,
    enemyHpMult: 1.25
  },
  {
    id: 'mut_allusion_feast',
    name: '典故盛宴',
    icon: '📚',
    category: 'buff',
    desc: '开局直接习得 3 项战国典故，瞬间激活羁绊！',
    freeAllusions: 3
  },
  {
    id: 'mut_musou_god',
    name: '武安降世',
    icon: '🩸',
    category: 'buff',
    desc: '主公伤害 +70%，每一击都如割草般畅快！',
    heroAtkMult: 1.7
  },
  {
    id: 'mut_boss_parade',
    name: '名将云集',
    icon: '👑',
    category: 'challenge',
    desc: '每波均有历史统帅 Boss 压境，斩将必爆金币喷泉！',
    bossEveryWave: true,
    goldMult: 1.5
  },
  // Expanded 6 balanced mutators (#120)
  {
    id: 'mut_iron_tide',
    name: '铁甲洪流',
    icon: '🛡️',
    category: 'challenge',
    desc: '敌军血量 +35%，全图刀币收益 +45%！',
    enemyHpMult: 1.35,
    goldMult: 1.45
  },
  {
    id: 'mut_swift_raiders',
    name: '轻骑奔袭',
    icon: '🐎',
    category: 'challenge',
    desc: '敌军行军移速 +22%，所有防御塔攻速 +35%！',
    enemySpeedMult: 1.22,
    towerRateMult: 1.35
  },
  {
    id: 'mut_war_economy',
    name: '商鞅急令',
    icon: '⚖️',
    category: 'buff',
    desc: '开局直赠 +100 刀币，全军快速筑城，敌军血量 +20%！',
    startGoldBonus: 100,
    enemyHpMult: 1.2
  },
  {
    id: 'mut_great_wall',
    name: '墨守金汤',
    icon: '🏯',
    category: 'buff',
    desc: '防御塔攻速 +40%，三十六计冷却缩减 25%！',
    towerRateMult: 1.4,
    stratagemCdBonus: 0.25
  },
  {
    id: 'mut_blood_frenzy',
    name: '血战沙场',
    icon: '⚔️',
    category: 'challenge',
    desc: '主公伤害 +55%，敌军血量 +30% 且行军移速 +12%！',
    heroAtkMult: 1.55,
    enemyHpMult: 1.3,
    enemySpeedMult: 1.12
  },
  {
    id: 'mut_scholar_council',
    name: '百家争鸣',
    icon: '🪶',
    category: 'challenge',
    desc: '开局赠 2 项典故、计策冷却 -30%，敌军血量 +18%！',
    freeAllusions: 2,
    stratagemCdBonus: 0.3,
    enemyHpMult: 1.18
  }
];

export interface DailyChallengeConfig {
  dateStr: string;
  stageId: number;
  title: string;
  mutators: [DailyMutator, DailyMutator];
  rewardJade: number;
  rewardTickets: number;
}

export function getDailyChallenge(dateStr: string, maxUnlockedStage?: number): DailyChallengeConfig {
  let hash = 2166136261;
  for (let i = 0; i < dateStr.length; i++) {
    hash ^= dateStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  hash = hash >>> 0;
  // Cover full 50-stage catalog by default, or clamp to player's unlocked range when provided (#120)
  const stagePoolMax =
    typeof maxUnlockedStage === 'number' && Number.isFinite(maxUnlockedStage)
      ? Math.max(10, Math.min(50, Math.floor(maxUnlockedStage)))
      : 50;
  const stageId = (hash % stagePoolMax) + 1;

  // Pair 1 buff + 1 challenge mutator for balanced daily variety
  const buffs = DAILY_MUTATORS.filter(m => m.category === 'buff');
  const challenges = DAILY_MUTATORS.filter(m => m.category === 'challenge');
  const m1 = buffs[(hash >>> 4) % buffs.length];
  let m2 = challenges[(hash >>> 9) % challenges.length];
  if (m2.id === m1.id) {
    m2 = DAILY_MUTATORS[(DAILY_MUTATORS.indexOf(m1) + 1) % DAILY_MUTATORS.length];
  }

  return {
    dateStr,
    stageId,
    title: `今日奇局 · ${m1.name} × ${m2.name}`,
    mutators: [m1, m2],
    rewardJade: 260,
    rewardTickets: 2
  };
}

// ==================== DAILY QUESTS (7 QUESTS + 100-ACTIVITY CHEST) ====================
export type DailyQuestCounter =
  | 'clears'
  | 'traps'
  | 'synergies'
  | 'kills'
  | 'stratagems'
  | 'ultimates'
  | 'battles';

export interface DailyQuestDef {
  id: string;
  title: string;
  icon: string;
  target: number;
  rewardJade: number;
  rewardTickets: number;
  activity: number;
  getCurrent: (meta: MetaProgress) => number;
}

function quest(
  counter: DailyQuestCounter,
  title: string,
  icon: string,
  target: number,
  rewardJade: number,
  activity = 20
): DailyQuestDef {
  return {
    id: `dq_military_${counter}`,
    title,
    icon,
    target,
    rewardJade,
    rewardTickets: 1,
    activity,
    getCurrent: meta => meta.dailyProgress[counter]
  };
}

export const DAILY_QUEST_MAX_ACTIVITY = 100;

export const DAILY_QUESTS: readonly DailyQuestDef[] = [
  quest('clears', '赢得 1 场胜利（战役/奇局/周赛）', '🏆', 1, 80, 25),
  quest('kills', '累计斩杀敌军 80 名', '⚔️', 80, 70, 25),
  quest('battles', '参与 2 场任意模式战斗', '🚩', 2, 60, 20),
  quest('stratagems', '累计施展 3 次《三十六计》', '📜', 3, 65, 20),
  quest('ultimates', '施放 2 次主公无双大招', '⚡', 2, 65, 20),
  quest('traps', '触发战场机关 2 次', '🚧', 2, 60, 20),
  quest('synergies', '合成 1 次传奇羁绊', '✨', 1, 100, 25)
];

export function recordDailyQuestProgress(
  meta: MetaProgress,
  counter: DailyQuestCounter,
  amountOrNow: number | Date = 1,
  now = new Date()
): void {
  const effectiveNow = amountOrNow instanceof Date ? amountOrNow : now;
  const amount = typeof amountOrNow === 'number' && Number.isFinite(amountOrNow) ? Math.max(1, Math.round(amountOrNow)) : 1;
  ensureDailyReset(meta, effectiveNow);
  meta.dailyProgress[counter] += amount;
}

export function dailyQuestActivity(meta: MetaProgress): number {
  const raw = DAILY_QUESTS.reduce(
    (sum, entry) => sum + (meta.dailyProgress.claimedQuestIds.includes(entry.id) ? entry.activity : 0),
    0
  );
  return Math.min(DAILY_QUEST_MAX_ACTIVITY, raw);
}

export function claimDailyQuest(meta: MetaProgress, id: string, now = new Date()): DailyQuestDef | undefined {
  ensureDailyReset(meta, now);
  const entry = DAILY_QUESTS.find(q => q.id === id);
  if (!entry || entry.getCurrent(meta) < entry.target || meta.dailyProgress.claimedQuestIds.includes(id)) return;
  meta.dailyProgress.claimedQuestIds.push(id);
  meta.jade += entry.rewardJade;
  meta.tickets += entry.rewardTickets;
  saveMeta(meta);
  return entry;
}

export function claimDailyQuestChest(meta: MetaProgress, now = new Date()): boolean {
  ensureDailyReset(meta, now);
  if (meta.dailyProgress.claimedGrandChest || dailyQuestActivity(meta) < DAILY_QUEST_MAX_ACTIVITY) return false;
  meta.dailyProgress.claimedGrandChest = true;
  meta.jade += 200;
  meta.tickets += 3;
  saveMeta(meta);
  return true;
}

export function countDailyQuestRewards(meta: MetaProgress, now = new Date()): number {
  ensureDailyReset(meta, now);
  const quests = DAILY_QUESTS.filter(entry =>
    entry.getCurrent(meta) >= entry.target && !meta.dailyProgress.claimedQuestIds.includes(entry.id)
  ).length;
  return quests + Number(dailyQuestActivity(meta) >= DAILY_QUEST_MAX_ACTIVITY && !meta.dailyProgress.claimedGrandChest);
}

export function countMilitaryRewards(
  meta: MetaProgress,
  now = new Date(),
  options: { includeCheckIn?: boolean } = {}
): number {
  const { includeCheckIn = true } = options;
  return countDailyQuestRewards(meta, now) + (includeCheckIn ? Number(canClaimDaily(meta, now)) : 0);
}

export interface IdleGranaryReward {
  minutes: number;
  jade: number;
  tickets: number;
  nextTicketInMin: number;
  isCapped: boolean;
  ratePerMin: number;
  remainderTicketMin: number;
}

export function computeIdleGranaryReward(meta: MetaProgress, nowMs = Date.now()): IdleGranaryReward {
  const last = Math.min(meta.lastIdleClaimMs || nowMs, nowMs);
  const elapsedMin = Math.max(0, Math.min(720, Math.floor((nowMs - last) / 60000)));
  // Diminishing curve prevents Stage 50 hyperinflation (#104)
  const lv = Math.max(1, meta.unlockedLevel || 1);
  const ratePerMin = 1.4 + Math.min(10, lv) * 0.25 + Math.max(0, lv - 10) * 0.08;
  const jade = Math.floor(elapsedMin * ratePerMin);

  // Preserve ticket accumulation remainder minutes across claims (#102)
  const carryMin = Math.max(0, Math.floor(meta.idleTicketProgressMin || 0));
  const totalTicketMin = elapsedMin + carryMin;
  const tickets = Math.min(4, Math.floor(totalTicketMin / 180));
  const remainderTicketMin = tickets >= 4 ? 0 : totalTicketMin % 180;
  const nextTicketInMin = tickets >= 4 ? 0 : 180 - remainderTicketMin;
  const isCapped = elapsedMin >= 720;

  return {
    minutes: elapsedMin,
    jade,
    tickets,
    nextTicketInMin,
    isCapped,
    ratePerMin,
    remainderTicketMin
  };
}

export function claimIdleGranary(
  meta: MetaProgress,
  nowMs = Date.now()
): IdleGranaryReward & { claimed: boolean } {
  const reward = computeIdleGranaryReward(meta, nowMs);
  if (reward.jade <= 0 && reward.tickets <= 0) {
    return { ...reward, claimed: false };
  }
  meta.jade += reward.jade;
  meta.tickets += reward.tickets;
  meta.idleTicketProgressMin = reward.remainderTicketMin;
  meta.lastIdleClaimMs = nowMs;
  saveMeta(meta);
  return { ...reward, claimed: true };
}
