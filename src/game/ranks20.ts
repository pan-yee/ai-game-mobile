import rankData from '../../data/warring-ranks-20.json';
import { computeMeritScoreFromMeta, saveMeta, type MetaProgress } from './storage';

export const WARRING_RANKS_20 = rankData;

export interface RankMilestoneReward {
  readonly tier: number;
  readonly title: string;
  readonly rewardJade: number;
  readonly rewardTickets: number;
  readonly perk: string;
}

export const RANK_MILESTONE_REWARDS: readonly RankMilestoneReward[] = [
  {
    tier: 5,
    title: '大夫金印封赏',
    rewardJade: 200,
    rewardTickets: 2,
    perk: '解锁战报鎏金爵印 · 全军攻+4%'
  },
  {
    tier: 9,
    title: '五大夫虎符封赏',
    rewardJade: 350,
    rewardTickets: 3,
    perk: '解锁虎符军团徽章 · 刀币+8%'
  },
  {
    tier: 13,
    title: '中更城守封赏',
    rewardJade: 500,
    rewardTickets: 4,
    perk: '解锁城垒尊荣印记 · 战力+480'
  },
  {
    tier: 17,
    title: '庶长龙旗封赏',
    rewardJade: 750,
    rewardTickets: 5,
    perk: '解锁驷车龙旗徽章 · 攻/币+16%'
  },
  {
    tier: 20,
    title: '武安君封侯大典',
    rewardJade: 1200,
    rewardTickets: 8,
    perk: '巅峰彻侯尊荣 · 全军攻+19% & 刀币+19%'
  }
];

export function hasGoldenRankInsignia(tier: number): boolean {
  return tier >= 5;
}

export function computeMeritScore(meta: MetaProgress): number {
  return computeMeritScoreFromMeta(meta);
}

export function getPlayerRank(meta: MetaProgress) {
  const merit = computeMeritScore(meta);
  const nextIndex = WARRING_RANKS_20.findIndex(rank => rank.meritRequired > merit);
  const current = WARRING_RANKS_20[nextIndex < 0 ? WARRING_RANKS_20.length - 1 : Math.max(0, nextIndex - 1)];
  const next = nextIndex > 0 ? WARRING_RANKS_20[nextIndex] : null;
  const progressPct = next ? 100 * (merit - current.meritRequired) / (next.meritRequired - current.meritRequired) : 100;
  return { current, next, merit, progressPct };
}

export function getClaimableRankRewards(meta: MetaProgress): RankMilestoneReward[] {
  const currentTier = getPlayerRank(meta).current.tier;
  const claimed = meta.claimedRankRewards ?? [];
  return RANK_MILESTONE_REWARDS.filter(r => currentTier >= r.tier && !claimed.includes(r.tier));
}

export function countClaimableRankRewards(meta: MetaProgress): number {
  return getClaimableRankRewards(meta).length;
}

export function claimRankReward(meta: MetaProgress, tier: number): RankMilestoneReward | null {
  const reward = RANK_MILESTONE_REWARDS.find(r => r.tier === tier);
  if (!reward) return null;
  if (getPlayerRank(meta).current.tier < tier) return null;
  if (!Array.isArray(meta.claimedRankRewards)) meta.claimedRankRewards = [];
  if (meta.claimedRankRewards.includes(tier)) return null;
  meta.claimedRankRewards.push(tier);
  meta.jade += reward.rewardJade;
  meta.tickets += reward.rewardTickets;
  saveMeta(meta);
  return reward;
}
