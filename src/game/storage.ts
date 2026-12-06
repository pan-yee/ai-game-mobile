import rankData from '../../data/warring-ranks-20.json';
import { TOTAL_CAMPAIGN_STAGES } from './campaigns50.ts';
import { DEFAULT_LOADOUT_IDS } from './stratagems36.ts';
import { isHeroWeaponId, type HeroWeaponId } from './weapons';
import { isKeepSkinId, type KeepSkinId } from './weeklyTrial';

export type GraphicsQuality = 'high' | 'eco';

export const TECH_MAX_LEVEL = 12;

export const VALID_RELIC_IDS: ReadonlySet<string> = new Set([
  'relic_heshibi',
  'relic_jiuding',
  'relic_goujian',
  'relic_sunzi',
  'relic_mozi_bow',
  'relic_shangyang_measure',
  'relic_ganjiang',
  'relic_hufu',
  'relic_bianzhong',
  'relic_guigu',
  'relic_luban',
  'relic_taie',
  'relic_qinnu',
  'relic_daobi',
  'relic_zhangu',
  'relic_dun'
]);

const ORANGE_RELIC_IDS: readonly string[] = [
  'relic_goujian',
  'relic_sunzi',
  'relic_mozi_bow',
  'relic_shangyang_measure'
];

export function isValidRelicId(id: unknown): id is string {
  return typeof id === 'string' && VALID_RELIC_IDS.has(id);
}

export function isValidDateStr(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const month = Number(match[2]);
  const day = Number(match[3]);
  return month >= 1 && month <= 12 && day >= 1 && day <= 31;
}

export function isValidWeekKey(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = value.match(/^(\d{4})-W(\d{2})$/);
  if (!match) return false;
  const week = Number(match[2]);
  return week >= 1 && week <= 53;
}

export const DEFAULT_SETTINGS = {
  masterVolume: 0.85,
  bgmVolume: 0.65,
  sfxVolume: 0.90,
  screenShake: true,
  showDamageNumbers: true,
  rememberBattleMode: false,
  preferredAutoBattle: true
};
export type GameSettings = typeof DEFAULT_SETTINGS;

export function normalizeSettings(value: unknown): GameSettings {
  const input = value && typeof value === 'object' ? value as Partial<GameSettings> : {};
  const volume = (key: 'masterVolume' | 'bgmVolume' | 'sfxVolume') => {
    const level = input[key];
    return typeof level === 'number' && Number.isFinite(level)
      ? Math.max(0, Math.min(1, level)) : DEFAULT_SETTINGS[key];
  };
  const flag = (key: 'screenShake' | 'showDamageNumbers' | 'rememberBattleMode' | 'preferredAutoBattle') =>
    typeof input[key] === 'boolean' ? input[key] : DEFAULT_SETTINGS[key];
  return {
    masterVolume: volume('masterVolume'),
    bgmVolume: volume('bgmVolume'),
    sfxVolume: volume('sfxVolume'),
    screenShake: flag('screenShake'),
    showDamageNumbers: flag('showDamageNumbers'),
    rememberBattleMode: flag('rememberBattleMode'),
    preferredAutoBattle: flag('preferredAutoBattle')
  };
}

export interface MetaProgress {
  playerId: string;
  nickname: string;
  stageOneSpotlightSkipped: boolean;
  settings: GameSettings;
  equippedWeapon: HeroWeaponId;
  weaponCustomized?: boolean;
  keepSkin?: KeepSkinId;
  weeklyClears?: number;
  weeklyClearedWeek?: string;
  weeklyBestScore?: number;
  dailyChallengeClears?: number;
  jade: number;
  wins: number;
  bestWave: number;
  unlockedLevel: number;
  levelStars: Record<number, number>; // levelId -> 1..3 stars
  stageBestScores?: Record<number, number>; // levelId -> best clear score (for stages1to3 anti-farm)
  discoveredAllusions: number[]; // IDs 1..100 permanently unlocked in Codex
  claimedAllusionMilestones?: number[]; // e.g. [10, 25, 50, 75, 100]
  claimedRankRewards?: number[]; // e.g. [5, 9, 13, 17, 20]
  equippedStratagems: [string, string, string]; // 3 IDs from STRATAGEMS_36
  techLevels: {
    crossbowMastery: number;
    heroMight: number;
    shangYangTax: number;
    moziFortify: number;
  };
  // Commercial retention & lifetime stats
  totalCampsDestroyed?: number;
  totalKills: number;
  totalStratagems: number;
  totalCoins: number;
  totalUltimates: number;
  claimedAchievements: string[];
  lastDailyDate: string; // YYYY-MM-DD
  dailyStreak: number;
  noviceCheckInDays?: number; // 0..7 cumulative novice 7-day gift (never resets on missed days)
  graphicsQuality: GraphicsQuality;
  // Daily Retention, Gacha Relics, Endless & Offline Granary
  tickets: number; // 虎符抽奖券
  relicLevels: Record<string, number>; // relicId -> 1..5 stars
  relicPityEpic: number; // 5-pull small pity shared across 1-pull & 5-pull
  relicPityOrange: number; // 15-pull guaranteed 绝世+
  relicPityRed: number; // 40-pull guaranteed 传国
  relicEssence: number; // 名宝精粹 for targeted relic exchange
  bestEndlessWave: number;
  dailyChallengeClearedDate: string;
  lastIdleClaimMs: number;
  idleTicketProgressMin: number; // Remainder minutes carried over toward next 180-min ticket
  lastCloudSyncAt?: number;
  dailyProgressDate: string;
  onboardingDone: boolean;
  dailyProgress: {
    kills: number;
    stratagems: number;
    ultimates: number;
    battles: number;
    clears: number;
    traps: number;
    synergies: number;
    claimedQuestIds: string[];
    claimedGrandChest: boolean;
  };
}

export function computeMeritScoreFromMeta(meta: MetaProgress): number {
  const totalStars = Object.values(meta.levelStars || {}).reduce((total, stars) => total + stars, 0);
  const cappedWins = Math.min(Math.max(0, meta.wins || 0), 60);
  const weeklyClears = Math.max(0, meta.weeklyClears ?? 0);
  const dailyClears = Math.max(0, meta.dailyChallengeClears ?? (meta.dailyChallengeClearedDate ? 1 : 0));
  return totalStars * 15
    + (meta.totalCampsDestroyed ?? 0) * 6
    + (meta.bestEndlessWave || 0) * 8
    + (meta.discoveredAllusions?.length || 0) * 2
    + cappedWins * 8
    + weeklyClears * 25
    + dailyClears * 15;
}

function getRankTierFromMeta(meta: MetaProgress): number {
  const merit = computeMeritScoreFromMeta(meta);
  const nextIndex = rankData.findIndex(rank => rank.meritRequired > merit);
  const current = rankData[nextIndex < 0 ? rankData.length - 1 : Math.max(0, nextIndex - 1)];
  return current.tier;
}

export interface AchievementDef {
  id: string;
  title: string;
  icon: string;
  desc: string;
  rewardJade: number;
  rewardTickets?: number;
  check: (m: MetaProgress) => { current: number; target: number };
}

const totalStarsOf = (m: MetaProgress) => Object.values(m.levelStars || {}).reduce((a, b) => a + b, 0);
const totalRelicStarsOf = (m: MetaProgress) => Object.values(m.relicLevels || {}).reduce((a, b) => a + b, 0);
const totalTechLevelsOf = (m: MetaProgress) =>
  (m.techLevels?.crossbowMastery ?? 0) +
  (m.techLevels?.heroMight ?? 0) +
  (m.techLevels?.shangYangTax ?? 0) +
  (m.techLevels?.moziFortify ?? 0);

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  // Original 12 milestones (IDs preserved for full save & test backwards compatibility)
  {
    id: 'ach_first_win',
    title: '初露锋芒',
    icon: '🏆',
    desc: '累计赢得 1 场战役胜利',
    rewardJade: 80,
    check: (m) => ({ current: m.wins, target: 1 })
  },
  {
    id: 'ach_five_wins',
    title: '百战名将',
    icon: '🎖️',
    desc: '累计赢得 5 场战役胜利',
    rewardJade: 160,
    check: (m) => ({ current: m.wins, target: 5 })
  },
  {
    id: 'ach_clear_stage5',
    title: '纵横五国',
    icon: '🗺️',
    desc: '解锁至第 5 关《五国伐齐》',
    rewardJade: 140,
    check: (m) => ({ current: m.unlockedLevel, target: 5 })
  },
  {
    id: 'ach_clear_stage10',
    title: '扫平六合',
    icon: '👑',
    desc: '通关第 10 关《合纵终战·一统天下》',
    rewardJade: 350,
    check: (m) => ({ current: m.levelStars[10] ? 1 : 0, target: 1 })
  },
  {
    id: 'ach_stars_15',
    title: '星罗棋布',
    icon: '⭐',
    desc: '战役累计获得 15 颗星',
    rewardJade: 200,
    check: (m) => ({ current: totalStarsOf(m), target: 15 })
  },
  {
    id: 'ach_kills_100',
    title: '百人斩首',
    icon: '⚔️',
    desc: '累计斩杀 100 名敌军',
    rewardJade: 100,
    check: (m) => ({ current: m.totalKills, target: 100 })
  },
  {
    id: 'ach_kills_500',
    title: '武安神威',
    icon: '🔥',
    desc: '累计斩杀 500 名敌军',
    rewardJade: 240,
    check: (m) => ({ current: m.totalKills, target: 500 })
  },
  {
    id: 'ach_strat_10',
    title: '神机妙算',
    icon: '📜',
    desc: '累计施展 10 次《三十六计》',
    rewardJade: 110,
    check: (m) => ({ current: m.totalStratagems, target: 10 })
  },
  {
    id: 'ach_ult_5',
    title: '无双觉醒',
    icon: '⚡',
    desc: '累计施放 5 次主公无双大招',
    rewardJade: 120,
    check: (m) => ({ current: m.totalUltimates, target: 5 })
  },
  {
    id: 'ach_coins_200',
    title: '富国强兵',
    icon: '🪙',
    desc: '累计拾取 200 枚黄金刀币',
    rewardJade: 120,
    check: (m) => ({ current: m.totalCoins, target: 200 })
  },
  {
    id: 'ach_codex_12',
    title: '博古通今',
    icon: '📚',
    desc: '永久点亮 12 项春秋战国典故',
    rewardJade: 160,
    check: (m) => ({ current: m.discoveredAllusions.length, target: 12 })
  },
  {
    id: 'ach_tech_5',
    title: '变法大成',
    icon: '⚖️',
    desc: '商鞅变法科技累计升级 5 次',
    rewardJade: 150,
    check: (m) => ({ current: totalTechLevelsOf(m), target: 5 })
  },
  // Extended multi-tier D2–D30 milestones (#100)
  {
    id: 'ach_clear_stage20',
    title: '商鞅立威',
    icon: '🏯',
    desc: '通关第 20 关战役',
    rewardJade: 380,
    rewardTickets: 2,
    check: (m) => ({ current: m.levelStars[20] ? 1 : 0, target: 1 })
  },
  {
    id: 'ach_clear_stage30',
    title: '长平震世',
    icon: '⚔️',
    desc: '通关第 30 关战役',
    rewardJade: 500,
    rewardTickets: 3,
    check: (m) => ({ current: m.levelStars[30] ? 1 : 0, target: 1 })
  },
  {
    id: 'ach_clear_stage40',
    title: '铁血破盟',
    icon: '🔥',
    desc: '通关第 40 关战役',
    rewardJade: 650,
    rewardTickets: 4,
    check: (m) => ({ current: m.levelStars[40] ? 1 : 0, target: 1 })
  },
  {
    id: 'ach_clear_stage50',
    title: '六王毕四海一',
    icon: '👑',
    desc: '通关第 50 关终章战役，一统战国',
    rewardJade: 1000,
    rewardTickets: 6,
    check: (m) => ({ current: m.levelStars[50] ? 1 : 0, target: 1 })
  },
  {
    id: 'ach_stars_45',
    title: '星汉灿烂',
    icon: '⭐',
    desc: '战役累计获得 45 颗星',
    rewardJade: 320,
    rewardTickets: 2,
    check: (m) => ({ current: totalStarsOf(m), target: 45 })
  },
  {
    id: 'ach_stars_90',
    title: '九霄星辉',
    icon: '🌟',
    desc: '战役累计获得 90 颗星',
    rewardJade: 520,
    rewardTickets: 3,
    check: (m) => ({ current: totalStarsOf(m), target: 90 })
  },
  {
    id: 'ach_stars_150',
    title: '满星天命',
    icon: '✨',
    desc: '全 50 关满星通关（累计 150 颗星）',
    rewardJade: 1200,
    rewardTickets: 8,
    check: (m) => ({ current: totalStarsOf(m), target: 150 })
  },
  {
    id: 'ach_codex_30',
    title: '诸子百家',
    icon: '📚',
    desc: '永久点亮 30 项战国典故',
    rewardJade: 260,
    rewardTickets: 2,
    check: (m) => ({ current: m.discoveredAllusions.length, target: 30 })
  },
  {
    id: 'ach_codex_60',
    title: '青史留名',
    icon: '📜',
    desc: '永久点亮 60 项战国典故',
    rewardJade: 460,
    rewardTickets: 3,
    check: (m) => ({ current: m.discoveredAllusions.length, target: 60 })
  },
  {
    id: 'ach_codex_100',
    title: '百典大成',
    icon: '🏛️',
    desc: '集齐全部 100 项春秋战国典故',
    rewardJade: 900,
    rewardTickets: 6,
    check: (m) => ({ current: m.discoveredAllusions.length, target: 100 })
  },
  {
    id: 'ach_endless_10',
    title: '烽火连营',
    icon: '🔥',
    desc: '无尽烽火坚守至第 10 波',
    rewardJade: 220,
    rewardTickets: 1,
    check: (m) => ({ current: m.bestEndlessWave, target: 10 })
  },
  {
    id: 'ach_endless_25',
    title: '铁血长城',
    icon: '🛡️',
    desc: '无尽烽火坚守至第 25 波',
    rewardJade: 420,
    rewardTickets: 3,
    check: (m) => ({ current: m.bestEndlessWave, target: 25 })
  },
  {
    id: 'ach_endless_50',
    title: '百战不殆',
    icon: '🐉',
    desc: '无尽烽火坚守至第 50 波',
    rewardJade: 800,
    rewardTickets: 5,
    check: (m) => ({ current: m.bestEndlessWave, target: 50 })
  },
  {
    id: 'ach_weekly_1',
    title: '秘境初试',
    icon: '🗓️',
    desc: '首次通关「周赛秘境」',
    rewardJade: 260,
    rewardTickets: 2,
    check: (m) => ({ current: m.weeklyClears ?? 0, target: 1 })
  },
  {
    id: 'ach_weekly_4',
    title: '周赛常胜',
    icon: '🏆',
    desc: '累计通关 4 次「周赛秘境」',
    rewardJade: 550,
    rewardTickets: 4,
    check: (m) => ({ current: m.weeklyClears ?? 0, target: 4 })
  },
  {
    id: 'ach_relics_20',
    title: '宝匣初成',
    icon: '🏺',
    desc: '名宝总星级累计达到 20 星',
    rewardJade: 280,
    rewardTickets: 2,
    check: (m) => ({ current: totalRelicStarsOf(m), target: 20 })
  },
  {
    id: 'ach_relics_50',
    title: '传国重器',
    icon: '👑',
    desc: '名宝总星级累计达到 50 星',
    rewardJade: 560,
    rewardTickets: 4,
    check: (m) => ({ current: totalRelicStarsOf(m), target: 50 })
  },
  {
    id: 'ach_relics_80',
    title: '九鼎归心',
    icon: '✨',
    desc: '16 件战国名宝全部满星（80 星）',
    rewardJade: 1200,
    rewardTickets: 8,
    check: (m) => ({ current: totalRelicStarsOf(m), target: 80 })
  },
  {
    id: 'ach_tech_24',
    title: '强秦新政',
    icon: '⚖️',
    desc: '商鞅变法科技累计升级 24 次',
    rewardJade: 480,
    rewardTickets: 3,
    check: (m) => ({ current: totalTechLevelsOf(m), target: 24 })
  },
  {
    id: 'ach_rank_9',
    title: '虎符五大夫',
    icon: '🐅',
    desc: '军功爵位晋升至「五大夫」(9 阶)',
    rewardJade: 360,
    rewardTickets: 2,
    check: (m) => ({ current: getRankTierFromMeta(m), target: 9 })
  },
  {
    id: 'ach_rank_20',
    title: '武安封侯',
    icon: '👑',
    desc: '军功爵位加封至「彻侯·武安君」(20 阶)',
    rewardJade: 1000,
    rewardTickets: 6,
    check: (m) => ({ current: getRankTierFromMeta(m), target: 20 })
  }
];

const STORAGE_KEY = 'zhanguo_3d_wardspire_meta_v3';
const BACKUP_STORAGE_KEY = 'zhanguo_3d_wardspire_meta_backup_v1';

export function createDefaultMeta(nowMs = Date.now()): MetaProgress {
  return {
    playerId: '',
    nickname: '',
    stageOneSpotlightSkipped: false,
    settings: { ...DEFAULT_SETTINGS },
    equippedWeapon: 'goujian_sword',
    keepSkin: 'qin_imperial',
    weeklyClears: 0,
    weeklyClearedWeek: '',
    weeklyBestScore: 0,
    dailyChallengeClears: 0,
    jade: 150,
    wins: 0,
    bestWave: 0,
    unlockedLevel: 1,
    levelStars: {},
    stageBestScores: {},
    discoveredAllusions: [1, 21, 27],
    claimedAllusionMilestones: [],
    claimedRankRewards: [],
    equippedStratagems: [...DEFAULT_LOADOUT_IDS] as [string, string, string],
    techLevels: {
      crossbowMastery: 0,
      heroMight: 0,
      shangYangTax: 0,
      moziFortify: 0
    },
    totalCampsDestroyed: 0,
    totalKills: 0,
    totalStratagems: 0,
    totalCoins: 0,
    totalUltimates: 0,
    claimedAchievements: [],
    lastDailyDate: '',
    dailyStreak: 0,
    noviceCheckInDays: 0,
    graphicsQuality: 'high',
    tickets: 5, // Generous 5 starter Tiger Talismans for instant first 5-Pull Relic dopamine!
    relicLevels: {},
    relicPityEpic: 0,
    relicPityOrange: 0,
    relicPityRed: 0,
    relicEssence: 0,
    bestEndlessWave: 0,
    dailyChallengeClearedDate: '',
    lastIdleClaimMs: nowMs - 45 * 60 * 1000, // Start with 45 min warm granary reward ready to claim!
    idleTicketProgressMin: 0,
    lastCloudSyncAt: 0,
    dailyProgressDate: '',
    onboardingDone: false,
    dailyProgress: {
      kills: 0,
      stratagems: 0,
      ultimates: 0,
      battles: 0,
      clears: 0,
      traps: 0,
      synergies: 0,
      claimedQuestIds: [],
      claimedGrandChest: false
    }
  };
}

export const DEFAULT_META: MetaProgress = createDefaultMeta();

export const TECH_CONFIG = [
  {
    key: 'crossbowMastery' as const,
    name: '大秦强弩术',
    icon: '🏹',
    desc: '所有 3D 高台与城防箭塔伤害 +12% / 级',
    maxLevel: TECH_MAX_LEVEL,
    baseCost: 55
  },
  {
    key: 'heroMight' as const,
    name: '武安君兵法',
    icon: '⚔️',
    desc: '主公个人攻击与己方士兵战力 +12% / 级',
    maxLevel: TECH_MAX_LEVEL,
    baseCost: 55
  },
  {
    key: 'shangYangTax' as const,
    name: '商鞅屯田法',
    icon: '🪙',
    desc: '初始刀币 +15 & 全图拾币收益 +12% / 级',
    maxLevel: TECH_MAX_LEVEL,
    baseCost: 60
  },
  {
    key: 'moziFortify' as const,
    name: '墨家守城术',
    icon: '🏯',
    desc: '王城最大耐久 +150 & 防御塔射速 +8% / 级',
    maxLevel: TECH_MAX_LEVEL,
    baseCost: 60
  }
];

export interface CheckInDayReward {
  readonly day: number;
  readonly jade: number;
  readonly tickets: number;
  readonly label: string;
  readonly guaranteedOrangeRelic?: boolean;
}

export const CHECKIN_NOVICE_REWARDS: readonly CheckInDayReward[] = [
  { day: 1, jade: 125, tickets: 1, label: '初登军帐礼' },
  { day: 2, jade: 150, tickets: 1, label: '粮草先行礼' },
  { day: 3, jade: 175, tickets: 1, label: '三军扩编礼' },
  { day: 4, jade: 200, tickets: 1, label: '商鞅变法礼' },
  { day: 5, jade: 225, tickets: 2, label: '虎符调兵礼' },
  { day: 6, jade: 250, tickets: 2, label: '精锐强军礼' },
  { day: 7, jade: 400, tickets: 5, label: '七日绝世名宝礼', guaranteedOrangeRelic: true }
];

export const CHECKIN_CYCLE_REWARDS: readonly CheckInDayReward[] = [
  { day: 1, jade: 125, tickets: 1, label: '周常补给 · 一日' },
  { day: 2, jade: 150, tickets: 1, label: '周常补给 · 二日' },
  { day: 3, jade: 175, tickets: 1, label: '周常补给 · 三日' },
  { day: 4, jade: 200, tickets: 1, label: '周常补给 · 四日' },
  { day: 5, jade: 225, tickets: 1, label: '周常补给 · 五日' },
  { day: 6, jade: 250, tickets: 1, label: '周常补给 · 六日' },
  { day: 7, jade: 350, tickets: 3, label: '周常补给 · 七日重赏' }
];

export function getTodayStr(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function canClaimDaily(meta: MetaProgress, now = new Date()): boolean {
  return meta.lastDailyDate < getTodayStr(now);
}

export function isNoviceCheckInActive(meta: MetaProgress): boolean {
  return (meta.noviceCheckInDays ?? 0) < 7;
}

export function nextCheckInDay(meta: MetaProgress, now = new Date()): number {
  const noviceDone = Math.max(0, Math.min(7, meta.noviceCheckInDays ?? 0));
  if (noviceDone < 7) {
    if (!canClaimDaily(meta, now)) return Math.max(1, noviceDone);
    // Cumulative first-week novice 7-day gift: missed days NEVER reset!
    return noviceDone + 1;
  }
  if (!canClaimDaily(meta, now)) return Math.max(1, meta.dailyStreak);
  // Repeating cycle with 1-day catch-up grace period (yesterday or 2 days ago keeps streak)
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const twoDaysAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2);
  const kept = meta.lastDailyDate === getTodayStr(yesterday) || meta.lastDailyDate === getTodayStr(twoDaysAgo);
  return kept ? (meta.dailyStreak % 7) + 1 : 1;
}

export function getCheckInStatus(meta: MetaProgress, now = new Date()) {
  const canClaim = canClaimDaily(meta, now);
  const noviceDaysCompleted = Math.max(0, Math.min(7, meta.noviceCheckInDays ?? 0));
  const isNoviceCycle = noviceDaysCompleted < 7;
  const day = nextCheckInDay(meta, now);
  const schedule = isNoviceCycle ? CHECKIN_NOVICE_REWARDS : CHECKIN_CYCLE_REWARDS;
  const nextReward = schedule[Math.max(0, Math.min(6, day - 1))];
  return {
    canClaim,
    day,
    isNoviceCycle,
    noviceDaysCompleted,
    totalCycleDays: 7,
    rewards: schedule,
    nextReward
  };
}

export interface ClaimDailySupplyResult {
  claimed: boolean;
  day: number;
  isNoviceCycle: boolean;
  jade: number;
  tickets: number;
  bonusRelicId?: string;
  bonusEssence?: number;
}

export function claimDailySupplyDetailed(meta: MetaProgress, now = new Date()): ClaimDailySupplyResult {
  if (!canClaimDaily(meta, now)) {
    return {
      claimed: false,
      day: nextCheckInDay(meta, now),
      isNoviceCycle: isNoviceCheckInActive(meta),
      jade: 0,
      tickets: 0
    };
  }
  const noviceDone = Math.max(0, Math.min(7, meta.noviceCheckInDays ?? 0));
  const isNoviceCycle = noviceDone < 7;
  const day = nextCheckInDay(meta, now);
  const schedule = isNoviceCycle ? CHECKIN_NOVICE_REWARDS : CHECKIN_CYCLE_REWARDS;
  const spec = schedule[Math.max(0, Math.min(6, day - 1))];

  meta.dailyStreak = day;
  if (isNoviceCycle) {
    meta.noviceCheckInDays = Math.min(7, noviceDone + 1);
  }
  meta.lastDailyDate = getTodayStr(now);
  meta.jade += spec.jade;
  meta.tickets += spec.tickets;

  let bonusRelicId: string | undefined;
  let bonusEssence = 0;
  if (spec.guaranteedOrangeRelic) {
    const unmaxed = ORANGE_RELIC_IDS.filter(id => (meta.relicLevels[id] || 0) < 5);
    if (unmaxed.length > 0) {
      const picked = unmaxed[Math.floor(Math.random() * unmaxed.length)];
      meta.relicLevels[picked] = (meta.relicLevels[picked] || 0) + 1;
      bonusRelicId = picked;
    } else {
      bonusEssence = 25;
      meta.relicEssence = (meta.relicEssence ?? 0) + bonusEssence;
      meta.jade += 100;
    }
  }

  saveMeta(meta);
  return {
    claimed: true,
    day,
    isNoviceCycle,
    jade: spec.jade,
    tickets: spec.tickets,
    ...(bonusRelicId ? { bonusRelicId } : {}),
    ...(bonusEssence > 0 ? { bonusEssence } : {})
  };
}

export function claimDailySupply(meta: MetaProgress, now = new Date()): number {
  return claimDailySupplyDetailed(meta, now).jade;
}

export function countClaimableAchievements(meta: MetaProgress): number {
  let n = 0;
  for (const a of ACHIEVEMENTS) {
    if (meta.claimedAchievements.includes(a.id)) continue;
    const { current, target } = a.check(meta);
    if (current >= target) n++;
  }
  return n;
}

export function ensureDailyReset(meta: MetaProgress, now = new Date()): void {
  const today = getTodayStr(now);
  if (meta.dailyProgressDate !== today) {
    meta.dailyProgressDate = today;
    meta.dailyProgress = {
      kills: 0,
      stratagems: 0,
      ultimates: 0,
      battles: 0,
      clears: 0,
      traps: 0,
      synergies: 0,
      claimedQuestIds: [],
      claimedGrandChest: false
    };
  }
}

function count(value: unknown, fallback = 0, max = Number.MAX_SAFE_INTEGER): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    ? Math.min(value, max) : fallback;
}

function levels(value: unknown, max: number, validKey: (key: string) => boolean): Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(([key, level]) => validKey(key) && count(level, -1, max) === level)
  );
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === 'string'))] : [];
}

function intSet(value: unknown, min: number, max: number): number[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is number =>
    typeof id === 'number' && Number.isSafeInteger(id) && id >= min && id <= max
  ))];
}

export function loadMeta(): MetaProgress {
  const nowMs = Date.now();
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem('zhanguo_3d_wardspire_meta_v2')
      ?? localStorage.getItem('zhanguo_3d_wardspire_meta_v1');
    if (!raw) {
      const fresh = createDefaultMeta(nowMs);
      ensureDailyReset(fresh);
      return fresh;
    }
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new TypeError('Invalid save');
    const parsed = data as Partial<MetaProgress>;
    const equipped =
      Array.isArray(parsed.equippedStratagems) && parsed.equippedStratagems.length === 3 &&
      parsed.equippedStratagems.every(id => typeof id === 'string')
        ? (parsed.equippedStratagems as [string, string, string])
        : ([...DEFAULT_LOADOUT_IDS] as [string, string, string]);
    const rawIdleMs = count(parsed.lastIdleClaimMs, nowMs - 45 * 60 * 1000);
    // Self-heal future clock drift (#103)
    const clampedIdleMs = Math.min(rawIdleMs, nowMs);
    const parsedStreak = count(parsed.dailyStreak, 0, 7);
    // Migrate older saves that had dailyStreak > 0 before noviceCheckInDays existed
    const noviceDays = parsed.noviceCheckInDays !== undefined
      ? count(parsed.noviceCheckInDays, 0, 7)
      : parsedStreak;

    const loaded: MetaProgress = {
      playerId: typeof parsed.playerId === 'string' && /^[a-f0-9-]{32,36}$/i.test(parsed.playerId) ? parsed.playerId : '',
      nickname: typeof parsed.nickname === 'string' ? parsed.nickname.trim().slice(0, 20) : '',
      stageOneSpotlightSkipped: parsed.stageOneSpotlightSkipped === true,
      settings: normalizeSettings(parsed.settings),
      equippedWeapon: isHeroWeaponId(parsed.equippedWeapon) ? parsed.equippedWeapon : DEFAULT_META.equippedWeapon,
      weaponCustomized: isHeroWeaponId(parsed.equippedWeapon) && parsed.weaponCustomized === true,
      keepSkin: isKeepSkinId(parsed.keepSkin) ? parsed.keepSkin : 'qin_imperial',
      weeklyClears: count(parsed.weeklyClears),
      weeklyClearedWeek: isValidWeekKey(parsed.weeklyClearedWeek) ? parsed.weeklyClearedWeek : '',
      weeklyBestScore: count(parsed.weeklyBestScore),
      dailyChallengeClears: count(parsed.dailyChallengeClears),
      jade: count(parsed.jade, DEFAULT_META.jade),
      wins: count(parsed.wins),
      bestWave: count(parsed.bestWave),
      unlockedLevel: Math.max(1, count(parsed.unlockedLevel, 1, TOTAL_CAMPAIGN_STAGES)),
      levelStars: levels(parsed.levelStars, 3, key => /^[1-9]\d*$/.test(key) && Number(key) <= TOTAL_CAMPAIGN_STAGES),
      stageBestScores: levels(
        parsed.stageBestScores,
        1_000_000,
        key => /^[1-9]\d*$/.test(key) && Number(key) <= TOTAL_CAMPAIGN_STAGES
      ),
      discoveredAllusions: Array.isArray(parsed.discoveredAllusions)
        ? intSet(parsed.discoveredAllusions, 1, 100)
        : [...DEFAULT_META.discoveredAllusions],
      claimedAllusionMilestones: intSet(parsed.claimedAllusionMilestones, 1, 100),
      claimedRankRewards: intSet(parsed.claimedRankRewards, 1, 20),
      equippedStratagems: equipped,
      techLevels: {
        crossbowMastery: count(parsed.techLevels?.crossbowMastery, 0, TECH_MAX_LEVEL),
        heroMight: count(parsed.techLevels?.heroMight, 0, TECH_MAX_LEVEL),
        shangYangTax: count(parsed.techLevels?.shangYangTax, 0, TECH_MAX_LEVEL),
        moziFortify: count(parsed.techLevels?.moziFortify, 0, TECH_MAX_LEVEL)
      },
      totalCampsDestroyed: Number.isSafeInteger(parsed.totalCampsDestroyed) && (parsed.totalCampsDestroyed ?? 0) >= 0
        ? parsed.totalCampsDestroyed : 0,
      totalKills: count(parsed.totalKills),
      totalStratagems: count(parsed.totalStratagems),
      totalCoins: count(parsed.totalCoins),
      totalUltimates: count(parsed.totalUltimates),
      claimedAchievements: strings(parsed.claimedAchievements),
      lastDailyDate: isValidDateStr(parsed.lastDailyDate) ? parsed.lastDailyDate : '',
      dailyStreak: parsedStreak,
      noviceCheckInDays: noviceDays,
      graphicsQuality: parsed.graphicsQuality === 'eco' ? 'eco' : 'high',
      tickets: count(parsed.tickets, DEFAULT_META.tickets),
      relicLevels: levels(parsed.relicLevels, 5, key => isValidRelicId(key)),
      relicPityEpic: count(parsed.relicPityEpic, 0, 5),
      relicPityOrange: count(parsed.relicPityOrange, 0, 15),
      relicPityRed: count(parsed.relicPityRed, 0, 40),
      relicEssence: count(parsed.relicEssence, 0),
      bestEndlessWave: count(parsed.bestEndlessWave),
      dailyChallengeClearedDate: isValidDateStr(parsed.dailyChallengeClearedDate) ? parsed.dailyChallengeClearedDate : '',
      lastIdleClaimMs: clampedIdleMs,
      idleTicketProgressMin: count(parsed.idleTicketProgressMin, 0, 179),
      lastCloudSyncAt: Math.min(count(parsed.lastCloudSyncAt, 0), nowMs),
      dailyProgressDate: isValidDateStr(parsed.dailyProgressDate) ? parsed.dailyProgressDate : '',
      onboardingDone: parsed.onboardingDone === true,
      dailyProgress:
        parsed.dailyProgress && typeof parsed.dailyProgress === 'object'
          ? {
              kills: count(parsed.dailyProgress.kills),
              stratagems: count(parsed.dailyProgress.stratagems),
              ultimates: count(parsed.dailyProgress.ultimates),
              battles: count(parsed.dailyProgress.battles),
              clears: count(parsed.dailyProgress.clears),
              traps: count(parsed.dailyProgress.traps),
              synergies: count(parsed.dailyProgress.synergies),
              claimedQuestIds: strings(parsed.dailyProgress.claimedQuestIds),
              claimedGrandChest: parsed.dailyProgress.claimedGrandChest === true
            }
          : structuredClone(DEFAULT_META.dailyProgress)
    };
    ensureDailyReset(loaded);
    return loaded;
  } catch {
    const fresh = createDefaultMeta(nowMs);
    ensureDailyReset(fresh);
    return fresh;
  }
}

export function saveMeta(meta: MetaProgress): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage errors
  }
}

export function saveLocalBackupBeforeRestore(meta: MetaProgress): boolean {
  try {
    localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify({
      savedAt: Date.now(),
      meta
    }));
    return true;
  } catch {
    return false;
  }
}

export function hasLocalBackup(): boolean {
  try {
    return Boolean(localStorage.getItem(BACKUP_STORAGE_KEY));
  } catch {
    return false;
  }
}

export function restoreLocalBackup(): MetaProgress | null {
  try {
    const raw = localStorage.getItem(BACKUP_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { meta?: MetaProgress };
    if (!parsed?.meta || typeof parsed.meta !== 'object') return null;
    saveMeta(parsed.meta);
    return loadMeta();
  } catch {
    return null;
  }
}

export function clearLocalBackup(): void {
  try {
    localStorage.removeItem(BACKUP_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getTechCost(baseCost: number, level: number): number {
  const safeLv = Math.max(0, Math.floor(level));
  if (safeLv < 5) {
    return Math.round(baseCost * (1 + safeLv * 0.7));
  }
  const extra = safeLv - 4;
  return Math.round(baseCost * (3.8 + extra * 0.95 + extra * extra * 0.42));
}

export function hasAffordableTechUpgrade(meta: MetaProgress): boolean {
  return TECH_CONFIG.some((t) => {
    const lv = meta.techLevels[t.key] ?? 0;
    return lv < t.maxLevel && meta.jade >= getTechCost(t.baseCost, lv);
  });
}

export function recordCampaignVictory(progress: MetaProgress, level: number, stars: number): void {
  progress.levelStars[level] = Math.max(progress.levelStars[level] ?? 0, stars);
  if (level >= progress.unlockedLevel && level < TOTAL_CAMPAIGN_STAGES) {
    progress.unlockedLevel = level + 1;
  }
}

export function computeStageBestScore(stars: number, clearSec: number, kills = 0): number {
  const safeStars = Math.max(0, Math.min(3, Math.round(stars)));
  const safeSec = Math.max(1, Math.round(clearSec));
  const safeKills = Math.max(0, Math.round(kills));
  return safeStars * 1000 + Math.max(0, 600 - safeSec * 4) + safeKills * 6;
}

export function recordStageBestScore(meta: MetaProgress, stageId: number, score: number): number {
  if (!meta.stageBestScores) meta.stageBestScores = {};
  const safeScore = Math.max(0, Math.round(score));
  const prev = meta.stageBestScores[stageId] ?? 0;
  meta.stageBestScores[stageId] = Math.max(prev, safeScore);
  return meta.stageBestScores[stageId];
}

export function computeStages1To3TotalScore(meta: MetaProgress): number {
  const scores = meta.stageBestScores ?? {};
  return (scores[1] ?? 0) + (scores[2] ?? 0) + (scores[3] ?? 0);
}

export function recordWeeklyTrialResult(
  meta: MetaProgress,
  weekKey: string,
  score: number
): { isNewWeek: boolean; bestScore: number; isNewRecord: boolean } {
  const safeScore = Math.max(0, Math.round(score));
  const isNewWeek = meta.weeklyClearedWeek !== weekKey;
  const prevBest = isNewWeek ? 0 : (meta.weeklyBestScore ?? 0);
  if (isNewWeek) {
    meta.weeklyClearedWeek = weekKey;
    meta.weeklyBestScore = safeScore;
    meta.weeklyClears = (meta.weeklyClears ?? 0) + 1;
  } else {
    meta.weeklyBestScore = Math.max(prevBest, safeScore);
  }
  saveMeta(meta);
  return {
    isNewWeek,
    bestScore: meta.weeklyBestScore,
    isNewRecord: isNewWeek || safeScore > prevBest
  };
}
