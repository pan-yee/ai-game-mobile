export type StratagemCategory =
  | '胜战计'
  | '敌战计'
  | '攻战计'
  | '混战计'
  | '并战计'
  | '败战计';

export type StratagemEffectKind =
  | 'fire_storm'      // AoE blazing fire barrage + burn
  | 'raid_camp'       // Strike enemy camps directly + spawn friendly raiders
  | 'charm_turncoat'  // Turn enemies to fight their own allies
  | 'heal_fortify'    // Repair keep & grant armor + turret frenzy
  | 'gold_rain'       // Drop physical 3D coin shower & bonus loot multiplier
  | 'fear_slow'       // Panic/slow all enemies on field
  | 'summon_elite'    // Summon elite friendly Warring States guard squad
  | 'chain_bolt'      // Chain-lightning / arrow volley shredding multiple foes
  | 'boss_snipe'      // Massive single-target execution on highest-HP foe/camp
  | 'oxen_charge'     // Stampede of flaming 3D Fire Oxen knocking enemies back
  | 'tower_overdrive' // Double tower attack speed & hero attack frenzy
  | 'ward_shield';    // Invincible golden bronze shield around hero & keep

export interface StratagemModifiers {
  readonly keepShield?: boolean;
  readonly atkSpeedBonus?: number;
  readonly speedBonus?: number;
  readonly returnKeep?: boolean;
  readonly magnetCoins?: boolean;
  readonly towerRateMult?: number;
  readonly towerDmgBonus?: number;
  readonly allyDmgBonus?: number;
  readonly towerRangeBonus?: number;
  readonly critChanceBonus?: number;
  readonly critMult?: number;
  readonly armorPierce?: boolean;
  readonly vulnBonus?: number;
  readonly slowPct?: number;
  readonly knockback?: number;
  readonly stunSec?: number;
  readonly burnSec?: number;
  readonly sunderSec?: number;
  readonly boltCount?: number;
  readonly splashRadius?: number;
  readonly allCamps?: boolean;
  readonly delayReinforce?: number;
  readonly dropCoins?: number;
  readonly clearSabotage?: boolean;
  readonly knockbackNearKeep?: number;
  readonly heroAtkBonus?: number;
  readonly forceCounterAttack?: boolean;
  readonly spawnFireFields?: number;
  readonly hpMult?: number;
  readonly atkMult?: number;
}

export interface Stratagem36 {
  readonly index: number; // 1..36
  readonly id: string;
  readonly name: string;
  readonly category: StratagemCategory;
  readonly icon: string;
  readonly cost: number;
  readonly cooldown: number;
  readonly effectKind: StratagemEffectKind;
  readonly power: number;
  readonly duration: number;
  readonly quote: string;
  readonly desc: string;
  readonly mods?: StratagemModifiers;
}

export const STRATAGEMS_36: readonly Stratagem36[] = [
  // 第一套 · 胜战计 (1-6)
  {
    index: 1,
    id: 'mantian_guohai',
    name: '瞒天过海',
    category: '胜战计',
    icon: '🌫️',
    cost: 16,
    cooldown: 16,
    effectKind: 'ward_shield',
    power: 1.5,
    duration: 7,
    quote: '备周则意怠，常见则不疑。',
    desc: '主公与王城获得7秒金钟护体，无视伤害且攻速+40%'
  },
  {
    index: 2,
    id: 'weiwei_jiuzhao',
    name: '围魏救赵',
    category: '胜战计',
    icon: '🐎',
    cost: 22,
    cooldown: 20,
    effectKind: 'raid_camp',
    power: 160,
    duration: 8,
    quote: '共敌不如分敌，敌阳不如敌阴。',
    desc: '直捣敌方前哨大营造成巨额拆营伤害，并空降4名锐士奇袭'
  },
  {
    index: 3,
    id: 'jiedao_sharen',
    name: '借刀杀人',
    category: '胜战计',
    icon: '🗡️',
    cost: 24,
    cooldown: 22,
    effectKind: 'charm_turncoat',
    power: 5,
    duration: 9,
    quote: '敌已明，友未定，引友杀敌，不自出力。',
    desc: '策反最多5名强敌倒戈9秒，替你反杀敌军阵型'
  },
  {
    index: 4,
    id: 'yiyi_dailao',
    name: '以逸待劳',
    category: '胜战计',
    icon: '🏯',
    cost: 18,
    cooldown: 18,
    effectKind: 'heal_fortify',
    power: 180,
    duration: 9,
    quote: '困敌之势，不以战；损刚益柔。',
    desc: '抢修王城与所有防御塔恢复耐久，并令全塔攻速提升60%'
  },
  {
    index: 5,
    id: 'chenhuo_dajie',
    name: '趁火打劫',
    category: '胜战计',
    icon: '🔥',
    cost: 20,
    cooldown: 16,
    effectKind: 'fire_storm',
    power: 68,
    duration: 5,
    quote: '敌之害大，就势取利，刚决柔也。',
    desc: '降下漫天火雨焚烧敌阵，被焚杀的敌军双倍爆出黄金刀币'
  },
  {
    index: 6,
    id: 'shengdong_jixi',
    name: '声东击西',
    category: '胜战计',
    icon: '🥁',
    cost: 18,
    cooldown: 17,
    effectKind: 'fear_slow',
    power: 45,
    duration: 7,
    quote: '敌志乱萃，不虞，坤下兑上之象。',
    desc: '四面擂鼓扰乱敌心，全图敌军陷入混乱减速55%并受震伤'
  },

  // 第二套 · 敌战计 (7-12)
  {
    index: 7,
    id: 'wuzhong_shengyou',
    name: '无中生有',
    category: '敌战计',
    icon: '✨',
    cost: 20,
    cooldown: 18,
    effectKind: 'summon_elite',
    power: 5,
    duration: 14,
    quote: '诳也，非诳也，实其所诳也。',
    desc: '凭空幻化5名精锐战国死士参战，主动拦截敌军并反攻敌营'
  },
  {
    index: 8,
    id: 'andu_chencang',
    name: '暗度陈仓',
    category: '敌战计',
    icon: '⚡',
    cost: 22,
    cooldown: 19,
    effectKind: 'raid_camp',
    power: 195,
    duration: 6,
    quote: '示之以动，利其静而有主。',
    desc: '奇兵绕道偷袭血量最低的敌军大营，并掉落一地战利品刀币'
  },
  {
    index: 9,
    id: 'gean_guanhuo',
    name: '隔岸观火',
    category: '敌战计',
    icon: '🌋',
    cost: 22,
    cooldown: 20,
    effectKind: 'charm_turncoat',
    power: 4,
    duration: 10,
    quote: '阳乖序乱，阴以待逆。',
    desc: '引爆敌国内讧，4名敌军互相火拼并附加灼烧'
  },
  {
    index: 10,
    id: 'xiaoli_cangdao',
    name: '笑里藏刀',
    category: '敌战计',
    icon: '🎭',
    cost: 18,
    cooldown: 15,
    effectKind: 'boss_snipe',
    power: 240,
    duration: 3,
    quote: '信而安之，阴以图之。',
    desc: '对当前血量最高的敌军头领发动致命暗刺，造成240点破甲暴击'
  },
  {
    index: 11,
    id: 'lidai_taojiang',
    name: '李代桃僵',
    category: '敌战计',
    icon: '🛡️',
    cost: 16,
    cooldown: 16,
    effectKind: 'heal_fortify',
    power: 220,
    duration: 8,
    quote: '势必有损，损阴以益阳。',
    desc: '以小代大稳固防线，立刻修复王城220点耐久并击退近城敌兵'
  },
  {
    index: 12,
    id: 'shunshou_qianyang',
    name: '顺手牵羊',
    category: '敌战计',
    icon: '🪙',
    cost: 12,
    cooldown: 18,
    effectKind: 'gold_rain',
    power: 28,
    duration: 8,
    quote: '微隙在所必乘，微利在所必得。',
    desc: '劫掠敌粮获少量赏金，并触发 8 秒全图斩敌双倍掉币赏金'
  },

  // 第三套 · 攻战计 (13-18)
  {
    index: 13,
    id: 'dacao_jingshe',
    name: '打草惊蛇',
    category: '攻战计',
    icon: '🐍',
    cost: 16,
    cooldown: 15,
    effectKind: 'chain_bolt',
    power: 55,
    duration: 4,
    quote: '疑以叩实，察而后动。',
    desc: '发射8道破甲侦察雷箭弹射全场敌军，破除敌军重甲'
  },
  {
    index: 14,
    id: 'jieshi_huanhun',
    name: '借尸还魂',
    category: '攻战计',
    icon: '👻',
    cost: 22,
    cooldown: 21,
    effectKind: 'summon_elite',
    power: 6,
    duration: 15,
    quote: '有用者不可借，不能用者求借。',
    desc: '唤醒6名战国英魂兵团重返沙场，血厚攻高横扫前线'
  },
  {
    index: 15,
    id: 'diaohu_lishan',
    name: '调虎离山',
    category: '攻战计',
    icon: '🐯',
    cost: 18,
    cooldown: 18,
    effectKind: 'fear_slow',
    power: 52,
    duration: 8,
    quote: '待天以困之，用人以诱之。',
    desc: '诱敌远离城门并大幅滞缓敌军行进速度，给高台箭雨创造输出窗口'
  },
  {
    index: 16,
    id: 'yuqin_guzong',
    name: '欲擒故纵',
    category: '攻战计',
    icon: '🕸️',
    cost: 18,
    cooldown: 17,
    effectKind: 'fear_slow',
    power: 60,
    duration: 8,
    quote: '逼则反兵，走则减势。',
    desc: '布下伏网困住敌群，减速60%且受防御塔伤害+35%'
  },
  {
    index: 17,
    id: 'paozhuan_yinyu',
    name: '抛砖引玉',
    category: '攻战计',
    icon: '💎',
    cost: 14,
    cooldown: 19,
    effectKind: 'gold_rain',
    power: 34,
    duration: 7,
    quote: '类以诱之，击蒙也。',
    desc: '以小饵换大赏：撒下诱饵刀币，7 秒内全图双倍掉币且全军暴击率 +20%'
  },
  {
    index: 18,
    id: 'qinzei_qinwang',
    name: '擒贼擒王',
    category: '攻战计',
    icon: '👑',
    cost: 22,
    cooldown: 18,
    effectKind: 'boss_snipe',
    power: 310,
    duration: 4,
    quote: '摧其坚，夺其魁，以解其体。',
    desc: '天降青铜巨戟精准斩首全场最强敌将/Boss，造成310点毁灭伤害'
  },

  // 第四套 · 混战计 (19-24)
  {
    index: 19,
    id: 'fudi_chouxin',
    name: '釜底抽薪',
    category: '混战计',
    icon: '🪓',
    cost: 24,
    cooldown: 21,
    effectKind: 'raid_camp',
    power: 220,
    duration: 6,
    quote: '不敌其力，而消其势。',
    desc: '火烧敌军粮草大营，重创所有敌方前哨并打断敌军增援'
  },
  {
    index: 20,
    id: 'hunshui_moyu',
    name: '浑水摸鱼',
    category: '混战计',
    icon: '🌊',
    cost: 16,
    cooldown: 17,
    effectKind: 'gold_rain',
    power: 30,
    duration: 9,
    quote: '乘其阴乱，利其弱而无主。',
    desc: '趁乱敛财：获少量军资并在 9 秒内令全图斩敌掉币收益翻倍'
  },
  {
    index: 21,
    id: 'jinchan_tuoqiao',
    name: '金蝉脱壳',
    category: '混战计',
    icon: '🦋',
    cost: 15,
    cooldown: 15,
    effectKind: 'ward_shield',
    power: 1.6,
    duration: 6,
    quote: '存其形，完其势；友不疑，敌不动。',
    desc: '主公瞬间回满血量并获6秒护盾与+50%疾行移速'
  },
  {
    index: 22,
    id: 'guanmen_zhuozei',
    name: '关门捉贼',
    category: '混战计',
    icon: '🚧',
    cost: 22,
    cooldown: 20,
    effectKind: 'tower_overdrive',
    power: 2.2,
    duration: 10,
    quote: '小敌困之，剥，不利有攸往。',
    desc: '紧闭函谷关门全火力绞杀：所有箭楼与霹雳车射速翻倍10秒'
  },
  {
    index: 23,
    id: 'yuanjiao_jingong',
    name: '远交近攻',
    category: '混战计',
    icon: '📜',
    cost: 20,
    cooldown: 19,
    effectKind: 'tower_overdrive',
    power: 2.0,
    duration: 9,
    quote: '形禁势格，利从近取，害以远隔。',
    desc: '合纵稳后方、铁骑攻近敌：己方部队与城防伤害暴涨100%持续9秒'
  },
  {
    index: 24,
    id: 'jiadao_faguo',
    name: '假道伐虢',
    category: '混战计',
    icon: '🐂',
    cost: 24,
    cooldown: 20,
    effectKind: 'oxen_charge',
    power: 120,
    duration: 5,
    quote: '两大之间，敌胁以从，我假以势。',
    desc: '放出6头烈焰战国火牛沿大道狂奔冲锋，碾碎路径上全部敌军'
  },

  // 第五套 · 并战计 (25-30)
  {
    index: 25,
    id: 'touliang_huanzhu',
    name: '偷梁换柱',
    category: '并战计',
    icon: '🏛️',
    cost: 20,
    cooldown: 19,
    effectKind: 'tower_overdrive',
    power: 2.1,
    duration: 9,
    quote: '频更其阵，抽其劲旅，待其自败。',
    desc: '强化全部已建防御塔射程与暴击，9秒内箭矢附带穿透效果'
  },
  {
    index: 26,
    id: 'zhisang_mahuai',
    name: '指桑骂槐',
    category: '并战计',
    icon: '⚡',
    cost: 18,
    cooldown: 16,
    effectKind: 'chain_bolt',
    power: 68,
    duration: 4,
    quote: '大凌小者，警以诱之。',
    desc: '天雷连锁轰击10名敌军，造成范围溅射伤害与短暂麻痹'
  },
  {
    index: 27,
    id: 'jiachi_budian',
    name: '假痴不癫',
    category: '并战计',
    icon: '🧘',
    cost: 16,
    cooldown: 17,
    effectKind: 'heal_fortify',
    power: 200,
    duration: 8,
    quote: '宁伪作不知不为，不伪作假知妄为。',
    desc: '蓄势待发：恢复主公与王城血量，并蓄积下一轮爆发伤害'
  },
  {
    index: 28,
    id: 'shangwu_chouti',
    name: '上屋抽梯',
    category: '并战计',
    icon: '🪜',
    cost: 22,
    cooldown: 19,
    effectKind: 'fire_storm',
    power: 82,
    duration: 5,
    quote: '假之以便，唆之使前，断其援应。',
    desc: '断敌退路并在战场中央引爆连片烈焰火海，灼烧所有进犯之敌'
  },
  {
    index: 29,
    id: 'shushang_kaihua',
    name: '树上开花',
    category: '并战计',
    icon: '🌸',
    cost: 20,
    cooldown: 19,
    effectKind: 'summon_elite',
    power: 5,
    duration: 14,
    quote: '借局布势，力小势大。',
    desc: '虚张声势变假为真：立刻号召5名高攻战国侠士助阵冲锋'
  },
  {
    index: 30,
    id: 'fanke_weizhu',
    name: '反客为主',
    category: '并战计',
    icon: '⚔️',
    cost: 25,
    cooldown: 22,
    effectKind: 'oxen_charge',
    power: 145,
    duration: 6,
    quote: '乘隙插足，扼其主机，渐之进也。',
    desc: '由守转攻！放出8头烈焰冲锋火牛+全军压上反推敌军大营'
  },

  // 第六套 · 败战计 (31-36)
  {
    index: 31,
    id: 'meiren_ji',
    name: '美人计',
    category: '败战计',
    icon: '💃',
    cost: 22,
    cooldown: 21,
    effectKind: 'charm_turncoat',
    power: 6,
    duration: 9,
    quote: '兵强者，攻其将；将智者，伐其情。',
    desc: '魅惑最多6名敌军主力临阵倒戈，替你厮杀9秒'
  },
  {
    index: 32,
    id: 'kongcheng_ji',
    name: '空城计',
    category: '败战计',
    icon: '🪕',
    cost: 18,
    cooldown: 20,
    effectKind: 'fear_slow',
    power: 70,
    duration: 9,
    quote: '虚者虚之，疑中生疑。',
    desc: '城楼抚琴惊退千军：全图敌军惊疑停滞减速65%达9秒'
  },
  {
    index: 33,
    id: 'fanjian_ji',
    name: '反间计',
    category: '败战计',
    icon: '🕵️',
    cost: 24,
    cooldown: 22,
    effectKind: 'charm_turncoat',
    power: 6,
    duration: 10,
    quote: '疑中之疑。比之自内，不自失也。',
    desc: '离间敌军统帅，策反敌方精锐大打出手并削弱敌营护甲'
  },
  {
    index: 34,
    id: 'kurou_ji',
    name: '苦肉计',
    category: '败战计',
    icon: '🩸',
    cost: 16,
    cooldown: 17,
    effectKind: 'tower_overdrive',
    power: 2.5,
    duration: 8,
    quote: '人不自害，受害必真。',
    desc: '激发背水血性：8秒内主公与防御塔暴击伤害飙升2.5倍'
  },
  {
    index: 35,
    id: 'lianhuan_ji',
    name: '连环计',
    category: '败战计',
    icon: '⛓️',
    cost: 26,
    cooldown: 22,
    effectKind: 'chain_bolt',
    power: 92,
    duration: 5,
    quote: '将多兵众，不可以敌，使其自累。',
    desc: '铁索连环引爆全场12道天火雷链，连锁轰爆密集敌阵'
  },
  {
    index: 36,
    id: 'zouwei_shangji',
    name: '走为上计',
    category: '败战计',
    icon: '💨',
    cost: 14,
    cooldown: 16,
    effectKind: 'ward_shield',
    power: 1.8,
    duration: 7,
    quote: '全师避敌，左次无咎，未失常也。',
    desc: '主公疾风突围瞬回王城、回满生命并获7秒无敌疾行+全图吸金'
  }
];

export const STRATAGEM_MODIFIERS: Readonly<Record<string, StratagemModifiers>> = {
  // ward_shield
  mantian_guohai: { keepShield: true, atkSpeedBonus: 0.4 },
  jinchan_tuoqiao: { speedBonus: 0.5 },
  zouwei_shangji: { returnKeep: true, magnetCoins: true, speedBonus: 0.5 },
  // tower_overdrive
  guanmen_zhuozei: { towerRateMult: 2.2 },
  yuanjiao_jingong: { towerDmgBonus: 1.0, allyDmgBonus: 1.0, towerRateMult: 1.2 },
  touliang_huanzhu: { towerRangeBonus: 0.35, critChanceBonus: 0.25, armorPierce: true, towerRateMult: 1.25 },
  kurou_ji: { critMult: 2.5, critChanceBonus: 0.35, towerRateMult: 1.25 },
  // fear_slow
  shengdong_jixi: { slowPct: 0.55 },
  diaohu_lishan: { slowPct: 0.52, knockback: 460 },
  yuqin_guzong: { slowPct: 0.60, vulnBonus: 0.35, sunderSec: 8 },
  kongcheng_ji: { slowPct: 0.65, stunSec: 1.2 },
  // chain_bolt
  dacao_jingshe: { boltCount: 8, armorPierce: true, sunderSec: 5 },
  zhisang_mahuai: { boltCount: 10, splashRadius: 2.6, stunSec: 0.85 },
  lianhuan_ji: { boltCount: 12, splashRadius: 3.0, burnSec: 4.5 },
  // raid_camp
  weiwei_jiuzhao: {},
  andu_chencang: { dropCoins: 8 },
  fudi_chouxin: { allCamps: true, delayReinforce: 4 },
  // charm_turncoat
  jiedao_sharen: {},
  gean_guanhuo: { burnSec: 5 },
  meiren_ji: {},
  fanjian_ji: { sunderSec: 6 },
  // heal_fortify
  yiyi_dailao: { clearSabotage: true, towerRateMult: 1.6 },
  lidai_taojiang: { knockbackNearKeep: 500 },
  jiachi_budian: { heroAtkBonus: 0.45 },
  // gold_rain
  shunshou_qianyang: { dropCoins: 4 },
  paozhuan_yinyu: { dropCoins: 5, critChanceBonus: 0.2 },
  hunshui_moyu: { dropCoins: 5 },
  // boss_snipe
  xiaoli_cangdao: { armorPierce: true, critMult: 1.4 },
  qinzei_qinwang: { armorPierce: true, stunSec: 1.4 },
  // oxen_charge
  jiadao_faguo: {},
  fanke_weizhu: { forceCounterAttack: true },
  // fire_storm
  chenhuo_dajie: {},
  shangwu_chouti: { spawnFireFields: 3 },
  // summon_elite
  wuzhong_shengyou: {},
  jieshi_huanhun: { hpMult: 1.35 },
  shushang_kaihua: { atkMult: 1.35 }
};

export const STRATAGEM_MAP: Record<string, Stratagem36> = Object.fromEntries(
  STRATAGEMS_36.map((s) => [s.id, { ...s, mods: STRATAGEM_MODIFIERS[s.id] }])
);

export const DEFAULT_LOADOUT_IDS: [string, string, string] = [
  'chenhuo_dajie',
  'jiedao_sharen',
  'fanke_weizhu'
];
