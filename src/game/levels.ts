import handcraftedData from '../../data/level-scripts.json';
import chapterOneData from '../../data/chapter-one-mechanics.json';
import milestoneData from '../../data/milestone-dialogue.json';
import { BASE_CAMPAIGNS, type CampaignCampSpec, type CampaignStage } from './campaignTemplates.ts';
import type { DialogueLine } from './dialogue.ts';
import type { EnemyArchetype } from './war3dEngine.ts';

type Voice = 'baiqi' | 'sunbin' | 'advisor' | 'enemy';
type LineSpec = readonly [Voice, string];

interface WaveScript {
  formation: readonly (readonly [roadId: string, unit: Exclude<EnemyArchetype, 'boss'>])[];
  bossRoads?: readonly string[];
  alert?: LineSpec;
}

interface BarrelPlacement {
  id: string;
  x: number;
  z: number;
}

export interface StageTrapSpec {
  id: 'hangu_boulders' | 'gudu_sluice' | 'road_caltrops' | 'flare_signal' | 'hearth_overdrive' | 'war_drum_rally';
  name: string;
  label: string;
  cooldown: number;
  roadId?: string;
}

export type ChapterMechanic = 'sappers' | 'night_fog' | 'frost_chill' | 'coalition';

interface HandcraftedLevel extends Partial<Pick<CampaignStage, 'eraYear' | 'bossName'>> {
  name: string;
  subtitle: string;
  camps?: Readonly<Partial<Record<string, Pick<CampaignCampSpec, 'name' | 'factionShort' | 'color'>>>>;
  preBattle: readonly LineSpec[];
  waves: readonly WaveScript[];
  stageTrap?: StageTrapSpec;
  barrels?: readonly BarrelPlacement[];
  supplyCut?: { multiplier: number; announcement: string; line: LineSpec };
  victory: LineSpec;
  defeat: LineSpec;
}

export interface LevelNarrativeConfig {
  mechanic?: ChapterMechanic;
  pre_battle: readonly DialogueLine[];
  wave_alert: Readonly<Partial<Record<number, DialogueLine>>>;
  keep_alert: DialogueLine;
  victory: DialogueLine;
  defeat: DialogueLine;
  waves: readonly WaveScript[];
  stageTrap?: StageTrapSpec;
  barrels: readonly BarrelPlacement[];
  supplyCut?: { multiplier: number; line: DialogueLine };
}

const chapterOne = chapterOneData as Readonly<Partial<Record<number, { mechanic: ChapterMechanic; stageTrap: StageTrapSpec }>>>;
const handcrafted = handcraftedData as unknown as Readonly<Partial<Record<number, HandcraftedLevel>>>;
const milestones = milestoneData as unknown as Readonly<Partial<Record<number, {
  preBattle: readonly [LineSpec, LineSpec];
  bossWave: LineSpec;
}>>>;
const tacticalAdvice = {
  defend: '先架高弩扼住官道，再遣兵拔营。',
  siege: '集冲车沿大道进兵，先破最薄一营。',
  grand_battle: '留一队守城，余部合兵攻敌一翼。'
} satisfies Record<CampaignStage['battleRole'], string>;

export function applyLevelSetting(stage: CampaignStage): CampaignStage {
  const script = handcrafted[stage.id];
  if (!script) return stage;
  return {
    ...stage,
    name: script.name,
    subtitle: script.subtitle,
    eraYear: script.eraYear ?? stage.eraYear,
    bossName: script.bossName ?? stage.bossName,
    camps: script.camps ? stage.camps.map(camp => ({ ...camp, ...script.camps?.[camp.roadId] })) : stage.camps
  };
}

const TRAP_PRESETS: Readonly<Record<StageTrapSpec['id'], StageTrapSpec>> = {
  hangu_boulders: { id: 'hangu_boulders', name: '高崖滚石', label: '🪨 放滚石', cooldown: 18, roadId: 'road_north' },
  gudu_sluice: { id: 'gudu_sluice', name: '开闸水攻', label: '🌊 开闸水攻', cooldown: 20, roadId: 'road_north' },
  road_caltrops: { id: 'road_caltrops', name: '设拒马', label: '🚧 设拒马', cooldown: 18 },
  flare_signal: { id: 'flare_signal', name: '烽火照明', label: '🔥 烽火照明', cooldown: 20 },
  hearth_overdrive: { id: 'hearth_overdrive', name: '燃炉驱寒', label: '🔥 燃炉驱寒', cooldown: 18 },
  war_drum_rally: { id: 'war_drum_rally', name: '擂战鼓', label: '🥁 擂战鼓', cooldown: 20 }
};

function resolveChapterMechanic(stage: CampaignStage): { mechanic?: ChapterMechanic; stageTrap?: StageTrapSpec } | undefined {
  if (chapterOne[stage.id]) return chapterOne[stage.id];
  if (stage.id <= 10) return undefined;
  const idx = ((stage.id - 1) % 10) + 1;
  const waterOrDryTrap = (fallback: StageTrapSpec = TRAP_PRESETS.hangu_boulders): StageTrapSpec =>
    stage.hasRiver ? TRAP_PRESETS.gudu_sluice : (stage.sceneArchetype === 'xianyang' ? TRAP_PRESETS.road_caltrops : fallback);

  if (idx === 10) return { mechanic: 'coalition', stageTrap: TRAP_PRESETS.war_drum_rally };
  if (stage.chapter === 2) {
    if (idx === 1 || idx === 4 || idx === 7) return { stageTrap: TRAP_PRESETS.hangu_boulders };
    if (idx === 2 || idx === 5 || idx === 8) return { mechanic: 'sappers', stageTrap: TRAP_PRESETS.road_caltrops };
    return { mechanic: 'night_fog', stageTrap: TRAP_PRESETS.flare_signal };
  }
  if (stage.chapter === 3) {
    if (idx === 3 || idx === 4 || idx === 6 || idx === 8) return { stageTrap: waterOrDryTrap(TRAP_PRESETS.hangu_boulders) };
    return { mechanic: 'frost_chill', stageTrap: TRAP_PRESETS.hearth_overdrive };
  }
  if (stage.chapter === 4) {
    if (idx === 1 || idx === 4 || idx === 7) return { stageTrap: waterOrDryTrap(TRAP_PRESETS.hangu_boulders) };
    if (idx === 2 || idx === 5 || idx === 8) return { mechanic: 'night_fog', stageTrap: TRAP_PRESETS.flare_signal };
    return { mechanic: 'sappers', stageTrap: TRAP_PRESETS.road_caltrops };
  }
  // Chapter 5: Imperial Xianyang siege rotation
  if (idx === 1 || idx === 4 || idx === 7) return { mechanic: 'sappers', stageTrap: TRAP_PRESETS.road_caltrops };
  if (idx === 2 || idx === 5 || idx === 8) return { mechanic: 'night_fog', stageTrap: TRAP_PRESETS.flare_signal };
  return { mechanic: 'frost_chill', stageTrap: TRAP_PRESETS.hearth_overdrive };
}

const EXPANSION_BARREL_STAGES = new Set([6, 12, 16, 24, 28, 34, 38, 44, 48]);
const EXPANSION_SUPPLY_STAGES = new Set([13, 19, 25, 31, 39, 45]);

function buildRoadBarrels(stage: CampaignStage): BarrelPlacement[] {
  if (!EXPANSION_BARREL_STAGES.has(stage.id)) return [];
  const placements: BarrelPlacement[] = [];
  for (let i = 0; i < Math.min(2, stage.camps.length); i++) {
    const camp = stage.camps[i];
    const wps = camp.waypoints;
    if (wps.length < 3) continue;
    const mid = wps[Math.floor(wps.length / 2)];
    const prev = wps[Math.max(0, Math.floor(wps.length / 2) - 1)];
    const wx = ((mid.x + prev.x) * 0.5 - 11.5) * 2;
    const wz = ((mid.y + prev.y) * 0.5 - 11.5) * 2;
    placements.push(
      { id: `oil-${stage.id}-${i}-a`, x: Number(wx.toFixed(1)), z: Number(wz.toFixed(1)) },
      { id: `oil-${stage.id}-${i}-b`, x: Number(((mid.x - 11.5) * 2).toFixed(1)), z: Number(((mid.y - 11.5) * 2).toFixed(1)) }
    );
  }
  return placements;
}

function buildLevelScript(stage: CampaignStage): LevelNarrativeConfig {
  const script = handcrafted[stage.id];
  const { name } = stage;
  const milestone = milestones[stage.id];
  const voices = {
    baiqi: { speaker: '白起', title: '秦军主将', portrait: './assets/general-baiqi.webp?v=6.0.0', tone: 'ally' },
    sunbin: { speaker: '孙膑', title: '齐军军师', portrait: './assets/general-sunbin.webp?v=6.0.0', tone: 'ally' },
    advisor: { speaker: '军师', title: '中军参谋', portrait: './assets/dialogue-banner-seal.svg', tone: 'advisor' },
    enemy: { speaker: stage.bossName, title: '敌军统帅', portrait: './assets/dialogue-banner-seal.svg', tone: 'enemy' }
  } satisfies Record<Voice, Omit<DialogueLine, 'text'>>;
  const line = ([voice, text]: LineSpec): DialogueLine => ({ ...voices[voice], text });
  const milestoneOpening = milestone?.preBattle.map(([voice, text], index): LineSpec =>
    [voice, index === 0 ? `${stage.eraYear}·${name}，${stage.bossName}列阵。 ${text}` : text]);
  const bespoke = resolveChapterMechanic(stage);
  const waves = script?.waves ?? [];
  const waveAlerts: Partial<Record<number, DialogueLine>> = {};
  for (const [index, wave] of waves.entries()) {
    if (wave.alert) waveAlerts[index + 1] = line(wave.alert);
  }
  if (!script) waveAlerts[stage.id >= 8 ? 2 : 3] = line(milestone?.bossWave ?? ['enemy', `诸军听令！合兵一处，夺下${name}！`]);
  return {
    pre_battle: (script?.preBattle ?? milestoneOpening ?? [
      ['advisor', `${stage.eraYear}，${name}烽烟骤起。敌将${stage.bossName}已列阵。`],
      ['advisor', tacticalAdvice[stage.battleRole]]
    ] satisfies LineSpec[]).map(line),
    wave_alert: waveAlerts,
    keep_alert: line(['advisor', '城垣将倾！速召游骑回援，先斩攻城军。']),
    victory: line(script?.victory ?? ['advisor', `${name}一役既定，敌旌尽卷。此战当载入军书。`]),
    defeat: line(script?.defeat ?? ['advisor', `${name}失守。整军再至，${tacticalAdvice[stage.battleRole]}`]),
    waves,
    mechanic: bespoke?.mechanic,
    stageTrap: script?.stageTrap ?? bespoke?.stageTrap,
    barrels: script?.barrels ?? buildRoadBarrels(stage),
    supplyCut: script?.supplyCut
      ? {
          multiplier: script.supplyCut.multiplier,
          line: { ...line(script.supplyCut.line), title: script.supplyCut.announcement }
        }
      : EXPANSION_SUPPLY_STAGES.has(stage.id)
        ? {
            multiplier: 0.78,
            line: {
              ...line(['advisor', `${name}敌军辎重车已被截断，敌全军士气受挫、攻防下降！`]),
              title: '🔥 断敌粮道！敌军攻防 -22%！'
            }
          }
        : undefined
  };
}

export const LEVEL_SCRIPTS: Readonly<Record<number, LevelNarrativeConfig>> =
  Object.fromEntries(BASE_CAMPAIGNS.map(stage => [stage.id, buildLevelScript(applyLevelSetting(stage))]));
