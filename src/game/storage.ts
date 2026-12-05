import { TOTAL_CAMPAIGN_STAGES } from './campaigns50.ts';
import { DEFAULT_LOADOUT_IDS } from './stratagems36.ts';

import { isHeroWeaponId, type HeroWeaponId } from './weapons';

export type GraphicsQuality = 'high' | 'eco';

export interface MetaProgress {
  equippedWeapon: HeroWeaponId;
  weaponCustomized?: boolean;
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
  equippedWeapon: 'goujian_sword',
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

export function getTodayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function canClaimDaily(meta: MetaProgress): boolean {
  return meta.lastDailyDate !== getTodayStr();
}

export function claimDailySupply(meta: MetaProgress): number {
  if (!canClaimDaily(meta)) return 0;
  meta.dailyStreak = Math.min(7, (meta.dailyStreak || 0) + 1);
  meta.lastDailyDate = getTodayStr();
  const reward = 100 + meta.dailyStreak * 25;
  meta.jade += reward;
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

export function ensureDailyReset(meta: MetaProgress): void {
  const today = getTodayStr();
  if (meta.dailyProgressDate !== today) {
    meta.dailyProgressDate = today;
    meta.dailyProgress = {
      kills: 0,
      stratagems: 0,
      ultimates: 0,
      battles: 0,
      claimedQuestIds: [],
      claimedGrandChest: false
    };
  }
}

export function loadMeta(): MetaProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const fresh = structuredClone(DEFAULT_META);
      ensureDailyReset(fresh);
      return fresh;
    }
    const parsed = JSON.parse(raw) as Partial<MetaProgress>;
    const equipped =
      Array.isArray(parsed.equippedStratagems) && parsed.equippedStratagems.length === 3
        ? (parsed.equippedStratagems as [string, string, string])
        : ([...DEFAULT_LOADOUT_IDS] as [string, string, string]);
    const loaded: MetaProgress = {
      equippedWeapon: isHeroWeaponId(parsed.equippedWeapon) ? parsed.equippedWeapon : DEFAULT_META.equippedWeapon,
      weaponCustomized: isHeroWeaponId(parsed.equippedWeapon) && parsed.weaponCustomized === true,
      jade: typeof parsed.jade === 'number' ? parsed.jade : DEFAULT_META.jade,
      wins: typeof parsed.wins === 'number' ? parsed.wins : 0,
      bestWave: typeof parsed.bestWave === 'number' ? parsed.bestWave : 0,
      unlockedLevel:
        typeof parsed.unlockedLevel === 'number'
          ? Math.max(1, Math.min(TOTAL_CAMPAIGN_STAGES, Math.floor(parsed.unlockedLevel)))
          : 1,
      levelStars:
        parsed.levelStars && typeof parsed.levelStars === 'object' ? parsed.levelStars : {},
      discoveredAllusions: Array.isArray(parsed.discoveredAllusions)
        ? [...new Set(parsed.discoveredAllusions)]
        : [...DEFAULT_META.discoveredAllusions],
      equippedStratagems: equipped,
      techLevels: {
        ...DEFAULT_META.techLevels,
        ...(parsed.techLevels || {})
      },
      totalCampsDestroyed: Number.isSafeInteger(parsed.totalCampsDestroyed) && (parsed.totalCampsDestroyed ?? 0) >= 0
        ? parsed.totalCampsDestroyed : 0,
      totalKills: typeof parsed.totalKills === 'number' ? parsed.totalKills : 0,
      totalStratagems: typeof parsed.totalStratagems === 'number' ? parsed.totalStratagems : 0,
      totalCoins: typeof parsed.totalCoins === 'number' ? parsed.totalCoins : 0,
      totalUltimates: typeof parsed.totalUltimates === 'number' ? parsed.totalUltimates : 0,
      claimedAchievements: Array.isArray(parsed.claimedAchievements)
        ? [...new Set(parsed.claimedAchievements)]
        : [],
      lastDailyDate: typeof parsed.lastDailyDate === 'string' ? parsed.lastDailyDate : '',
      dailyStreak: typeof parsed.dailyStreak === 'number' ? parsed.dailyStreak : 0,
      graphicsQuality: parsed.graphicsQuality === 'eco' ? 'eco' : 'high',
      tickets: typeof parsed.tickets === 'number' ? parsed.tickets : DEFAULT_META.tickets,
      relicLevels:
        parsed.relicLevels && typeof parsed.relicLevels === 'object' ? parsed.relicLevels : {},
      bestEndlessWave: typeof parsed.bestEndlessWave === 'number' ? parsed.bestEndlessWave : 0,
      dailyChallengeClearedDate:
        typeof parsed.dailyChallengeClearedDate === 'string'
          ? parsed.dailyChallengeClearedDate
          : '',
      lastIdleClaimMs:
        typeof parsed.lastIdleClaimMs === 'number'
          ? parsed.lastIdleClaimMs
          : Date.now() - 45 * 60 * 1000,
      dailyProgressDate:
        typeof parsed.dailyProgressDate === 'string' ? parsed.dailyProgressDate : '',
      onboardingDone: Boolean(parsed.onboardingDone),
      dailyProgress:
        parsed.dailyProgress && typeof parsed.dailyProgress === 'object'
          ? {
              kills: parsed.dailyProgress.kills || 0,
              stratagems: parsed.dailyProgress.stratagems || 0,
              ultimates: parsed.dailyProgress.ultimates || 0,
              battles: parsed.dailyProgress.battles || 0,
              claimedQuestIds: Array.isArray(parsed.dailyProgress.claimedQuestIds)
                ? parsed.dailyProgress.claimedQuestIds
                : [],
              claimedGrandChest: Boolean(parsed.dailyProgress.claimedGrandChest)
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
