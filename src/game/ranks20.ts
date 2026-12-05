import rankData from '../../data/warring-ranks-20.json';
import type { MetaProgress } from './storage';

export const WARRING_RANKS_20 = rankData;

export function hasGoldenRankInsignia(tier: number): boolean {
  return tier >= 5;
}

export function computeMeritScore(meta: MetaProgress): number {
  const totalStars = Object.values(meta.levelStars).reduce((total, stars) => total + stars, 0);
  // The existing save uses wins and bestEndlessWave for the lifetime records.
  return totalStars * 15 + (meta.totalCampsDestroyed ?? 0) * 6 + meta.bestEndlessWave * 8
    + meta.discoveredAllusions.length * 2 + meta.wins * 10;
}

export function getPlayerRank(meta: MetaProgress) {
  const merit = computeMeritScore(meta);
  const nextIndex = WARRING_RANKS_20.findIndex(rank => rank.meritRequired > merit);
  const current = WARRING_RANKS_20[nextIndex < 0 ? WARRING_RANKS_20.length - 1 : Math.max(0, nextIndex - 1)];
  const next = nextIndex > 0 ? WARRING_RANKS_20[nextIndex] : null;
  const progressPct = next ? 100 * (merit - current.meritRequired) / (next.meritRequired - current.meritRequired) : 100;
  return { current, next, merit, progressPct };
}
