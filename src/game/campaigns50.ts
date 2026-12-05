import chapters from '../../data/campaign-expansion.json';
import { LEGACY_STAGES, type CampaignStage } from './campaignTemplates.ts';
export type { BiomeTheme, CampaignCampSpec, CampaignPadSpec, CampaignStage, SceneArchetype } from './campaignTemplates.ts';

export const TOTAL_CAMPAIGN_STAGES = 50;
export const BATTLE_ROLE_LABELS = { defend: '守城御敌', siege: '大军攻城', grand_battle: '双向大型攻防会战' };
const roles = ['defend', 'siege', 'grand_battle'] as const;
const era = ['列国争锋', '列国鏖战', '秦灭六国', '统一终章 · 演义'];
const mission = {
  defend: '守住王城，从高台截击沿道路逼近的敌军，伺机拔除敌垒。',
  siege: '沿道路推进冲车和井阑，突破敌军弩手据守的城门。',
  grand_battle: '敌军多路压境并以投石车轰击王城，留兵守城，同时攻破敌垒。'
};

export const CAMPAIGNS_50: CampaignStage[] = [
  ...LEGACY_STAGES.map((stage): CampaignStage => {
    const battleRole = roles[(stage.id - 1) % roles.length];
    return {
      ...stage,
      chapter: 1,
      chapterName: '关中崛起',
      battleRole,
      camps: stage.id === 1
        ? stage.camps.map(camp => ({ ...camp, hp: Math.round(camp.hp * 0.72) }))
        : stage.id >= 2 && stage.id <= 10 && battleRole !== 'defend'
        ? stage.camps.map(camp => ({ ...camp, hp: Math.round(camp.hp * 1.38) }))
        : stage.camps
    };
  }),
  ...chapters.flatMap(({ name: chapterName, stages }, chapterIndex) => stages.map(([name, templateId], index): CampaignStage => {
    const progress = chapterIndex * 10 + index + 1;
    const template = LEGACY_STAGES[Number(templateId) - 1];
    const battleRole = roles[(progress + 9) % roles.length];
    return {
      ...template,
      id: 10 + progress,
      name: String(name),
      chapter: (chapterIndex + 2) as CampaignStage['chapter'],
      chapterName,
      battleRole,
      eraYear: era[chapterIndex],
      subtitle: mission[battleRole],
      bossName: `${name}守将`,
      difficulty: LEGACY_STAGES[Math.min(9, 4 + chapterIndex + Number(index >= 7))].difficulty,
      startGold: 84 + Math.floor(progress * 1.4),
      enemyHpScale: +(2.18 + progress * 0.055).toFixed(2),
      enemyAtkScale: +(1.58 + progress * 0.031).toFixed(2),
      waveBaseCount: 13 + Math.floor(progress * 0.35),
      rewardJade: 680 + progress * 28,
      camps: template.camps.map((camp, i) => ({
        ...camp, name: `${name} · ${['北城', '东城', '南城', '西城'][i]}`,
        hp: 1450 + progress * 64 + i * 30
      }))
    };
  }))
];

export function getCampaignStage(levelId: number): CampaignStage {
  return CAMPAIGNS_50[levelId - 1] ?? CAMPAIGNS_50[0];
}

export function getRecommendedPower(stageId: number): number {
  const progress = (getCampaignStage(stageId).id - 1) / (TOTAL_CAMPAIGN_STAGES - 1);
  return Math.round(800 + 6000 * progress);
}
