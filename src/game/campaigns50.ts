import { BASE_CAMPAIGNS, TOTAL_CAMPAIGN_STAGES, type CampaignStage } from './campaignTemplates.ts';
import { applyLevelSetting } from './levels.ts';
export type { BiomeTheme, CampaignCampSpec, CampaignPadSpec, CampaignStage, SceneArchetype } from './campaignTemplates.ts';
export { BATTLE_ROLE_LABELS, TOTAL_CAMPAIGN_STAGES } from './campaignTemplates.ts';

export const CAMPAIGNS_50: CampaignStage[] = BASE_CAMPAIGNS.map(applyLevelSetting);

export function getCampaignStage(levelId: number): CampaignStage {
  return CAMPAIGNS_50[levelId - 1] ?? CAMPAIGNS_50[0];
}

export function getRecommendedPower(stageId: number): number {
  const progress = (getCampaignStage(stageId).id - 1) / (TOTAL_CAMPAIGN_STAGES - 1);
  return Math.round(800 + 6000 * progress);
}
