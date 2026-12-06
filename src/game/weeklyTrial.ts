export type KeepSkinId = 'qin_imperial' | 'epang_gold' | 'greatwall_frost' | 'obsidian_citadel';

export interface KeepSkinDef {
  id: KeepSkinId;
  name: string;
  subtitle: string;
  unlockHint: string;
  /** Tint multiplier blended gently onto the Tripo Keep PBR material */
  tintHex: number;
  emissiveHex: number;
  emissiveIntensity: number;
  metalnessBoost: number;
  isUnlocked: (wins: number, totalStars: number, weeklyClears: number) => boolean;
}

export const KEEP_SKINS: readonly KeepSkinDef[] = [
  {
    id: 'qin_imperial',
    name: '咸阳王垒',
    subtitle: '大秦玄石朱瓦正统宫阙',
    unlockHint: '初始解锁',
    tintHex: 0xffffff,
    emissiveHex: 0x000000,
    emissiveIntensity: 0,
    metalnessBoost: 0,
    isUnlocked: () => true
  },
  {
    id: 'epang_gold',
    name: '阿房金殿',
    subtitle: '鎏金飞檐 · 天下朝宗',
    unlockHint: '累计获得 12 颗战役星解锁',
    tintHex: 0xffdf96,
    emissiveHex: 0x6b4208,
    emissiveIntensity: 0.24,
    metalnessBoost: 0.22,
    isUnlocked: (_wins, stars) => stars >= 12
  },
  {
    id: 'greatwall_frost',
    name: '雪域长城',
    subtitle: '北疆玄冰铁壁 · 雁门雄姿',
    unlockHint: '累计赢得 5 场战役解锁',
    tintHex: 0xcbe8ff,
    emissiveHex: 0x153a5e,
    emissiveIntensity: 0.22,
    metalnessBoost: 0.14,
    isUnlocked: (wins) => wins >= 5
  },
  {
    id: 'obsidian_citadel',
    name: '玄黑霸府',
    subtitle: '周赛封侯限定 · 暗金赤焰王城',
    unlockHint: '通关任意 1 次「周赛秘境」解锁',
    tintHex: 0xc8a4a0,
    emissiveHex: 0x5c1108,
    emissiveIntensity: 0.30,
    metalnessBoost: 0.26,
    isUnlocked: (_wins, _stars, weeklyClears) => weeklyClears >= 1
  }
];

export function isKeepSkinId(value: unknown): value is KeepSkinId {
  return typeof value === 'string' && KEEP_SKINS.some(s => s.id === value);
}

export function getKeepSkin(id: KeepSkinId): KeepSkinDef {
  return KEEP_SKINS.find(s => s.id === id) ?? KEEP_SKINS[0];
}

export interface WeeklyMutatorDef {
  id: 'gale_assault' | 'iron_legion' | 'golden_age' | 'siege_storm';
  name: string;
  icon: string;
  desc: string;
  startingGoldBonus: number;
  enemyHpMult: number;
  enemySpeedMult: number;
  rewardJade: number;
}

export const WEEKLY_MUTATORS: readonly WeeklyMutatorDef[] = [
  {
    id: 'gale_assault',
    name: '疾风骤雨',
    icon: '🌪️',
    desc: '敌军行军+20%，初始军饷+30🪙，速战考验布局',
    startingGoldBonus: 30,
    enemyHpMult: 1.08,
    enemySpeedMult: 1.20,
    rewardJade: 260
  },
  {
    id: 'iron_legion',
    name: '铁甲合围',
    icon: '🛡️',
    desc: '敌军血量+22%，初始军饷+45🪙，考验破甲羁绊',
    startingGoldBonus: 45,
    enemyHpMult: 1.22,
    enemySpeedMult: 1.0,
    rewardJade: 280
  },
  {
    id: 'golden_age',
    name: '商鞅富国',
    icon: '🪙',
    desc: '初始军饷+60🪙，敌军全员精锐强化，爽快筑城拼高分',
    startingGoldBonus: 60,
    enemyHpMult: 1.18,
    enemySpeedMult: 1.10,
    rewardJade: 260
  },
  {
    id: 'siege_storm',
    name: '六国伐秦',
    icon: '🔥',
    desc: '高压双线攻城战，通关立领周赛封侯和氏璧大奖',
    startingGoldBonus: 40,
    enemyHpMult: 1.26,
    enemySpeedMult: 1.12,
    rewardJade: 320
  }
];

export interface WeeklyTrialSpec {
  weekKey: string;
  seed: number;
  levelId: number;
  title: string;
  mutator: WeeklyMutatorDef;
}

const WEEKLY_STAGES = [3, 6, 8, 10, 14, 18, 22, 26];

export function getIsoWeekKey(date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getWeeklyTrial(date = new Date()): WeeklyTrialSpec {
  const weekKey = getIsoWeekKey(date);
  const hash = hashString(`zhanguo-weekly-${weekKey}`);
  const levelId = WEEKLY_STAGES[hash % WEEKLY_STAGES.length];
  const mutator = WEEKLY_MUTATORS[(hash >>> 4) % WEEKLY_MUTATORS.length];
  const seed = 1000 + (hash % 8999);
  return {
    weekKey,
    seed,
    levelId,
    title: `周赛秘境 · ${weekKey} · ${mutator.name}`,
    mutator
  };
}

export interface ChallengeLinkParams {
  levelId: number;
  seed: number;
  targetScore: number;
  challenger: string;
  weekly?: boolean;
}

export function buildChallengeUrl(originHref: string, params: ChallengeLinkParams): string {
  const url = new URL(originHref);
  url.search = '';
  url.hash = '';
  const safeName = params.challenger.trim().slice(0, 16) || '大秦名将';
  url.searchParams.set('challenge', `${params.levelId}-${params.seed}-${Math.max(0, Math.round(params.targetScore))}`);
  url.searchParams.set('by', safeName);
  if (params.weekly) url.searchParams.set('weekly', '1');
  return url.toString();
}

export function parseChallengeUrl(search: string): ChallengeLinkParams | null {
  const sp = new URLSearchParams(search);
  const raw = sp.get('challenge');
  if (!raw) return null;
  const match = raw.match(/^(\d{1,2})-(\d{1,6})-(\d{1,8})$/);
  if (!match) return null;
  const levelId = Number(match[1]);
  const seed = Number(match[2]);
  const targetScore = Number(match[3]);
  if (!Number.isFinite(levelId) || levelId < 1 || levelId > 50) return null;
  const challenger = (sp.get('by') || '战友').slice(0, 16);
  return { levelId, seed, targetScore, challenger, weekly: sp.get('weekly') === '1' };
}
