import chapters from '../../data/campaign-expansion.json';
import original from '../../data/campaign-original.json';
import type { EnemyArchetype, PadBuildingKind } from './war3dEngine.ts';

export interface BiomeTheme {
  name: string;
  skyBg: string;
  groundColor: string;
  forestColor: string;
  courtColor: string;
  courtRimColor: string;
  roadColor: string;
  roadRimColor: string;
  waterColor: string;
  waterBankColor: string;
  hillRockColor: string;
  hillCapColor: string;
  grassColors: [string, string, string, string];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  sunColor: string;
  sunIntensity: number;
}

export interface CampaignCampSpec {
  id: string;
  name: string;
  factionShort: string;
  color: number;
  roadId: string;
  gx: number;
  gy: number;
  hp: number;
  waypoints: Array<{ x: number; y: number }>;
  preferredUnit: EnemyArchetype;
}

export interface CampaignPadSpec {
  id: string;
  name: string;
  gx: number;
  gy: number;
  elevation: number; // Wardspire discrete GridCell.z (1..3)
  allowedKinds: PadBuildingKind[];
}

export type SceneArchetype = 'hangu' | 'maling' | 'coast' | 'changping' | 'snow_pass' | 'xianyang';

export interface CampaignStage {
  sceneArchetype: SceneArchetype;
  id: number;
  chapter: 1 | 2 | 3 | 4 | 5;
  chapterName: string;
  battleRole: 'defend' | 'siege' | 'grand_battle';
  name: string;
  eraYear: string;
  subtitle: string;
  bossName: string;
  difficulty: '初阵' | '精锐' | '险关' | '绝战' | '终章';
  startGold: number;
  enemyHpScale: number;
  enemyAtkScale: number;
  waveBaseCount: number;
  pacing?: { initialPrep: number; wavePrep: number; spawnIntervalMultiplier: number; autoAssaultWave: number; draftSeconds: number };
  rewardJade: number;
  hasRiver: boolean;
  theme: BiomeTheme;
  camps: CampaignCampSpec[];
  pads: CampaignPadSpec[];
}

export const LEGACY_STAGES = original as Omit<CampaignStage, 'chapter' | 'chapterName' | 'battleRole'>[];

export function getAutoDraftSeconds(stage: CampaignStage, _speed = 1): number {
  return stage.pacing ? Math.max(6, Math.min(8, stage.pacing.draftSeconds + 1)) : 7;
}

const EXPANSION_BOSS_NAMES: readonly string[] = [
  // Stages 11-20 (合纵连横)
  '齐相·孟尝君', '楚令尹·昭阳', '魏将·芒卯', '楚柱国·景缺', '燕昌国君·乐毅',
  '赵名将·廉颇', '魏大将·犀首', '赵马服君·赵奢', '赵主帅·赵括', '秦大将·王龁',
  // Stages 21-30 (诸侯鏖兵)
  '魏公子·信陵君', '秦名将·蒙骜', '燕大将·栗腹', '齐安平君·田单', '楚大将·唐昧',
  '赵名将·庞煖', '秦上将·张唐', '魏名将·庞涓', '楚相·春申君', '韩大将·暴鸢',
  // Stages 31-40 (铁骑灭六国)
  '韩守将·冯亭', '赵大将·司马尚', '燕大将·剧辛', '燕太傅·鞠武', '魏将·龙贾',
  '楚大将·景阳', '楚上柱国·项燕', '齐相·后胜', '齐大将·颜聚', '吴越剑客·庆忌',
  // Stages 41-50 (皇图终章)
  '楚大将·屈丐', '魏大将·晋鄙', '赵武安君·李牧', '燕太子·姬丹', '齐名将·匡章',
  '秦老将·王翦', '秦名将·王贲', '楚名将·昭睢', '六国合纵长·苏秦', '六国大元帅·庞煖'
];

export const TOTAL_CAMPAIGN_STAGES = 50;
export const BATTLE_ROLE_LABELS = { defend: '守城御敌', siege: '大军攻城', grand_battle: '双向大型攻防会战' };
const roles = ['defend', 'siege', 'grand_battle'] as const;
const era = ['列国争锋', '列国鏖战', '秦灭六国', '统一终章 · 演义'];
const mission = {
  defend: '守住王城，从高台截击沿道路逼近的敌军，伺机拔除敌垒。',
  siege: '沿道路推进冲车和井阑，突破敌军弩手据守的城门。',
  grand_battle: '敌军多路压境并以投石车轰击王城，留兵守城，同时攻破敌垒。'
};

export const BASE_CAMPAIGNS: CampaignStage[] = [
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
      bossName: EXPANSION_BOSS_NAMES[progress - 1] ?? `战国名将·${name}`,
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
