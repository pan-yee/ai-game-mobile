import { DEFAULT_LOADOUT_IDS } from './stratagems36.ts';

export interface MetaProgress {
  jade: number;
  wins: number;
  bestWave: number;
  unlockedLevel: number; // 1..10
  levelStars: Record<number, number>; // levelId -> 1..3 stars
  discoveredAllusions: number[]; // IDs 1..100 permanently unlocked in Codex
  equippedStratagems: [string, string, string]; // 3 IDs from STRATAGEMS_36
  techLevels: {
    crossbowMastery: number;
    heroMight: number;
    shangYangTax: number;
    moziFortify: number;
  };
}

const STORAGE_KEY = 'zhanguo_3d_wardspire_meta_v3';

export const DEFAULT_META: MetaProgress = {
  jade: 150,
  wins: 0,
  bestWave: 0,
  unlockedLevel: 1,
  levelStars: {},
  discoveredAllusions: [1, 21, 27], // 3 iconic starter allusions unlocked for instant browsing
  equippedStratagems: [...DEFAULT_LOADOUT_IDS] as [string, string, string],
  techLevels: {
    crossbowMastery: 0,
    heroMight: 0,
    shangYangTax: 0,
    moziFortify: 0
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

export function loadMeta(): MetaProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_META);
    const parsed = JSON.parse(raw) as Partial<MetaProgress>;
    const equipped =
      Array.isArray(parsed.equippedStratagems) && parsed.equippedStratagems.length === 3
        ? (parsed.equippedStratagems as [string, string, string])
        : ([...DEFAULT_LOADOUT_IDS] as [string, string, string]);
    return {
      jade: typeof parsed.jade === 'number' ? parsed.jade : DEFAULT_META.jade,
      wins: typeof parsed.wins === 'number' ? parsed.wins : 0,
      bestWave: typeof parsed.bestWave === 'number' ? parsed.bestWave : 0,
      unlockedLevel:
        typeof parsed.unlockedLevel === 'number'
          ? Math.max(1, Math.min(10, parsed.unlockedLevel))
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
      }
    };
  } catch {
    return structuredClone(DEFAULT_META);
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
