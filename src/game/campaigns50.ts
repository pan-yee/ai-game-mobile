import { BASE_CAMPAIGNS, TOTAL_CAMPAIGN_STAGES, type CampaignStage } from './campaignTemplates.ts';
import { applyLevelSetting } from './levels.ts';
export type { BiomeTheme, CampaignCampSpec, CampaignPadSpec, CampaignStage, SceneArchetype } from './campaignTemplates.ts';
export { BATTLE_ROLE_LABELS, TOTAL_CAMPAIGN_STAGES } from './campaignTemplates.ts';

export const CAMPAIGNS_50: CampaignStage[] = BASE_CAMPAIGNS.map(applyLevelSetting);

export function getCampaignStage(levelId: number): CampaignStage {
  return CAMPAIGNS_50[levelId - 1] ?? CAMPAIGNS_50[0];
}

/** Nonlinear 50-stage recommended power curve: 900 (Stage 1) → ~3,150 (Stage 10) → ~10,910 (Stage 30) → 22,000 (Stage 50) (#111) */
export function getRecommendedPower(stageId: number): number {
  const progress = (getCampaignStage(stageId).id - 1) / (TOTAL_CAMPAIGN_STAGES - 1);
  const raw = 900 + 9500 * progress + 11600 * Math.pow(progress, 1.85);
  return Math.round(raw / 10) * 10;
}
