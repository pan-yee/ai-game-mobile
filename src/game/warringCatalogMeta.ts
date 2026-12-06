import type { AllusionMod } from './allusions100';
import type { CampaignStage } from './campaigns50';
import type { StratagemEffectKind } from './stratagems36';
import type { KeepSkinId } from './weeklyTrial';

const svg = (cls: string, body: string) =>
  `<svg class="${cls}" viewBox="0 0 28 28" fill="none" aria-hidden="true">${body}</svg>`;

/** All 16 Warring States Relics — unique antique treasure SVG per relic ID */
export const RELIC_SVGS: Readonly<Record<string, string>> = {
  relic_heshibi: svg('relic-svg-icon', `<circle cx="14" cy="14" r="8.5" fill="#e6b238" stroke="#fff2be" stroke-width="1.5"/><circle cx="14" cy="14" r="3.4" fill="#2c1d10" stroke="#ffe07a" stroke-width="1.2"/><path d="M14 3.5V5.5M14 22.5V24.5M3.5 14H5.5M22.5 14H24.5" stroke="#ff7648" stroke-width="1.5" stroke-linecap="round"/>`),
  relic_jiuding: svg('relic-svg-icon', `<path d="M7.5 11H20.5L19 19.5H9L7.5 11Z" fill="#b84a24" stroke="#ffe07a" stroke-width="1.5" stroke-linejoin="round"/><path d="M9.5 19.5L8 23.5M18.5 19.5L20 23.5M14 19.5V23.5M7 8.5C7 6.5 9 6 10 8.5M21 8.5C21 6.5 19 6 18 8.5" stroke="#ffd878" stroke-width="1.6" stroke-linecap="round"/>`),
  relic_goujian: svg('relic-svg-icon', `<path d="M7 21L21 7M18.5 6.5H21.5V9.5" stroke="#ffe68c" stroke-width="2.2" stroke-linecap="round"/><path d="M9 15L13 19" stroke="#ff9a38" stroke-width="2.2" stroke-linecap="round"/>`),
  relic_sunzi: svg('relic-svg-icon', `<rect x="6.5" y="5.5" width="15" height="17" rx="2" fill="#5e4424" stroke="#ffd878" stroke-width="1.4"/><path d="M10.5 6V22M14 6V22M17.5 6V22" stroke="#ffe8a8" stroke-width="1.2" opacity="0.8"/>`),
  relic_mozi_bow: svg('relic-svg-icon', `<path d="M6 12C10 6.5 18 6.5 22 12" stroke="#ffbe48" stroke-width="2.2" stroke-linecap="round"/><path d="M14 5V23M10.5 9L14 5L17.5 9" stroke="#fff0b8" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`),
  relic_shangyang_measure: svg('relic-svg-icon', `<path d="M6.5 11H21.5V19.5H6.5V11Z" fill="#8b6228" stroke="#ffe07a" stroke-width="1.4" stroke-linejoin="round"/><path d="M21.5 14H24.5M10 14.5H18" stroke="#fff0b8" stroke-width="1.6" stroke-linecap="round"/>`),
  relic_ganjiang: svg('relic-svg-icon', `<path d="M6.5 21.5L19.5 6.5" stroke="#c89eff" stroke-width="2.1" stroke-linecap="round"/><path d="M21.5 21.5L8.5 6.5" stroke="#ffe082" stroke-width="2.1" stroke-linecap="round"/>`),
  relic_hufu: svg('relic-svg-icon', `<path d="M7 18.5C7 13 10.5 9.5 15.5 9.5C19 9.5 21.5 11.5 21.5 14.5C21.5 17 19.5 18.5 17 18.5H7Z" fill="#d9a438" stroke="#fff2be" stroke-width="1.4"/><path d="M11 12.5V16M14.5 12V16M18 12.5V15.5" stroke="#4a2c0e" stroke-width="1.3" stroke-linecap="round"/>`),
  relic_bianzhong: svg('relic-svg-icon', `<path d="M5.5 7.5H22.5M9.5 7.5L8 19.5H12.5L11 7.5M17 7.5L15.5 19.5H20L18.5 7.5" fill="#9c6ad8" stroke="#ffe699" stroke-width="1.3" stroke-linejoin="round"/>`),
  relic_guigu: svg('relic-svg-icon', `<path d="M19.5 5.5C12.5 8 8.5 13 6.5 22.5C13 19.5 18.5 14.5 19.5 5.5Z" fill="#70c8e8" stroke="#e4f8ff" stroke-width="1.3" stroke-linejoin="round"/><path d="M6.5 22.5L16.5 10.5" stroke="#ffe082" stroke-width="1.4" stroke-linecap="round"/>`),
  relic_luban: svg('relic-svg-icon', `<path d="M8.5 22.5L12.5 5.5M18.5 22.5L21 5.5M9.5 18.5H19M10.5 14H19.8M11.5 9.5H20.4" stroke="#e4b668" stroke-width="1.8" stroke-linecap="round"/>`),
  relic_taie: svg('relic-svg-icon', `<path d="M7.5 21L20.5 7" stroke="#8ad8ff" stroke-width="2.2" stroke-linecap="round"/><path d="M9.5 15.5L13 19" stroke="#ffe082" stroke-width="2" stroke-linecap="round"/>`),
  relic_qinnu: svg('relic-svg-icon', `<circle cx="14" cy="14" r="7.5" stroke="#8ad8ff" stroke-width="1.6"/><circle cx="14" cy="14" r="3" fill="#ffe07a"/><path d="M14 4.5V8M14 20V23.5M4.5 14H8M20 14H23.5" stroke="#d8f2ff" stroke-width="1.3"/>`),
  relic_daobi: svg('relic-svg-icon', `<path d="M19 6C14 8 10 12.5 8 21.5L12.5 20C14.5 14 17 11 21 9.5L19 6Z" fill="#e6b238" stroke="#fff2be" stroke-width="1.3" stroke-linejoin="round"/><circle cx="9.5" cy="20.5" r="2.2" stroke="#ffe58f" stroke-width="1.2"/>`),
  relic_zhangu: svg('relic-svg-icon', `<ellipse cx="14" cy="15.5" rx="7" ry="5.5" fill="#b83828" stroke="#ffe082" stroke-width="1.5"/><path d="M7.5 6.5L12 12M20.5 6.5L16 12" stroke="#fff0b8" stroke-width="1.7" stroke-linecap="round"/>`),
  relic_dun: svg('relic-svg-icon', `<path d="M14 4.5L21.5 8V14.8C21.5 19.2 18.4 22.2 14 23.8C9.6 22.2 6.5 19.2 6.5 14.8V8L14 4.5Z" fill="#3a6894" stroke="#c8ecff" stroke-width="1.5"/><path d="M14 8.5V19.5" stroke="#ffe082" stroke-width="1.8" stroke-linecap="round"/>`)
};

export function getRelicSvg(id: string): string {
  return RELIC_SVGS[id] ?? RELIC_SVGS.relic_heshibi;
}

/** All 33 Achievements — unique bespoke bronze/gold medal SVGs */
export const ACHIEVEMENT_SVGS: Readonly<Record<string, string>> = {
  ach_first_win: svg('ach-svg-icon', `<path d="M8.5 7H19.5V12.5C19.5 15.8 17 18 14 18C11 18 8.5 15.8 8.5 12.5V7Z" fill="#e0a832" stroke="#fff0b8" stroke-width="1.4"/><path d="M14 18V22M10.5 22H17.5" stroke="#ffe082" stroke-width="1.8" stroke-linecap="round"/>`),
  ach_five_wins: svg('ach-svg-icon', `<circle cx="14" cy="12" r="6" fill="#c9362b" stroke="#ffe07a" stroke-width="1.5"/><path d="M11 17.5L9.5 23.5L14 21L18.5 23.5L17 17.5" stroke="#ffd878" stroke-width="1.5" stroke-linejoin="round"/>`),
  ach_clear_stage5: svg('ach-svg-icon', `<path d="M5 7.5L10.5 5.5L17.5 7.5L23 5.5V20.5L17.5 22.5L10.5 20.5L5 22.5V7.5Z" fill="#3c5e4e" stroke="#d8f2c8" stroke-width="1.4" stroke-linejoin="round"/>`),
  ach_clear_stage10: svg('ach-svg-icon', `<path d="M5.5 20L7.5 10L12 14L14 6.5L16 14L20.5 10L22.5 20H5.5Z" fill="#e0a630" stroke="#fff3be" stroke-width="1.4" stroke-linejoin="round"/>`),
  ach_stars_15: svg('ach-svg-icon', `<path d="M14 4.5L16.8 10.6L23.5 11.4L18.5 16L19.8 22.5L14 19.2L8.2 22.5L9.5 16L4.5 11.4L11.2 10.6L14 4.5Z" fill="#ffd859" stroke="#fff4c4" stroke-width="1.3" stroke-linejoin="round"/>`),
  ach_kills_100: svg('ach-svg-icon', `<path d="M6.5 21.5L20.5 7.5M21.5 21.5L7.5 7.5" stroke="#ff7662" stroke-width="2.2" stroke-linecap="round"/><circle cx="14" cy="14.5" r="2.5" fill="#ffe082"/>`),
  ach_kills_500: svg('ach-svg-icon', `<path d="M14 4C16.2 7.5 19.8 10 19.5 15.5C19.2 19.5 16.8 22.5 14 22.5C11.2 22.5 8.8 19.5 9 15.5C9.2 11 12 8.2 14 4Z" fill="#ff5a22" stroke="#ffe27a" stroke-width="1.3"/>`),
  ach_strat_10: svg('ach-svg-icon', `<rect x="7" y="5.5" width="14" height="17" rx="2" fill="#3a4c56" stroke="#8de8ff" stroke-width="1.4"/><path d="M10.5 10.5H17.5M10.5 14.5H17.5M10.5 18H14.5" stroke="#ffe082" stroke-width="1.5" stroke-linecap="round"/>`),
  ach_ult_5: svg('ach-svg-icon', `<path d="M15.5 4.5L9 15H14L12.5 23.5L19.5 12.5H14.5L15.5 4.5Z" fill="#ffe066" stroke="#ff7a38" stroke-width="1.3" stroke-linejoin="round"/>`),
  ach_coins_200: svg('ach-svg-icon', `<circle cx="14" cy="14" r="7.5" fill="#e6ae32" stroke="#fff0b0" stroke-width="1.4"/><rect x="11.4" y="11.4" width="5.2" height="5.2" rx="0.6" fill="#2b2012" stroke="#ffe58f" stroke-width="1"/>`),
  ach_codex_12: svg('ach-svg-icon', `<path d="M5.5 7.5C8.5 6.5 11.5 7 14 9C16.5 7 19.5 6.5 22.5 7.5V21C19.5 20 16.5 20.5 14 22C11.5 20.5 8.5 20 5.5 21V7.5Z" fill="#3d5244" stroke="#ffe082" stroke-width="1.4" stroke-linejoin="round"/>`),
  ach_tech_5: svg('ach-svg-icon', `<path d="M14 5V22M7 10H21M9 10L6.5 16H11.5L9 10ZM19 10L16.5 16H21.5L19 10Z" stroke="#ffe082" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`),
  ach_clear_stage20: svg('ach-svg-icon', `<path d="M6 21V11L14 5.5L22 11V21H6Z" fill="#4f6c58" stroke="#ffe082" stroke-width="1.4"/><path d="M11 21V15H17V21" fill="#c9362b"/>`),
  ach_clear_stage30: svg('ach-svg-icon', `<path d="M7 22L19 6M9 9L14 14M21 22L9 6" stroke="#ff6e4a" stroke-width="2" stroke-linecap="round"/><circle cx="14" cy="14" r="4" stroke="#ffe68c" stroke-width="1.3"/>`),
  ach_clear_stage40: svg('ach-svg-icon', `<path d="M14 4L21 9.5V17.5L14 23.5L7 17.5V9.5L14 4Z" fill="#8f2920" stroke="#ffe27a" stroke-width="1.4"/><path d="M14 8.5L17.5 14L14 19.5L10.5 14L14 8.5Z" fill="#ffbe48"/>`),
  ach_clear_stage50: svg('ach-svg-icon', `<path d="M5 19.5L7.5 8.5L12 13L14 5L16 13L20.5 8.5L23 19.5H5Z" fill="#d92b24" stroke="#fff3be" stroke-width="1.5" stroke-linejoin="round"/><circle cx="14" cy="15.5" r="2.2" fill="#ffe68c"/>`),
  ach_stars_45: svg('ach-svg-icon', `<path d="M14 4L16.4 9.8L22.5 10.4L17.8 14.6L19.1 20.8L14 17.6L8.9 20.8L10.2 14.6L5.5 10.4L11.6 9.8L14 4Z" fill="#f0b638" stroke="#fff4c4" stroke-width="1.2"/><circle cx="21" cy="6.5" r="1.8" fill="#ffe894"/>`),
  ach_stars_90: svg('ach-svg-icon', `<path d="M14 3.5L16.8 10L23.5 10.8L18.5 15.4L19.9 22L14 18.6L8.1 22L9.5 15.4L4.5 10.8L11.2 10L14 3.5Z" fill="#ff9e36" stroke="#fff4c4" stroke-width="1.3"/><circle cx="6.5" cy="6.5" r="1.8" fill="#ffe894"/><circle cx="21.5" cy="6.5" r="1.8" fill="#ffe894"/>`),
  ach_stars_150: svg('ach-svg-icon', `<circle cx="14" cy="14" r="9.5" fill="#703616" stroke="#ffe47a" stroke-width="1.5"/><path d="M14 6L16.2 11.2L21.5 11.8L17.4 15.5L18.6 20.8L14 18L9.4 20.8L10.6 15.5L6.5 11.8L11.8 11.2L14 6Z" fill="#fff09c"/>`),
  ach_codex_30: svg('ach-svg-icon', `<path d="M5 7C8 6 11 6.5 14 8.5C17 6.5 20 6 23 7V20.5C20 19.5 17 20 14 21.5C11 20 8 19.5 5 20.5V7Z" fill="#2d4c5c" stroke="#9ef2ff" stroke-width="1.4"/><path d="M14 8.5V21.5" stroke="#ffe082" stroke-width="1.3"/>`),
  ach_codex_60: svg('ach-svg-icon', `<rect x="6" y="4.5" width="16" height="19" rx="2.5" fill="#4f355c" stroke="#ffe082" stroke-width="1.4"/><path d="M9.5 9.5H18.5M9.5 13.5H18.5M9.5 17.5H15.5" stroke="#fff2be" stroke-width="1.5" stroke-linecap="round"/>`),
  ach_codex_100: svg('ach-svg-icon', `<path d="M5 10L14 5L23 10H5Z" fill="#d9a438" stroke="#fff2be" stroke-width="1.3"/><path d="M7.5 10V19.5M11.8 10V19.5M16.2 10V19.5M20.5 10V19.5M5 21.5H23" stroke="#ffe082" stroke-width="1.6" stroke-linecap="round"/>`),
  ach_endless_10: svg('ach-svg-icon', `<path d="M14 4.5C17.5 8 20.5 11.5 19.8 16.5C19.2 20.5 16.8 23 14 23C11.2 23 8.8 20.5 8.2 16.5C7.5 11.5 10.5 8 14 4.5Z" fill="#d95426" stroke="#ffe68c" stroke-width="1.3"/><path d="M14 11.5C15.5 13.5 16.2 15.8 15.5 18.2C14.8 19.8 13.2 19.8 12.5 18.2C11.8 15.8 12.5 13.5 14 11.5Z" fill="#fff09c"/>`),
  ach_endless_25: svg('ach-svg-icon', `<path d="M14 4L21.5 7.5V14.5C21.5 19.2 18.2 22.4 14 24C9.8 22.4 6.5 19.2 6.5 14.5V7.5L14 4Z" fill="#445e78" stroke="#ffe082" stroke-width="1.5"/><path d="M10 13.5L13 16.5L18.5 10.5" stroke="#9ef2ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`),
  ach_endless_50: svg('ach-svg-icon', `<circle cx="14" cy="14" r="8.5" fill="#2c1d2e" stroke="#ff7a48" stroke-width="1.6"/><path d="M9.5 17C10.5 11.5 13 8.5 18.5 9.5C17.5 14 15.5 17.5 9.5 17Z" fill="#ffe066"/>`),
  ach_weekly_1: svg('ach-svg-icon', `<rect x="5.5" y="6.5" width="17" height="15.5" rx="2" fill="#3a4c56" stroke="#ffe082" stroke-width="1.4"/><path d="M5.5 11H22.5M10 4.5V8M18 4.5V8M10.5 15.5L13 18L17.5 13.5" stroke="#9ef2ff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`),
  ach_weekly_4: svg('ach-svg-icon', `<path d="M7.5 6.5H20.5V12C20.5 15.8 17.8 18.5 14 18.5C10.2 18.5 7.5 15.8 7.5 12V6.5Z" fill="#c9362b" stroke="#fff0b8" stroke-width="1.4"/><path d="M14 18.5V22.5M9.5 22.5H18.5M14 9.5L15.2 12L17.8 12.3L15.9 14L16.4 16.5L14 15.2L11.6 16.5L12.1 14L10.2 12.3L12.8 12L14 9.5Z" fill="#ffe47a" stroke="#ffe082" stroke-width="1"/>`),
  ach_relics_20: svg('ach-svg-icon', `<path d="M9.5 7H18.5L20 12.5C20 17 17.5 21 14 21.5C10.5 21 8 17 8 12.5L9.5 7Z" fill="#6b4e8e" stroke="#ffe082" stroke-width="1.4"/><path d="M11 5H17" stroke="#fff2be" stroke-width="1.8" stroke-linecap="round"/>`),
  ach_relics_50: svg('ach-svg-icon', `<path d="M7.5 11H20.5L19 19H9L7.5 11Z" fill="#9e3b24" stroke="#ffe47a" stroke-width="1.5"/><path d="M10 19L8.5 23M18 19L19.5 23M14 19V23M9.5 7.5L14 4.5L18.5 7.5" stroke="#fff0b8" stroke-width="1.5" stroke-linecap="round"/>`),
  ach_relics_80: svg('ach-svg-icon', `<circle cx="14" cy="14" r="9" fill="#d99a26" stroke="#fff6c8" stroke-width="1.6"/><circle cx="14" cy="14" r="4" fill="#8f241c" stroke="#ffe68c" stroke-width="1.2"/><path d="M14 2.5V5M14 23V25.5M2.5 14H5M23 14H25.5" stroke="#fff2be" stroke-width="1.6" stroke-linecap="round"/>`),
  ach_tech_24: svg('ach-svg-icon', `<path d="M14 4V23M6 9H22M8 9L5.5 15.5H10.5L8 9ZM20 9L17.5 15.5H22.5L20 9Z" fill="#5e4424" stroke="#9ef2ff" stroke-width="1.5" stroke-linejoin="round"/><circle cx="14" cy="6.5" r="2" fill="#ffe47a"/>`),
  ach_rank_9: svg('ach-svg-icon', `<path d="M6.5 18.5C6.5 12.5 10.5 9 16 9C19.5 9 22 11 22 14.2C22 17 20 18.5 17 18.5H6.5Z" fill="#c98e22" stroke="#fff3be" stroke-width="1.4"/><path d="M10.5 12V16M14 11.5V16M17.5 12V15.5" stroke="#3a1c08" stroke-width="1.4" stroke-linecap="round"/>`),
  ach_rank_20: svg('ach-svg-icon', `<polygon points="14,3.5 22.5,8.5 22.5,19.5 14,24.5 5.5,19.5 5.5,8.5" fill="#9b221e" stroke="#ffe68c" stroke-width="1.6"/><path d="M9.5 17L11 10.5L14 13.5L17 10.5L18.5 17H9.5Z" fill="#ffe68c"/>`)
};

export function getAchievementSvg(id: string): string {
  return ACHIEVEMENT_SVGS[id] ?? ACHIEVEMENT_SVGS.ach_first_win;
}

/** All 4 Shang Yang Tech Trees — bespoke vector SVGs */
export const TECH_SVGS: Readonly<Record<string, string>> = {
  crossbowMastery: svg('tech-svg-icon', `<path d="M5.5 12C9.5 6.5 18.5 6.5 22.5 12" stroke="#ffe082" stroke-width="2.2" stroke-linecap="round"/><path d="M14 5V23M11 8.5L14 4.5L17 8.5" stroke="#9ef2ff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`),
  heroMight: svg('tech-svg-icon', `<path d="M6.5 21.5L20.5 7.5M21.5 21.5L7.5 7.5" stroke="#ff7a52" stroke-width="2.2" stroke-linecap="round"/><circle cx="14" cy="14.5" r="2.8" fill="#ffe27a"/>`),
  shangYangTax: svg('tech-svg-icon', `<circle cx="14" cy="14" r="7.5" fill="#e6ae32" stroke="#fff0b0" stroke-width="1.4"/><rect x="11.4" y="11.4" width="5.2" height="5.2" rx="0.6" fill="#2b2012" stroke="#ffe58f" stroke-width="1"/>`),
  moziFortify: svg('tech-svg-icon', `<path d="M6 21.5V11H9.5V13.5H12.5V11H15.5V13.5H18.5V11H22V21.5H6Z" fill="#5e6870" stroke="#ffe082" stroke-width="1.4"/><path d="M14 4.5L18.5 8.5H9.5L14 4.5Z" fill="#c9362b" stroke="#ffe082" stroke-width="1.1"/>`)
};

export function getTechSvg(key: string): string {
  return TECH_SVGS[key] ?? TECH_SVGS.crossbowMastery;
}

/** All 4 Citadel Keep Skins — bespoke palace silhouette SVGs in signature skin palette */
export const KEEP_SKIN_SVGS: Readonly<Record<KeepSkinId, string>> = {
  qin_imperial: svg('skin-svg-icon', `<path d="M6 21V12L14 6.5L22 12V21H6Z" fill="#6b5e54" stroke="#e4c88c" stroke-width="1.4"/><path d="M11.5 21V15.5H16.5V21" fill="#8b2620"/>`),
  epang_gold: svg('skin-svg-icon', `<path d="M6 21V12L14 6.5L22 12V21H6Z" fill="#c98e22" stroke="#fff2b8" stroke-width="1.4"/><path d="M11.5 21V15.5H16.5V21" fill="#ffe066"/>`),
  greatwall_frost: svg('skin-svg-icon', `<path d="M6 21V12L14 6.5L22 12V21H6Z" fill="#4f7a9e" stroke="#e0f4ff" stroke-width="1.4"/><path d="M11.5 21V15.5H16.5V21" fill="#9ce6ff"/>`),
  obsidian_citadel: svg('skin-svg-icon', `<path d="M6 21V12L14 6.5L22 12V21H6Z" fill="#2e2024" stroke="#ff7a48" stroke-width="1.4"/><path d="M11.5 21V15.5H16.5V21" fill="#e03c28"/>`)
};

export function getKeepSkinSvg(id: KeepSkinId): string {
  return KEEP_SKIN_SVGS[id];
}

/** All 7 Daily Military Quests — bespoke SVGs */
export const QUEST_SVGS: Readonly<Record<string, string>> = {
  dq_military_clears: ACHIEVEMENT_SVGS.ach_first_win,
  dq_military_traps: svg('ach-svg-icon', `<path d="M14 5L21 18.5H7L14 5Z" fill="#c96e28" stroke="#ffe28a" stroke-width="1.4" stroke-linejoin="round"/><path d="M14 10.5V14.5M14 16.5V17" stroke="#fff4d0" stroke-width="1.8" stroke-linecap="round"/>`),
  dq_military_synergies: ACHIEVEMENT_SVGS.ach_stars_15,
  dq_military_kills: ACHIEVEMENT_SVGS.ach_kills_100,
  dq_military_battles: svg('ach-svg-icon', `<path d="M8 5V23M8 6.5L20 10L8 14.5Z" fill="#c9362b" stroke="#ffe082" stroke-width="1.5" stroke-linejoin="round"/>`),
  dq_military_stratagems: ACHIEVEMENT_SVGS.ach_strat_10,
  dq_military_ultimates: ACHIEVEMENT_SVGS.ach_ult_5
};

export function getQuestSvg(id: string): string {
  return QUEST_SVGS[id] ?? ACHIEVEMENT_SVGS.ach_first_win;
}

/** All 36 Stratagems — Tactical Role Badge per StratagemEffectKind */
export const STRATAGEM_ROLE_META: Readonly<Record<StratagemEffectKind, { label: string; tone: string }>> = {
  fire_storm: { label: '群体火攻', tone: 'fire' },
  raid_camp: { label: '直捣敌营', tone: 'siege' },
  charm_turncoat: { label: '策反倒戈', tone: 'scheme' },
  heal_fortify: { label: '修城固守', tone: 'defense' },
  gold_rain: { label: '天降刀币', tone: 'economy' },
  fear_slow: { label: '全域控场', tone: 'scheme' },
  summon_elite: { label: '精锐召援', tone: 'military' },
  chain_bolt: { label: '连锁雷火', tone: 'fire' },
  boss_snipe: { label: '斩将狙杀', tone: 'military' },
  oxen_charge: { label: '火牛破阵', tone: 'siege' },
  tower_overdrive: { label: '塔阵狂热', tone: 'defense' },
  ward_shield: { label: '金钟护体', tone: 'defense' }
};

export function getStratagemRoleBadge(kind: StratagemEffectKind): { label: string; tone: string } {
  return STRATAGEM_ROLE_META[kind];
}

/** All 100 Allusions — Structured build-crafting stat chips derived directly from AllusionMod */
export function getAllusionStatChips(mod: AllusionMod): string[] {
  const chips: string[] = [];
  if (mod.heroAtk) chips.push(`主公攻+${Math.round(mod.heroAtk * 100)}%`);
  if (mod.heroSpeed) chips.push(`移速+${Math.round(mod.heroSpeed * 100)}%`);
  if (mod.towerDmg) chips.push(`塔伤+${Math.round(mod.towerDmg * 100)}%`);
  if (mod.towerRate) chips.push(`射速+${Math.round(mod.towerRate * 100)}%`);
  if (mod.towerRange) chips.push(`射程+${Math.round(mod.towerRange * 100)}%`);
  if (mod.buildDiscount) chips.push(`造价-${Math.round(mod.buildDiscount * 100)}%`);
  if (mod.goldGain) chips.push(`刀币+${Math.round(mod.goldGain * 100)}%`);
  if (mod.keepMaxHp) chips.push(`王城+${mod.keepMaxHp}血`);
  if (mod.allyPower) chips.push(`友军+${Math.round(mod.allyPower * 100)}%`);
  if (mod.stratagemCd) chips.push(`冷却-${Math.round(mod.stratagemCd * 100)}%`);
  if (mod.critChance) chips.push(`暴击+${Math.round(mod.critChance * 100)}%`);
  if (mod.burnBonus) chips.push(`灼烧+${Math.round(mod.burnBonus * 100)}%`);
  return chips;
}

const UNIT_SHORT_LABELS: Readonly<Record<string, string>> = {
  infantry: '步卒',
  heavy: '重甲',
  archer: '弩手',
  cavalry: '轻骑',
  chariot: '战车',
  ram: '冲车',
  sapper: '工兵',
  boss: '统帅'
};

/** All 50 Campaign Stages — Threat & Reward Telemetry Pills */
export function getStageTelemetryPills(stage: CampaignStage): {
  startGoldLabel: string;
  rewardJadeLabel: string;
  highGroundLabel: string;
  garrisonLabel: string;
} {
  const highPads = stage.pads.filter(p => p.elevation >= 3).length;
  const units = Array.from(new Set(stage.camps.map(c => UNIT_SHORT_LABELS[c.preferredUnit] ?? c.preferredUnit)));
  return {
    startGoldLabel: `初资 ${stage.startGold}`,
    rewardJadeLabel: `封赏 +${stage.rewardJade}璧`,
    highGroundLabel: `高台 ${highPads}/${stage.pads.length}`,
    garrisonLabel: `敌阵：${units.join('/')}`
  };
}
