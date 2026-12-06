import { TOTAL_CAMPAIGN_STAGES } from './campaigns50.ts';
import { DEFAULT_LOADOUT_IDS } from './stratagems36.ts';

import { isHeroWeaponId, type HeroWeaponId } from './weapons';
import { isKeepSkinId, type KeepSkinId } from './weeklyTrial';

export type GraphicsQuality = 'high' | 'eco';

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
  jade: number;
  wins: number;
  bestWave: number;
  unlockedLevel: number;
  levelStars: Record<number, number>; // levelId -> 1..3 stars
  discoveredAllusions: number[]; // IDs 1..100 permanently unlocked in Codex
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
  graphicsQuality: GraphicsQuality;
  // Daily Retention, Gacha Relics, Endless & Offline Granary
  tickets: number; // 虎符抽奖券
  relicLevels: Record<string, number>; // relicId -> 1..5 stars
  bestEndlessWave: number;
  dailyChallengeClearedDate: string;
  lastIdleClaimMs: number;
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

export interface AchievementDef {
  id: string;
  title: string;
  icon: string;
  desc: string;
  rewardJade: number;
  check: (m: MetaProgress) => { current: number; target: number };
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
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
    check: (m) => ({
      current: Object.values(m.levelStars).reduce((a, b) => a + b, 0),
      target: 15
    })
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
    check: (m) => ({
      current:
        m.techLevels.crossbowMastery +
        m.techLevels.heroMight +
        m.techLevels.shangYangTax +
        m.techLevels.moziFortify,
      target: 5
    })
  }
];

const STORAGE_KEY = 'zhanguo_3d_wardspire_meta_v3';

export const DEFAULT_META: MetaProgress = {
  playerId: '',
  nickname: '',
  stageOneSpotlightSkipped: false,
  settings: { ...DEFAULT_SETTINGS },
  equippedWeapon: 'goujian_sword',
  keepSkin: 'qin_imperial',
  weeklyClears: 0,
  weeklyClearedWeek: '',
  weeklyBestScore: 0,
  jade: 150,
  wins: 0,
  bestWave: 0,
  unlockedLevel: 1,
  levelStars: {},
  discoveredAllusions: [1, 21, 27],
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
  graphicsQuality: 'high',
  tickets: 5, // Generous 5 starter Tiger Talismans for instant first 5-Pull Relic dopamine!
  relicLevels: {},
  bestEndlessWave: 0,
  dailyChallengeClearedDate: '',
  lastIdleClaimMs: Date.now() - 45 * 60 * 1000, // Start with 45 min warm granary reward ready to claim!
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

export const TECH_CONFIG = [
  {
    key: 'crossbowMastery' as const,
    name: '大秦强弩术',
    icon: '🏹',
    desc: '所有 3D 高台与城防箭塔伤害 +12% / 级',
    maxLevel: 5,
    baseCost: 55
  },
  {
    key: 'heroMight' as const,
    name: '武安君兵法',
    icon: '⚔️',
    desc: '主公个人攻击与己方士兵战力 +12% / 级',
    maxLevel: 5,
    baseCost: 55
  },
  {
    key: 'shangYangTax' as const,
    name: '商鞅屯田法',
    icon: '🪙',
    desc: '初始刀币 +15 & 全图拾币收益 +12% / 级',
    maxLevel: 5,
    baseCost: 60
  },
  {
    key: 'moziFortify' as const,
    name: '墨家守城术',
    icon: '🏯',
    desc: '王城最大耐久 +150 & 防御塔射速 +8% / 级',
    maxLevel: 5,
    baseCost: 60
  }
];

export function getTodayStr(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function canClaimDaily(meta: MetaProgress, now = new Date()): boolean {
  return meta.lastDailyDate < getTodayStr(now);
}

export function nextCheckInDay(meta: MetaProgress, now = new Date()): number {
  if (!canClaimDaily(meta, now)) return Math.max(1, meta.dailyStreak);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return meta.lastDailyDate === getTodayStr(yesterday) ? meta.dailyStreak % 7 + 1 : 1;
}

export function claimDailySupply(meta: MetaProgress, now = new Date()): number {
  if (!canClaimDaily(meta, now)) return 0;
  meta.dailyStreak = nextCheckInDay(meta, now);
  meta.lastDailyDate = getTodayStr(now);
  const reward = 100 + meta.dailyStreak * 25;
  meta.jade += reward;
  meta.tickets += meta.dailyStreak === 7 ? 3 : 1;
  saveMeta(meta);
  return reward;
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
  return Object.fromEntries(Object.entries(value).filter(([key, level]) => validKey(key) && count(level, -1, max) === level));
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === 'string'))] : [];
}

export function loadMeta(): MetaProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem('zhanguo_3d_wardspire_meta_v2')
      ?? localStorage.getItem('zhanguo_3d_wardspire_meta_v1');
    if (!raw) {
      const fresh = structuredClone(DEFAULT_META);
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
    const loaded: MetaProgress = {
      playerId: typeof parsed.playerId === 'string' && /^[a-f0-9-]{32,36}$/i.test(parsed.playerId) ? parsed.playerId : '',
      nickname: typeof parsed.nickname === 'string' ? parsed.nickname.trim().slice(0, 20) : '',
      stageOneSpotlightSkipped: parsed.stageOneSpotlightSkipped === true,
      settings: normalizeSettings(parsed.settings),
      equippedWeapon: isHeroWeaponId(parsed.equippedWeapon) ? parsed.equippedWeapon : DEFAULT_META.equippedWeapon,
      weaponCustomized: isHeroWeaponId(parsed.equippedWeapon) && parsed.weaponCustomized === true,
      keepSkin: isKeepSkinId(parsed.keepSkin) ? parsed.keepSkin : 'qin_imperial',
      weeklyClears: count(parsed.weeklyClears),
      weeklyClearedWeek: typeof parsed.weeklyClearedWeek === 'string' && /^\d{4}-W\d{2}$/.test(parsed.weeklyClearedWeek) ? parsed.weeklyClearedWeek : '',
      weeklyBestScore: count(parsed.weeklyBestScore),
      jade: count(parsed.jade, DEFAULT_META.jade),
      wins: count(parsed.wins),
      bestWave: count(parsed.bestWave),
      unlockedLevel: Math.max(1, count(parsed.unlockedLevel, 1, TOTAL_CAMPAIGN_STAGES)),
      levelStars: levels(parsed.levelStars, 3, key => /^[1-9]\d*$/.test(key) && Number(key) <= TOTAL_CAMPAIGN_STAGES),
      discoveredAllusions: Array.isArray(parsed.discoveredAllusions)
        ? [...new Set(parsed.discoveredAllusions.filter(id => count(id, -1, 100) === id && id > 0))]
        : [...DEFAULT_META.discoveredAllusions],
      equippedStratagems: equipped,
      techLevels: {
        crossbowMastery: count(parsed.techLevels?.crossbowMastery, 0, 5),
        heroMight: count(parsed.techLevels?.heroMight, 0, 5),
        shangYangTax: count(parsed.techLevels?.shangYangTax, 0, 5),
        moziFortify: count(parsed.techLevels?.moziFortify, 0, 5)
      },
      totalCampsDestroyed: Number.isSafeInteger(parsed.totalCampsDestroyed) && (parsed.totalCampsDestroyed ?? 0) >= 0
        ? parsed.totalCampsDestroyed : 0,
      totalKills: count(parsed.totalKills),
      totalStratagems: count(parsed.totalStratagems),
      totalCoins: count(parsed.totalCoins),
      totalUltimates: count(parsed.totalUltimates),
      claimedAchievements: strings(parsed.claimedAchievements),
      lastDailyDate: typeof parsed.lastDailyDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.lastDailyDate) ? parsed.lastDailyDate : '',
      dailyStreak: count(parsed.dailyStreak, 0, 7),
      graphicsQuality: parsed.graphicsQuality === 'eco' ? 'eco' : 'high',
      tickets: count(parsed.tickets, DEFAULT_META.tickets),
      relicLevels: levels(parsed.relicLevels, 5, key => /^[a-z][a-z0-9_]*$/i.test(key) && !Object.hasOwn(Object.prototype, key)),
      bestEndlessWave: count(parsed.bestEndlessWave),
      dailyChallengeClearedDate:
        typeof parsed.dailyChallengeClearedDate === 'string'
          ? parsed.dailyChallengeClearedDate
          : '',
      lastIdleClaimMs: count(parsed.lastIdleClaimMs, Date.now() - 45 * 60 * 1000),
      dailyProgressDate:
        typeof parsed.dailyProgressDate === 'string' ? parsed.dailyProgressDate : '',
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
    const fresh = structuredClone(DEFAULT_META);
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

export function getTechCost(baseCost: number, level: number): number {
  return Math.round(baseCost * (1 + level * 0.7));
}


export function recordCampaignVictory(progress: MetaProgress, level: number, stars: number): void {
  progress.levelStars[level] = Math.max(progress.levelStars[level] ?? 0, stars);
  if (level >= progress.unlockedLevel && level < TOTAL_CAMPAIGN_STAGES) {
    progress.unlockedLevel = level + 1;
  }
}
