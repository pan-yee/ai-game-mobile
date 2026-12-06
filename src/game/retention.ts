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

export const WARRING_RELICS: readonly WarringRelic[] = [
  // 传国 (Red - 5%)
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
  // 绝世 (Orange - 15%)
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
  // 珍宝 (Purple - 30%)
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
  // 良器 (Blue - 50%)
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

export function computeRelicTotals(relicLevels: Record<string, number>) {
  let heroAtk = 0;
  let towerDmg = 0;
  let towerRate = 0;
  let goldGain = 0;
  let keepHp = 0;
  let stratagemCd = 0;
  let critChance = 0;

  for (const [id, lv] of Object.entries(relicLevels || {})) {
    if (!lv || lv <= 0) continue;
    const r = RELIC_MAP[id];
    if (!r) continue;
    if (r.perStar.heroAtk) heroAtk += r.perStar.heroAtk * lv;
    if (r.perStar.towerDmg) towerDmg += r.perStar.towerDmg * lv;
    if (r.perStar.towerRate) towerRate += r.perStar.towerRate * lv;
    if (r.perStar.goldGain) goldGain += r.perStar.goldGain * lv;
    if (r.perStar.keepHp) keepHp += r.perStar.keepHp * lv;
    if (r.perStar.stratagemCd) stratagemCd += r.perStar.stratagemCd * lv;
    if (r.perStar.critChance) critChance += r.perStar.critChance * lv;
  }

  return {
    heroAtk,
    towerDmg,
    towerRate,
    goldGain,
    keepHp,
    stratagemCd: Math.min(0.35, stratagemCd),
    critChance: Math.min(0.35, critChance)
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
  return 1000 + techSum * 140 + relicStars * 185 + stageStars * 45 + meta.discoveredAllusions.length * 20
    + getPlayerRank(meta).current.powerBonus;
}

export interface PullResult {
  relic: WarringRelic;
  newLevel: number;
  isNew: boolean;
  refundJade: number;
}

export function pullRelics(meta: MetaProgress, count: 1 | 5): PullResult[] {
  const byRarity: Record<RelicRarity, WarringRelic[]> = {
    传国: WARRING_RELICS.filter((r) => r.rarity === '传国'),
    绝世: WARRING_RELICS.filter((r) => r.rarity === '绝世'),
    珍宝: WARRING_RELICS.filter((r) => r.rarity === '珍宝'),
    良器: WARRING_RELICS.filter((r) => r.rarity === '良器')
  };

  const results: PullResult[] = [];
  for (let i = 0; i < count; i++) {
    const roll = Math.random();
    // 5-pull guarantees at least Purple (珍宝) or higher on the 5th slot!
    const guaranteedHigh = count === 5 && i === 4;
    let rarity: RelicRarity = '良器';
    if (roll < 0.06) rarity = '传国';
    else if (roll < (guaranteedHigh ? 0.45 : 0.22)) rarity = '绝世';
    else if (roll < (guaranteedHigh ? 1.0 : 0.54)) rarity = '珍宝';

    const pool = byRarity[rarity];
    const relic = pool[Math.floor(Math.random() * pool.length)];
    const prev = meta.relicLevels[relic.id] || 0;
    const isNew = prev === 0;
    let newLevel = prev;
    let refundJade = 0;
    if (prev < 5) {
      newLevel = prev + 1;
      meta.relicLevels[relic.id] = newLevel;
    } else {
      refundJade = rarity === '传国' ? 180 : rarity === '绝世' ? 100 : 50;
      meta.jade += refundJade;
    }
    results.push({ relic, newLevel, isNew, refundJade });
  }
  return results;
}

// ==================== DAILY CHALLENGE WITH WILD MUTATORS ====================
export interface DailyMutator {
  readonly id: string;
  readonly name: string;
  readonly icon: string;
  readonly desc: string;
  readonly startGoldBonus?: number;
  readonly goldMult?: number;
  readonly towerRateMult?: number;
  readonly heroAtkMult?: number;
  readonly stratagemCdBonus?: number;
  readonly enemyHpMult?: number;
  readonly freeAllusions?: number;
  readonly bossEveryWave?: boolean;
}

export const DAILY_MUTATORS: readonly DailyMutator[] = [
  {
    id: 'mut_gold_rush',
    name: '黄金满地',
    icon: '🪙',
    desc: '开局直赠 +80 刀币，全图拾币收益翻倍！',
    startGoldBonus: 80,
    goldMult: 2.0
  },
  {
    id: 'mut_fire_frenzy',
    name: '奇谋狂潮',
    icon: '📜',
    desc: '三十六计冷却缩减 45%，计策连发爽翻天！',
    stratagemCdBonus: 0.45
  },
  {
    id: 'mut_rapid_fire',
    name: '万弩齐发',
    icon: '🏹',
    desc: '所有高台塔攻速 +55%，敌军血量 +25%！',
    towerRateMult: 1.55,
    enemyHpMult: 1.25
  },
  {
    id: 'mut_allusion_feast',
    name: '典故盛宴',
    icon: '📚',
    desc: '开局直接习得 3 项战国典故，瞬间激活羁绊！',
    freeAllusions: 3
  },
  {
    id: 'mut_musou_god',
    name: '武安降世',
    icon: '🩸',
    desc: '主公伤害 +70%，每一击都如割草般畅快！',
    heroAtkMult: 1.7
  },
  {
    id: 'mut_boss_parade',
    name: '名将云集',
    icon: '👑',
    desc: '每波均有历史统帅 Boss 压境，斩将必爆金币喷泉！',
    bossEveryWave: true,
    goldMult: 1.5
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

export function getDailyChallenge(dateStr: string): DailyChallengeConfig {
  let hash = 2166136261;
  for (let i = 0; i < dateStr.length; i++) {
    hash ^= dateStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  hash = hash >>> 0;
  const stageId = (hash % 10) + 1;
  const m1Idx = (hash >>> 4) % DAILY_MUTATORS.length;
  let m2Idx = (hash >>> 9) % DAILY_MUTATORS.length;
  if (m2Idx === m1Idx) m2Idx = (m1Idx + 1) % DAILY_MUTATORS.length;

  const m1 = DAILY_MUTATORS[m1Idx];
  const m2 = DAILY_MUTATORS[m2Idx];
  return {
    dateStr,
    stageId,
    title: `今日奇局 · ${m1.name} × ${m2.name}`,
    mutators: [m1, m2],
    rewardJade: 260,
    rewardTickets: 2
  };
}

// ==================== DAILY QUESTS (4 QUESTS + 100-ACTIVITY CHEST) ====================
type DailyQuestCounter = 'clears' | 'traps' | 'synergies' | 'kills';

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

function quest(counter: DailyQuestCounter, title: string, icon: string, target: number, rewardJade: number): DailyQuestDef {
  return { id: `dq_military_${counter}`, title, icon, target, rewardJade, rewardTickets: 1, activity: 25,
    getCurrent: meta => meta.dailyProgress[counter] };
}

export const DAILY_QUESTS: readonly DailyQuestDef[] = [
  quest('clears', '通关 1 场战役', '🏆', 1, 80),
  quest('traps', '触发战场机关 2 次', '🚧', 2, 60),
  quest('synergies', '合成 1 次传奇羁绊', '✨', 1, 100),
  quest('kills', '斩杀敌军 80 名', '⚔️', 80, 70)
];

export function recordDailyQuestProgress(meta: MetaProgress, counter: DailyQuestCounter, now = new Date()): void {
  ensureDailyReset(meta, now);
  meta.dailyProgress[counter] += 1;
}

export function dailyQuestActivity(meta: MetaProgress): number {
  return DAILY_QUESTS.reduce((sum, entry) => sum + (meta.dailyProgress.claimedQuestIds.includes(entry.id) ? entry.activity : 0), 0);
}

export function claimDailyQuest(meta: MetaProgress, id: string, now = new Date()): DailyQuestDef | undefined {
  ensureDailyReset(meta, now);
  const entry = DAILY_QUESTS.find(quest => quest.id === id);
  if (!entry || entry.getCurrent(meta) < entry.target || meta.dailyProgress.claimedQuestIds.includes(id)) return;
  meta.dailyProgress.claimedQuestIds.push(id);
  meta.jade += entry.rewardJade;
  meta.tickets += entry.rewardTickets;
  saveMeta(meta);
  return entry;
}

export function claimDailyQuestChest(meta: MetaProgress, now = new Date()): boolean {
  ensureDailyReset(meta, now);
  if (meta.dailyProgress.claimedGrandChest || dailyQuestActivity(meta) < 100) return false;
  meta.dailyProgress.claimedGrandChest = true;
  meta.jade += 200;
  meta.tickets += 3;
  saveMeta(meta);
  return true;
}

export function countMilitaryRewards(meta: MetaProgress, now = new Date()): number {
  ensureDailyReset(meta, now);
  const quests = DAILY_QUESTS.filter(entry =>
    entry.getCurrent(meta) >= entry.target && !meta.dailyProgress.claimedQuestIds.includes(entry.id)).length;
  return quests + Number(canClaimDaily(meta, now)) +
    Number(dailyQuestActivity(meta) >= 100 && !meta.dailyProgress.claimedGrandChest);
}

export function computeIdleGranaryReward(meta: MetaProgress, nowMs = Date.now()): {
  minutes: number;
  jade: number;
  tickets: number;
} {
  const last = meta.lastIdleClaimMs || nowMs;
  const elapsedMin = Math.max(0, Math.min(720, Math.floor((nowMs - last) / 60000)));
  // Scales gently with unlocked campaign stages so progression directly boosts passive income!
  const ratePerMin = 1.4 + meta.unlockedLevel * 0.35;
  const jade = Math.floor(elapsedMin * ratePerMin);
  const tickets = elapsedMin >= 180 ? 1 : 0;
  return { minutes: elapsedMin, jade, tickets };
}
