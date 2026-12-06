import { saveMeta, type MetaProgress } from './storage';

export type AllusionBond = 'military' | 'defense' | 'economy' | 'scheme' | 'hegemon';

export type AllusionRarity = '良策' | '奇谋' | '国士' | '天命';

export function getRecommendedAllusionIndex(
  choices: readonly WarringAllusion[],
  bonds: Record<AllusionBond, number>,
  discoveredIds?: ReadonlySet<number> | readonly number[]
): number {
  const rarityScore: Record<AllusionRarity, number> = { 良策: 1, 奇谋: 2, 国士: 3, 天命: 4 };
  const discoveredSet = discoveredIds
    ? (discoveredIds instanceof Set ? discoveredIds : new Set(discoveredIds))
    : null;
  let bestIndex = 0;
  let bestScore = -1;
  choices.forEach((allusion, index) => {
    const count = bonds[allusion.bond] ?? 0;
    // Value 2-piece activation (count === 1 -> +6) as well as 3-piece & 6-piece thresholds (#115)
    const bondBonus = count === 2 || count === 5 ? 10 : count === 1 ? 6 : count * 2;
    const newBonus = discoveredSet && !discoveredSet.has(allusion.id) ? 2.5 : 0;
    const score = bondBonus + rarityScore[allusion.rarity] + newBonus;
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  });
  return bestIndex;
}

export interface AllusionMod {
  heroAtk?: number;        // additive pct e.g. 0.12
  heroSpeed?: number;
  towerDmg?: number;
  towerRate?: number;
  towerRange?: number;
  buildDiscount?: number;  // e.g. 0.08 = 8% cheaper
  goldGain?: number;
  keepMaxHp?: number;      // flat HP
  allyPower?: number;
  stratagemCd?: number;    // cooldown reduction pct
  critChance?: number;
  burnBonus?: number;
}

export interface WarringAllusion {
  readonly id: number; // 1..100
  readonly code: string;
  readonly name: string;
  readonly era: '春秋' | '战国';
  readonly bond: AllusionBond;
  readonly rarity: AllusionRarity;
  readonly story: string;
  readonly effectDesc: string;
  readonly mod: AllusionMod;
}

export const BOND_INFO: Record<
  AllusionBond,
  { name: string; icon: string; color: string; synergy2: string; synergy3: string; synergy6: string }
> = {
  military: {
    name: '强兵锐士',
    icon: '⚔️',
    color: '#ef5340',
    synergy2: '2件：主公与友军攻击+10%',
    synergy3: '3件：主公与己方士兵攻击+25%',
    synergy6: '6件：每次斩杀额外爆发范围剑气'
  },
  defense: {
    name: '墨守雄关',
    icon: '🏯',
    color: '#f5ce7a',
    synergy2: '2件：高台防御塔射速+10%',
    synergy3: '3件：所有高台防御塔射速+25%',
    synergy6: '6件：高地居高临下伤害再翻倍'
  },
  economy: {
    name: '变法富国',
    icon: '🪙',
    color: '#ffd859',
    synergy2: '2件：全图掉落刀币收益+12%',
    synergy3: '3件：全图掉落刀币收益+35%',
    synergy6: '6件：所有建筑升级费用-25%'
  },
  scheme: {
    name: '纵横诡道',
    icon: '📜',
    color: '#67d8ef',
    synergy2: '2件：三十六计冷却缩减-12%',
    synergy3: '3件：三十六计冷却缩减-25%',
    synergy6: '6件：释放计策后额外触发一次火焰风暴'
  },
  hegemon: {
    name: '霸主天命',
    icon: '👑',
    color: '#d48cff',
    synergy2: '2件：全军全塔伤害+8%',
    synergy3: '3件：王城最大耐久+400且每波回血',
    synergy6: '6件：全军全塔全属性+30%'
  }
};

export interface AllusionMilestoneDef {
  readonly target: number;
  readonly title: string;
  readonly rewardJade: number;
  readonly rewardTickets: number;
  readonly armyAtkBonus: number;
  readonly bonusDesc: string;
}

/** Codex collection milestones granting Jade + Tickets + permanent army attack bonus (#113) */
export const ALLUSION_MILESTONES: readonly AllusionMilestoneDef[] = [
  { target: 10, title: '初通典籍', rewardJade: 120, rewardTickets: 1, armyAtkBonus: 0.02, bonusDesc: '全军永久攻击 +2%' },
  { target: 25, title: '百家初成', rewardJade: 220, rewardTickets: 2, armyAtkBonus: 0.03, bonusDesc: '全军永久攻击 +3%' },
  { target: 50, title: '半壁春秋', rewardJade: 380, rewardTickets: 3, armyAtkBonus: 0.04, bonusDesc: '全军永久攻击 +4%' },
  { target: 75, title: '战国通史', rewardJade: 550, rewardTickets: 5, armyAtkBonus: 0.05, bonusDesc: '全军永久攻击 +5%' },
  { target: 100, title: '百典大成', rewardJade: 1000, rewardTickets: 8, armyAtkBonus: 0.08, bonusDesc: '全军永久攻击 +8%（累计+22%）' }
];

export function claimAllusionMilestone(meta: MetaProgress, target: number): AllusionMilestoneDef | null {
  const milestone = ALLUSION_MILESTONES.find(m => m.target === target);
  if (!milestone) return null;
  if ((meta.discoveredAllusions?.length ?? 0) < target) return null;
  if (!Array.isArray(meta.claimedAllusionMilestones)) meta.claimedAllusionMilestones = [];
  if (meta.claimedAllusionMilestones.includes(target)) return null;
  meta.claimedAllusionMilestones.push(target);
  meta.jade += milestone.rewardJade;
  meta.tickets += milestone.rewardTickets;
  saveMeta(meta);
  return milestone;
}

export function countClaimableAllusionMilestones(meta: MetaProgress): number {
  const discovered = meta.discoveredAllusions?.length ?? 0;
  const claimed = meta.claimedAllusionMilestones ?? [];
  return ALLUSION_MILESTONES.filter(m => discovered >= m.target && !claimed.includes(m.target)).length;
}

export function computeAllusionMilestoneBonus(meta: MetaProgress): {
  armyAtkBonus: number;
  unlockedMilestones: number;
  nextMilestone: AllusionMilestoneDef | null;
} {
  const discovered = meta.discoveredAllusions?.length ?? 0;
  let armyAtkBonus = 0;
  let unlockedMilestones = 0;
  let nextMilestone: AllusionMilestoneDef | null = null;
  for (const m of ALLUSION_MILESTONES) {
    if (discovered >= m.target) {
      armyAtkBonus += m.armyAtkBonus;
      unlockedMilestones += 1;
    } else if (!nextMilestone) {
      nextMilestone = m;
    }
  }
  return {
    armyAtkBonus: Number(armyAtkBonus.toFixed(4)),
    unlockedMilestones,
    nextMilestone
  };
}

type RawAllusion = [
  number,
  string,
  '春秋' | '战国',
  AllusionBond,
  AllusionRarity,
  string,
  string,
  AllusionMod
];

// 100 authentic, distinct Spring & Autumn and Warring States historical allusions
// All effectDesc strings and rarity power budgets audited 1:1 against mod (#114)
const RAW_ALLUSIONS: readonly RawAllusion[] = [
  [1, '烽火戏诸侯', '春秋', 'scheme', '良策', '周幽王为博褒姒一笑举烽火戏弄诸侯，西周自此倾覆。', '火系灼烧伤害+22%，防御塔伤害+8%', { burnBonus: 0.22, towerDmg: 0.08 }],
  [2, '管鲍之交', '春秋', 'economy', '国士', '管仲与鲍叔牙相知相惜，助齐桓公成春秋首霸。', '刀币收益+20%，王城最大耐久+140', { goldGain: 0.2, keepMaxHp: 140 }],
  [3, '老马识途', '春秋', 'military', '良策', '齐桓公伐孤竹迷途，管仲放老马引全军脱险。', '主公行军移速+16%', { heroSpeed: 0.16 }],
  [4, '一鼓作气', '春秋', 'military', '奇谋', '长勺之战曹刿待齐军三鼓气竭，一鼓而破之。', '主公攻击+18%，暴击率+8%', { heroAtk: 0.18, critChance: 0.08 }],
  [5, '退避三舍', '春秋', 'hegemon', '奇谋', '晋文公重耳践诺退军九十里，城濮之战大破楚师。', '王城耐久+160，防御塔射程+12%', { keepMaxHp: 160, towerRange: 0.12 }],
  [6, '卧薪尝胆', '春秋', 'hegemon', '天命', '越王勾践忍辱负重十年，终以三千越甲吞吴。', '主公与士兵攻击+20%，王城耐久+200', { heroAtk: 0.2, allyPower: 0.2, keepMaxHp: 200 }],
  [7, '问鼎中原', '春秋', 'hegemon', '天命', '楚庄王陈兵周疆问九鼎轻重，显霸主吞天之志。', '防御塔与主公伤害+22%', { towerDmg: 0.22, heroAtk: 0.22 }],
  [8, '一鸣惊人', '春秋', 'hegemon', '奇谋', '楚庄王三年不鸣，一鸣惊人，亲政革弊称霸中原。', '暴击率+14%，计策冷却-10%', { critChance: 0.14, stratagemCd: 0.1 }],
  [9, '百步穿杨', '春秋', 'defense', '国士', '楚国神射手养由基百步之外射柳叶百发百中。', '防御塔射程+20%，塔伤+16%', { towerRange: 0.2, towerDmg: 0.16 }],
  [10, '唇亡齿寒', '春秋', 'defense', '良策', '宫之奇谏虞公勿借道晋军，虞虢相依唇亡齿寒。', '王城最大耐久+150，防御塔攻速+10%', { keepMaxHp: 150, towerRate: 0.1 }],
  [11, '假途灭虢', '春秋', 'scheme', '奇谋', '晋献公向虞国借道灭虢，回师顺手并吞虞国。', '计策冷却-14%，刀币收益+12%', { stratagemCd: 0.14, goldGain: 0.12 }],
  [12, '秦晋之好', '春秋', 'economy', '良策', '秦穆公与晋国世代通婚结盟，共稳关西河东。', '刀币收益+15%，建塔费用-6%', { goldGain: 0.15, buildDiscount: 0.06 }],
  [13, '弦高犒师', '春秋', 'scheme', '奇谋', '郑商弦高假托君命献牛犒秦师，机智退敌救国。', '刀币收益+16%，计策冷却-10%', { goldGain: 0.16, stratagemCd: 0.1 }],
  [14, '崤山伏击', '春秋', 'defense', '国士', '晋襄公于崤山险谷设伏全歼秦军，孟明视被擒。', '防御塔伤害+24%，射速+12%', { towerDmg: 0.24, towerRate: 0.12 }],
  [15, '晏子使楚', '春秋', 'scheme', '奇谋', '晏婴巧言折冲楚王，不辱齐国国威。', '计策冷却-16%，主公攻击+10%', { stratagemCd: 0.16, heroAtk: 0.1 }],
  [16, '孙武斩姬', '春秋', 'military', '国士', '孙武演阵吴宫严明军纪，以三万吴师破楚入郢。', '己方士兵战力+26%，主公攻击+14%', { allyPower: 0.26, heroAtk: 0.14 }],
  [17, '伍子胥掘墓', '春秋', 'military', '奇谋', '伍子胥助吴伐楚入郢都，雪父兄血仇。', '主公攻击+22%，暴击率+10%', { heroAtk: 0.22, critChance: 0.1 }],
  [18, '专诸刺王僚', '春秋', 'scheme', '奇谋', '专诸藏鱼肠剑于炙鱼中刺杀吴王僚，助阖闾登位。', '暴击率+16%，主公移速+12%', { critChance: 0.16, heroSpeed: 0.12 }],
  [19, '要离断臂', '春秋', 'military', '良策', '要离自断右臂博庆忌信任，舍身成事。', '主公攻击+12%，己方士兵战力+10%', { heroAtk: 0.12, allyPower: 0.1 }],
  [20, '干将莫邪', '春秋', 'military', '天命', '铸剑名师干将莫邪以身殉炉，铸成绝世神兵。', '主公攻击+30%，防御塔伤害+15%', { heroAtk: 0.3, towerDmg: 0.15 }],
  [21, '墨守成规', '战国', 'defense', '天命', '墨子九拒公输班云梯攻城，令楚王罢兵息战。', '防御塔伤害+25%，射速+20%，王城+180血', { towerDmg: 0.25, towerRate: 0.2, keepMaxHp: 180 }],
  [22, '公输云梯', '战国', 'defense', '国士', '鲁班造云梯钩拒，与墨子沙盘推演攻守绝技。', '防御塔射程+18%，建塔降价8%', { towerRange: 0.18, buildDiscount: 0.08 }],
  [23, '三家分晋', '战国', 'hegemon', '国士', '韩赵魏三卿灭智伯瓜分晋国，拉开战国七雄大幕。', '己方士兵战力+20%，刀币收益+16%', { allyPower: 0.2, goldGain: 0.16 }],
  [24, '豫让漆身', '战国', 'military', '良策', '豫让漆身吞炭为智伯报仇，士为知己者死。', '暴击率+8%，主公攻击+12%', { critChance: 0.08, heroAtk: 0.12 }],
  [25, '吴起吮疽', '战国', 'military', '国士', '名将吴起亲为士卒吮脓，训练魏武卒战无不胜。', '己方士兵战力+30%，主公移速+10%', { allyPower: 0.3, heroSpeed: 0.1 }],
  [26, '西门豹治邺', '战国', 'economy', '奇谋', '西门豹破除河伯娶妇迷信，引漳水灌田富邺城。', '刀币收益+22%，建塔降价8%', { goldGain: 0.22, buildDiscount: 0.08 }],
  [27, '商鞅立木', '战国', 'economy', '天命', '商鞅南门立木赏五十金以立信，秦国变法自此大兴。', '建塔与升级费用-20%，刀币收益+24%', { buildDiscount: 0.2, goldGain: 0.24 }],
  [28, '商鞅军功爵', '战国', 'military', '天命', '秦制二十等军功爵，斩首即封爵，秦锐士虎狼之威。', '主公与士兵攻击+24%，刀币收益+16%', { heroAtk: 0.24, allyPower: 0.24, goldGain: 0.16 }],
  [29, '废井田开阡陌', '战国', 'economy', '国士', '商鞅废除旧井田鼓励耕织，秦国粮仓充盈。', '刀币收益+26%', { goldGain: 0.26 }],
  [30, '孙膑减灶', '战国', 'scheme', '天命', '马陵之战孙膑逐日减灶诱庞涓轻进，万弩齐发毙之。', '防御塔射速+24%，计策冷却-16%', { towerRate: 0.24, stratagemCd: 0.16 }],
  [31, '田忌赛马', '战国', 'scheme', '奇谋', '孙膑以下驷对上驷、上驷对中驷，妙策克敌制胜。', '主公移速+14%，己方士兵战力+18%', { heroSpeed: 0.14, allyPower: 0.18 }],
  [32, '桂陵之战', '战国', 'military', '国士', '齐军直扑大梁迫魏军回救，于桂陵设伏大破庞涓。', '主公移速+15%，防御塔伤害+16%', { heroSpeed: 0.15, towerDmg: 0.16 }],
  [33, '胡服骑射', '战国', 'military', '天命', '赵武灵王力排众议易胡服习骑射，赵国铁骑纵横北方。', '主公移速+26%，主公攻击与防御塔射速+20%', { heroSpeed: 0.26, heroAtk: 0.2, towerRate: 0.2 }],
  [34, '苏秦刺股', '战国', 'scheme', '国士', '苏秦发愤悬锥刺股，佩六国相印合纵抗秦十五年。', '三十六计冷却-20%，防御塔攻速+10%', { stratagemCd: 0.2, towerRate: 0.1 }],
  [35, '张仪连横', '战国', 'scheme', '天命', '张仪三寸不烂之舌破六国合纵，助秦连横独步天下。', '三十六计冷却-22%，刀币收益+15%', { stratagemCd: 0.22, goldGain: 0.15 }],
  [36, '商於六百里', '战国', 'scheme', '良策', '张仪以商於六里戏楚怀王，拆散齐楚联盟。', '计策冷却-12%，建塔费用-6%', { stratagemCd: 0.12, buildDiscount: 0.06 }],
  [37, '千金买骨', '战国', 'economy', '国士', '燕昭王筑黄金台纳郭隗之言，天下名士乐毅邹衍云集。', '刀币收益+20%，己方士兵战力+16%', { goldGain: 0.2, allyPower: 0.16 }],
  [38, '乐毅伐齐', '战国', 'military', '天命', '乐毅统五国联军半年连下齐七十余城，名震战国。', '己方士兵战力+28%，主公攻击+18%', { allyPower: 0.28, heroAtk: 0.18 }],
  [39, '田单火牛阵', '战国', 'scheme', '天命', '田单于即墨夜纵千余火牛冲垮燕军，一战光复齐国。', '火焰灼烧伤害+35%，防御塔伤害+18%', { burnBonus: 0.35, towerDmg: 0.18 }],
  [40, '完璧归赵', '战国', 'hegemon', '国士', '蔺相如怀和氏璧庭叱秦王，智勇双全完壁返赵。', '王城耐久+200，建塔费用-10%', { keepMaxHp: 200, buildDiscount: 0.1 }],
  [41, '渑池之会', '战国', 'hegemon', '奇谋', '秦王令赵王鼓瑟，蔺相如逼秦王击缶，护赵国尊严。', '王城耐久+140，计策冷却-12%', { keepMaxHp: 140, stratagemCd: 0.12 }],
  [42, '负荆请罪', '战国', 'defense', '国士', '廉颇肉袒负荆向蔺相如谢罪，将相和而秦不敢犯赵。', '王城耐久+220，防御塔攻速+14%', { keepMaxHp: 220, towerRate: 0.14 }],
  [43, '廉颇老矣', '战国', 'defense', '奇谋', '老将廉颇一饭斗米肉十斤、披甲上马，雄风犹在。', '防御塔伤害+18%，王城耐久+120', { towerDmg: 0.18, keepMaxHp: 120 }],
  [44, '长平之战', '战国', 'military', '天命', '白起奇兵断赵粮道，长平一役定秦统一天下大势。', '暴击率+18%，主公攻击+20%，塔伤+18%', { critChance: 0.18, heroAtk: 0.2, towerDmg: 0.18 }],
  [45, '纸上谈兵', '战国', 'scheme', '良策', '赵括徒读父书不知变通，警示为将者须重实战。', '防御塔射程+14%，计策冷却-8%', { towerRange: 0.14, stratagemCd: 0.08 }],
  [46, '毛遂自荐', '战国', 'hegemon', '奇谋', '平原君门客毛遂脱颖而出，按剑楚廷促成赵楚合纵。', '主公攻击+18%，己方士兵战力+14%', { heroAtk: 0.18, allyPower: 0.14 }],
  [47, '窃符救赵', '战国', 'military', '天命', '信陵君窃兵符夺晋鄙军，大破秦师解邯郸之围。', '己方士兵战力+32%，主公移速+15%', { allyPower: 0.32, heroSpeed: 0.15 }],
  [48, '侯嬴献策', '战国', 'scheme', '奇谋', '夷门隐士侯嬴密谋窃符救赵，老谋深算。', '计策冷却-15%，防御塔射程+10%', { stratagemCd: 0.15, towerRange: 0.1 }],
  [49, '朱亥椎晋鄙', '战国', 'military', '奇谋', '大力士朱亥袖藏四十斤铁椎助信陵君执掌大军。', '主公攻击+24%，暴击率+8%', { heroAtk: 0.24, critChance: 0.08 }],
  [50, '鸡鸣狗盗', '战国', 'scheme', '奇谋', '孟尝君食客学鸡鸣盗狐白裘，险过函谷关逃归齐国。', '主公移速+18%，刀币收益+14%', { heroSpeed: 0.18, goldGain: 0.14 }],
  [51, '狡兔三窟', '战国', 'economy', '国士', '冯谖焚债市义为孟尝君营三窟，高枕无忧。', '王城耐久+160，刀币收益+18%', { keepMaxHp: 160, goldGain: 0.18 }],
  [52, '冯谖焚券', '战国', 'economy', '奇谋', '冯谖于薛地焚毁债券收买民心，归报以义。', '建塔降价12%，刀币收益+12%', { buildDiscount: 0.12, goldGain: 0.12 }],
  [53, '范雎远交近攻', '战国', 'hegemon', '天命', '范雎入秦献远交近攻国策，稳步蚕食韩魏。', '防御塔射程+22%，伤害+20%', { towerRange: 0.22, towerDmg: 0.2 }],
  [54, '李冰都江堰', '战国', 'economy', '天命', '蜀守李冰修都江堰化水害为天府之国，供秦粮饷无绝。', '刀币收益+30%，王城耐久+140', { goldGain: 0.3, keepMaxHp: 140 }],
  [55, '郑国疲秦渠', '战国', 'economy', '国士', '韩派水工郑国修渠本欲疲秦，反令关中沃野千里。', '刀币收益+24%，建塔降价8%', { goldGain: 0.24, buildDiscount: 0.08 }],
  [56, '奇货可居', '战国', 'economy', '国士', '大商吕不韦押注秦质子异人，一跃成大秦仲父。', '刀币收益+28%', { goldGain: 0.28 }],
  [57, '一字千金', '战国', 'hegemon', '奇谋', '吕不韦编《吕氏春秋》悬于咸阳城门，增损一字赏千金。', '刀币收益+16%，防御塔攻速+12%', { goldGain: 0.16, towerRate: 0.12 }],
  [58, '李牧破匈奴', '战国', 'defense', '天命', '赵将李牧坚壁清野诱敌深入，一战斩十余万匈奴骑。', '防御塔攻速+24%，伤害+22%', { towerRate: 0.24, towerDmg: 0.22 }],
  [59, '宜安大捷', '战国', 'defense', '国士', '李牧挂帅大破秦军于宜安，封武安君力挽狂澜。', '防御塔伤害+20%，己方士兵战力+16%', { towerDmg: 0.2, allyPower: 0.16 }],
  [60, '图穷匕见', '战国', 'scheme', '国士', '荆轲献督亢地图，图穷而匕首现，惊骇咸阳大殿。', '暴击率+20%，主公攻击+18%', { critChance: 0.2, heroAtk: 0.18 }],
  [61, '易水悲歌', '战国', 'military', '奇谋', '风萧萧兮易水寒，壮士一去兮不复还。', '主公攻击+22%，移速+12%', { heroAtk: 0.22, heroSpeed: 0.12 }],
  [62, '王翦请田', '战国', 'hegemon', '国士', '名将王翦统六十万大军伐楚，屡请良田宅园以安秦王。', '己方士兵战力+24%，刀币收益+14%', { allyPower: 0.24, goldGain: 0.14 }],
  [63, '大梁水攻', '战国', 'scheme', '国士', '王贲引黄河鸿沟之水灌大梁，三月而魏城崩。', '防御塔伤害+22%，计策冷却-12%', { towerDmg: 0.22, stratagemCd: 0.12 }],
  [64, '楚虽三户', '战国', 'military', '奇谋', '楚南公叹曰：楚虽三户，亡秦必楚，彰荆楚血性。', '主公与士兵攻击+18%', { heroAtk: 0.18, allyPower: 0.18 }],
  [65, '屈原天问', '战国', 'scheme', '奇谋', '三闾大夫屈原忧国作《离骚》《天问》，光照千秋。', '计策冷却-18%，火系灼烧+14%', { stratagemCd: 0.18, burnBonus: 0.14 }],
  [66, '邹忌讽齐王', '战国', 'economy', '良策', '邹忌以妻妾客之美喻纳谏，齐威王广开言路国大治。', '建塔降价10%，防御塔攻速+10%', { buildDiscount: 0.1, towerRate: 0.1 }],
  [67, '触龙说赵太后', '战国', 'hegemon', '良策', '老臣触龙婉劝赵太后质长安君于齐，解赵国危局。', '王城耐久+160，刀币收益+10%', { keepMaxHp: 160, goldGain: 0.1 }],
  [68, '扁鹊见蔡桓公', '春秋', 'defense', '良策', '神医扁鹊劝治微疾，警示防微杜渐不可讳疾忌医。', '王城最大耐久+180', { keepMaxHp: 180 }],
  [69, '高山流水', '春秋', 'scheme', '良策', '俞伯牙鼓琴遇钟子期，知音难觅传千古。', '计策冷却-14%，防御塔攻速+8%', { stratagemCd: 0.14, towerRate: 0.08 }],
  [70, '杏坛讲学', '春秋', 'economy', '奇谋', '孔子设坛授徒三千，开创百家争鸣先河。', '刀币收益+14%，建塔降价10%', { goldGain: 0.14, buildDiscount: 0.1 }],
  [71, '老子出关', '春秋', 'hegemon', '天命', '老子骑青牛西出函谷关，著《道德经》五千言。', '防御塔射程+18%，计策冷却-16%', { towerRange: 0.18, stratagemCd: 0.16 }],
  [72, '庖丁解牛', '战国', 'military', '国士', '庖丁游刃有余以无厚入有间，喻精熟破敌之道。', '主公攻击+22%，暴击率+14%', { heroAtk: 0.22, critChance: 0.14 }],
  [73, '庄周梦蝶', '战国', 'scheme', '奇谋', '不知周之梦为胡蝶与，胡蝶之梦为周与。', '主公移速+16%，计策冷却-14%', { heroSpeed: 0.16, stratagemCd: 0.14 }],
  [74, '愚公移山', '战国', 'defense', '奇谋', '太行王屋二山虽峻，子子孙孙叩石垦壤终成坦途。', '王城耐久+200，防御塔伤害+12%', { keepMaxHp: 200, towerDmg: 0.12 }],
  [75, '白马非马', '战国', 'scheme', '良策', '名家公孙龙辩白马非马，名理诡辩令人称奇。', '计策冷却-14%，暴击率+8%', { stratagemCd: 0.14, critChance: 0.08 }],
  [76, '刻舟求剑', '战国', 'defense', '良策', '楚人涉江坠剑刻舟，喻守城须随敌势应变。', '防御塔攻速+15%', { towerRate: 0.15 }],
  [77, '画蛇添足', '战国', 'economy', '良策', '楚舍人祠酒画蛇先成而添足失酒，戒贪多务得。', '建塔降价10%，主公攻击+8%', { buildDiscount: 0.1, heroAtk: 0.08 }],
  [78, '南辕北辙', '战国', 'military', '良策', '季梁谏魏王攻邯郸，马良资厚而向背反益远。', '主公移速+18%', { heroSpeed: 0.18 }],
  [79, '掩耳盗铃', '春秋', 'scheme', '良策', '范氏亡有盗钟者掩耳自欺，警觉敌军偷袭。', '防御塔射程+16%', { towerRange: 0.16 }],
  [80, '守株待兔', '战国', 'defense', '良策', '宋人见兔触株折颈而弃耕守株，固守要冲。', '防御塔伤害+16%', { towerDmg: 0.16 }],
  [81, '滥竽充数', '战国', 'economy', '良策', '南郭处士混齐宣王吹竽队，齐湣王独奏而逃。', '刀币收益+16%', { goldGain: 0.16 }],
  [82, '自相矛盾', '战国', 'military', '奇谋', '楚人鬻盾与矛皆称天下无双，破甲利矛锐不可当。', '主公与防御塔伤害+12%，王城耐久+80', { heroAtk: 0.12, towerDmg: 0.12, keepMaxHp: 80 }],
  [83, '鹬蚌相争', '战国', 'scheme', '国士', '苏代以此喻劝赵止伐燕，免令强秦坐收渔翁之利。', '刀币收益+18%，计策冷却-14%', { goldGain: 0.18, stratagemCd: 0.14 }],
  [84, '狐假虎威', '战国', 'hegemon', '奇谋', '江乙谏楚宣王，百兽畏虎威而群敌慑服。', '己方士兵战力+20%，主公攻击+10%', { allyPower: 0.2, heroAtk: 0.1 }],
  [85, '买椟还珠', '战国', 'economy', '良策', '楚人售珠饰以木兰桂椒之匣，郑人反留匣还珠。', '刀币收益+18%', { goldGain: 0.18 }],
  [86, '郑人买履', '战国', 'defense', '良策', '宁信度无自信也，精校准心提升箭楼命中。', '防御塔射程+14%，攻速+10%', { towerRange: 0.14, towerRate: 0.1 }],
  [87, '杞人忧天', '战国', 'defense', '良策', '杞国人忧天崩地坠，居安思危厚筑城墙。', '王城最大耐久+180', { keepMaxHp: 180 }],
  [88, '朝三暮四', '战国', 'economy', '良策', '狙公赋芧朝三暮四，精算粮饷调度有方。', '建塔降价11%', { buildDiscount: 0.11 }],
  [89, '叶公好龙', '春秋', 'hegemon', '良策', '叶公室画真龙而真龙降临反惊走，真龙威慑敌胆。', '防御塔伤害+15%，暴击率+8%', { towerDmg: 0.15, critChance: 0.08 }],
  [90, '惊弓之鸟', '战国', 'defense', '国士', '更羸虚发引弓而落伤雁，神弩威震全军。', '防御塔射程+20%，攻速+16%', { towerRange: 0.2, towerRate: 0.16 }],
  [91, '螳臂当车', '春秋', 'military', '良策', '齐庄公出猎见螳螂举足搏轮，敬其勇而避之。', '己方士兵战力+18%', { allyPower: 0.18 }],
  [92, '邯郸学步', '战国', 'military', '良策', '燕少年赴邯郸学步，勤练步伐行军如风。', '主公移速+16%，防御塔攻速+8%', { heroSpeed: 0.16, towerRate: 0.08 }],
  [93, '亡羊补牢', '战国', 'defense', '奇谋', '庄辛劝楚襄王，见兔顾犬未为晚，亡羊补牢未为迟。', '王城耐久+200，建塔降价8%', { keepMaxHp: 200, buildDiscount: 0.08 }],
  [94, '画饼充饥', '战国', 'economy', '良策', '虚名难饱腹，不如屯田实仓筹措军资。', '刀币收益+16%', { goldGain: 0.16 }],
  [95, '纵横家鬼谷', '战国', 'scheme', '天命', '鬼谷子隐居云梦山，授徒孙膑庞涓苏秦张仪搅动天下。', '三十六计冷却-24%，防御塔伤害+15%', { stratagemCd: 0.24, towerDmg: 0.15 }],
  [96, '函谷一夫当关', '战国', 'defense', '天命', '秦据函谷险关，六国百万联军叩关而不得入。', '防御塔伤害+24%，王城耐久+240', { towerDmg: 0.24, keepMaxHp: 240 }],
  [97, '稷下学宫', '战国', 'economy', '国士', '齐威王宣王兴稷下学宫，孟子荀子邹衍百家论道。', '刀币收益+20%，计策冷却-12%', { goldGain: 0.2, stratagemCd: 0.12 }],
  [98, '秦弩十二石', '战国', 'defense', '天命', '大秦军工标准化铸十二石强弩，箭雨破甲如纸。', '防御塔伤害+28%，攻速+18%', { towerDmg: 0.28, towerRate: 0.18 }],
  [99, '车同轨书同文', '战国', 'hegemon', '天命', '扫平六国后统一度量衡与驰道，天下归心。', '主公移速+18%，刀币+20%，建塔降价10%', { heroSpeed: 0.18, goldGain: 0.2, buildDiscount: 0.1 }],
  [100, '六王毕四海一', '战国', 'hegemon', '天命', '秦扫六合终结五百年春秋战国乱世，铸千古一统霸业！', '主公、士兵与防御塔伤害+25%，王城+250血', { heroAtk: 0.25, towerDmg: 0.25, allyPower: 0.25, keepMaxHp: 250 }]
];

export const ALLUSIONS_100: readonly WarringAllusion[] = RAW_ALLUSIONS.map(
  ([id, name, era, bond, rarity, story, effectDesc, mod]) => ({
    id,
    code: `D${String(id).padStart(3, '0')}`,
    name,
    era,
    bond,
    rarity,
    story,
    effectDesc,
    mod
  })
);

export const ALLUSION_MAP: Record<number, WarringAllusion> = Object.fromEntries(
  ALLUSIONS_100.map((a) => [a.id, a])
);
