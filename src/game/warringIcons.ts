import type { AllusionBond, AllusionRarity } from './allusions100';
import type { CampaignStage, SceneArchetype } from './campaigns50';
import type { WarEdictId, WarSynergyId } from './edicts';
import type { HeroWeaponId } from './weapons';

const svg = (cls: string, body: string, vb = '0 0 28 28') =>
  `<svg class="${cls}" viewBox="${vb}" fill="none" aria-hidden="true">${body}</svg>`;

/** All 36 Warring States Stratagems — unique bronze/crimson/jade vector SVG per stratagem ID */
export const STRATAGEM_SVGS: Readonly<Record<string, string>> = {
  // 第一套 · 胜战计 (1-6)
  mantian_guohai: svg('sb-svg-icon', `<path d="M14 4L21.5 16.5H14V4Z" fill="#ffd97a" stroke="#fff3c4" stroke-width="1.2" stroke-linejoin="round"/><path d="M12.5 7.5L7 16.5H12.5V7.5Z" fill="#8ad8f0" stroke="#d9f5ff" stroke-width="1.1" stroke-linejoin="round"/><path d="M4.5 19.2C7.2 17.5 10.2 21 13.8 19.2C17.2 17.5 20.4 21 23.5 19.2" stroke="#7de0f5" stroke-width="2" stroke-linecap="round"/><path d="M6.5 23C9.2 21.6 12.2 24.4 15.4 23C18.2 21.7 20.6 23.7 22.4 22.8" stroke="#c2f0ff" stroke-width="1.5" stroke-linecap="round" opacity="0.85"/>`),
  weiwei_jiuzhao: svg('sb-svg-icon', `<path d="M5 20C7.5 12 13 8 22 7" stroke="#ffd878" stroke-width="2.2" stroke-linecap="round"/><path d="M18 4.5L23 7L19 11" stroke="#ff7a48" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="8" cy="19.5" r="3" fill="#c9362b" stroke="#ffe599" stroke-width="1.2"/>`),
  jiedao_sharen: svg('sb-svg-icon', `<path d="M21 5.5L11.5 15L13 16.5L22.5 7L21 5.5Z" fill="#ffe699" stroke="#fff7d6" stroke-width="1"/><path d="M22.5 5.5L13.5 18L10 14.5L22.5 5.5Z" fill="#8de3f5" opacity="0.88"/><path d="M9 13.5L14.5 19M11.2 16.8L6.5 21.5" stroke="#f0b85a" stroke-width="2.2" stroke-linecap="round"/>`),
  yiyi_dailao: svg('sb-svg-icon', `<path d="M14 4.5L22 8.2V14.5C22 19.2 18.6 22.2 14 23.8C9.4 22.2 6 19.2 6 14.5V8.2L14 4.5Z" fill="#2d6e58" stroke="#ffe082" stroke-width="1.6"/><path d="M10.5 14L13 16.5L18 11" stroke="#b8ffe0" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`),
  chenhuo_dajie: svg('sb-svg-icon', `<path d="M14.2 3.5C15.8 7.5 20.5 10.2 20.2 15.8C20 19.8 17.2 23 14 23C10.4 23 7.8 20.1 8 16.1C8.2 12.2 10.8 10 11.4 7.5C12.2 9.4 13.4 9.8 13.8 8.2C14.1 6.7 13.6 5.1 14.2 3.5Z" fill="#ff5a1f" stroke="#ffd86b" stroke-width="1.3"/><path d="M14 11.5C15.5 14 17 15.6 16.8 18.1C16.6 20 15.4 21.2 14 21.2C12.5 21.2 11.3 20 11.4 18.1C11.5 16 12.9 14.2 14 11.5Z" fill="#fff099"/>`),
  shengdong_jixi: svg('sb-svg-icon', `<path d="M4.5 14H23.5" stroke="#ffd878" stroke-width="1.8" stroke-dasharray="2.5 2.5"/><path d="M9.5 9L4.5 14L9.5 19" stroke="#8de3f5" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M18.5 9L23.5 14L18.5 19" stroke="#ff7a48" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`),

  // 第二套 · 敌战计 (7-12)
  wuzhong_shengyou: svg('sb-svg-icon', `<circle cx="14" cy="14" r="7.5" stroke="#8de3f5" stroke-width="1.6" stroke-dasharray="3 2.5"/><path d="M14 7.5L15.8 12.2L20.5 14L15.8 15.8L14 20.5L12.2 15.8L7.5 14L12.2 12.2L14 7.5Z" fill="#ffe68c"/>`),
  andu_chencang: svg('sb-svg-icon', `<path d="M5 19.5C8 14 11 17 14 12.5C17 8 20 10.5 23 6.5" stroke="#ffe082" stroke-width="2" stroke-linecap="round"/><path d="M19 6H23.5V10.5" stroke="#ffe082" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="7" cy="19.5" r="2.2" fill="#8de3f5"/>`),
  gean_guanhuo: svg('sb-svg-icon', `<path d="M4.5 19.5C8 17.8 11 21 14 19.5C17 18 20 21 23.5 19.5" stroke="#7de0f5" stroke-width="2" stroke-linecap="round"/><path d="M16.5 6C18 8.8 20.2 10.2 20 13.4C19.8 15.5 18.2 16.8 16.5 16.8C14.7 16.8 13.2 15.5 13.4 13.2C13.6 10.6 15.2 8.8 16.5 6Z" fill="#ff6828" stroke="#ffe27a" stroke-width="1.1"/><circle cx="8.5" cy="12" r="2.2" stroke="#ffe599" stroke-width="1.4"/>`),
  xiaoli_cangdao: svg('sb-svg-icon', `<path d="M6.5 11.5C9.5 15 18.5 15 21.5 11.5" stroke="#ffe082" stroke-width="2" stroke-linecap="round"/><path d="M14 6V22" stroke="#c2f0ff" stroke-width="2.2" stroke-linecap="round"/><path d="M11.5 19L14 23L16.5 19Z" fill="#ff5a36"/>`),
  lidai_taojiang: svg('sb-svg-icon', `<circle cx="10.5" cy="12.5" r="4.5" fill="#d9534f" stroke="#ffe28a" stroke-width="1.3"/><circle cx="17.5" cy="16.5" r="4.5" fill="#2d7a5e" stroke="#b8ffe0" stroke-width="1.3"/><path d="M14 7.5L17 5L19.5 7.5" stroke="#ffe599" stroke-width="1.5" stroke-linecap="round"/>`),
  shunshou_qianyang: svg('sb-svg-icon', `<circle cx="14" cy="14" r="7.5" fill="#e6ae32" stroke="#fff0b0" stroke-width="1.4"/><rect x="11.2" y="11.2" width="5.6" height="5.6" rx="0.8" fill="#2b2012" stroke="#ffe58f" stroke-width="1"/><path d="M5 7.5L9 9.5M23 7.5L19 9.5" stroke="#ffe899" stroke-width="1.6" stroke-linecap="round"/>`),

  // 第三套 · 攻战计 (13-18)
  dacao_jingshe: svg('sb-svg-icon', `<path d="M6 21C8.5 17 11.5 17.5 14 14C16.5 10.5 19.5 11.5 22 7" stroke="#80f0b0" stroke-width="2.2" stroke-linecap="round"/><path d="M11.5 6.5L15 12.5L12 13L15.5 19.5" stroke="#ffe678" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`),
  jieshi_huanhun: svg('sb-svg-icon', `<path d="M14 5C17.5 5 20 7.6 20 11C20 13.8 18.2 15.6 17 17V20.5H11V17C9.8 15.6 8 13.8 8 11C8 7.6 10.5 5 14 5Z" fill="#446878" stroke="#9ef2ff" stroke-width="1.4"/><circle cx="11.8" cy="11.2" r="1.2" fill="#ffe678"/><circle cx="16.2" cy="11.2" r="1.2" fill="#ffe678"/>`),
  diaohu_lishan: svg('sb-svg-icon', `<path d="M4.5 21.5L10.5 10.5L15 16.5L18.5 12L23.5 21.5H4.5Z" fill="#5e5446" stroke="#d8c39c" stroke-width="1.3" stroke-linejoin="round"/><path d="M9.5 6.5H19.5L16.5 9.5" stroke="#ff9a38" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`),
  yuqin_guzong: svg('sb-svg-icon', `<circle cx="14" cy="14" r="8" stroke="#ffe082" stroke-width="1.6" stroke-dasharray="4 3"/><circle cx="14" cy="14" r="3.5" fill="#ff7638" stroke="#fff2c2" stroke-width="1.2"/>`),
  paozhuan_yinyu: svg('sb-svg-icon', `<rect x="5" y="16" width="7.5" height="5.5" rx="1" fill="#8b7355" stroke="#d9c098" stroke-width="1.2"/><path d="M17.5 6.5L22.5 11.5L17.5 16.5L12.5 11.5L17.5 6.5Z" fill="#6be5c4" stroke="#e4fff6" stroke-width="1.3"/>`),
  qinzei_qinwang: svg('sb-svg-icon', `<path d="M6.5 19.5L8 10.5L12 14L14 7.5L16 14L20 10.5L21.5 19.5H6.5Z" fill="#d93829" stroke="#ffe07a" stroke-width="1.4" stroke-linejoin="round"/><path d="M14 4V23.5" stroke="#fff3c4" stroke-width="1.5" stroke-dasharray="2 2"/>`),

  // 第四套 · 混战计 (19-24)
  fudi_chouxin: svg('sb-svg-icon', `<path d="M7.5 12H20.5V16.5C20.5 19.5 17.8 21.5 14 21.5C10.2 21.5 7.5 19.5 7.5 16.5V12Z" fill="#5a5045" stroke="#e0c288" stroke-width="1.4"/><path d="M5 22.5L23 19.5" stroke="#ff7a38" stroke-width="2.2" stroke-linecap="round"/><path d="M14 5.5C15.5 7.5 16.5 8.8 16.2 10.5H11.8C11.5 8.8 12.5 7.5 14 5.5Z" fill="#ff6024"/>`),
  hunshui_moyu: svg('sb-svg-icon', `<path d="M6 14C9.5 9.5 15.5 9.5 19.5 14C15.5 18.5 9.5 18.5 6 14Z" fill="#f5c64f" stroke="#fff0b8" stroke-width="1.3"/><path d="M19.5 14L23.5 10.5V17.5L19.5 14Z" fill="#ffe082"/><path d="M4.5 21C8 19.5 11 22.5 14.5 21C18 19.5 20.5 22 23.5 21" stroke="#7de0f5" stroke-width="1.7" stroke-linecap="round"/>`),
  jinchan_tuoqiao: svg('sb-svg-icon', `<ellipse cx="14" cy="14" rx="5.5" ry="8" fill="#d9a038" stroke="#fff2b8" stroke-width="1.4"/><path d="M14 6V22M9 11.5L19 11.5M9.5 16.5L18.5 16.5" stroke="#5a3810" stroke-width="1.2"/>`),
  guanmen_zhuozei: svg('sb-svg-icon', `<rect x="6" y="6.5" width="7.5" height="15" rx="1" fill="#8b2a22" stroke="#ffd878" stroke-width="1.4"/><rect x="14.5" y="6.5" width="7.5" height="15" rx="1" fill="#8b2a22" stroke="#ffd878" stroke-width="1.4"/><path d="M11 14H17" stroke="#fff0b8" stroke-width="2.2" stroke-linecap="round"/>`),
  yuanjiao_jingong: svg('sb-svg-icon', `<path d="M5.5 19.5L21 6.5" stroke="#ffe082" stroke-width="2.2" stroke-linecap="round"/><path d="M16.5 6H21.5V11" stroke="#ff6e32" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="7" cy="18.5" r="2.6" fill="#52c896" stroke="#d8ffe8" stroke-width="1.1"/>`),
  jiadao_faguo: svg('sb-svg-icon', `<path d="M5 20L14 6L23 20" stroke="#e4c288" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M14 10.5V22" stroke="#ff7a38" stroke-width="2.4" stroke-linecap="round"/><path d="M10.5 14L14 9.5L17.5 14" stroke="#ffe68c" stroke-width="1.8" stroke-linecap="round"/>`),

  // 第五套 · 并战计 (25-30)
  touliang_huanzhu: svg('sb-svg-icon', `<path d="M5.5 7.5H22.5M5.5 21.5H22.5" stroke="#d8c39c" stroke-width="2" stroke-linecap="round"/><rect x="11.5" y="8" width="5" height="13" fill="#e5b242" stroke="#fff2c2" stroke-width="1.2"/>`),
  zhisang_mahuai: svg('sb-svg-icon', `<path d="M14 22V10" stroke="#c89448" stroke-width="2.2" stroke-linecap="round"/><circle cx="14" cy="9" r="5" fill="#4ea86a" stroke="#c4ffd4" stroke-width="1.3"/><path d="M18.5 14.5L23.5 14.5M21 12L23.5 14.5L21 17" stroke="#ffe082" stroke-width="1.8" stroke-linecap="round"/>`),
  jiachi_budian: svg('sb-svg-icon', `<circle cx="14" cy="14" r="7.5" fill="#3a4c56" stroke="#ffe082" stroke-width="1.5"/><path d="M10.5 12.5H12.8M15.2 12.5H17.5" stroke="#fff0b8" stroke-width="1.8" stroke-linecap="round"/><path d="M10.5 17C12.2 15.8 15.8 15.8 17.5 17" stroke="#8de3f5" stroke-width="1.6" stroke-linecap="round"/>`),
  shangwu_chouti: svg('sb-svg-icon', `<path d="M5 12.5L14 5.5L23 12.5" stroke="#ffe082" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M10.5 14V22.5M17.5 14V22.5M10.5 16.5H17.5M10.5 20H17.5" stroke="#ff7030" stroke-width="1.8" stroke-linecap="round"/>`),
  shushang_kaihua: svg('sb-svg-icon', `<path d="M14 22.5V12" stroke="#c8964c" stroke-width="2.2" stroke-linecap="round"/><circle cx="14" cy="8.5" r="3" fill="#ff7868" stroke="#ffe599" stroke-width="1.1"/><circle cx="9.5" cy="12" r="2.6" fill="#ffd878"/><circle cx="18.5" cy="12" r="2.6" fill="#ffd878"/>`),
  fanke_weizhu: svg('sb-svg-icon', `<path d="M7 21L20.5 7.5M16 7H21V12" stroke="#ffcf5c" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M21 21L7.5 7.5M12 7H7V12" stroke="#ff7a48" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="14" cy="14" r="2.4" fill="#fff2b2"/>`),

  // 第六套 · 败战计 (31-36)
  meiren_ji: svg('sb-svg-icon', `<path d="M14 21.5C8.5 17.2 6 14 6 10.5C6 8 8 6 10.5 6C12.1 6 13.3 6.8 14 8C14.7 6.8 15.9 6 17.5 6C20 6 22 8 22 10.5C22 14 19.5 17.2 14 21.5Z" fill="#e0567a" stroke="#ffd8e4" stroke-width="1.4"/>`),
  kongcheng_ji: svg('sb-svg-icon', `<path d="M5.5 21.5V10.5H9V13H12V10.5H16V13H19V10.5H22.5V21.5H5.5Z" fill="#5e646c" stroke="#e2d2b0" stroke-width="1.4" stroke-linejoin="round"/><path d="M11.5 21.5V16.5C11.5 15 12.6 14 14 14C15.4 14 16.5 15 16.5 16.5V21.5" fill="#1a1c20" stroke="#ffe082" stroke-width="1.2"/>`),
  fanjian_ji: svg('sb-svg-icon', `<path d="M7 10.5C10 6.5 18 6.5 21 10.5" stroke="#ff7a48" stroke-width="2" stroke-linecap="round"/><path d="M18 10.5H21.5V7" stroke="#ff7a48" stroke-width="1.8" stroke-linecap="round"/><path d="M21 17.5C18 21.5 10 21.5 7 17.5" stroke="#8de3f5" stroke-width="2" stroke-linecap="round"/><path d="M10 17.5H6.5V21" stroke="#8de3f5" stroke-width="1.8" stroke-linecap="round"/>`),
  kurou_ji: svg('sb-svg-icon', `<path d="M14 4.5L21 9.5L18.5 21.5L14 23.5L9.5 21.5L7 9.5L14 4.5Z" fill="#9c2220" stroke="#ffe07a" stroke-width="1.4"/><path d="M10.5 11.5L17.5 18.5M17.5 11.5L10.5 18.5" stroke="#fff0b8" stroke-width="1.8" stroke-linecap="round"/>`),
  lianhuan_ji: svg('sb-svg-icon', `<circle cx="10.2" cy="14" r="4.8" stroke="#ffe082" stroke-width="2"/><circle cx="17.8" cy="14" r="4.8" stroke="#ff7a38" stroke-width="2"/>`),
  zouwei_shangji: svg('sb-svg-icon', `<path d="M4.5 11H18.5C21 11 22.5 9.5 22.5 7.8C22.5 6.2 21 5 19.2 5" stroke="#9ef2ff" stroke-width="2" stroke-linecap="round"/><path d="M4.5 15.5H21.5C23 15.5 24 16.7 24 18C24 19.4 22.8 20.5 21.2 20.5" stroke="#ffe28a" stroke-width="2" stroke-linecap="round"/><path d="M7 19.5H15.5" stroke="#d8f8ff" stroke-width="1.7" stroke-linecap="round"/>`),

  // Siege Tactics (4 additional bespoke SVGs)
  siege_fire_oxen: svg('sb-svg-icon', `<path d="M6.5 11C7.5 7.5 10.5 6.5 14 7.5C17.5 6.5 20.5 7.5 21.5 11" stroke="#ffe27a" stroke-width="2" stroke-linecap="round"/><path d="M8.5 12.5H19.5L18 20.5H10L8.5 12.5Z" fill="#c93622" stroke="#ffd86b" stroke-width="1.3"/><path d="M11.5 15.5H16.5" stroke="#fff2b2" stroke-width="1.6" stroke-linecap="round"/>`),
  siege_ladders: svg('sb-svg-icon', `<path d="M9.5 22.5L13 5.5M18.5 22.5L22 5.5" stroke="#ffe082" stroke-width="2.1" stroke-linecap="round"/><path d="M10.5 18.5H19.5M11.5 14H20.5M12.5 9.5H21.5" stroke="#d9a452" stroke-width="1.8" stroke-linecap="round"/>`),
  siege_fire_rain: svg('sb-svg-icon', `<path d="M8.5 5.5L5.5 13.5M15 4.5L12 14.5M21.5 6.5L18.5 15.5" stroke="#ff8232" stroke-width="2" stroke-linecap="round"/><circle cx="5.5" cy="16" r="2.2" fill="#ffe066"/><circle cx="12" cy="18" r="2.4" fill="#ff5a22"/><circle cx="18.5" cy="19" r="2.2" fill="#ffe066"/>`),
  siege_flood: svg('sb-svg-icon', `<path d="M4.5 13.5C7.5 9.5 11 9.5 14 13.5C17 17.5 20.5 17.5 23.5 13.5" stroke="#62d6f5" stroke-width="2.2" stroke-linecap="round"/><path d="M4.5 19C7.5 15.5 11 15.5 14 19C17 22 20.5 22 23.5 19" stroke="#b8f2ff" stroke-width="1.8" stroke-linecap="round"/>`)
};

export function getStratagemSvg(id: string, fallback = ''): string {
  return STRATAGEM_SVGS[id] ?? fallback;
}

/** All 10 War Edicts — bespoke vector SVG icons */
export const EDICT_SVGS: Readonly<Record<WarEdictId, string>> = {
  split_crossbow: svg('edict-svg-icon', `<path d="M6 12C10 6.5 18 6.5 22 12" stroke="#ffe082" stroke-width="2"/><path d="M14 5V22M14 5L9 13M14 5L19 13" stroke="#9ef2ff" stroke-width="1.8" stroke-linecap="round"/>`),
  wildfire_beacon: svg('edict-svg-icon', `<path d="M9.5 22L11 14H17L18.5 22H9.5Z" fill="#7c7568" stroke="#d8c39c" stroke-width="1.2"/><path d="M14 4C16 7.2 18.5 9 18.2 12.4C18 14.8 16.2 16 14 16C11.8 16 10 14.6 10.2 12C10.4 9.2 12.2 7.5 14 4Z" fill="#ff6222" stroke="#ffe27a" stroke-width="1.1"/>`),
  shatter_catapult: svg('edict-svg-icon', `<path d="M6 21H22M9 21L12.5 13.5M19 21L15.5 13.5" stroke="#d9a85c" stroke-width="2" stroke-linecap="round"/><path d="M8.5 15.5L20 7.5" stroke="#ffe082" stroke-width="2.3" stroke-linecap="round"/><circle cx="20.5" cy="7.2" r="3" fill="#ff6e32" stroke="#ffe599" stroke-width="1.2"/>`),
  baiqi_frenzy: svg('edict-svg-icon', `<path d="M8 23L19.5 5.5" stroke="#f2c464" stroke-width="2.3" stroke-linecap="round"/><path d="M13 6.5C17 5 21 7 22.5 10.5C19.5 11.5 16.8 11.2 14.5 9.8" fill="#ff5436" stroke="#ffe68c" stroke-width="1.2"/>`),
  iron_vanguard: svg('edict-svg-icon', `<path d="M14 4.5L22 8.2V14.8C22 19.4 18.6 22.4 14 24C9.4 22.4 6 19.4 6 14.8V8.2L14 4.5Z" fill="#2c6eb8" stroke="#ffe28a" stroke-width="1.6"/><path d="M14 8.5V19.5M10 13.5H18" stroke="#e4f6ff" stroke-width="1.8" stroke-linecap="round"/>`),
  gold_harvest: svg('edict-svg-icon', `<circle cx="14" cy="14" r="7.5" fill="#e6ae32" stroke="#fff0b0" stroke-width="1.4"/><rect x="11.4" y="11.4" width="5.2" height="5.2" rx="0.7" fill="#2b2012" stroke="#ffe58f" stroke-width="1"/>`),
  stratagem_master: svg('edict-svg-icon', `<rect x="7" y="5.5" width="14" height="17" rx="2" fill="#443222" stroke="#ffe082" stroke-width="1.4"/><path d="M10.5 10H17.5M10.5 14H17.5M10.5 18H15" stroke="#9ef2ff" stroke-width="1.6" stroke-linecap="round"/>`),
  oil_inferno: svg('edict-svg-icon', `<rect x="8.5" y="10.5" width="11" height="12" rx="2" fill="#8b301c" stroke="#ffe082" stroke-width="1.3"/><path d="M14 4C15.6 6.4 17 7.6 16.8 9.6C16.6 10.8 15.5 11.5 14 11.5C12.5 11.5 11.4 10.6 11.5 9.4C11.6 7.6 12.8 6.4 14 4Z" fill="#ff7428" stroke="#fff099" stroke-width="1"/>`),
  cavalry_trample: svg('edict-svg-icon', `<path d="M7.5 19.5C8 14.5 10.5 12 13.5 10.5L12 7.5L16.5 6L20 9.5L18 11.5L19.5 14.5C17 15 16 17 16.5 19.5H7.5Z" fill="#d9a452" stroke="#fff0c4" stroke-width="1.3" stroke-linejoin="round"/><path d="M5.5 22H22.5" stroke="#ff7a38" stroke-width="1.8" stroke-linecap="round"/>`),
  keep_aegis: svg('edict-svg-icon', `<path d="M6 21.5V11H9.5V13.5H12.5V11H15.5V13.5H18.5V11H22V21.5H6Z" fill="#647078" stroke="#ffe082" stroke-width="1.4"/><path d="M14 4.5L18.5 8.5H9.5L14 4.5Z" fill="#c9362b" stroke="#ffe082" stroke-width="1.1"/>`)
};

export function getEdictSvg(id: WarEdictId): string {
  return EDICT_SVGS[id];
}

/** All 5 Legendary War Synergies — bespoke vector SVG icons */
export const SYNERGY_SVGS: Readonly<Record<WarSynergyId, string>> = {
  fire_arrow_rain: svg('syn-svg-icon', `<path d="M7 20L19 7M12 22L22 11M5 14L14 5" stroke="#ff7a28" stroke-width="2.1" stroke-linecap="round"/><circle cx="19" cy="7" r="2.2" fill="#fff099"/>`),
  meteor_apocalypse: svg('syn-svg-icon', `<circle cx="17" cy="11" r="5" fill="#ff5422" stroke="#ffe678" stroke-width="1.4"/><path d="M5 22L12.5 14.5M8 23L14.5 16.5" stroke="#ffe27a" stroke-width="2" stroke-linecap="round"/>`),
  blood_asura: svg('syn-svg-icon', `<path d="M6 22L21 6M22 22L7 6" stroke="#ff4238" stroke-width="2.4" stroke-linecap="round"/><circle cx="14" cy="14" r="3.4" fill="#ffe066"/>`),
  imperial_aegis: svg('syn-svg-icon', `<path d="M14 4L22.5 8V15C22.5 19.8 18.8 22.8 14 24.4C9.2 22.8 5.5 19.8 5.5 15V8L14 4Z" fill="#c98e22" stroke="#fff4c4" stroke-width="1.6"/><path d="M10.5 14L13 16.5L18 11" stroke="#fff9de" stroke-width="2.2" stroke-linecap="round"/>`),
  wealth_and_guile: svg('syn-svg-icon', `<circle cx="11.5" cy="15" r="6.5" fill="#d9a030" stroke="#fff0b0" stroke-width="1.4"/><rect x="9.3" y="12.8" width="4.4" height="4.4" rx="0.5" fill="#2c1f10" stroke="#ffe58f" stroke-width="0.9"/><path d="M16.5 5.5L22.5 9.5L18 14.5" stroke="#7de8ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M14.5 9.5H21.5" stroke="#ffe68c" stroke-width="1.6" stroke-linecap="round"/>`)
};

export function getSynergySvg(id: WarSynergyId): string {
  return SYNERGY_SVGS[id];
}

/** All 5 Allusion Bonds — bespoke vector SVG icons */
export const BOND_SVGS: Readonly<Record<AllusionBond, string>> = {
  military: svg('bond-svg-icon', `<path d="M6 22L20.5 7.5M16 7H21V12M22 22L7.5 7.5M12 7H7V12" stroke="#ff7662" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>`),
  defense: svg('bond-svg-icon', `<path d="M14 4.5L21.5 8V14.5C21.5 19 18.4 22 14 23.5C9.6 22 6.5 19 6.5 14.5V8L14 4.5Z" fill="#7d6438" stroke="#ffe082" stroke-width="1.5"/>`),
  economy: svg('bond-svg-icon', `<circle cx="14" cy="14" r="7.5" fill="#e6ae32" stroke="#fff0b0" stroke-width="1.4"/><rect x="11.4" y="11.4" width="5.2" height="5.2" rx="0.6" fill="#2b2012" stroke="#ffe58f" stroke-width="1"/>`),
  scheme: svg('bond-svg-icon', `<rect x="7" y="5.5" width="14" height="17" rx="2" fill="#224452" stroke="#7de8ff" stroke-width="1.5"/><path d="M10.5 10.5H17.5M10.5 14.5H17.5M10.5 18H14.5" stroke="#c2f6ff" stroke-width="1.6" stroke-linecap="round"/>`),
  hegemon: svg('bond-svg-icon', `<path d="M5.5 20L7.5 10L12 14L14 6.5L16 14L20.5 10L22.5 20H5.5Z" fill="#d9a432" stroke="#fff3be" stroke-width="1.4" stroke-linejoin="round"/>`)
};

export function getBondSvg(bond: AllusionBond): string {
  return BOND_SVGS[bond];
}

/** All 8 Hero Weapons — bespoke vector SVG icons */
export const WEAPON_SVGS: Readonly<Record<HeroWeaponId, string>> = {
  goujian_sword: svg('weapon-svg-icon', `<path d="M7.5 20.5L21 7M19 6.5L21.5 6.5L21.5 9" stroke="#ffe58f" stroke-width="2.2" stroke-linecap="round"/><path d="M9.5 15L13 18.5" stroke="#c99034" stroke-width="2.2" stroke-linecap="round"/>`),
  bronze_ge: svg('weapon-svg-icon', `<path d="M9 23L17.5 5.5" stroke="#e4b45c" stroke-width="2.2" stroke-linecap="round"/><path d="M15 8.5H23L19.5 12.5H14.5" fill="#d9a452" stroke="#fff0b8" stroke-width="1.2" stroke-linejoin="round"/>`),
  qin_crossbow: svg('weapon-svg-icon', `<path d="M6 12C10 6.5 18 6.5 22 12" stroke="#ffe082" stroke-width="2.1" stroke-linecap="round"/><path d="M14 5.5V22.5" stroke="#d9a452" stroke-width="2.1" stroke-linecap="round"/><path d="M11.5 8.5L14 5L16.5 8.5" fill="#9ef2ff"/>`),
  battle_axe: svg('weapon-svg-icon', `<path d="M9 23L18 6" stroke="#c89448" stroke-width="2.3" stroke-linecap="round"/><path d="M14.5 7.5C19.5 7 22.5 10 21.5 15C18.5 15.5 16 14.2 14.5 12Z" fill="#d94638" stroke="#ffe082" stroke-width="1.2"/>`),
  mohist_flame: svg('weapon-svg-icon', `<path d="M14 4.5C16.2 8 19.5 10.5 19.2 15.5C19 19 16.8 22 14 22C11.2 22 9 19 9.2 15.5C9.4 11.2 12 8.5 14 4.5Z" fill="#ff5a22" stroke="#ffe27a" stroke-width="1.3"/><circle cx="14" cy="16.5" r="2.4" fill="#fff099"/>`),
  thunder_scroll: svg('weapon-svg-icon', `<rect x="6.5" y="6" width="15" height="16" rx="2" fill="#2c3e56" stroke="#8de3f5" stroke-width="1.4"/><path d="M15 8.5L11 14.5H14.5L13 19.5L17.5 13H14L15 8.5Z" fill="#ffe678"/>`),
  iron_mace: svg('weapon-svg-icon', `<path d="M7.5 21.5L16 13" stroke="#b8a898" stroke-width="2.4" stroke-linecap="round"/><circle cx="18.5" cy="10.5" r="4.5" fill="#6e7680" stroke="#ffe082" stroke-width="1.3"/><path d="M18.5 4.5V6.5M24.5 10.5H22.5M22.5 6.5L21 8" stroke="#fff0b8" stroke-width="1.5" stroke-linecap="round"/>`),
  ganjiang_twin: svg('weapon-svg-icon', `<path d="M6.5 21.5L19.5 6.5" stroke="#8de8ff" stroke-width="2.1" stroke-linecap="round"/><path d="M21.5 21.5L8.5 6.5" stroke="#ffcf5c" stroke-width="2.1" stroke-linecap="round"/><circle cx="14" cy="14" r="2.2" fill="#fff4d0"/>`)
};

export function getWeaponSvg(id: HeroWeaponId): string {
  return WEAPON_SVGS[id];
}

/** Scene Archetype SVG Crests + Tactical Intelligence Generator for ALL 50 Campaign Stages */
export const BIOME_CREST_SVGS: Readonly<Record<SceneArchetype, string>> = {
  hangu: svg('biome-svg-icon', `<path d="M4 21L10.5 10L16 17L19.5 12.5L24 21H4Z" fill="#4f8a58" stroke="#c8f2b0" stroke-width="1.3" stroke-linejoin="round"/><circle cx="20.5" cy="7.5" r="2.5" fill="#ffe278"/>`),
  maling: svg('biome-svg-icon', `<path d="M4 21L11 9.5L16.5 16.5L20 12L24 21H4Z" fill="#b86b32" stroke="#ffd894" stroke-width="1.3" stroke-linejoin="round"/><circle cx="20" cy="7.5" r="2.5" fill="#ff9448"/>`),
  coast: svg('biome-svg-icon', `<path d="M4 17.5C7 14 10.5 14 14 17.5C17.5 21 21 21 24 17.5" stroke="#78e0ff" stroke-width="2" stroke-linecap="round"/><path d="M7 14L14 6L21 14H7Z" fill="#5e8a78" stroke="#d4f6e8" stroke-width="1.2" stroke-linejoin="round"/>`),
  changping: svg('biome-svg-icon', `<path d="M4 21L9.5 10.5L14 16L18.5 9L24 21H4Z" fill="#6a4052" stroke="#f0a878" stroke-width="1.3" stroke-linejoin="round"/><circle cx="14" cy="8" r="2.4" fill="#ffb86c"/>`),
  snow_pass: svg('biome-svg-icon', `<path d="M4 21L11 9L16 16.5L19.5 11.5L24 21H4Z" fill="#7c9cb8" stroke="#e4f4ff" stroke-width="1.3" stroke-linejoin="round"/><path d="M19.5 5V10M17 7.5H22" stroke="#ffffff" stroke-width="1.4" stroke-linecap="round"/>`),
  xianyang: svg('biome-svg-icon', `<path d="M6 21V11.5L14 6L22 11.5V21H6Z" fill="#7c2824" stroke="#ffe082" stroke-width="1.4" stroke-linejoin="round"/><path d="M11.5 21V15.5H16.5V21" fill="#2c1814" stroke="#ffe082" stroke-width="1.1"/>`)
};

export interface StageTacticalIntel {
  biomeSvg: string;
  biomeLabel: string;
  tacticalTip: string;
  counterStratagem: string;
}

const BIOME_LABELS: Readonly<Record<SceneArchetype, string>> = {
  hangu: '雄关春谷',
  maling: '秋林伏道',
  coast: '临水要津',
  changping: '暮峡血原',
  snow_pass: '雪岭寒关',
  xianyang: '王都决战'
};

export function getStageTacticalIntel(stage: CampaignStage): StageTacticalIntel {
  const biomeSvg = BIOME_CREST_SVGS[stage.sceneArchetype];
  const biomeLabel = BIOME_LABELS[stage.sceneArchetype];
  const tacticalTip =
    stage.battleRole === 'grand_battle' ? `大型会战（${stage.camps.length}路敌营），速建屯田攒金并用攻城大军反推`
    : stage.battleRole === 'siege' ? `重城强攻局：优先升级霹雳车与锐士兵营突破${stage.camps.length}座敌垒`
    : stage.sceneArchetype === 'snow_pass' ? '雪关寒道行军受阻，善用火攻与烽火台压制敌群'
    : stage.sceneArchetype === 'changping' ? '峡谷死斗局：卡紧高台火力并留滚石与无双斩将'
    : stage.hasRiver ? `河道咽喉（${stage.camps.length}营）：桥头筑连弩与烽火台形成交叉火力`
    : `共 ${stage.camps.length} 路敌营，稳守高台并择机发兵拔寨`;

  const counterStratagem =
    stage.sceneArchetype === 'snow_pass' ? '趁火打劫'
    : stage.battleRole === 'siege' ? '围魏救赵'
    : stage.battleRole === 'grand_battle' ? '反客为主'
    : stage.camps.length >= 3 ? '借刀杀人'
    : '趁火打劫';

  return { biomeSvg, biomeLabel, tacticalTip, counterStratagem };
}

/** Sculpted Warring States Military Merit Seal SVG for ALL 20 Ranks (tier 1..20) */
export function renderRankSealSvg(tier: number): string {
  const palette =
    tier >= 17 ? { fill: '#a62020', stroke: '#ffe47a', inner: '#fff6cc' }
    : tier >= 11 ? { fill: '#7c4c18', stroke: '#ffd266', inner: '#ffe8a8' }
    : tier >= 5 ? { fill: '#2c5e52', stroke: '#8ef0c8', inner: '#d8fff0' }
    : { fill: '#3d4248', stroke: '#d6c6a2', inner: '#f2e8d2' };
  return svg(
    'rank-seal-svg',
    `<path d="M14 3.5L22.5 8V19.5L14 24.5L5.5 19.5V8L14 3.5Z" fill="${palette.fill}" stroke="${palette.stroke}" stroke-width="1.6" stroke-linejoin="round"/><circle cx="14" cy="14" r="6" stroke="${palette.inner}" stroke-width="1" opacity="0.65"/><text x="14" y="17.2" text-anchor="middle" font-size="9" font-weight="900" fill="${palette.inner}">${tier}</text>`
  );
}

/** Normalize Allusion rarity label into clean data attribute */
export function getAllusionRarityTier(rarity: AllusionRarity): 'common' | 'rare' | 'epic' | 'legendary' {
  switch (rarity) {
    case '天命': return 'legendary';
    case '国士': return 'epic';
    case '奇谋': return 'rare';
    default: return 'common';
  }
}

/** Crisp Warring States bronze/jade UI SVGs replacing raw emojis (#088, #090) */
export type UiIconKey =
  | 'jade_bi'
  | 'banliang_coin'
  | 'tiger_tally'
  | 'siege_ram'
  | 'relic_vault'
  | 'gift_chest'
  | 'rank_seal'
  | 'scroll'
  | 'codex'
  | 'scale'
  | 'trophy'
  | 'quest_board'
  | 'granary'
  | 'lightning'
  | 'guide_lamp'
  | 'camp'
  | 'shield'
  | 'cavalry'
  | 'castle'
  | 'flame'
  | 'swords'
  | 'map'
  | 'star'
  | 'gear'
  | 'save'
  | 'crown'
  | 'endless'
  | 'auto_scroll'
  | 'target';

export const UI_SVGS: Readonly<Record<UiIconKey, string>> = {
  // 和氏璧 — imperial green jade bi disc with gilded rim & round center aperture (#090)
  jade_bi: svg('ui-svg-icon jade-bi-svg', `<circle cx="10" cy="10" r="7.4" fill="#2d9d78" stroke="#c8ffe8" stroke-width="1.4"/><circle cx="10" cy="10" r="5.1" stroke="#8ff0c8" stroke-width="0.9" stroke-dasharray="2 1.8"/><circle cx="10" cy="10" r="2.7" fill="#18221c" stroke="#ffe48f" stroke-width="1.1"/>`, '0 0 20 20'),
  // 刀币 — Qin Banliang bronze-gold coin with square hole (#090)
  banliang_coin: svg('ui-svg-icon coin-svg-icon', `<circle cx="10" cy="10" r="7.6" fill="#eab338" stroke="#fff0b0" stroke-width="1.3"/><rect x="7.3" y="7.3" width="5.4" height="5.4" rx="0.6" fill="#2c2214" stroke="#ffe58f" stroke-width="0.9"/>`, '0 0 20 20'),
  // 虎符 — Qin bronze tiger tally
  tiger_tally: svg('ui-svg-icon', `<path d="M4 13.5C4.5 9.8 6.8 7.5 10.5 7.2L13 5.5L16.5 7.5L15.2 10L16.5 13.5H4Z" fill="#d99a32" stroke="#fff0b8" stroke-width="1.3" stroke-linejoin="round"/><path d="M8.5 9.8V12.5M11.5 9.5V12.5" stroke="#5a3410" stroke-width="1.2" stroke-linecap="round"/>`, '0 0 20 20'),
  // 攻城冲车 — replaces tractor emoji (#088)
  siege_ram: svg('ui-svg-icon', `<path d="M3.5 11.5H14.5L17 9.5L14.5 7.5H3.5V11.5Z" fill="#b87634" stroke="#ffe28a" stroke-width="1.2" stroke-linejoin="round"/><path d="M5.5 7.5L8 4.8H12.5L14 7.5" stroke="#d8c39c" stroke-width="1.3"/><circle cx="6.5" cy="14.5" r="2.2" fill="#4c3e30" stroke="#ffe082" stroke-width="1.2"/><circle cx="13.5" cy="14.5" r="2.2" fill="#4c3e30" stroke="#ffe082" stroke-width="1.2"/>`, '0 0 20 20'),
  // 名宝阁/青铜宝匣 — replaces slot machine emoji (#088)
  relic_vault: svg('ui-svg-icon', `<path d="M4.5 8.5H15.5V15.5C15.5 16.3 14.8 17 14 17H6C5.2 17 4.5 16.3 4.5 15.5V8.5Z" fill="#8b3222" stroke="#ffe082" stroke-width="1.3"/><path d="M3.5 8.5L5.5 5H14.5L16.5 8.5H3.5Z" fill="#c88a28" stroke="#fff2b8" stroke-width="1.2" stroke-linejoin="round"/><circle cx="10" cy="12" r="1.8" fill="#fff099"/>`, '0 0 20 20'),
  // 军饷礼匣
  gift_chest: svg('ui-svg-icon', `<rect x="4" y="8" width="12" height="8.5" rx="1.4" fill="#9e3828" stroke="#ffe082" stroke-width="1.3"/><path d="M3.2 8H16.8V6H3.2V8ZM10 6V16.5" stroke="#ffe68c" stroke-width="1.4"/><path d="M7.5 6C7.5 4.4 9 3.6 10 5C11 3.6 12.5 4.4 12.5 6" stroke="#fff3c4" stroke-width="1.2" stroke-linecap="round"/>`, '0 0 20 20'),
  // 军功爵印
  rank_seal: svg('ui-svg-icon', `<path d="M10 2.5L16 5.8V13.8L10 17.5L4 13.8V5.8L10 2.5Z" fill="#9c2a22" stroke="#ffe082" stroke-width="1.4" stroke-linejoin="round"/><circle cx="10" cy="10" r="3.2" fill="#ffd966"/>`, '0 0 20 20'),
  // 三十六计竹简
  scroll: svg('ui-svg-icon', `<rect x="4.5" y="3.5" width="11" height="13" rx="1.6" fill="#463322" stroke="#ffe082" stroke-width="1.3"/><path d="M7.2 7H12.8M7.2 10H12.8M7.2 13H11" stroke="#9ef2ff" stroke-width="1.4" stroke-linecap="round"/>`, '0 0 20 20'),
  // 百典竹册
  codex: svg('ui-svg-icon', `<path d="M3.5 4.8C6 4 8.2 4.5 10 5.8C11.8 4.5 14 4 16.5 4.8V15.2C14 14.4 11.8 14.9 10 16.2C8.2 14.9 6 14.4 3.5 15.2V4.8Z" fill="#3a2c20" stroke="#ffe082" stroke-width="1.3" stroke-linejoin="round"/><path d="M10 5.8V16.2" stroke="#f0c86e" stroke-width="1.2"/>`, '0 0 20 20'),
  // 商鞅铜方升
  scale: svg('ui-svg-icon', `<path d="M10 3.5V16M5 6.5H15M6.5 16H13.5" stroke="#ffe082" stroke-width="1.5" stroke-linecap="round"/><path d="M5 6.5L3.2 11.2H6.8L5 6.5ZM15 6.5L13.2 11.2H16.8L15 6.5Z" fill="#b88836" stroke="#fff0b8" stroke-width="1.1" stroke-linejoin="round"/>`, '0 0 20 20'),
  // 全服榜青铜鼎
  trophy: svg('ui-svg-icon', `<path d="M6 4.5H14V9.5C14 11.8 12.2 13.5 10 13.5C7.8 13.5 6 11.8 6 9.5V4.5Z" fill="#d99e2e" stroke="#fff2b8" stroke-width="1.3"/><path d="M6 6H3.8C3.8 8.2 4.6 9.5 6 9.5M14 6H16.2C16.2 8.2 15.4 9.5 14 9.5M10 13.5V16M7 16H13" stroke="#ffe082" stroke-width="1.4" stroke-linecap="round"/>`, '0 0 20 20'),
  // 军令赏
  quest_board: svg('ui-svg-icon', `<rect x="4.5" y="4" width="11" height="12.5" rx="1.6" fill="#3a281e" stroke="#ffe082" stroke-width="1.3"/><path d="M7.5 3H12.5V5.2H7.5V3Z" fill="#d99a32"/><path d="M7.2 8.5L9 10.3L12.8 6.8M7.2 13H12.8" stroke="#9ef5c8" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`, '0 0 20 20'),
  // 离线屯田
  granary: svg('ui-svg-icon', `<path d="M10 16.5V5.5" stroke="#e4b854" stroke-width="1.7" stroke-linecap="round"/><path d="M10 7.5C7.5 6.8 6.5 5.2 6.5 3.8C8.3 3.8 9.6 5.1 10 7.5ZM10 7.5C12.5 6.8 13.5 5.2 13.5 3.8C11.7 3.8 10.4 5.1 10 7.5Z" fill="#ffe27a"/><path d="M10 11.5C7.2 10.8 6 9.2 6 7.8C8 7.8 9.4 9.1 10 11.5ZM10 11.5C12.8 10.8 14 9.2 14 7.8C12 7.8 10.6 9.1 10 11.5Z" fill="#f5c648"/>`, '0 0 20 20'),
  // 一键变强 / 闪电
  lightning: svg('ui-svg-icon', `<path d="M11.2 2.8L5.2 10.8H9.8L8.8 17.2L14.8 9.2H10.2L11.2 2.8Z" fill="#ffe46b" stroke="#fff7d0" stroke-width="1.1" stroke-linejoin="round"/>`, '0 0 20 20'),
  // 军师引导灯
  guide_lamp: svg('ui-svg-icon', `<circle cx="10" cy="10" r="7" fill="#223642" stroke="#8de8ff" stroke-width="1.4"/><path d="M8.5 7.8C8.5 6.6 9.3 6 10.2 6C11.2 6 11.8 6.6 11.8 7.5C11.8 8.6 10.2 8.9 10.2 10.4M10.2 13.2V13.6" stroke="#fff2b8" stroke-width="1.6" stroke-linecap="round"/>`, '0 0 20 20'),
  // 敌营营寨
  camp: svg('ui-svg-icon', `<path d="M3.5 15.5L10 4.5L16.5 15.5H3.5Z" fill="#8b2a22" stroke="#ffe082" stroke-width="1.3" stroke-linejoin="round"/><path d="M8.2 15.5V11.2L10 9.8L11.8 11.2V15.5" fill="#241210" stroke="#ffd878" stroke-width="1"/>`, '0 0 20 20'),
  // 步弩盾阵
  shield: svg('ui-svg-icon', `<path d="M10 3L15.8 5.6V10.5C15.8 13.8 13.4 16 10 17.2C6.6 16 4.2 13.8 4.2 10.5V5.6L10 3Z" fill="#2c6eb8" stroke="#ffe082" stroke-width="1.4" stroke-linejoin="round"/>`, '0 0 20 20'),
  // 铁骑战车
  cavalry: svg('ui-svg-icon', `<path d="M5.5 14.5C6 10.8 7.8 9 10 7.8L9 5.5L12.5 4.5L15 7L13.5 8.5L14.5 10.8C12.5 11.2 11.8 12.6 12 14.5H5.5Z" fill="#d9a452" stroke="#fff0c4" stroke-width="1.2" stroke-linejoin="round"/><path d="M4 16.5H16" stroke="#ff8240" stroke-width="1.5" stroke-linecap="round"/>`, '0 0 20 20'),
  // 王城
  castle: svg('ui-svg-icon', `<path d="M4 16V8.5H6.8V10.5H8.8V8.5H11.2V10.5H13.2V8.5H16V16H4Z" fill="#6b5c4c" stroke="#ffe082" stroke-width="1.3" stroke-linejoin="round"/><path d="M8.5 16V12.8C8.5 12 9.2 11.4 10 11.4C10.8 11.4 11.5 12 11.5 12.8V16" fill="#241a12"/><path d="M10 3.2L13.5 6.5H6.5L10 3.2Z" fill="#c9362b" stroke="#ffe082" stroke-width="1"/>`, '0 0 20 20'),
  // 烈焰
  flame: svg('ui-svg-icon', `<path d="M10.2 2.8C11.6 5.6 14.8 7.5 14.5 11.5C14.3 14.4 12.4 16.6 10 16.6C7.4 16.6 5.5 14.5 5.7 11.6C5.9 8.8 7.8 7.2 8.2 5.4C8.8 6.8 9.6 7.1 9.9 6C10.1 4.9 9.8 3.8 10.2 2.8Z" fill="#ff5e22" stroke="#ffe07a" stroke-width="1.2"/>`, '0 0 20 20'),
  // 双剑
  swords: svg('ui-svg-icon', `<path d="M4 16L14.5 5.5M11.5 5H15V8.5M16 16L5.5 5.5M8.5 5H5V8.5" stroke="#ffe284" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`, '0 0 20 20'),
  // 舆图
  map: svg('ui-svg-icon', `<path d="M3.5 5.2L7.8 3.8L12.2 5.4L16.5 4V14.8L12.2 16.2L7.8 14.6L3.5 16V5.2Z" fill="#3a4a38" stroke="#ffe082" stroke-width="1.3" stroke-linejoin="round"/><path d="M7.8 3.8V14.6M12.2 5.4V16.2" stroke="#d8c39c" stroke-width="1.1"/>`, '0 0 20 20'),
  // 星辉
  star: svg('ui-svg-icon', `<path d="M10 3L12.2 7.4L17 8.1L13.5 11.5L14.3 16.3L10 14L5.7 16.3L6.5 11.5L3 8.1L7.8 7.4L10 3Z" fill="#ffd95a" stroke="#fff3c4" stroke-width="1.1" stroke-linejoin="round"/>`, '0 0 20 20'),
  // 设置齿轮
  gear: svg('ui-svg-icon', `<circle cx="10" cy="10" r="3" stroke="#ffe082" stroke-width="1.5"/><path d="M10 2.8V4.8M10 15.2V17.2M2.8 10H4.8M15.2 10H17.2M4.9 4.9L6.3 6.3M13.7 13.7L15.1 15.1M15.1 4.9L13.7 6.3M6.3 13.7L4.9 15.1" stroke="#ffe082" stroke-width="1.5" stroke-linecap="round"/>`, '0 0 20 20'),
  // 竹简存档
  save: svg('ui-svg-icon', `<path d="M4.5 3.8H13.2L15.8 6.4V16.2H4.5V3.8Z" fill="#342b22" stroke="#ffe082" stroke-width="1.3" stroke-linejoin="round"/><path d="M7.2 3.8V7.8H12.2V3.8M6.8 16.2V11.5H13.2V16.2" stroke="#ffd878" stroke-width="1.2"/>`, '0 0 20 20'),
  // 敌将冠
  crown: svg('ui-svg-icon', `<path d="M3.8 15L5.2 7.5L8.6 10.5L10 5L11.4 10.5L14.8 7.5L16.2 15H3.8Z" fill="#c9362b" stroke="#ffe082" stroke-width="1.3" stroke-linejoin="round"/>`, '0 0 20 20'),
  // 无尽烽火
  endless: svg('ui-svg-icon', `<path d="M6.8 13C4.8 13 3.5 11.6 3.5 10C3.5 8.4 4.8 7 6.8 7C8.8 7 11.2 13 13.2 13C15.2 13 16.5 11.6 16.5 10C16.5 8.4 15.2 7 13.2 7C11.2 7 8.8 13 6.8 13Z" stroke="#80f5c4" stroke-width="1.8" stroke-linecap="round"/>`, '0 0 20 20'),
  // 军师自动作战 — replaces robot emoji (#088)
  auto_scroll: svg('ui-svg-icon', `<path d="M4 15.5V4.5H12.5L15.5 7.5V15.5H4Z" fill="#243a32" stroke="#8df5c4" stroke-width="1.4" stroke-linejoin="round"/><path d="M7 8.5H12.5M7 11.5H11" stroke="#ffe082" stroke-width="1.4" stroke-linecap="round"/>`, '0 0 20 20'),
  // 索敌准星
  target: svg('ui-svg-icon', `<circle cx="10" cy="10" r="5.5" stroke="#8de8ff" stroke-width="1.5"/><circle cx="10" cy="10" r="1.8" fill="#ffe082"/><path d="M10 2.5V5M10 15V17.5M2.5 10H5M15 10H17.5" stroke="#8de8ff" stroke-width="1.4" stroke-linecap="round"/>`, '0 0 20 20')
};

export function getUiSvg(key: UiIconKey): string {
  return UI_SVGS[key];
}
