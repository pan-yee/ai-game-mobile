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
  id: number; // 1..10
  name: string;
  eraYear: string;
  subtitle: string;
  bossName: string;
  difficulty: '初阵' | '精锐' | '险关' | '绝战' | '终章';
  startGold: number;
  enemyHpScale: number;
  enemyAtkScale: number;
  waveBaseCount: number;
  rewardJade: number;
  hasRiver: boolean;
  theme: BiomeTheme;
  camps: CampaignCampSpec[];
  pads: CampaignPadSpec[];
}

// ==================== 7 DISTINCT 3D BIOME PALETTES (0 KB EXTRA DOWNLOAD!) ====================
const BIOME_SPRING: BiomeTheme = {
  name: '关中春原',
  skyBg: '#346a2e',
  groundColor: '#5fa34b',
  forestColor: '#447f38',
  courtColor: '#d4be8a',
  courtRimColor: '#998256',
  roadColor: '#cbb480',
  roadRimColor: '#9c865b',
  waterColor: '#2e9ec2',
  waterBankColor: '#a9956b',
  hillRockColor: '#8f8470',
  hillCapColor: '#cbb789',
  grassColors: ['#4c8e3c', '#72bc57', '#3f7f34', '#82c865'],
  hemiSky: '#dff1ff',
  hemiGround: '#55703a',
  hemiIntensity: 0.97,
  sunColor: '#fff1d6',
  sunIntensity: 3.2
};

const BIOME_AUTUMN: BiomeTheme = {
  name: '马陵金秋',
  skyBg: '#5c3c24',
  groundColor: '#9b7b3c',
  forestColor: '#755327',
  courtColor: '#dec592',
  courtRimColor: '#a3824d',
  roadColor: '#d2b47c',
  roadRimColor: '#9c7d4d',
  waterColor: '#3a8aa3',
  waterBankColor: '#ad8d5c',
  hillRockColor: '#7d6754',
  hillCapColor: '#c9a675',
  grassColors: ['#b88435', '#cf9c42', '#9e622b', '#d9a94e'],
  hemiSky: '#ffe8c2',
  hemiGround: '#6e4e2a',
  hemiIntensity: 0.95,
  sunColor: '#ffd494',
  sunIntensity: 3.1
};

const BIOME_COAST: BiomeTheme = {
  name: '即墨金沙',
  skyBg: '#2e6a73',
  groundColor: '#c7b075',
  forestColor: '#9e8a52',
  courtColor: '#e2d1a3',
  courtRimColor: '#b09866',
  roadColor: '#d6c18b',
  roadRimColor: '#a68e5c',
  waterColor: '#1f8db8',
  waterBankColor: '#d6c596',
  hillRockColor: '#99876e',
  hillCapColor: '#d9c698',
  grassColors: ['#8fa64b', '#a8ba56', '#7a913d', '#b8c464'],
  hemiSky: '#e0f7ff',
  hemiGround: '#82714a',
  hemiIntensity: 1.02,
  sunColor: '#fff6de',
  sunIntensity: 3.06
};

const BIOME_SNOW: BiomeTheme = {
  name: '太行雪岭',
  skyBg: '#4c6578',
  groundColor: '#d6e4ee',
  forestColor: '#aec4d4',
  courtColor: '#e8eff5',
  courtRimColor: '#9ab0c2',
  roadColor: '#c7d3dc',
  roadRimColor: '#8ea2b3',
  waterColor: '#48a4c9',
  waterBankColor: '#b8ccd9',
  hillRockColor: '#768899',
  hillCapColor: '#e2edf5',
  grassColors: ['#9eb8c7', '#b8d0de', '#7c99ab', '#cde0eb'],
  hemiSky: '#eef7ff',
  hemiGround: '#6c8094',
  hemiIntensity: 0.93,
  sunColor: '#fff7eb',
  sunIntensity: 2.98
};

const BIOME_DUSK: BiomeTheme = {
  name: '长平赤土',
  skyBg: '#5d6b75',
  groundColor: '#9d8c72',
  forestColor: '#58675c',
  courtColor: '#c5b494',
  courtRimColor: '#8e806b',
  roadColor: '#b8a482',
  roadRimColor: '#97846c',
  waterColor: '#63889a',
  waterBankColor: '#8e8d80',
  hillRockColor: '#68727a',
  hillCapColor: '#a8a7a0',
  grassColors: ['#5b6f52', '#70825b', '#877a58', '#4f6349'],
  hemiSky: '#d6e3ee',
  hemiGround: '#5d5a52',
  hemiIntensity: 1.05,
  sunColor: '#ffdfad',
  sunIntensity: 2.9
};

const BIOME_IMPERIAL_FINAL: BiomeTheme = {
  name: '咸阳帝都·终战',
  skyBg: '#33291d',
  groundColor: '#6b7d42',
  forestColor: '#48592b',
  courtColor: '#e3ca8a',
  courtRimColor: '#a68642',
  roadColor: '#d4b872',
  roadRimColor: '#997d3d',
  waterColor: '#2d8aa8',
  waterBankColor: '#b89f63',
  hillRockColor: '#786852',
  hillCapColor: '#d9bc79',
  grassColors: ['#637d39', '#829c46', '#4f662b', '#9cb352'],
  hemiSky: '#ffe7b8',
  hemiGround: '#54442a',
  hemiIntensity: 1,
  sunColor: '#ffd985',
  sunIntensity: 3.25
};

// Standard 10-pad template + strategic variants
const STD_PADS: CampaignPadSpec[] = [
  { id: 'pad_nw_hill', name: '崤山西高台', gx: 7, gy: 7, elevation: 3, allowedKinds: ['crossbow', 'catapult', 'beacon', 'ballista', 'flamethrower'] },
  { id: 'pad_ne_hill', name: '太行东高台', gx: 16, gy: 7, elevation: 3, allowedKinds: ['crossbow', 'catapult', 'beacon', 'ballista', 'flamethrower'] },
  { id: 'pad_se_hill', name: '武关南高台', gx: 16, gy: 16, elevation: 3, allowedKinds: ['crossbow', 'catapult', 'beacon', 'ballista', 'flamethrower'] },
  { id: 'pad_sw_hill', name: '函谷前高台', gx: 7, gy: 16, elevation: 3, allowedKinds: ['crossbow', 'catapult', 'beacon', 'ballista', 'flamethrower'] },
  { id: 'pad_n_gate', name: '北关校场', gx: 11, gy: 7, elevation: 2, allowedKinds: ['barracks', 'crossbow', 'catapult', 'beacon', 'flamethrower'] },
  { id: 'pad_e_gate', name: '东关兵营', gx: 16, gy: 12, elevation: 2, allowedKinds: ['barracks', 'crossbow', 'catapult', 'beacon', 'flamethrower'] },
  { id: 'pad_s_gate', name: '南门校场', gx: 12, gy: 16, elevation: 2, allowedKinds: ['barracks', 'crossbow', 'farm', 'flamethrower'] },
  { id: 'pad_w_farm', name: '关中屯田·西', gx: 7, gy: 11, elevation: 1, allowedKinds: ['farm', 'barracks', 'crossbow'] },
  { id: 'pad_nw_farm', name: '渭水良田·北', gx: 9, gy: 14, elevation: 1, allowedKinds: ['farm', 'crossbow'] },
  { id: 'pad_se_farm', name: '河东屯田·东', gx: 14, gy: 14, elevation: 1, allowedKinds: ['farm', 'barracks'] }
];

const FOUR_FRONT_PADS: CampaignPadSpec[] = [
  { id: 'pad_nw_hill', name: '西北箭崖', gx: 7, gy: 7, elevation: 3, allowedKinds: ['crossbow', 'catapult', 'beacon', 'ballista', 'flamethrower'] },
  { id: 'pad_ne_hill', name: '东北炮台', gx: 16, gy: 7, elevation: 3, allowedKinds: ['crossbow', 'catapult', 'beacon', 'ballista', 'flamethrower'] },
  { id: 'pad_se_hill', name: '东南烽台', gx: 16, gy: 16, elevation: 3, allowedKinds: ['crossbow', 'catapult', 'beacon', 'ballista', 'flamethrower'] },
  { id: 'pad_sw_hill', name: '西南高堡', gx: 7, gy: 16, elevation: 3, allowedKinds: ['crossbow', 'catapult', 'beacon', 'ballista', 'flamethrower'] },
  { id: 'pad_n_gate', name: '北门重营', gx: 11, gy: 7, elevation: 2, allowedKinds: ['barracks', 'crossbow', 'catapult', 'beacon', 'flamethrower'] },
  { id: 'pad_e_gate', name: '东门重营', gx: 16, gy: 11, elevation: 2, allowedKinds: ['barracks', 'crossbow', 'catapult', 'beacon', 'flamethrower'] },
  { id: 'pad_s_gate', name: '南门重营', gx: 12, gy: 16, elevation: 2, allowedKinds: ['barracks', 'crossbow', 'catapult', 'beacon', 'flamethrower'] },
  { id: 'pad_w_gate', name: '西门重营', gx: 7, gy: 12, elevation: 2, allowedKinds: ['barracks', 'crossbow', 'farm', 'flamethrower'] },
  { id: 'pad_in_farm1', name: '内城粮仓·北', gx: 9, gy: 9, elevation: 1, allowedKinds: ['farm', 'crossbow'] },
  { id: 'pad_in_farm2', name: '内城粮仓·南', gx: 14, gy: 14, elevation: 1, allowedKinds: ['farm', 'barracks'] }
];

// Reusable validated Wardspire paths (strictly orthogonal steps, within 0..23)
const PATH_NORTH = [
  { x: 3, y: 3 },
  { x: 9, y: 3 },
  { x: 9, y: 9 },
  { x: 11, y: 9 },
  { x: 11, y: 11 }
];
const PATH_EAST = [
  { x: 20, y: 4 },
  { x: 20, y: 11 },
  { x: 14, y: 11 },
  { x: 14, y: 12 },
  { x: 12, y: 12 }
];
const PATH_SOUTH = [
  { x: 19, y: 20 },
  { x: 12, y: 20 },
  { x: 12, y: 14 },
  { x: 11, y: 14 },
  { x: 11, y: 12 }
];
const PATH_WEST = [
  { x: 3, y: 19 },
  { x: 3, y: 12 },
  { x: 9, y: 12 },
  { x: 9, y: 11 },
  { x: 11, y: 11 }
];

export const CAMPAIGNS_10: readonly CampaignStage[] = [
  {
    id: 1,
    sceneArchetype: 'hangu',
    name: '函谷初试',
    eraYear: '前361年',
    subtitle: '商鞅初入秦，魏韩两路前哨试探函谷关，先筑高台连弩稳守反推！',
    bossName: '魏将·公孙痤',
    difficulty: '初阵',
    startGold: 52,
    enemyHpScale: 0.88,
    enemyAtkScale: 0.85,
    waveBaseCount: 6,
    rewardJade: 120,
    hasRiver: true,
    theme: BIOME_SPRING,
    pads: STD_PADS,
    camps: [
      {
        id: 'camp_wei',
        name: '魏军河西前哨',
        factionShort: '魏',
        color: 0xd9a13b,
        roadId: 'road_north',
        gx: 3,
        gy: 3,
        hp: 360,
        waypoints: PATH_NORTH,
        preferredUnit: 'infantry'
      },
      {
        id: 'camp_han',
        name: '韩军劲弩营',
        factionShort: '韩',
        color: 0x3da8b8,
        roadId: 'road_east',
        gx: 20,
        gy: 4,
        hp: 380,
        waypoints: PATH_EAST,
        preferredUnit: 'cavalry'
      }
    ]
  },
  {
    id: 2,
    sceneArchetype: 'hangu',
    name: '桂陵围魏',
    eraYear: '前353年',
    subtitle: '庞涓率魏武卒三路合围，善用「围魏救赵」直捣敌营与高台重炮！',
    bossName: '魏主将·庞涓',
    difficulty: '初阵',
    startGold: 50,
    enemyHpScale: 1.0,
    enemyAtkScale: 0.95,
    waveBaseCount: 7,
    rewardJade: 150,
    hasRiver: true,
    theme: BIOME_SPRING,
    pads: STD_PADS,
    camps: [
      {
        id: 'camp_zhao',
        name: '魏北武卒营',
        factionShort: '魏',
        color: 0xd9a13b,
        roadId: 'road_north',
        gx: 3,
        gy: 3,
        hp: 450,
        waypoints: PATH_NORTH,
        preferredUnit: 'heavy'
      },
      {
        id: 'camp_wei',
        name: '魏东轻骑营',
        factionShort: '魏',
        color: 0x3b8ed9,
        roadId: 'road_east',
        gx: 20,
        gy: 4,
        hp: 460,
        waypoints: PATH_EAST,
        preferredUnit: 'cavalry'
      },
      {
        id: 'camp_chu',
        name: '魏南辎重营',
        factionShort: '魏',
        color: 0xc95238,
        roadId: 'road_south',
        gx: 19,
        gy: 20,
        hp: 480,
        waypoints: PATH_SOUTH,
        preferredUnit: 'infantry'
      }
    ]
  },
  {
    id: 3,
    sceneArchetype: 'maling',
    name: '马陵伏击',
    eraYear: '前342年',
    subtitle: '金秋峡谷万弩齐发！四座 z=3 绝壁高台居高临下，迎击魏军铁骑突袭。',
    bossName: '魏帅·太子申',
    difficulty: '精锐',
    startGold: 54,
    enemyHpScale: 1.12,
    enemyAtkScale: 1.05,
    waveBaseCount: 8,
    rewardJade: 180,
    hasRiver: true,
    theme: BIOME_AUTUMN,
    pads: STD_PADS,
    camps: [
      {
        id: 'camp_ml_n',
        name: '马陵北先锋营',
        factionShort: '魏',
        color: 0xe09f3e,
        roadId: 'road_north',
        gx: 3,
        gy: 3,
        hp: 520,
        waypoints: PATH_NORTH,
        preferredUnit: 'cavalry'
      },
      {
        id: 'camp_ml_e',
        name: '马陵东重甲营',
        factionShort: '魏',
        color: 0x9e4b3a,
        roadId: 'road_east',
        gx: 20,
        gy: 4,
        hp: 550,
        waypoints: PATH_EAST,
        preferredUnit: 'heavy'
      },
      {
        id: 'camp_ml_s',
        name: '马陵南车阵营',
        factionShort: '魏',
        color: 0xc95238,
        roadId: 'road_south',
        gx: 19,
        gy: 20,
        hp: 560,
        waypoints: PATH_SOUTH,
        preferredUnit: 'chariot'
      }
    ]
  },
  {
    id: 4,
    sceneArchetype: 'coast',
    name: '即墨火牛',
    eraYear: '前279年',
    subtitle: '田单孤城反攻！胶东金沙海岸迎战燕军铁骑，火牛与火攻计大放异彩！',
    bossName: '燕大将·骑劫',
    difficulty: '精锐',
    startGold: 56,
    enemyHpScale: 1.24,
    enemyAtkScale: 1.12,
    waveBaseCount: 9,
    rewardJade: 210,
    hasRiver: true,
    theme: BIOME_COAST,
    pads: STD_PADS,
    camps: [
      {
        id: 'camp_yan_n',
        name: '燕军北海营',
        factionShort: '燕',
        color: 0x3b86c4,
        roadId: 'road_north',
        gx: 3,
        gy: 3,
        hp: 600,
        waypoints: PATH_NORTH,
        preferredUnit: 'cavalry'
      },
      {
        id: 'camp_yan_e',
        name: '燕军攻城营',
        factionShort: '燕',
        color: 0x456990,
        roadId: 'road_east',
        gx: 20,
        gy: 4,
        hp: 630,
        waypoints: PATH_EAST,
        preferredUnit: 'chariot'
      },
      {
        id: 'camp_yan_s',
        name: '燕军中军大寨',
        factionShort: '燕',
        color: 0x2f5a87,
        roadId: 'road_south',
        gx: 19,
        gy: 20,
        hp: 660,
        waypoints: PATH_SOUTH,
        preferredUnit: 'heavy'
      }
    ]
  },
  {
    id: 5,
    sceneArchetype: 'maling',
    name: '五国伐齐',
    eraYear: '前284年',
    subtitle: '乐毅统率燕赵韩魏四面压境！首场 4 路合围大战，考验屯田与兵营反推节奏。',
    bossName: '昌国君·乐毅',
    difficulty: '险关',
    startGold: 62,
    enemyHpScale: 1.35,
    enemyAtkScale: 1.18,
    waveBaseCount: 9,
    rewardJade: 260,
    hasRiver: false,
    theme: BIOME_AUTUMN,
    pads: FOUR_FRONT_PADS,
    camps: [
      {
        id: 'camp_5_n',
        name: '燕军主帅营',
        factionShort: '燕',
        color: 0x3a7ca5,
        roadId: 'road_north',
        gx: 3,
        gy: 3,
        hp: 660,
        waypoints: PATH_NORTH,
        preferredUnit: 'bannerman'
      },
      {
        id: 'camp_5_e',
        name: '赵军胡骑营',
        factionShort: '赵',
        color: 0x2fa4b8,
        roadId: 'road_east',
        gx: 20,
        gy: 4,
        hp: 660,
        waypoints: PATH_EAST,
        preferredUnit: 'cavalry'
      },
      {
        id: 'camp_5_s',
        name: '魏军武卒营',
        factionShort: '魏',
        color: 0xd9a13b,
        roadId: 'road_south',
        gx: 19,
        gy: 20,
        hp: 680,
        waypoints: PATH_SOUTH,
        preferredUnit: 'heavy'
      },
      {
        id: 'camp_5_w',
        name: '韩军劲弩营',
        factionShort: '韩',
        color: 0x8e5cb8,
        roadId: 'road_west',
        gx: 3,
        gy: 19,
        hp: 650,
        waypoints: PATH_WEST,
        preferredUnit: 'archer'
      }
    ]
  },
  {
    id: 6,
    sceneArchetype: 'changping',
    name: '伊阙血战',
    eraYear: '前293年',
    subtitle: '白起扬威之战！青石河谷重甲与战车并进，以烽火减速阵+霹雳车轰穿敌阵！',
    bossName: '联军帅·公孙喜',
    difficulty: '险关',
    startGold: 64,
    enemyHpScale: 1.48,
    enemyAtkScale: 1.25,
    waveBaseCount: 10,
    rewardJade: 300,
    hasRiver: true,
    theme: BIOME_DUSK,
    pads: STD_PADS,
    camps: [
      {
        id: 'camp_yq_n',
        name: '韩军伊阙北营',
        factionShort: '韩',
        color: 0x7e54a8,
        roadId: 'road_north',
        gx: 3,
        gy: 3,
        hp: 760,
        waypoints: PATH_NORTH,
        preferredUnit: 'heavy'
      },
      {
        id: 'camp_yq_e',
        name: '魏军东山大营',
        factionShort: '魏',
        color: 0xd9a13b,
        roadId: 'road_east',
        gx: 20,
        gy: 4,
        hp: 790,
        waypoints: PATH_EAST,
        preferredUnit: 'chariot'
      },
      {
        id: 'camp_yq_s',
        name: '联军南门重寨',
        factionShort: '联',
        color: 0xc94238,
        roadId: 'road_south',
        gx: 19,
        gy: 20,
        hp: 820,
        waypoints: PATH_SOUTH,
        preferredUnit: 'heavy'
      }
    ]
  },
  {
    id: 7,
    sceneArchetype: 'snow_pass',
    name: '阏与奇袭',
    eraYear: '前269年',
    subtitle: '太行雪岭冰原鏖战！大雪封山敌骑疾驰，高台连弩与急行军反攻决胜负！',
    bossName: '强秦将·胡伤',
    difficulty: '险关',
    startGold: 66,
    enemyHpScale: 1.62,
    enemyAtkScale: 1.32,
    waveBaseCount: 11,
    rewardJade: 340,
    hasRiver: true,
    theme: BIOME_SNOW,
    pads: STD_PADS,
    camps: [
      {
        id: 'camp_yy_n',
        name: '雪岭北铁骑营',
        factionShort: '秦',
        color: 0x3b4856,
        roadId: 'road_north',
        gx: 3,
        gy: 3,
        hp: 860,
        waypoints: PATH_NORTH,
        preferredUnit: 'cavalry'
      },
      {
        id: 'camp_yy_e',
        name: '冰河东锐士营',
        factionShort: '秦',
        color: 0x5c2e2e,
        roadId: 'road_east',
        gx: 20,
        gy: 4,
        hp: 890,
        waypoints: PATH_EAST,
        preferredUnit: 'heavy'
      },
      {
        id: 'camp_yy_s',
        name: '太行南攻城营',
        factionShort: '秦',
        color: 0x7d3529,
        roadId: 'road_south',
        gx: 19,
        gy: 20,
        hp: 920,
        waypoints: PATH_SOUTH,
        preferredUnit: 'chariot'
      }
    ]
  },
  {
    id: 8,
    sceneArchetype: 'changping',
    name: '长平决战',
    eraYear: '前260年',
    subtitle: '丹水赤土四十万大军生死决！四座大营连番猛攻，请尽施三十六计与典故羁绊！',
    bossName: '马服子·赵括',
    difficulty: '绝战',
    startGold: 72,
    enemyHpScale: 1.78,
    enemyAtkScale: 1.4,
    waveBaseCount: 11,
    rewardJade: 400,
    hasRiver: false,
    theme: BIOME_DUSK,
    pads: FOUR_FRONT_PADS,
    camps: [
      {
        id: 'camp_cp_n',
        name: '赵军丹水北垒',
        factionShort: '赵',
        color: 0x2fa4b8,
        roadId: 'road_north',
        gx: 3,
        gy: 3,
        hp: 950,
        waypoints: PATH_NORTH,
        preferredUnit: 'cavalry'
      },
      {
        id: 'camp_cp_e',
        name: '赵军百里石长城',
        factionShort: '赵',
        color: 0x2e8296,
        roadId: 'road_east',
        gx: 20,
        gy: 4,
        hp: 980,
        waypoints: PATH_EAST,
        preferredUnit: 'heavy'
      },
      {
        id: 'camp_cp_s',
        name: '赵军战车大营',
        factionShort: '赵',
        color: 0xd9563b,
        roadId: 'road_south',
        gx: 19,
        gy: 20,
        hp: 1020,
        waypoints: PATH_SOUTH,
        preferredUnit: 'chariot'
      },
      {
        id: 'camp_cp_w',
        name: '赵军粮道大寨',
        factionShort: '赵',
        color: 0xd99e3b,
        roadId: 'road_west',
        gx: 3,
        gy: 19,
        hp: 950,
        waypoints: PATH_WEST,
        preferredUnit: 'cavalry'
      }
    ]
  },
  {
    id: 9,
    sceneArchetype: 'xianyang',
    name: '邯郸保卫',
    eraYear: '前258年',
    subtitle: '冰原孤城血战！信陵君窃符救赵前夕，四面强敌重压，守城反击缺一不可！',
    bossName: '秦大将·王龁',
    difficulty: '绝战',
    startGold: 76,
    enemyHpScale: 1.95,
    enemyAtkScale: 1.48,
    waveBaseCount: 12,
    rewardJade: 480,
    hasRiver: false,
    theme: BIOME_IMPERIAL_FINAL,
    pads: FOUR_FRONT_PADS,
    camps: [
      {
        id: 'camp_hd_n',
        name: '秦北虎狼营',
        factionShort: '秦',
        color: 0x3b4856,
        roadId: 'road_north',
        gx: 3,
        gy: 3,
        hp: 1120,
        waypoints: PATH_NORTH,
        preferredUnit: 'heavy'
      },
      {
        id: 'camp_hd_e',
        name: '秦东铁鹰营',
        factionShort: '秦',
        color: 0xb83529,
        roadId: 'road_east',
        gx: 20,
        gy: 4,
        hp: 1150,
        waypoints: PATH_EAST,
        preferredUnit: 'cavalry'
      },
      {
        id: 'camp_hd_s',
        name: '秦南冲车营',
        factionShort: '秦',
        color: 0x8f2c24,
        roadId: 'road_south',
        gx: 19,
        gy: 20,
        hp: 1180,
        waypoints: PATH_SOUTH,
        preferredUnit: 'chariot'
      },
      {
        id: 'camp_hd_w',
        name: '秦西强弩营',
        factionShort: '秦',
        color: 0x5c4738,
        roadId: 'road_west',
        gx: 3,
        gy: 19,
        hp: 1120,
        waypoints: PATH_WEST,
        preferredUnit: 'heavy'
      }
    ]
  },
  {
    id: 10,
    sceneArchetype: 'xianyang',
    name: '合纵终战·一统天下',
    eraYear: '前241年',
    subtitle: '六国合纵终极决战！四座六国总营齐压咸阳，荡平四营即铸就千古一帝霸业！',
    bossName: '六国盟主·春申君',
    difficulty: '终章',
    startGold: 84,
    enemyHpScale: 2.18,
    enemyAtkScale: 1.58,
    waveBaseCount: 13,
    rewardJade: 680,
    hasRiver: false,
    theme: BIOME_IMPERIAL_FINAL,
    pads: FOUR_FRONT_PADS,
    camps: [
      {
        id: 'camp_fin_zhao',
        name: '赵燕北路总营',
        factionShort: '赵',
        color: 0x2fa4b8,
        roadId: 'road_north',
        gx: 3,
        gy: 3,
        hp: 1320,
        waypoints: PATH_NORTH,
        preferredUnit: 'cavalry'
      },
      {
        id: 'camp_fin_wei',
        name: '魏韩东路总营',
        factionShort: '魏',
        color: 0xd9a13b,
        roadId: 'road_east',
        gx: 20,
        gy: 4,
        hp: 1360,
        waypoints: PATH_EAST,
        preferredUnit: 'ram'
      },
      {
        id: 'camp_fin_chu',
        name: '楚国南路王帐',
        factionShort: '楚',
        color: 0xc93829,
        roadId: 'road_south',
        gx: 19,
        gy: 20,
        hp: 1450,
        waypoints: PATH_SOUTH,
        preferredUnit: 'chariot'
      },
      {
        id: 'camp_fin_qi',
        name: '齐国西路援军营',
        factionShort: '齐',
        color: 0x7b52c9,
        roadId: 'road_west',
        gx: 3,
        gy: 19,
        hp: 1320,
        waypoints: PATH_WEST,
        preferredUnit: 'heavy'
      }
    ]
  }
];

export function getCampaignStage(levelId: number): CampaignStage {
  return CAMPAIGNS_10.find((s) => s.id === levelId) ?? CAMPAIGNS_10[0];
}
