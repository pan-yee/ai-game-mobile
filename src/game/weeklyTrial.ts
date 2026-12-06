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

export type WeeklyMutatorId =
  | 'gale_assault'
  | 'iron_legion'
  | 'golden_age'
  | 'siege_storm'
  | 'boss_gauntlet'
  | 'arcane_volley'
  | 'titan_bastion'
  | 'musou_trial';

export interface WeeklyMutatorDef {
  id: WeeklyMutatorId;
  name: string;
  icon: string;
  desc: string;
  startingGoldBonus: number;
  enemyHpMult: number;
  enemySpeedMult: number;
  rewardJade: number;
  goldMult?: number;
  towerRateMult?: number;
  heroAtkMult?: number;
  stratagemCdBonus?: number;
  freeAllusions?: number;
  bossEveryWave?: boolean;
}

export interface WeeklyEngineMutator {
  readonly id: string;
  readonly name: string;
  readonly icon: string;
  readonly desc: string;
  readonly startGoldBonus?: number;
  readonly enemyHpMult?: number;
  readonly enemySpeedMult?: number;
  readonly goldMult?: number;
  readonly towerRateMult?: number;
  readonly heroAtkMult?: number;
  readonly stratagemCdBonus?: number;
  readonly freeAllusions?: number;
  readonly bossEveryWave?: boolean;
}

export const WEEKLY_MUTATORS: readonly WeeklyMutatorDef[] = [
  // Original 4 mutators (IDs preserved)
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
  },
  // Expanded 4 rule-changing weekly mutators (#120)
  {
    id: 'boss_gauntlet',
    name: '名将车轮战',
    icon: '👑',
    desc: '每波均有统帅 Boss 压境，开局+50🪙与1项典故，斩将爆金',
    startingGoldBonus: 50,
    enemyHpMult: 1.15,
    enemySpeedMult: 1.05,
    goldMult: 1.35,
    freeAllusions: 1,
    bossEveryWave: true,
    rewardJade: 340
  },
  {
    id: 'arcane_volley',
    name: '奇谋连天',
    icon: '📜',
    desc: '三十六计冷却-35%，敌军血量+30%、行军+10%，谋定后动',
    startingGoldBonus: 40,
    enemyHpMult: 1.30,
    enemySpeedMult: 1.10,
    stratagemCdBonus: 0.35,
    rewardJade: 300
  },
  {
    id: 'titan_bastion',
    name: '墨家铁壁',
    icon: '🏯',
    desc: '高台塔攻速+30%，敌军铁甲血量+36%，考验塔阵构筑',
    startingGoldBonus: 45,
    enemyHpMult: 1.36,
    enemySpeedMult: 1.0,
    towerRateMult: 1.30,
    rewardJade: 310
  },
  {
    id: 'musou_trial',
    name: '武安无双试炼',
    icon: '⚔️',
    desc: '主公伤害+40%，敌军血量+28%且疾行+16%，孤胆破阵',
    startingGoldBonus: 35,
    enemyHpMult: 1.28,
    enemySpeedMult: 1.16,
    heroAtkMult: 1.40,
    rewardJade: 330
  }
];

/** Convert a WeeklyMutatorDef into an engine-compatible mutator object (#118) */
export function weeklyMutatorToEngineMutator(mutator: WeeklyMutatorDef): WeeklyEngineMutator {
  return {
    id: mutator.id,
    name: mutator.name,
    icon: mutator.icon,
    desc: mutator.desc,
    startGoldBonus: mutator.startingGoldBonus,
    enemyHpMult: mutator.enemyHpMult,
    enemySpeedMult: mutator.enemySpeedMult,
    ...(mutator.goldMult !== undefined ? { goldMult: mutator.goldMult } : {}),
    ...(mutator.towerRateMult !== undefined ? { towerRateMult: mutator.towerRateMult } : {}),
    ...(mutator.heroAtkMult !== undefined ? { heroAtkMult: mutator.heroAtkMult } : {}),
    ...(mutator.stratagemCdBonus !== undefined ? { stratagemCdBonus: mutator.stratagemCdBonus } : {}),
    ...(mutator.freeAllusions !== undefined ? { freeAllusions: mutator.freeAllusions } : {}),
    ...(mutator.bossEveryWave !== undefined ? { bossEveryWave: mutator.bossEveryWave } : {})
  };
}

export interface WeeklyTrialSpec {
  weekKey: string;
  seed: number;
  levelId: number;
  title: string;
  mutator: WeeklyMutatorDef;
}

const WEEKLY_STAGES = [3, 6, 10, 14, 18, 22, 26, 30, 35, 40, 45, 50];

/** Local-timezone ISO week key matching getTodayStr() midnight boundary (#121) */
export function getIsoWeekKey(date = new Date()): string {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const dayNum = d.getDay() || 7; // Mon=1..Sun=7
  d.setDate(d.getDate() + 4 - dayNum);
  const yearStart = new Date(d.getFullYear(), 0, 1);
  const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${d.getFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export interface WeeklyResetCountdown {
  days: number;
  hours: number;
  minutes: number;
  totalMs: number;
  label: string;
}

/** Countdown until next local Monday 00:00 weekly trial reset (#121) */
export function getWeeklyResetCountdown(now = new Date()): WeeklyResetCountdown {
  const dayNum = now.getDay() || 7; // Mon=1..Sun=7
  const daysUntilNextMonday = 8 - dayNum;
  const nextReset = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysUntilNextMonday, 0, 0, 0, 0);
  const totalMs = Math.max(0, nextReset.getTime() - now.getTime());
  const totalMin = Math.floor(totalMs / 60000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const minutes = totalMin % 60;
  const label = days > 0
    ? `距换榜 ${days}天 ${hours}小时`
    : hours > 0
      ? `距换榜 ${hours}小时 ${minutes}分`
      : `距换榜 ${Math.max(1, minutes)}分`;
  return { days, hours, minutes, totalMs, label };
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
  weekKey?: string;
}

export type ChallengeLinkInput = ChallengeLinkParams & {
  stageId?: number;
  challengerName?: string;
  isWeekly?: boolean;
};

export function buildChallengeUrl(originHref: string, params: ChallengeLinkInput): string {
  const url = new URL(originHref);
  url.search = '';
  url.hash = '';
  const levelId = Math.max(1, Math.min(50, Math.round(params.levelId ?? params.stageId ?? 1)));
  const seed = Math.max(1, Math.round(params.seed));
  const rawName = (params.challenger ?? params.challengerName ?? '').trim();
  const safeName = rawName.slice(0, 16) || '大秦名将';
  const isWeekly = Boolean(params.weekly ?? params.isWeekly);
  url.searchParams.set('challenge', `${levelId}-${seed}-${Math.max(0, Math.round(params.targetScore))}`);
  url.searchParams.set('by', safeName);
  if (isWeekly) url.searchParams.set('weekly', '1');
  if (params.weekKey && /^\d{4}-W\d{2}$/.test(params.weekKey)) {
    url.searchParams.set('wk', params.weekKey);
  }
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
  if (!Number.isFinite(levelId) || levelId < 1 || levelId > 50 || !Number.isFinite(seed) || seed <= 0) return null;
  const challenger = (sp.get('by') || '战友').trim().slice(0, 16) || '战友';
  const weekly = sp.get('weekly') === '1';
  const wk = sp.get('wk');
  return {
    levelId,
    seed,
    targetScore,
    challenger,
    weekly,
    ...(wk && /^\d{4}-W\d{2}$/.test(wk) ? { weekKey: wk } : {})
  };
}

export interface ChallengeEvaluation {
  won: boolean;
  tied: boolean;
  delta: number;
  myScore: number;
  targetScore: number;
  challenger: string;
  summary: string;
}

/** Evaluate a completed friend-challenge run against the target score (#122) */
export function evaluateChallengeResult(challenge: ChallengeLinkParams, score: number): ChallengeEvaluation {
  const myScore = Math.max(0, Math.round(Number.isFinite(score) ? score : 0));
  const targetScore = Math.max(0, Math.round(challenge.targetScore));
  const delta = myScore - targetScore;
  const won = delta > 0;
  const tied = delta === 0;
  const summary = won
    ? `击败 ${challenge.challenger}（领先 +${delta} 分）！`
    : tied
      ? `与 ${challenge.challenger} 战成平手（${myScore} 分）！`
      : `惜败于 ${challenge.challenger}（相差 ${Math.abs(delta)} 分），再战一局！`;
  return {
    won,
    tied,
    delta,
    myScore,
    targetScore,
    challenger: challenge.challenger,
    summary
  };
}
