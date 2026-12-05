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

export function getAutoDraftSeconds(stage: CampaignStage, speed: number): number {
  return stage.pacing ? Math.max(1, Math.floor(stage.pacing.draftSeconds / speed)) : 6;
}
