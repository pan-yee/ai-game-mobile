import {
  computeStageBestScore,
  computeStages1To3TotalScore,
  fetchCloudSaveDetailed,
  fetchLeaderboard,
  findSelfLeaderboardRank,
  getLeaderboardEntryWave,
  initializeCloudProfile,
  installCloudSyncLifecycleHooks,
  recordStageBestScore,
  saveMetaAndQueueCloudSync,
  sendTelemetry,
  submitLeaderboardScore,
  syncCloudSaveDetailed,
  type CloudErrorCode,
  type LeaderboardBoard
} from './game/cloudApi';
import './style.css';
import type { ReplayLog, TargetingMode } from '@wardspire/core';
import {
  ALLUSION_MILESTONES,
  ALLUSIONS_100,
  BOND_INFO,
  claimAllusionMilestone,
  computeAllusionMilestoneBonus,
  countClaimableAllusionMilestones,
  getRecommendedAllusionIndex,
  type AllusionBond,
  type AllusionRarity,
  type WarringAllusion
} from './game/allusions100.ts';
import {
  claimRankReward,
  countClaimableRankRewards,
  getPlayerRank,
  RANK_MILESTONE_REWARDS,
  WARRING_RANKS_20
} from './game/ranks20';
import { exportSaveCode, importSaveCode } from './game/shareCard';
import { getVictoryPosterShareText, renderVictoryPosterDataUrl, type VictoryPosterData } from './game/posterCard';
import {
  buildChallengeUrl,
  evaluateChallengeResult,
  getKeepSkin,
  getWeeklyResetCountdown,
  getWeeklyTrial,
  KEEP_SKINS,
  parseChallengeUrl,
  weeklyMutatorToEngineMutator,
  type ChallengeEvaluation,
  type ChallengeLinkParams
} from './game/weeklyTrial';
import { WAR_SYNERGIES, previewWarSynergy } from './game/edicts';
import { BATTLE_HOTKEY_LEGEND, getBattleHotkeyButton, isBattleTypingTarget } from './game/battleHotkeys';
import { AudioSystem } from './game/audio.ts';
import { BATTLE_ROLE_LABELS, CAMPAIGNS_50, TOTAL_CAMPAIGN_STAGES, getCampaignStage, getRecommendedPower } from './game/campaigns50.ts';
import { getAutoDraftSeconds } from './game/campaignTemplates';
import { SIEGE_TACTICS, SIEGE_TACTIC_MAP, type TacticDoctrine } from './game/siegeTactics.ts';
import { ARMY_BURST_ALLOWANCE, ENDLESS_MUTATORS, GRAND_SIEGE_COST, RECRUIT_SQUADS, VICTORY_HOLD_SECONDS, type ManualArmyStance, type RecruitSquad } from './game/war3dEngine.ts';
import {
  claimDailyQuest,
  claimDailyQuestChest,
  claimIdleGranary,
  computeAccountPower,
  computeIdleGranaryReward,
  computeRelicPullPayment,
  computeRelicTotals,
  countMilitaryRewards,
  DAILY_QUEST_MAX_ACTIVITY,
  DAILY_QUESTS,
  dailyQuestActivity,
  exchangeEssenceForRelic,
  getDailyChallenge,
  getRelicPityStatus,
  payForRelicPull,
  pullRelics,
  RELIC_DROP_RATES,
  RELIC_ESSENCE_EXCHANGE_COST,
  RELIC_PITY_SLOT_RATES,
  RELIC_PITY_THRESHOLDS,
  WARRING_RELICS,
  type DailyMutator,
  type PullResult
} from './game/retention.ts';
import type { War3DScene } from './game/scene3d.ts';
import { DialogueManager, type DialogueLine } from './game/dialogue.ts';
import { LEVEL_SCRIPTS } from './game/levels.ts';
import {
  ACHIEVEMENTS,
  canClaimDaily,
  claimDailySupplyDetailed,
  clearLocalBackup,
  countClaimableAchievements,
  ensureDailyReset,
  getCheckInStatus,
  getTechCost,
  getTodayStr,
  hasAffordableTechUpgrade,
  hasLocalBackup,
  loadMeta,
  recordCampaignVictory,
  recordWeeklyTrialResult,
  restoreLocalBackup,
  saveLocalBackupBeforeRestore,
  saveMeta,
  TECH_CONFIG,
  type MetaProgress
} from './game/storage.ts';
import {
  STRATAGEM_MAP,
  STRATAGEMS_36,
  type StratagemCategory
} from './game/stratagems36.ts';
import {
  GENERAL_PROFILES,
  PAD_CONFIGS,
  War3DEngine,
  type Battle3DStats,
  type BattleMode,
  type BuildPad,
  type GeneralId,
  type PadBuildingKind
} from './game/war3dEngine.ts';

// ==================== STATE ====================
import { GENERAL_DEFAULT_WEAPONS, HERO_WEAPON_MAP, HERO_WEAPONS } from './game/weapons';
import {
  getAllusionRarityTier,
  getBondSvg,
  getEdictSvg,
  getStageTacticalIntel,
  getStratagemSvg,
  getSynergySvg,
  getUiSvg,
  getWeaponSvg,
  renderRankSealSvg
} from './game/warringIcons';
import {
  getAchievementSvg,
  getAllusionStatChips,
  getKeepSkinSvg,
  getQuestSvg,
  getRelicSvg,
  getStageTelemetryPills,
  getStratagemRoleBadge,
  getTechSvg
} from './game/warringCatalogMeta';
import {
  getAllusionArchetypeProfile,
  getCampSiegeIntel,
  getGeneralStratagemFit,
  getMutatorSvg,
  getPadTacticalAdvice,
  getRelicStarSummary,
  getTowerLevelProfile
} from './game/warringTacticalMatrix';
import { ALLIED_CLASSES, ENEMY_ARCHETYPES, PAD_KIND_LIST } from './game/war3dEngine';

let meta: MetaProgress = loadMeta();
initializeCloudProfile(meta);
installCloudSyncLifecycleHooks();
saveMeta(meta);
let lobbyFullExpanded = false;
let victoryPoster: VictoryPosterData | null = null;
let selectedGeneral: GeneralId = 'baiqi';
let selectedLevel = Math.min(TOTAL_CAMPAIGN_STAGES, Math.max(1, meta.unlockedLevel));
let activeChapter = getCampaignStage(selectedLevel).chapter;
const chapterLabels = ['一·关中 1-10', '二·合纵 11-20', '三·鏖兵 21-30', '四·灭国 31-40', '五·终章 41-50'];
type TacticTab = TacticDoctrine | 'stratagem';
let tacticTab: TacticTab = 'stratagem';
const tacticPages = { siege: 0, defense: 0 };
let activeMode: BattleMode = 'campaign';
let activeDailyMutators: DailyMutator[] = [];
let inBattle = false;
let lastReplayLog: ReplayLog | null = null;
let targetSlotIndex = 0;
let activeStratFilter: 'ALL' | StratagemCategory = 'ALL';
let activeBondFilter: 'ALL' | AllusionBond = 'ALL';
let activeAllusionSubFilter: 'ALL' | 'UNDISCOVERED' | AllusionRarity = 'ALL';
let toastTimer = 0;
let minimapTapFx: { x: number; y: number; at: number } | null = null;
let ultFlashTimer = 0;
let lastShownKillCombo = 0;
let controlsHintTimer: number | undefined;
let guideReplayRequested = false;
let standingPadDwellSec = 0;
let standingPadCandidate: string | null = null;
let draftPaused = false;
let draftHoverPaused = false;

function highlightStatNumbers(text: string): string {
  const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return escaped.replace(/([+-]?\d+(?:\.\d+)?%|[+-]\d+(?:\.\d+)?|\d+(?:\.\d+)?秒)/g, '<strong class="stat-hl">$1</strong>');
}

function renderStratagemIconHtml(id: string, fallback: string): string {
  return getStratagemSvg(id, fallback);
}

function renderHeroUltIconHtml(generalId: GeneralId): string {
  if (generalId === 'sunbin') {
    return `<svg class="sb-svg-icon" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <rect x="6" y="6.5" width="16" height="15" rx="2.5" fill="#2c5e72" stroke="#8be4ff" stroke-width="1.4"/>
      <path d="M15.5 8.5L10.8 15H14.5L12.5 20.5L17.8 13.5H14.2L15.5 8.5Z" fill="#ffe678"/>
    </svg>`;
  }
  if (generalId === 'limu') {
    return `<svg class="sb-svg-icon" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <path d="M6 22L21.5 6.5" stroke="#ffe07a" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M17.5 5.5L23.5 4.5L22.5 10.5L19.5 8.5Z" fill="#fff3c4" stroke="#ffd05c" stroke-width="1.1"/>
      <path d="M7.5 13C11.5 11.5 15.5 13 18.5 16.5" stroke="#7de0f5" stroke-width="1.8" stroke-linecap="round"/>
    </svg>`;
  }
  // Bai Qi: blazing crimson-gold Qin crescent halberd (replaces plain blood drop emoji!)
  return `<svg class="sb-svg-icon" viewBox="0 0 28 28" fill="none" aria-hidden="true">
    <path d="M7 22.5L20 9.5" stroke="#ffd878" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M13 6C18.5 5.5 22.5 9.5 22 15C20 12.2 17.2 10.2 13 10.5V6Z" fill="#fff2c2" stroke="#ffb84d" stroke-width="1.2" stroke-linejoin="round"/>
    <path d="M18.5 5.5L23 4.5L22 9" stroke="#ff5c38" stroke-width="1.6" stroke-linecap="round"/>
  </svg>`;
}

const SIEGE_BANNER_SVG = `<svg class="pad-svg-icon" viewBox="0 0 28 28" fill="none" aria-hidden="true"><path d="M8 4.5V23.5" stroke="#ffe082" stroke-width="2.2" stroke-linecap="round"/><path d="M9.5 6H21.5L18.5 10.5L21.5 15H9.5V6Z" fill="#c9362b" stroke="#ffd878" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
const COMBO_BLADE_SVG = `<svg class="combo-svg-icon" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M3.5 14.5L14 4M11 3.5H14.5V7" stroke="#fff0b8" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M14.5 14.5L4 4M7 3.5H3.5V7" stroke="#ffd066" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function renderStageTrapIconHtml(id: string): string {
  switch (id) {
    case 'hangu_boulders':
      return `<svg class="trap-svg-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M3 4.5L7 6.5M2.5 8L6 9" stroke="#ffe599" stroke-width="1.3" stroke-linecap="round"/><path d="M9.5 5L15 6.8L16.5 12L12.8 15.8L7.5 14.5L6.5 9.2L9.5 5Z" fill="#a89378" stroke="#fff0c4" stroke-width="1.3" stroke-linejoin="round"/><path d="M9.5 8.5L13 10.5" stroke="#5d4d3e" stroke-width="1.2" stroke-linecap="round"/></svg>`;
    case 'gudu_sluice':
      return `<svg class="trap-svg-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M2.5 11.5C5 8.5 8 8.5 10 11.5C12 14.5 15 14.5 17.5 11.5" stroke="#8de8ff" stroke-width="2" stroke-linecap="round"/><path d="M3.5 15C6 12.6 8.5 12.6 10.5 15C12.5 17 15 17 17 15" stroke="#ffe599" stroke-width="1.4" stroke-linecap="round"/></svg>`;
    case 'road_caltrops':
      return `<svg class="trap-svg-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M10 3.5L12.5 10L16.5 15.5L10 13L3.5 15.5L7.5 10L10 3.5Z" fill="#d8cfc0" stroke="#ffe599" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
    case 'war_drum_rally':
      return `<svg class="trap-svg-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true"><ellipse cx="10" cy="11" rx="6" ry="4.8" fill="#c9362b" stroke="#ffe082" stroke-width="1.4"/><path d="M4.5 4.5L8.5 9M15.5 4.5L11.5 9" stroke="#fff0c4" stroke-width="1.5" stroke-linecap="round"/></svg>`;
    default:
      return `<svg class="trap-svg-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M10 3C11.8 6 14.5 7.8 14.2 11.4C14 14.2 12.2 16 10 16C7.6 16 5.8 14.2 6 11.2C6.2 8.2 8.2 6.4 10 3Z" fill="#ff6a28" stroke="#ffe58c" stroke-width="1.2"/></svg>`;
  }
}

function renderPadIconHtml(kind: PadBuildingKind): string {
  switch (kind) {
    case 'crossbow':
      return `<svg class="pad-svg-icon" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <path d="M5.5 11.5C9.5 6.5 18.5 6.5 22.5 11.5" stroke="#ffe082" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M6.5 11.5L14 15.5L21.5 11.5" stroke="#9fd8f0" stroke-width="1.2"/>
        <path d="M14 5.5V22.5" stroke="#d9a652" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M11.5 8L14 4.5L16.5 8" fill="#fff2c2"/>
      </svg>`;
    case 'ballista':
      return `<svg class="pad-svg-icon" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <path d="M4.5 12C9 6.2 19 6.2 23.5 12" stroke="#ffcf5c" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M14 4V23" stroke="#e4b45c" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M10.5 8.5L14 3.5L17.5 8.5Z" fill="#ff7442" stroke="#ffe599" stroke-width="1"/>
        <path d="M9.5 19.5H18.5" stroke="#c89a4a" stroke-width="2" stroke-linecap="round"/>
      </svg>`;
    case 'catapult':
      return `<svg class="pad-svg-icon" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <path d="M6 21.5H22M9 21.5L12.5 13.5M19 21.5L15.5 13.5" stroke="#d9a85c" stroke-width="2" stroke-linecap="round"/>
        <path d="M8.5 15.5L20 7.5" stroke="#ffe082" stroke-width="2.4" stroke-linecap="round"/>
        <circle cx="20.5" cy="7.2" r="3" fill="#ff6e32" stroke="#ffe599" stroke-width="1.2"/>
      </svg>`;
    case 'beacon':
      return `<svg class="pad-svg-icon" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <path d="M9.5 22.5L11 14H17L18.5 22.5H9.5Z" fill="#7c7568" stroke="#d8c39c" stroke-width="1.3"/>
        <path d="M14 4.5C15.5 7.5 18.2 9 18 12.2C17.8 14.5 16 15.5 14 15.5C11.8 15.5 10 14.2 10.2 11.8C10.4 9.2 12.4 7.8 14 4.5Z" fill="#ff6a28" stroke="#ffe27a" stroke-width="1.1"/>
      </svg>`;
    case 'flamethrower':
      return `<svg class="pad-svg-icon" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect x="6" y="13.5" width="9.5" height="8" rx="1.5" fill="#9a6434" stroke="#f0c474" stroke-width="1.3"/>
        <path d="M15.5 16.5H19.5" stroke="#ffe082" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M19.5 13C22.5 12 24.5 14.2 24 17C23.5 19.6 21 20.8 19 19.2C20.2 18 20.4 15.2 19.5 13Z" fill="#ff5a22" stroke="#ffe27a" stroke-width="1.1"/>
      </svg>`;
    case 'barracks':
      return `<svg class="pad-svg-icon" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <path d="M14 4.5L22 8.2V14.8C22 19.4 18.6 22.4 14 24C9.4 22.4 6 19.4 6 14.8V8.2L14 4.5Z" fill="#b82924" stroke="#ffd878" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="M14 8.5V19.5M10 13.5H18" stroke="#ffe79e" stroke-width="1.8" stroke-linecap="round"/>
      </svg>`;
    case 'farm':
    default:
      return `<svg class="pad-svg-icon" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <path d="M14 22.5V8.5" stroke="#e4b854" stroke-width="2" stroke-linecap="round"/>
        <path d="M14 10.5C11 9.5 9.5 7.5 9.5 5.5C11.8 5.5 13.5 7.2 14 10.5ZM14 10.5C17 9.5 18.5 7.5 18.5 5.5C16.2 5.5 14.5 7.2 14 10.5Z" fill="#ffe27a"/>
        <path d="M14 15.2C10.5 14.5 8.5 12.6 8.5 10.6C11.2 10.6 13.2 12.2 14 15.2ZM14 15.2C17.5 14.5 19.5 12.6 19.5 10.6C16.8 10.6 14.8 12.2 14 15.2Z" fill="#f5c648"/>
        <path d="M8 22.5H20" stroke="#76b865" stroke-width="2" stroke-linecap="round"/>
      </svg>`;
  }
}

function spawnHudCoinFly(count = 3): void {
  if (!inBattle || typeof document === 'undefined') return;
  const target = hudGoldEl.getBoundingClientRect();
  if (!target.width && !target.height) return;
  const startX = window.innerWidth * 0.5;
  const startY = window.innerHeight * 0.44;
  const dx = target.left + target.width * 0.5 - startX;
  const dy = target.top + target.height * 0.5 - startY;
  for (let i = 0; i < count; i++) {
    const coin = document.createElement('span');
    coin.className = 'hud-fly-coin';
    const spreadX = (Math.random() - 0.5) * 44;
    const spreadY = (Math.random() - 0.5) * 26;
    coin.style.left = `${Math.round(startX + spreadX)}px`;
    coin.style.top = `${Math.round(startY + spreadY)}px`;
    coin.style.setProperty('--fly-dx', `${Math.round(dx - spreadX)}px`);
    coin.style.setProperty('--fly-dy', `${Math.round(dy - spreadY)}px`);
    coin.style.animationDelay = `${i * 55}ms`;
    document.body.appendChild(coin);
    coin.addEventListener('animationend', () => coin.remove(), { once: true });
    window.setTimeout(() => coin.remove(), 800);
  }
  const pill = hudGoldEl.parentElement;
  if (pill) {
    pill.classList.remove('hud-gold-pop');
    void pill.offsetWidth;
    pill.classList.add('hud-gold-pop');
  }
}
let pendingPowerWarning: number | undefined;
let appToastTimer: number | undefined;
let siegeBannerShownAt = 0;
let pendingDemolishPadId: string | null = null;
let pendingDemolishTimer: number | undefined;

const audio = new AudioSystem();
audio.applySettings(meta.settings);

// ==================== DOM REFS ====================
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const modalSettings = $('modal-settings');
let settingsTrigger: HTMLElement | null = null;
let pausedBeforeSettings = false;
const volumeKeys = ['masterVolume', 'bgmVolume', 'sfxVolume'] as const;
const flagKeys = ['screenShake', 'showDamageNumbers', 'rememberBattleMode'] as const;
const lastPurchaseClick = new Map<string, number>();

function purchaseClick(key: string, purchase: () => void): void {
  const now = performance.now();
  if (now - (lastPurchaseClick.get(key) ?? -Infinity) < 300) return;
  lastPurchaseClick.set(key, now);
  purchase();
}

const screenLobby = $<HTMLElement>('screen-lobby');
const screenBattle = $<HTMLElement>('screen-battle');
const threeStage = $<HTMLElement>('three-stage');

const metaPowerEl = $<HTMLElement>('meta-power');
const metaStarsEl = $<HTMLElement>('meta-stars');
const metaJadeEl = $<HTMLElement>('meta-jade');
const metaTicketsEl = $<HTMLElement>('meta-tickets');
const metaCodexEl = $<HTMLElement>('meta-codex');
const btnCodexCountEl = $<HTMLElement>('btn-codex-count');
const btnClaimIdleEl = $<HTMLButtonElement>('btn-claim-idle');
const idleJadePreviewEl = $<HTMLElement>('idle-jade-preview');
const feverOverlayEl = $<HTMLElement>('fever-overlay');
const feverPillEl = $<HTMLElement>('fever-pill');
const campaignStripEl = $<HTMLElement>('campaign-strip');
const generalGridEl = $<HTMLElement>('general-grid');
const lobbyLoadoutStripEl = $<HTMLElement>('lobby-loadout-strip');

const hudStagePill = $<HTMLElement>('hud-stage-pill');
const hudKeepTrail = $<HTMLElement>('hud-keep-trail');
const hudKeepFill = $<HTMLElement>('hud-keep-fill');
const hudKeepText = $<HTMLElement>('hud-keep-text');
let lastKeepHpPct = 100;
const hudGoldEl = $<HTMLElement>('hud-gold');
const fortressStateEl = $<HTMLElement>('hud-fortress-state');
const siegeReadyBanner = $<HTMLElement>('siege-ready-banner');
const siegeReadyMessage = $<HTMLElement>('siege-ready-message');
const feastButton = $<HTMLButtonElement>('btn-feast-army');
const forgeButton = $<HTMLButtonElement>('btn-forge-weapons');
const cameraModeButton = $<HTMLButtonElement>('btn-camera-mode');
const mutatorHud = $<HTMLElement>('hud-endless-mutator');
const armoryButton = $<HTMLButtonElement>('btn-armory-pop');
const armoryPopover = $<HTMLElement>('armory-popover');
const expandDrawer = $<HTMLElement>('expand-drawer');
const expandButton = $<HTMLButtonElement>('btn-expand');
const prosperityButton = $<HTMLButtonElement>('btn-city-prosperity');
const expandCityLevel = $<HTMLElement>('expand-city-level');
const expandEconomySummary = $<HTMLElement>('expand-economy-summary');
const recruitButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-recruit-squad]'));
const hudCampsEl = $<HTMLElement>('hud-camps');
const hudCampShieldEl = $<HTMLElement>('hud-camp-shield');
const hudHeroRespawnEl = $<HTMLElement>('hud-hero-respawn');
const hudWaveLabel = $<HTMLElement>('hud-wave-label');
const btnNextWave = $<HTMLButtonElement>('btn-next-wave');
const btnTacticPage = $<HTMLButtonElement>('btn-tactic-page');
const btnAutoUpgrade = $<HTMLButtonElement>('btn-auto-upgrade');
const hudBondsEl = $<HTMLElement>('hud-bonds');
const hudAllusionCountEl = $<HTMLElement>('hud-allusion-count');
const btnCounterAttack = $<HTMLButtonElement>('btn-counter-attack');
const btnCameraFocus = $<HTMLButtonElement>('btn-camera-focus');
const stratagemSlotsEl = $<HTMLElement>('stratagem-slots');
const padDrawerEl = $<HTMLElement>('pad-drawer');
const padDrawerTitle = $<HTMLElement>('pad-drawer-title');
const padDrawerElev = $<HTMLElement>('pad-drawer-elev');
const padDrawerProgress = $<HTMLElement>('pad-drawer-progress');
const padDrawerProgressFill = $<HTMLElement>('pad-drawer-progress-fill');
const padDrawerCompare = $<HTMLElement>('pad-drawer-compare');
const padDrawerActions = $<HTMLElement>('pad-drawer-actions');
const padRadialWheelEl = $<HTMLElement>('pad-radial-wheel');
const questGuidePillEl = $<HTMLButtonElement>('quest-guide-pill');
const questGuideTextEl = $<HTMLElement>('quest-guide-text');
const copyChallengeButton = $<HTMLButtonElement>('btn-copy-challenge');
let activeRunSeed = 101;
let incomingChallenge: ChallengeLinkParams | null = typeof window !== 'undefined' ? parseChallengeUrl(window.location.search) : null;
let activeChallenge: ChallengeLinkParams | null = null;
const battleToastEl = $<HTMLElement>('battle-toast');
const appToastEl = $<HTMLButtonElement>('app-toast');
const toastTagEl = $<HTMLElement>('toast-tag');
const toastMsgEl = $<HTMLElement>('toast-msg');
const controlsHintEl = $<HTMLElement>('hud-controls-hint');

// Modals
const modalStratagems = $<HTMLElement>('modal-stratagems');
const modalAllusions = $<HTMLElement>('modal-allusions');
const modalDraft = $<HTMLElement>('modal-draft');
const modalTech = $<HTMLElement>('modal-tech');
const modalResult = $<HTMLElement>('modal-result');
const modalRanks = $<HTMLElement>('modal-ranks');
const modalSaveTransfer = $<HTMLElement>('modal-save-transfer');
const modalConfirm = $<HTMLElement>('modal-confirm');
const saveCodeField = $<HTMLTextAreaElement>('save-transfer-code');
const posterPreview = $<HTMLImageElement>('poster-preview-img');
const posterButton = $<HTMLButtonElement>('btn-share-poster');
const copyPosterButton = $<HTMLButtonElement>('btn-copy-poster');
const ultCutin = $('ult-cutin');
const ultCutinPortrait = $<HTMLImageElement>('ult-cutin-portrait');
const ultCutinTitle = $('ult-cutin-title');
const modalCampaigns = $<HTMLElement>('modal-campaigns');
const modalAchievements = $<HTMLElement>('modal-achievements');
const modalRelics = $<HTMLElement>('modal-relics');
const modalQuests = $<HTMLElement>('quests-modal');

// Unified Modal Stack & Pause Manager (#084)
const NON_BLOCKING_OVERLAYS: HTMLElement[] = [
  modalStratagems,
  modalAllusions,
  modalTech,
  modalRanks,
  modalSaveTransfer,
  modalCampaigns,
  modalAchievements,
  modalRelics,
  modalQuests,
  modalSettings
];
let activeOverlayModal: HTMLElement | null = null;
let modalTriggerEl: HTMLElement | null = null;
let pausedBeforeModal = false;
let confirmOnOk: (() => void) | null = null;
let confirmTriggerEl: HTMLElement | null = null;

function openOverlayModal(modal: HTMLElement, trigger?: HTMLElement | null): void {
  const alreadyOpen = activeOverlayModal === modal && !modal.classList.contains('hidden');
  if (!alreadyOpen) {
    if (activeOverlayModal && activeOverlayModal !== modal) {
      activeOverlayModal.classList.add('hidden');
    } else if (inBattle) {
      pausedBeforeModal = engine.paused;
    }
    activeOverlayModal = modal;
    modalTriggerEl = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    if (inBattle) {
      engine.paused = true;
      keysDown.clear();
      resetJoystick();
    }
    setArmoryPopover(false);
    modal.classList.remove('hidden');
    const focusTarget = modal.querySelector<HTMLElement>('.modal-close, button:not(:disabled), input:not(:disabled)');
    focusTarget?.focus();
  }
}

function closeOverlayModal(modal: HTMLElement, forceResume = false): void {
  if (modal.classList.contains('hidden')) return;
  modal.classList.add('hidden');
  if (activeOverlayModal === modal) {
    activeOverlayModal = null;
    if (inBattle && !engine.awaitingDraft && !engine.ended && !edictModal.open) {
      engine.paused = forceResume ? false : pausedBeforeModal;
    }
    modalTriggerEl?.focus();
    modalTriggerEl = null;
  }
}

function closeConfirmDialog(): void {
  modalConfirm.classList.add('hidden');
  confirmOnOk = null;
  confirmTriggerEl?.focus();
  confirmTriggerEl = null;
}

function openConfirmDialog(opts: {
  title: string;
  bodyHtml: string;
  okLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
}): void {
  confirmTriggerEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  $('confirm-title').textContent = opts.title;
  $('confirm-body').innerHTML = opts.bodyHtml;
  $('btn-confirm-ok').textContent = opts.okLabel ?? '确认';
  $('btn-confirm-cancel').textContent = opts.cancelLabel ?? '取消';
  confirmOnOk = opts.onConfirm;
  modalConfirm.classList.remove('hidden');
  $('btn-confirm-ok').focus();
}

$('btn-confirm-cancel').addEventListener('click', closeConfirmDialog);
$('btn-confirm-close').addEventListener('click', closeConfirmDialog);
modalConfirm.addEventListener('click', (ev) => {
  if (ev.target === modalConfirm) closeConfirmDialog();
});
$('btn-confirm-ok').addEventListener('click', () => {
  const fn = confirmOnOk;
  closeConfirmDialog();
  fn?.();
});

for (const overlay of NON_BLOCKING_OVERLAYS) {
  overlay.addEventListener('click', (ev) => {
    if (ev.target !== overlay) return;
    if (overlay === modalSettings) closeSettings();
    else closeOverlayModal(overlay);
  });
}

// Commercial Battle HUD refs
const bossHpBarEl = $<HTMLElement>('boss-hp-bar');
const bossHpNameEl = $<HTMLElement>('boss-hp-name');
const bossHpValEl = $<HTMLElement>('boss-hp-val');
const bossHpTrailEl = $<HTMLElement>('boss-hp-trail');
const bossHpFillEl = $<HTMLElement>('boss-hp-fill');
let lastBossHpPct = 100;
let lastBossName = '';
const cutinBannerEl = $<HTMLElement>('cutin-banner');
const cutinTagEl = $<HTMLElement>('cutin-tag');
const cutinTitleEl = $<HTMLElement>('cutin-title');
const cutinSubEl = $<HTMLElement>('cutin-sub');
const hudComboEl = $<HTMLElement>('hud-combo');
const btnHeroUlt = $<HTMLButtonElement>('btn-ult');
const ultIconEl = $<HTMLElement>('ult-icon');
const ultNameEl = $<HTMLElement>('ult-name');
const ultBarFillEl = $<HTMLElement>('ult-bar-fill');
const ultPctEl = $<HTMLElement>('ult-pct');
const minimapCanvas = $<HTMLCanvasElement>('minimap-canvas');
const minimapCtx = minimapCanvas.getContext('2d')!;
const btnQualityEl = $<HTMLButtonElement>('btn-quality');
const btnAutoBattleEl = $<HTMLButtonElement>('btn-auto-battle');
const manualCommandBar = $<HTMLElement>('manual-command-bar');
const manualStanceButtons = manualCommandBar.querySelectorAll<HTMLButtonElement>('[data-manual-stance]');
const hudAutoIntentEl = $<HTMLElement>('hud-auto-intent');
const btnQuickBuildEl = $<HTMLButtonElement>('btn-quick-build');
const guideBarEl = $<HTMLElement>('guide-bar');
const lobbyGuideHeader = $<HTMLElement>('lobby-header');
const guideStepBadgeEl = $<HTMLElement>('guide-step-badge');
const guideTextEl = $<HTMLElement>('guide-text');
const btnGuideNextEl = $<HTMLButtonElement>('btn-guide-next');
let cutinTimer = 0;
let draftAutoTimer: number | null = null;
let guideStep = 0; // 0 = inactive, 1 = Lobby CTA highlight (#068)

// ==================== ENGINE & 3D SCENE ====================
let scene3d: War3DScene | null = null;
let pendingBattleResult: number | undefined;
const dialogue = new DialogueManager();
const dialogueBanner = $<HTMLElement>('dialogue-banner');
const dialogueSkip = $<HTMLButtonElement>('dialogue-skip');
const dialogueAdvance = $<HTMLButtonElement>('dialogue-advance');
let renderedDialogue: DialogueLine | undefined;

const dialogueProgressEl = $<HTMLElement>('dialogue-progress');
const dialogueProgressFillEl = $<HTMLElement>('dialogue-progress-fill');

function renderDialogue(): void {
  const line = dialogue.activeLine;
  if (!line) engine.setPreBattleBriefingHold(false);
  const briefing = engine.preBattleBriefingHold;
  screenBattle.classList.toggle('briefing-active', briefing);
  const skipLabel = briefing ? '立即开战 ▸' : '跳过';
  if (dialogueSkip.textContent !== skipLabel) {
    dialogueSkip.textContent = skipLabel;
    dialogueAdvance.setAttribute('aria-label', briefing ? '结束战前军议' : '下一句');
  }
  if (line) {
    dialogueProgressEl.classList.remove('hidden');
    dialogueProgressFillEl.style.width = `${Math.round(dialogue.progress * 100)}%`;
  }
  if (line === renderedDialogue) return;
  renderedDialogue = line;
  dialogueBanner.classList.toggle('hidden', !line);
  if (!line) {
    dialogueProgressEl.classList.add('hidden');
    dialogueProgressFillEl.style.width = '0%';
    return;
  }
  battleToastEl.classList.add('hidden');
  toastTimer = 0;
  dialogueBanner.dataset.tone = line.tone ?? 'ally';
  $<HTMLImageElement>('dialogue-portrait').src = line.portrait;
  $('dialogue-speaker').textContent = line.speaker;
  $('dialogue-title').textContent = line.title;
  $('dialogue-text').textContent = line.text;
  syncQuestGuidePill();
}

function dismissBriefing(): void {
  if (!engine.preBattleBriefingHold) return;
  dialogue.skip();
  renderDialogue();
}

dialogueBanner.addEventListener('click', event => {
  if ((event.target as HTMLElement).closest('#dialogue-skip')) {
    dialogue.skip();
  } else {
    dialogue.advance();
  }
  renderDialogue();
});

screenBattle.addEventListener('click', event => {
  const target = event.target as HTMLElement;
  if (target.closest([
    '#btn-next-wave', '#btn-quick-build', '#btn-grand-siege', '#btn-lead-siege',
    '#btn-counter-attack', '#btn-ult', '#btn-city-prosperity', '#btn-feast-army',
    '#btn-forge-weapons', '.strat-btn', '.pad-build-btn', '[data-recruit-squad]', '[data-manual-stance]'
  ].join(','))) dismissBriefing();
}, true);
for (const control of [threeStage, $('joystick-zone'), minimapCanvas]) {
  control.addEventListener('pointerdown', dismissBriefing, true);
}

const edictModal = $<HTMLDialogElement>('edict-modal');
const trapButton = $<HTMLButtonElement>('btn-stage-trap');
const spotlight = $('action-spotlight');
const spotlightSteps = [
  ['btn-quick-build', '① 建首座防塔（点亮金按钮或点选高台）'],
  ['btn-stage-trap', '② 敌军逼近时，点机关按钮重创先锋！'],
  ['btn-ult', '③ 怒气满后，点【Q 无双大招】清屏破阵！']
] as const;
let spotlightActive = false;
let spotlightStep = -1;
let spotlightTrapUsed = false;
let spotlightHoldsAutoBuild = false;
let spotlightInitialTowerCount = 0;

function defensivePadCount(): number {
  return engine.pads.filter(pad => pad.kind !== null && pad.kind !== 'farm' && pad.kind !== 'barracks').length;
}

function syncSpotlight(): void {
  const builtTower = spotlightActive && defensivePadCount() > spotlightInitialTowerCount;
  if (spotlightHoldsAutoBuild && (!spotlightActive || !inBattle || builtTower || engine.stats.elapsed >= 30)) {
    engine.autoUpgrade = true;
    spotlightHoldsAutoBuild = false;
  }
  const trapVisible = engine.wave >= 1 && !!engine.stageTrap && !trapButton.classList.contains('hidden');
  const step = !spotlightActive || !inBattle || engine.ended || engine.preBattleBriefingHold ||
      !!engine.activeBoss || cutinTimer > 0 || !dialogueBanner.classList.contains('hidden') ? -1
    : !builtTower ? 0
    : (!spotlightTrapUsed && trapVisible) ? 1
    : (spotlightTrapUsed || engine.wave >= 2) ? 2 : -1;
  if (step === spotlightStep) return;
  if (spotlightStep >= 0) $(spotlightSteps[spotlightStep][0]).classList.remove('spotlight-target');
  spotlightStep = step;
  spotlight.classList.toggle('hidden', step < 0);
  if (step === -1) return;
  const [target, message] = spotlightSteps[step];
  let resolvedMsg: string = message;
  if (step === 1 && engine.stageTrap) {
    const cleanTrap = engine.stageTrap.label.replace(/^[^\u4e00-\u9fa5A-Za-z0-9]+/, '').trim() || engine.stageTrap.name;
    resolvedMsg = `② 点击【${cleanTrap}】粉碎敌军先头部队！`;
  } else if (step === 2) {
    resolvedMsg = `③ 怒气满后，点【Q ${GENERAL_PROFILES[engine.generalId].ultimateName}】清屏破阵！`;
  }
  $('action-spotlight-text').textContent = resolvedMsg;
  $(target).classList.add('spotlight-target');
}

const engine = new War3DEngine(meta, {
  onEdictOffer: choices => {
    $('edict-choices').replaceChildren(...choices.map(choice => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'edict-card';
      button.dataset.rarity = choice.rarity;
      button.dataset.edictId = choice.id;
      const name = document.createElement('strong');
      name.className = 'edict-name-row';
      name.innerHTML = `<span class="edict-svg-wrap">${getEdictSvg(choice.id)}</span><span>${choice.name}</span>`;
      const rarity = document.createElement('span');
      rarity.className = 'edict-tag';
      rarity.textContent = `${{ rare: '稀有', epic: '史诗', legendary: '传说' }[choice.rarity]} · ${choice.tag}`;
      const summary = document.createElement('span');
      summary.innerHTML = highlightStatNumbers(choice.summary);
      button.append(name, rarity, summary);
      const fusion = previewWarSynergy(engine.activeEdicts, choice.id);
      if (fusion) {
        const badge = document.createElement('span');
        badge.className = 'edict-synergy-badge';
        badge.innerHTML = `<span class="syn-svg-wrap">${getSynergySvg(fusion.id)}</span>羁绊进化：${fusion.name}`;
        badge.title = fusion.summary;
        button.classList.add('edict-synergy-ready');
        button.append(badge);
      }
      button.onclick = () => {
        if (!engine.chooseEdict(choice.id)) return;
        sendTelemetry(meta, 'edict_chosen', engine.stage.id, { edict: choice.id });
        edictModal.close();
        syncBattleHud();
      };
      return button;
    }));
    if (!edictModal.open) edictModal.showModal();
  },
  onSynergyUnlocked: synergy => {
    saveMeta(meta);
    sendTelemetry(meta, 'synergy_unlocked', engine.stage.id, { synergy: synergy.id });
    renderBattleSynergies();
  },
  onVoice: id => audio.playVoice(id),
  onStageTrap: () => {
    saveMeta(meta);
    spotlightTrapUsed = true;
    syncSpotlight();
    engine.shake = Math.max(engine.shake, 0.85);
    scene3d?.triggerHitstop(0.06);
    if (engine.stageTrap?.id === 'hangu_boulders') {
      scene3d?.focusCinematic(0, -14, 1.05);
      showCutIn('函谷绝杀', '高崖滚石 · 雷霆万钧！', '巨石破甲击退险隘敌阵，重创先头部队！');
    } else if (engine.stageTrap) {
      showCutIn('地利破敌', `${engine.stageTrap.label} · 发动！`, '借地利奇谋重创来犯敌军！');
    }
    sendTelemetry(meta, 'stage_trap', engine.stage.id, { trap: engine.stageTrap?.id });
  },
  onBossSpawn: (bossName, maxHp) => {
    const liveBoss = engine.enemies.find(e => e.archetype === 'boss');
    if (liveBoss) scene3d?.focusCinematic(liveBoss.x, liveBoss.z, 1.25);
    engine.shake = Math.max(engine.shake, 0.72);
    scene3d?.triggerHitstop(0.085);
    const waveScript = LEVEL_SCRIPTS[engine.stage.id]?.waves.find(w => w.bossRoads?.length);
    const bossLine = waveScript?.alert?.[1] ?? `敌军统帅率部压境（生命 ${maxHp}）· 速放滚石与计策迎敌！`;
    showCutIn('敌将临阵', `${bossName} · 兵临城下`, `${bossLine}（生命 ${maxHp}）`);
  },
  onCampCollapse: (x, z) => scene3d?.focusCinematic(x, z),
  onCombatFeedback: (x, z, label) => scene3d?.spawnCombatFeedback(x, z, label),
  onDialogue: (trigger, lines) => {
    if (!inBattle) return;
    if (trigger !== 'wave_alert') dialogue.clear();
    if (trigger === 'pre_battle' && lines.length) {
      engine.setPreBattleBriefingHold(true);
      audio.playVoice(`${engine.generalId}_briefing`);
      // Concise 4.5s per briefing line with live auto-advance bar (#069)
      dialogue.enqueue(lines.map(line => ({ ...line, durationSec: 4.5 })));
    } else {
      dialogue.enqueue(lines);
    }
    renderDialogue();
  },
  onOilBlast: (x, z) => scene3d?.spawnOilBlastPopup(x, z),
  onSfx: (sfx) => audio.play(sfx),
  onToast: (tag, msg) => showToast(tag, msg),
  onBattleAlert: line => {
    if (!inBattle) return;
    dialogue.enqueue([line]);
    renderDialogue();
  },
  onUltimateCast: (genName, ultName, desc, heroUltimate) => {
    if (!heroUltimate) {
      showCutIn('主公无双觉醒', `🔥 ${genName} · 【${ultName}】`, desc);
      return;
    }
    spotlightActive = false;
    syncSpotlight();
    scene3d?.focusCinematic(engine.hero.x, engine.hero.z);
    sendTelemetry(meta, 'hero_ultimate', engine.stage.id, { generalId: engine.generalId });
    ultCutinPortrait.src = GENERAL_PROFILES[engine.generalId].portrait;
    ultCutinTitle.textContent = ultName;
    ultCutin.classList.remove('playing');
    void ultCutin.offsetWidth;
    ultCutin.classList.add('playing');
  },
  onDamageFloat: (x, z, amount, isCrit) => {
    scene3d?.spawnDamagePopup(x, z, amount, isCrit);
  },
  onAllusionDraft: (choices) => openDraftModal(choices),
  onBattleEnd: (victory, stats, rewardJade, replayLog, stars) => {
    spotlightActive = false;
    syncSpotlight();
    lastReplayLog = replayLog;
    ensureDailyReset(meta);
    const beforeRank = getPlayerRank(meta);
    const ticketsBefore = meta.tickets;
    audio.setCombatIntensity(victory ? 'victory' : 'calm');
    let totalJade = rewardJade;
    const runScore = Math.round(stats.enemiesSlain * 20 + stats.campsDestroyed * 400 + Math.max(0, 1200 - stats.elapsed * 8));
    const weeklySpec = engine.mode === 'weekly' ? getWeeklyTrial() : null;
    if (engine.mode === 'endless') {
      if (stats.wave > meta.bestEndlessWave) meta.bestEndlessWave = stats.wave;
      const bonusTickets = Math.floor(stats.wave / 3);
      if (bonusTickets > 0) meta.tickets += bonusTickets;
    } else if (victory) {
      meta.wins += 1;
      meta.tickets += 1; // Every victory grants +1 Tiger Talisman for Relic Gacha!
      if (engine.mode === 'weekly' && weeklySpec) {
        const weeklyRes = recordWeeklyTrialResult(meta, weeklySpec.weekKey, runScore);
        if (weeklyRes.isNewWeek) {
          totalJade += weeklySpec.mutator.rewardJade;
          meta.tickets += 2;
        }
      } else if (engine.mode === 'daily') {
        const today = getTodayStr();
        if (meta.dailyChallengeClearedDate !== today) {
          const dc = getDailyChallenge(today);
          meta.dailyChallengeClearedDate = today;
          meta.dailyChallengeClears = (meta.dailyChallengeClears ?? 0) + 1;
          totalJade += dc.rewardJade;
          meta.tickets += dc.rewardTickets;
        }
      } else {
        if (engine.levelId === 1) {
          lobbyFullExpanded = true;
          screenLobby.classList.remove('lobby-newbie-compact');
          $('btn-expand-lobby-modes').classList.add('hidden');
        }
        recordCampaignVictory(meta, engine.levelId, stars);
      }
    }
    meta.jade += totalJade;
    if (stats.wave > meta.bestWave) meta.bestWave = stats.wave;
    const afterRank = getPlayerRank(meta);
    const rewardTickets = Math.max(0, meta.tickets - ticketsBefore);

    // Evaluate incoming friend challenge (#122) & clear URL query on completion
    let challengeEval: ChallengeEvaluation | null = null;
    if (activeChallenge) {
      const challengeScore = victory ? runScore : Math.max(0, Math.round(stats.enemiesSlain * 10 + stats.campsDestroyed * 200));
      challengeEval = evaluateChallengeResult(activeChallenge, challengeScore);
      activeChallenge = null;
      incomingChallenge = null;
      if (typeof window !== 'undefined' && typeof window.history?.replaceState === 'function') {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete('challenge');
        cleanUrl.searchParams.delete('by');
        cleanUrl.searchParams.delete('weekly');
        cleanUrl.searchParams.delete('wk');
        window.history.replaceState({}, '', cleanUrl.toString());
      }
    }

    const clearSec = Math.round(stats.elapsed * 10) / 10;
    const campaignBoard = victory && engine.mode === 'campaign' && engine.levelId <= 3;
    if (campaignBoard) {
      const stageScore = computeStageBestScore(stars, clearSec, stats.enemiesSlain);
      recordStageBestScore(meta, engine.levelId, stageScore);
      const totalStars = [1, 2, 3].reduce((sum, stage) => sum + (meta.levelStars[stage] ?? 0), 0);
      const totalScore = computeStages1To3TotalScore(meta);
      void submitLeaderboardScore(meta, {
        board: 'stages1to3',
        generalId: engine.generalId,
        score: totalScore,
        stars: totalStars,
        clearSec
      });
    } else if (victory && engine.mode === 'weekly' && weeklySpec) {
      void submitLeaderboardScore(meta, {
        board: 'weekly',
        generalId: engine.generalId,
        score: runScore,
        stars,
        clearSec,
        weekKey: weeklySpec.weekKey
      });
    } else if (engine.mode === 'endless') {
      const score = stats.wave * 1_000 + stats.enemiesSlain * 10 + stats.campsDestroyed * 100;
      void submitLeaderboardScore(meta, {
        board: 'endless',
        generalId: engine.generalId,
        score,
        stars: 0,
        clearSec,
        bestWave: stats.wave
      });
    }
    saveMetaAndQueueCloudSync(meta, 800);
    sendTelemetry(meta, 'battle_end', engine.stage.id, { mode: engine.mode, victory, stars, clearSec });
    const extraResult = { beforeRank, afterRank, rewardTickets, challengeEval, runScore };
    if (victory) {
      pendingBattleResult = window.setTimeout(() => {
        pendingBattleResult = undefined;
        openResultModal(victory, stats, totalJade, stars, extraResult);
      }, VICTORY_HOLD_SECONDS * 1000);
    } else {
      openResultModal(victory, stats, totalJade, stars, extraResult);
    }
  }
});

let sceneModule: Promise<typeof import('./game/scene3d.ts')> | undefined;

function loadScene3D() {
  return sceneModule ??= import('./game/scene3d.ts').catch(error => {
    sceneModule = undefined;
    throw error;
  });
}

function ensureScene3D(Scene: typeof War3DScene): War3DScene {
  if (!scene3d) {
    scene3d = new Scene(threeStage, engine, {
      onCoinCombo: count => audio.playCoinCombo(count),
      onTaxTick: amount => spawnHudCoinFly(Math.min(5, Math.max(2, Math.ceil(amount / 45)))),
      onSelectPad: (padId) => {
        if (!padId) {
          clearSelectedPad();
          return;
        }
        standingSelection = false;
        pendingDemolishPadId = null;
        window.clearTimeout(pendingDemolishTimer);
        engine.selectedPadId = padId;
        controlsHintEl.classList.add('hidden');
        renderPadDrawer();
      },
      onGroundTap: (wx, wz) => {
        // First tap outside closes open build wheel / upgrade card cleanly without accidentally issuing a rally order
        if (engine.selectedPadId) {
          clearSelectedPad();
          return;
        }
        engine.issueManualGroundOrder(wx, wz);
        controlsHintEl.classList.add('hidden');
      },
      onSelectCamp: (campId) => {
        engine.issueManualCampOrder(campId);
        controlsHintEl.classList.add('hidden');
      }
    });
  }
  return scene3d;
}

function vibrateTap(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch { /* ignore unsupported haptics */ }
}

// ==================== TOAST ====================
function showToast(tag: string, msg: string): void {
  if (
    !dialogueBanner.classList.contains('hidden') ||
    !padRadialWheelEl.classList.contains('hidden') ||
    !padDrawerEl.classList.contains('hidden') ||
    !expandDrawer.classList.contains('hidden') ||
    !siegeReadyBanner.classList.contains('hidden') ||
    !spotlight.classList.contains('hidden') ||
    !cutinBannerEl.classList.contains('hidden')
  ) return;
  toastTagEl.textContent = tag;
  toastMsgEl.textContent = msg;
  battleToastEl.classList.remove('hidden');
  toastTimer = 1.85;
}

function hideAppNotice(): void {
  window.clearTimeout(appToastTimer);
  appToastEl.classList.add('hidden');
}

function showAppNotice(title: string, body: string): void {
  window.clearTimeout(appToastTimer);
  $('app-toast-title').textContent = title;
  $('app-toast-body').textContent = body;
  appToastEl.classList.remove('hidden');
  appToastTimer = window.setTimeout(hideAppNotice, 4200);
}

appToastEl.addEventListener('click', hideAppNotice);

function showCutIn(tag: string, title: string, sub: string): void {
  cutinTagEl.textContent = tag;
  cutinTitleEl.textContent = title;
  cutinSubEl.textContent = sub;
  cutinBannerEl.classList.remove('hidden');
  cutinTimer = 2.4;
}

// ==================== TACTICAL MINIMAP RADAR ====================
function drawMinimap(): void {
  const w = minimapCanvas.width;
  const h = minimapCanvas.height;

  // Cohesive Warring States muted slate-jade parchment radar (matches bronze HUD instead of neon green!)
  minimapCtx.fillStyle = '#22332c';
  minimapCtx.fillRect(0, 0, w, h);

  const toMap = (wx: number, wz: number) => ({
    x: ((wx + 24) / 48) * w,
    y: ((wz + 24) / 48) * h
  });

  // Central courtyard circle with subtle antique bronze ring
  minimapCtx.fillStyle = '#484a3e';
  minimapCtx.beginPath();
  minimapCtx.arc(w * 0.5, h * 0.5, w * 0.23, 0, Math.PI * 2);
  minimapCtx.fill();
  minimapCtx.strokeStyle = 'rgba(218, 178, 96, 0.36)';
  minimapCtx.lineWidth = 1;
  minimapCtx.stroke();

  // Build Pads
  for (const p of engine.pads) {
    const pt = toMap(p.x, p.z);
    minimapCtx.fillStyle = p.kind ? '#6ee7b7' : 'rgba(255,255,255,0.45)';
    minimapCtx.fillRect(pt.x - 2, pt.y - 2, 4, 4);
  }

  // Royal Keep center
  minimapCtx.fillStyle = '#ffd859';
  minimapCtx.fillRect(w * 0.5 - 4, h * 0.5 - 4, 8, 8);

  // Fortress control
  for (const c of engine.camps) {
    if (c.destroyed && !c.captured) continue;
    const pt = toMap(c.x, c.z);
    minimapCtx.fillStyle = c.captured ? '#ffd859' : `#${c.color.toString(16).padStart(6, '0')}`;
    minimapCtx.fillRect(pt.x - 4, pt.y - 4, 8, 8);
    minimapCtx.strokeStyle = c.captured ? '#4ef5a8' : '#fff';
    minimapCtx.lineWidth = c.captured ? 2 : 1;
    minimapCtx.strokeRect(pt.x - 4, pt.y - 4, 8, 8);
    if (!c.destroyed && c.id === engine.manualTargetCampId) {
      const pulse = (1 + Math.sin(engine.time * 6)) / 2;
      for (const [color, width] of [['#e82f49', 3.5], ['#ffd66e', 1.2]] as const) {
        minimapCtx.strokeStyle = color;
        minimapCtx.lineWidth = width;
        minimapCtx.beginPath();
        minimapCtx.arc(pt.x, pt.y, 7 + pulse * 2, 0, Math.PI * 2);
        minimapCtx.stroke();
      }
    }
    if (c.captured) {
      minimapCtx.fillStyle = '#184534';
      minimapCtx.fillRect(pt.x - 1, pt.y - 1, 2, 2);
    } else if (!engine.waveActive && engine.hasUpcomingWave && !engine.preBattleBriefingHold) {
      const pulse = 0.5 + 0.5 * Math.sin(engine.time * 7);
      minimapCtx.strokeStyle = `rgba(255, 98, 64, ${0.4 + pulse * 0.55})`;
      minimapCtx.lineWidth = 1.5;
      minimapCtx.beginPath();
      minimapCtx.arc(pt.x, pt.y, 6 + pulse * 3, 0, Math.PI * 2);
      minimapCtx.stroke();
    }
  }

  // Allies
  minimapCtx.fillStyle = '#4ef5a8';
  for (const a of engine.allies) {
    const pt = toMap(a.x, a.z);
    minimapCtx.fillRect(pt.x - 1.5, pt.y - 1.5, 3, 3);
  }

  // Enemies
  for (const e of engine.enemies) {
    const pt = toMap(e.x, e.z);
    minimapCtx.fillStyle = e.archetype === 'boss' ? '#ffb733' : '#ff4030';
    const r = e.archetype === 'boss' ? 4 : 2;
    minimapCtx.beginPath();
    minimapCtx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
    minimapCtx.fill();
  }

  // Planned Autonomous Route on Tactical Minimap!
  if (engine.autoPlanWaypoints.length > 0) {
    const startPt = toMap(engine.hero.x, engine.hero.z);
    minimapCtx.strokeStyle = '#7ef5b4';
    minimapCtx.lineWidth = 1.6;
    minimapCtx.setLineDash([3, 2]);
    minimapCtx.beginPath();
    minimapCtx.moveTo(startPt.x, startPt.y);
    for (const wp of engine.autoPlanWaypoints) {
      const p = toMap(wp.x, wp.z);
      minimapCtx.lineTo(p.x, p.y);
    }
    minimapCtx.stroke();
    minimapCtx.setLineDash([]);
  }

  // 3D Battlefield Golden Treasure Chests on Minimap!
  for (const ch of engine.treasureChests) {
    const pt = toMap(ch.x, ch.z);
    minimapCtx.fillStyle = '#ffe566';
    minimapCtx.beginPath();
    minimapCtx.moveTo(pt.x, pt.y - 4);
    minimapCtx.lineTo(pt.x + 4, pt.y);
    minimapCtx.lineTo(pt.x, pt.y + 4);
    minimapCtx.lineTo(pt.x - 4, pt.y);
    minimapCtx.closePath();
    minimapCtx.fill();
  }

  if (!engine.autoBattle && engine.manualRallyPoint) {
    const pt = toMap(engine.manualRallyPoint.x, engine.manualRallyPoint.z);
    minimapCtx.fillStyle = '#ffdf60';
    minimapCtx.strokeStyle = '#49280b';
    minimapCtx.lineWidth = 1.5;
    minimapCtx.beginPath();
    minimapCtx.moveTo(pt.x, pt.y - 6);
    minimapCtx.lineTo(pt.x + 6, pt.y);
    minimapCtx.lineTo(pt.x, pt.y + 6);
    minimapCtx.lineTo(pt.x - 6, pt.y);
    minimapCtx.closePath();
    minimapCtx.fill();
    minimapCtx.stroke();
  }

  // Hero position (bright white-gold ring) + heading cone + Keep danger ring + interactive minimap tap ripple
  const keepDanger = !engine.ended && engine.keepHp / Math.max(1, engine.keepMaxHp) < 0.45;
  if (keepDanger) {
    const kPt = toMap(0, 0);
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.01);
    minimapCtx.strokeStyle = `rgba(255, 72, 64, ${0.42 + pulse * 0.5})`;
    minimapCtx.lineWidth = 2;
    minimapCtx.beginPath();
    minimapCtx.arc(kPt.x, kPt.y, 7 + pulse * 5, 0, Math.PI * 2);
    minimapCtx.stroke();
  }
  const hp = toMap(engine.hero.x, engine.hero.z);
  const heading = Math.atan2(Math.cos(engine.hero.yaw), Math.sin(engine.hero.yaw));
  minimapCtx.fillStyle = 'rgba(255, 224, 118, 0.26)';
  minimapCtx.beginPath();
  minimapCtx.moveTo(hp.x, hp.y);
  minimapCtx.arc(hp.x, hp.y, 13, heading - 0.42, heading + 0.42);
  minimapCtx.closePath();
  minimapCtx.fill();
  minimapCtx.fillStyle = '#ffffff';
  minimapCtx.beginPath();
  minimapCtx.arc(hp.x, hp.y, 3.4, 0, Math.PI * 2);
  minimapCtx.fill();
  minimapCtx.strokeStyle = '#ff3828';
  minimapCtx.lineWidth = 1.4;
  minimapCtx.stroke();
  if (minimapTapFx) {
    const age = (performance.now() - minimapTapFx.at) / 700;
    if (age >= 1) {
      minimapTapFx = null;
    } else {
      minimapCtx.strokeStyle = `rgba(255, 224, 118, ${0.95 * (1 - age)})`;
      minimapCtx.lineWidth = 1.6;
      minimapCtx.beginPath();
      minimapCtx.arc(minimapTapFx.x, minimapTapFx.y, 3 + age * 14, 0, Math.PI * 2);
      minimapCtx.stroke();
    }
  }
}

// ==================== LOBBY RENDERING ====================
const fieldGuide = $<HTMLDialogElement>('field-guide');
const battleWeaponBadge = $<HTMLButtonElement>('btn-battle-weapon');

function refreshWeaponChoices() {
  const id = inBattle ? engine.heroWeaponId
    : meta.weaponCustomized || meta.equippedWeapon !== 'goujian_sword'
      ? meta.equippedWeapon : GENERAL_DEFAULT_WEAPONS[selectedGeneral];
  const equipped = HERO_WEAPON_MAP[id];
  battleWeaponBadge.innerHTML = `<span class="weapon-svg-inline">${getWeaponSvg(equipped.id)}</span>${equipped.name}`;
  for (const location of ['lobby', 'guide']) {
    const detail = $<HTMLElement>(location + '-weapon-detail');
    detail.textContent = equipped.name + ' · ' + equipped.rarity + ' · ' + equipped.shortDesc +
      (equipped.armorBonus ? ' · 主公驻守时王城减伤 ' + Math.round(equipped.armorBonus * 100) + '%' : '');
    for (const choice of $<HTMLElement>(location + '-weapon-list').querySelectorAll('button')) {
      choice.setAttribute('aria-pressed', String(choice.dataset.weapon === id));
    }
  }
}

for (const location of ['lobby', 'guide']) {
  const list = $<HTMLElement>(location + '-weapon-list');
  for (const weapon of HERO_WEAPONS) {
    const choice = document.createElement('button');
    choice.type = 'button';
    choice.dataset.weapon = weapon.id;
    choice.dataset.rarity = weapon.rarity;
    choice.title = weapon.shortDesc;
    choice.innerHTML = `<span class="weapon-svg-inline">${getWeaponSvg(weapon.id)}</span>${weapon.name}`;
    choice.addEventListener('click', () => {
      engine.setHeroWeapon(weapon.id);
      saveMetaAndQueueCloudSync(meta);
      refreshWeaponChoices();
    });
    list.appendChild(choice);
  }
}

const guideSections = [
  { title: `战场设施 · ${PAD_KIND_LIST.length}`, entries: PAD_KIND_LIST.map(id => [PAD_CONFIGS[id].name, PAD_CONFIGS[id].desc]) },
  { title: `己方兵种 · ${Object.keys(ALLIED_CLASSES).length}`, entries: Object.entries(ALLIED_CLASSES).map(([id, unit]) => [unit.name,
    ({ halberdier: '一阶 · 持盾抗线', archer: '一阶 · 远程射击', cavalry: '二阶 · 快速冲锋',
       chariot: '三阶 · 范围碾压', mohist_pyro: '三阶 · 投掷火罐', siege_ram: '攻城军 · 冲撞城门', siege_tower: '攻城军 · 高台齐射与登城先锋' } as const)[id as keyof typeof ALLIED_CLASSES]]) },
  { title: `敌军兵种 · ${Object.keys(ENEMY_ARCHETYPES).length}`, entries: Object.entries(ENEMY_ARCHETYPES).map(([id, unit]) => [unit.name,
    ({ infantry: '近战主力', cavalry: '快速突进', heavy: '重甲抗线', chariot: '重型快攻',
       boss: '战吼召援', archer: '远程射击', ram: '冲撞主城，2.5 倍攻城伤害',
       bannerman: '附近敌军速度和攻击 +25%', sapper: '优先破坏防御塔与农田' } as const)[id as keyof typeof ENEMY_ARCHETYPES]]) }
];

for (const { title, entries } of guideSections) {
  const section = document.createElement('section');
  const heading = document.createElement('h3');
  heading.textContent = title;
  section.appendChild(heading);
  for (const [name, description] of entries) {
    const entry = document.createElement('p');
    const label = document.createElement('strong');
    label.textContent = name;
    entry.append(label, document.createTextNode(' · ' + description));
    section.appendChild(entry);
  }
  $<HTMLElement>('guide-roster').appendChild(section);
}

let resumeAfterFieldGuide = false;
fieldGuide.addEventListener('close', () => {
  if (resumeAfterFieldGuide && inBattle && !engine.awaitingDraft && !engine.ended) engine.paused = false;
  resumeAfterFieldGuide = false;
});
for (const button of [$('btn-lobby-field-guide'), $('btn-pad-field-guide'), battleWeaponBadge]) {
  button.addEventListener('click', () => {
    refreshWeaponChoices();
    resumeAfterFieldGuide = inBattle && !engine.paused;
    if (inBattle) engine.paused = true;
    fieldGuide.showModal();
  });
}

function canRunOneTapPowerUp(): boolean {
  const idle = computeIdleGranaryReward(meta);
  if (idle.jade > 0 || idle.tickets > 0) return true;
  if (canClaimDaily(meta)) return true;
  if (countMilitaryRewards(meta, new Date(), { includeCheckIn: false }) > 0) return true;
  if (countClaimableAchievements(meta) > 0) return true;
  if (hasAffordableTechUpgrade(meta)) return true;
  if (meta.tickets > 0) return true;
  return false;
}

function renderLobby(): void {
  refreshWeaponChoices();
  ensureDailyReset(meta);
  const totalStars = CAMPAIGNS_50.reduce((total, stage) => total + (meta.levelStars[stage.id] ?? 0), 0);
  const compact = meta.unlockedLevel <= 1 && totalStars === 0 && !lobbyFullExpanded;
  const isBrandNewZeroClear = meta.wins === 0 && totalStars === 0;
  screenLobby.classList.toggle('lobby-newbie-compact', compact);
  $('btn-expand-lobby-modes').classList.toggle('hidden', !compact);
  if (compact) activeChapter = getCampaignStage(1).chapter;
  const { current: rank, next: nextRank, progressPct: rankPct } = getPlayerRank(meta);
  $('rank-btn-label').innerHTML = nextRank
    ? `<span class="rank-seal-inline">${renderRankSealSvg(rank.tier)}</span>${rank.name} · ${Math.round(rankPct)}%`
    : `<span class="rank-seal-inline">${renderRankSealSvg(rank.tier)}</span>${rank.name} · 满爵`;
  const claimableRanks = countClaimableRankRewards(meta);
  const rankDot = $('rank-red-dot');
  rankDot.textContent = String(claimableRanks);
  rankDot.classList.toggle('hidden', claimableRanks === 0);

  metaPowerEl.textContent = computeAccountPower(meta).toLocaleString();
  metaStarsEl.textContent = `${totalStars} / ${TOTAL_CAMPAIGN_STAGES * 3}`;
  metaJadeEl.textContent = String(meta.jade);
  metaTicketsEl.textContent = String(meta.tickets);
  metaCodexEl.textContent = `${meta.discoveredAllusions.length} / 100`;
  btnCodexCountEl.textContent = String(meta.discoveredAllusions.length);
  const claimableCodex = countClaimableAllusionMilestones(meta);
  const codexDot = $('codex-red-dot');
  codexDot.textContent = String(claimableCodex);
  codexDot.classList.toggle('hidden', claimableCodex === 0);

  // Idle Granary offline income pill + 1-Tap Power Up visibility (#072, #102, #103)
  btnClaimIdleEl.classList.toggle('hidden', isBrandNewZeroClear);
  const btnOneTap = $<HTMLButtonElement>('btn-one-tap-power');
  btnOneTap.classList.toggle('hidden', isBrandNewZeroClear);
  btnOneTap.disabled = !canRunOneTapPowerUp();

  const idle = computeIdleGranaryReward(meta);
  if (idle.jade > 0 || idle.tickets > 0) {
    const capTag = idle.isCapped ? '·已满12h' : '';
    idleJadePreviewEl.textContent = `+${idle.jade}璧${idle.tickets > 0 ? ` +${idle.tickets}符` : ''}${capTag}`;
    btnClaimIdleEl.disabled = false;
  } else {
    idleJadePreviewEl.textContent = idle.nextTicketInMin > 0 ? `距虎符${idle.nextTicketInMin}分` : '屯田中…';
    btnClaimIdleEl.disabled = true;
  }
  btnClaimIdleEl.title = idle.isCapped
    ? '离线屯田已达 12 小时满仓上限，请尽快领取！'
    : `每分钟产出 ${idle.ratePerMin.toFixed(1)} 和氏璧 · 距下 1 枚虎符还差 ${idle.nextTicketInMin} 分钟`;

  // Daily Challenge, Weekly Trial & Endless Mode cards (#120, #121)
  const today = getTodayStr();
  const dc = getDailyChallenge(today);
  const dailyCleared = meta.dailyChallengeClearedDate === today;
  $<HTMLElement>('daily-title').textContent = dc.title;
  const mut0Html = `<span class="mut-svg-inline">${getMutatorSvg(dc.mutators[0].id)}</span><strong>${dc.mutators[0].name}</strong>：${dc.mutators[0].desc}`;
  const mut1Html = `<span class="mut-svg-inline">${getMutatorSvg(dc.mutators[1].id)}</span><strong>${dc.mutators[1].name}</strong>：${dc.mutators[1].desc}`;
  $<HTMLElement>('daily-desc').innerHTML = dailyCleared
    ? `✓ 今日已首通！${mut0Html} ｜ ${mut1Html}`
    : `${mut0Html}<br>${mut1Html}<br>首通赏 +${dc.rewardJade}和氏璧 +${dc.rewardTickets}虎符`;
  $<HTMLElement>('endless-desc').textContent =
    `最高记录：第 ${meta.bestEndlessWave} 波 · 敌营再生冲榜，每 3 波送虎符！`;

  // Weekly Seeded Trial card (#120, #121)
  const weekly = getWeeklyTrial();
  const weeklyClearedThisWeek = meta.weeklyClearedWeek === weekly.weekKey;
  const weeklyCountdown = getWeeklyResetCountdown();
  $<HTMLElement>('weekly-title').innerHTML = `<span class="mut-svg-inline">${getMutatorSvg(weekly.mutator.id)}</span>${weekly.title}`;
  $<HTMLElement>('weekly-desc').textContent = weeklyClearedThisWeek
    ? `✓ 本周已首通（本周最高 ${meta.weeklyBestScore ?? 0} 分）· 第 ${weekly.levelId} 关 · ${weeklyCountdown.label}`
    : `${weekly.mutator.desc} ｜ 首通赏 +${weekly.mutator.rewardJade}和氏璧 +2虎符 · ${weeklyCountdown.label}`;

  // Incoming friend challenge banner (?challenge=stage-seed-score)
  const challengeBanner = $<HTMLElement>('challenge-banner');
  if (incomingChallenge) {
    $<HTMLElement>('challenge-banner-text').innerHTML =
      `${getUiSvg('swords')} 【${incomingChallenge.challenger}】向你发起第 ${incomingChallenge.levelId} 关${incomingChallenge.weekly ? '周赛' : ''}同局挑战（目标 ${incomingChallenge.targetScore} 分）！`;
    challengeBanner.classList.remove('hidden');
  } else {
    challengeBanner.classList.add('hidden');
  }

  // Citadel Keep Skins selector (#005, #126)
  const skinList = $<HTMLElement>('lobby-keep-skins');
  const skinDetail = $<HTMLElement>('lobby-keep-skin-detail');
  const activeSkinId = meta.keepSkin ?? 'qin_imperial';
  skinList.innerHTML = '';
  for (const skin of KEEP_SKINS) {
    const unlocked = skin.isUnlocked(meta.wins, totalStars, meta.weeklyClears ?? 0);
    const active = activeSkinId === skin.id;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `weapon-chip${active ? ' active' : ''}`;
    btn.disabled = !unlocked;
    btn.innerHTML = `<span class="skin-svg-inline">${getKeepSkinSvg(skin.id)}</span><span class="skin-name-txt">${unlocked ? (active ? '✦ ' : '') : '🔒 '}${skin.name}</span>`;
    btn.title = unlocked ? skin.subtitle : skin.unlockHint;
    btn.addEventListener('click', () => {
      if (!unlocked) return;
      meta.keepSkin = skin.id;
      saveMetaAndQueueCloudSync(meta);
      scene3d?.applyKeepSkin(skin.id);
      audio.play('ui');
      renderLobby();
    });
    skinList.appendChild(btn);
  }
  const activeSkinDef = getKeepSkin(activeSkinId);
  skinDetail.textContent = `${activeSkinDef.name}：${activeSkinDef.subtitle}（已解锁 ${KEEP_SKINS.filter(s => s.isUnlocked(meta.wins, totalStars, meta.weeklyClears ?? 0)).length}/${KEEP_SKINS.length}）`;

  // Red dots for Relics, Daily Quests (excluding check-in so no double counting #099), & Tech (#110)
  const relicDot = $<HTMLElement>('relic-red-dot');
  relicDot.textContent = String(meta.tickets);
  relicDot.classList.toggle('hidden', meta.tickets <= 0);

  const claimableQuests = countMilitaryRewards(meta, new Date(), { includeCheckIn: false });
  const questDot = $<HTMLElement>('quest-red-dot');
  questDot.textContent = String(claimableQuests);
  questDot.classList.toggle('hidden', claimableQuests === 0);
  document.getElementById('btn-open-tech')?.classList.toggle('has-upgrade-dot', hasAffordableTechUpgrade(meta));
  relicDot.parentElement?.classList.toggle('has-upgrade-dot', meta.tickets > 0);

  const curStage = getCampaignStage(selectedLevel);
  const swordSvg = `<svg class="cta-svg-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 16L15 5M12 4.5h3.5V8M16 16L5 5M8 4.5H4.5V8"/></svg>`;
  $('start-battle-label').innerHTML = compact
    ? `${swordSvg}<span>开始征战 · 第 1 关</span>`
    : `${swordSvg}<span class="cta-stage-wrap"><span class="cta-stage-main">出征第 ${curStage.id} 关</span><span class="cta-stage-name">【${curStage.name}】</span></span>`;
  $('start-battle-power').textContent = `荐战力 ${getRecommendedPower(curStage.id)}`;

  // Dev-only stage unlock button hidden in production (#101)
  const unlockBtn = $<HTMLButtonElement>('btn-unlock-all-stages');
  unlockBtn.classList.toggle('hidden', !import.meta.env.DEV || meta.unlockedLevel >= TOTAL_CAMPAIGN_STAGES);

  // Commercial red dots for Achievements & Daily Supply (#099)
  const claimableAch = countClaimableAchievements(meta);
  const achDot = $<HTMLElement>('ach-red-dot');
  achDot.textContent = String(claimableAch);
  achDot.classList.toggle('hidden', claimableAch === 0);

  const checkIn = getCheckInStatus(meta);
  const dailyDot = $<HTMLElement>('daily-red-dot');
  dailyDot.classList.toggle('hidden', !checkIn.canClaim);
  const dailyLabel = $<HTMLElement>('daily-supply-label');
  dailyLabel.textContent = checkIn.canClaim
    ? (checkIn.isNoviceCycle ? `七日礼(${checkIn.day}/7)` : '每日军饷')
    : `已签(${checkIn.isNoviceCycle ? `${checkIn.noviceDaysCompleted}/7` : `${checkIn.day}天`})`;

  renderChapterTabs('campaign-chapters', renderLobby);
  campaignStripEl.innerHTML = '';
  for (const st of CAMPAIGNS_50.filter(stage => stage.chapter === activeChapter)) {
    const locked = st.id > meta.unlockedLevel;
    const stars = meta.levelStars[st.id] ?? 0;
    const starText = stars > 0 ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : locked ? '🔒' : st.difficulty;
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.disabled = locked;
    chip.className = `stage-chip${selectedLevel === st.id ? ' selected' : ''}${locked ? ' locked' : ''}`;
    const intel = getStageTacticalIntel(st);
    chip.innerHTML = `
      <div class="sc-top"><span class="sc-stage-id">${intel.biomeSvg}第${st.id}关</span><span>${starText}</span></div>
      <div class="sc-name">${st.name}</div>
      <div class="sc-meta"><span>${BATTLE_ROLE_LABELS[st.battleRole]}</span><span>${st.camps.length}营</span></div>
    `;
    chip.addEventListener('click', () => {
      if (locked) return;
      selectedLevel = st.id;
      audio.play('march');
      renderLobby();
    });
    campaignStripEl.appendChild(chip);
  }
  const activeStageChip = campaignStripEl.querySelector<HTMLElement>('.stage-chip.selected');
  if (activeStageChip && typeof activeStageChip.scrollIntoView === 'function') {
    activeStageChip.scrollIntoView({ behavior: 'auto', inline: 'center', block: 'nearest' });
  }

  // Generals
  generalGridEl.innerHTML = '';
  (Object.keys(GENERAL_PROFILES) as GeneralId[]).forEach((gid) => {
    const g = GENERAL_PROFILES[gid];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `general-card${selectedGeneral === gid ? ' selected' : ''}`;
    btn.innerHTML = `
      <img class="general-avatar" src="${g.portrait}" alt="${g.name}" width="58" height="58" />
      <div class="general-info">
        <h3>${g.name}</h3>
        <div class="general-title">${g.title}</div>
        <div class="general-skill">${g.skillDesc}</div>
        <div class="general-skill" style="color:#ffd87a">${getUiSvg('flame')} 无双·${g.ultimateName}</div>
      </div>
    `;
    btn.addEventListener('click', () => {
      selectedGeneral = gid;
      audio.play('march');
      renderLobby();
    });
    generalGridEl.appendChild(btn);
  });

  // Equipped 3 Stratagems Preview
  lobbyLoadoutStripEl.innerHTML = '';
  meta.equippedStratagems.forEach((sid, idx) => {
    const s = STRATAGEM_MAP[sid] ?? STRATAGEMS_36[idx];
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'loadout-pill';
    el.innerHTML = `
      <span class="loadout-icon">${renderStratagemIconHtml(s.id, s.icon)}</span>
      <div class="loadout-text">
        <strong>槽位${idx + 1} · ${s.name}</strong>
        <small>${s.category} · ${s.cost}刀币 · ${s.cooldown}s</small>
      </div>
    `;
    el.addEventListener('click', () => {
      targetSlotIndex = idx;
      openStratagemsModal();
    });
    lobbyLoadoutStripEl.appendChild(el);
  });
}

// ==================== BATTLE LIFECYCLE ====================
let startingBattle = false;

const BATTLE_OBJECTIVES = {
  defend: '守城御敌：筑牢高台抵御敌军波次，固若金汤后全军反推敌营！',
  siege: '大军攻城：集结冲车与云梯井阑，配合【攻城计】攻占全部敌城！',
  grand_battle: '双向会战：边守家城边率大军夺城收税，以战养战全占敌境！'
};

async function startBattle(
  mode: BattleMode = 'campaign',
  levelOverride?: number,
  mutators: DailyMutator[] = [],
  seedOverride?: number,
  challengeOverride: ChallengeLinkParams | null = null
): Promise<void> {
  if (startingBattle) return;
  startingBattle = true;
  const level = levelOverride ?? selectedLevel;
  const general = selectedGeneral;
  try {
    audio.unlockAndStartBgm();
    const { War3DScene } = await loadScene3D();
    enterBattle(War3DScene, general, level, mode, mutators, seedOverride, challengeOverride);
  } catch (error) {
    console.error('Battle startup failed', error);
    returnToLobby();
    showAppNotice('战场加载失败', '请检查连接后重试。');
  } finally {
    startingBattle = false;
  }
}

function enterBattle(
  Scene: typeof War3DScene,
  general: GeneralId,
  level: number,
  mode: BattleMode,
  mutators: DailyMutator[],
  seedOverride?: number,
  challengeOverride: ChallengeLinkParams | null = null
): void {
  activeMode = mode;
  activeDailyMutators = mutators;
  selectedGeneral = general;
  selectedLevel = level;
  activeChapter = getCampaignStage(level).chapter;
  activeChallenge = challengeOverride;
  audio.play('drum');

  screenLobby.classList.remove('active');
  screenBattle.classList.add('active');
  inBattle = true;
  closeAllModals();
  clearGuideSpotlights();
  guideBarEl.classList.add('hidden');
  guideStep = 0;
  ultCutin.classList.remove('playing');
  cutinBannerEl.classList.add('hidden');
  cutinTimer = 0;

  window.clearTimeout(pendingBattleResult);
  pendingBattleResult = undefined;
  window.clearTimeout(controlsHintTimer);
  controlsHintTimer = undefined;
  dialogue.clear();
  renderDialogue();

  // Unified FTUE state machine (#068): Stage 1 runs clean action-spotlight (including on Replay Guide)
  const shouldRunSpotlight = activeMode === 'campaign' && selectedLevel === 1 &&
    ((meta.wins === 0 && !meta.stageOneSpotlightSkipped) || guideReplayRequested);
  guideReplayRequested = false;
  spotlightActive = shouldRunSpotlight;
  spotlightTrapUsed = false;
  spotlightHoldsAutoBuild = spotlightActive;
  engine.autoUpgrade = !spotlightHoldsAutoBuild;

  // Deterministic seed resolution (#118, #122): friend challenge seed ALWAYS takes highest priority!
  if (challengeOverride && Number.isFinite(challengeOverride.seed)) {
    activeRunSeed = challengeOverride.seed;
  } else if (seedOverride !== undefined && Number.isFinite(seedOverride)) {
    activeRunSeed = seedOverride;
  } else if (activeMode === 'weekly') {
    activeRunSeed = getWeeklyTrial().seed;
  } else {
    activeRunSeed = 100 + selectedLevel * 37;
  }

  engine.startNewRun(selectedGeneral, meta, selectedLevel, activeMode, activeDailyMutators, activeRunSeed);
  spotlightInitialTowerCount = defensivePadCount();
  if (activeMode !== 'campaign') audio.playVoice(`${selectedGeneral}_briefing`);
  sendTelemetry(meta, 'battle_start', engine.stage.id, { mode: activeMode, generalId: selectedGeneral });
  engine.setAutoBattle(!meta.settings.rememberBattleMode || meta.settings.preferredAutoBattle);
  keysDown.clear();
  resetJoystick();
  lastPurchaseClick.clear();
  standingPadId = null;
  standingPadCandidate = null;
  standingPadDwellSec = 0;
  standingSelection = false;
  lastPadDrawerKey = '';
  siegeBannerShownAt = 0;
  pendingDemolishPadId = null;
  window.clearTimeout(pendingDemolishTimer);
  $('btn-speed').textContent = '1x';
  $('btn-speed').classList.remove('active');
  if (activeMode === 'weekly') {
    const w = getWeeklyTrial();
    showToast('周赛秘境', `${w.mutator.name} · ${w.mutator.desc}`);
  } else if (activeMode === 'daily' && activeDailyMutators.length > 0) {
    showToast('今日奇局', `词条生效：${activeDailyMutators.map(m => m.name).join(' × ')}！`);
  } else {
    showToast('战场目标', BATTLE_OBJECTIVES[engine.stage.battleRole]);
  }
  const recommendedPower = getRecommendedPower(engine.stage.id);
  pendingPowerWarning = computeAccountPower(meta) < recommendedPower * 0.75 ? recommendedPower : undefined;
  setExpandDrawer(false);
  // Keep bronze SVG weapon icon instead of raw emoji overwrite (#087)
  refreshWeaponChoices();
  hudStagePill.textContent = activeMode === 'daily' ? '今日奇局'
    : activeMode === 'weekly' ? '周赛秘境'
    : activeMode === 'endless' ? '无尽烽火'
    : '第' + engine.stage.id + '关';
  hudStagePill.title = engine.stage.name + ' · ' + BATTLE_ROLE_LABELS[engine.stage.battleRole];
  const gProf = GENERAL_PROFILES[selectedGeneral];
  ultIconEl.innerHTML = renderHeroUltIconHtml(selectedGeneral);
  ultNameEl.textContent = gProf.ultimateName;
  ultCutinPortrait.src = gProf.portrait;
  const needsRebuild = scene3d !== null;
  const sc = ensureScene3D(Scene);
  sc.setRank(getPlayerRank(meta).current);
  sc.setGraphicsQuality(meta.graphicsQuality);
  sc.applyKeepSkin(meta.keepSkin ?? 'qin_imperial');
  const qualityHtml = meta.graphicsQuality === 'high'
    ? `<svg class="cmd-svg-icon" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M9 2.5L10.8 7.2L15.5 9L10.8 10.8L9 15.5L7.2 10.8L2.5 9L7.2 7.2L9 2.5Z"/></svg> 高清`
    : `<svg class="cmd-svg-icon" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="3" y="5.5" width="10" height="7" rx="1.2"/><path d="M13 8v2M6.5 9h3"/></svg> 省电`;
  btnQualityEl.innerHTML = qualityHtml;
  if (needsRebuild) sc.rebuildWorldHooks();
  sc.resize();
  if (level === 1 && activeMode === 'campaign') sc.startIntroSweep();
  clearSelectedPad();

  // Desktop fine-pointer controls hint for first 6s with leak-free timeout handle (#077, #089)
  controlsHintEl.textContent = `WASD / 方向键策马 · 点击高台筑城 · Q 无双 · E 机关 · 1-3 计策 · 摧毁 ${engine.camps.length} 座敌营即大捷！`;
  const isDesktopPointer = typeof window !== 'undefined' && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
  if (isDesktopPointer && meta.wins <= 1) {
    controlsHintEl.classList.remove('hidden');
    controlsHintTimer = window.setTimeout(() => {
      controlsHintEl.classList.add('hidden');
      controlsHintTimer = undefined;
    }, 6000);
  } else {
    controlsHintEl.classList.add('hidden');
  }
  renderBattleStratagemDock();
  syncBattleHud();
}

function returnToLobby(): void {
  edictModal.close();
  audio.stopVoice();
  audio.setMusicDucked(false);
  clearDraftAutoTimer();
  inBattle = false;
  syncSpotlight();
  scene3d?.clearOilBarrelVisuals();
  dialogue.clear();
  renderDialogue();
  window.clearTimeout(pendingBattleResult);
  pendingBattleResult = undefined;
  window.clearTimeout(controlsHintTimer);
  controlsHintTimer = undefined;
  controlsHintEl.classList.add('hidden');
  ultCutin.classList.remove('playing');
  guideBarEl.classList.remove('in-battle');
  lobbyGuideHeader.after(guideBarEl);
  pendingPowerWarning = undefined;
  engine.paused = false;
  clearSelectedPad();
  closeAllModals();
  screenBattle.classList.remove('active');
  screenLobby.classList.add('active');
  saveMeta(meta);
  renderLobby();
}

// ==================== BATTLE HUD & DOCK ====================
let standingPadId: string | null = null;
let standingSelection = false;
let lastPadDrawerKey = '';

function renderBattleStratagemDock(): void {
  stratagemSlotsEl.innerHTML = '';
  document.querySelectorAll<HTMLButtonElement>('[data-tactic-tab]').forEach(button =>
    button.setAttribute('aria-pressed', String(button.dataset.tacticTab === tacticTab)));
  const isTacticDoctrine = tacticTab !== 'stratagem';
  btnTacticPage.classList.toggle('hidden', !isTacticDoctrine);
  const swapBtn = $<HTMLButtonElement>('btn-battle-swap-strat');
  if (tacticTab !== 'stratagem') {
    const pageLabel = `翻页 ${tacticPages[tacticTab] + 1}/2`;
    btnTacticPage.textContent = pageLabel;
    swapBtn.textContent = pageLabel;
  } else {
    swapBtn.textContent = '更换 36 计';
  }

  const cards = tacticTab === 'stratagem'
    ? meta.equippedStratagems.map((sid, idx) => STRATAGEM_MAP[sid] ?? STRATAGEMS_36[idx])
    : SIEGE_TACTICS.filter(card => card.doctrine === tacticTab).slice(tacticPages[tacticTab] * 3, tacticPages[tacticTab] * 3 + 3);
  cards.forEach((s, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'strat-btn';
    btn.dataset.stratId = s.id;
    if ('description' in s && typeof s.description === 'string') btn.title = s.description;
    btn.innerHTML = `
      <span class="sb-key">${idx + 1}</span>
      <span class="sb-icon">${renderStratagemIconHtml(s.id, s.icon)}</span>
      <span class="sb-name">${s.name}</span>
      <span class="sb-cost">${getUiSvg('banliang_coin')} ${s.cost}</span>
      <span class="sb-cd-overlay hidden"></span>
    `;
    btn.addEventListener('click', () => {
      if (castDockCard(s.id)) {
        btn.classList.remove('strat-cast-burst');
        void btn.offsetWidth;
        btn.classList.add('strat-cast-burst');
        controlsHintEl.classList.add('hidden');
        syncBattleHud();
      } else {
        showToast('军费不足', `施展【${s.name}】需 ${s.cost} 刀币且冷却就绪！`);
      }
    });
    stratagemSlotsEl.appendChild(btn);
  });
}

function castDockCard(id: string): boolean {
  return SIEGE_TACTIC_MAP[id]
    ? (() => { const ok = engine.castTactic(id); if (ok) vibrateTap(16); return ok; })()
    : (() => { const ok = engine.castStratagem(id); if (ok) vibrateTap(16); return ok; })();
}

function setTacticTab(tab: TacticTab): void {
  tacticTab = tab;
  renderBattleStratagemDock();
  if (inBattle) syncBattleHud();
}

function orderGrandSiege(): boolean {
  if (engine.isGrandSiegeCapBlocked()) {
    setExpandDrawer(true);
    showToast('兵力上限已满', '请升级【扩建王城】或占领敌城以扩充兵力上限！');
    return false;
  }
  const launched = engine.launchGrandSiege();
  if (inBattle) syncBattleHud();
  return launched;
}

function leadArmyToSiege(): boolean {
  const launched = engine.leadArmyToSiege();
  if (launched) {
    setTacticTab('siege');
    syncBattleHud();
  }
  return launched;
}

function clearSelectedPad(): void {
  engine.selectedPadId = null;
  standingSelection = false;
  pendingDemolishPadId = null;
  window.clearTimeout(pendingDemolishTimer);
  lastPadDrawerKey = '';
  padDrawerEl.classList.add('hidden');
  padRadialWheelEl.classList.add('hidden');
  padRadialWheelEl.classList.remove('horizontal-bar');
  screenBattle.classList.remove('pad-ui-open');
  syncQuestGuidePill();
}

function setArmoryPopover(open: boolean): void {
  armoryPopover.classList.toggle('hidden', !open);
  armoryButton.setAttribute('aria-expanded', String(open));
}

function setExpandDrawer(open: boolean): void {
  expandDrawer.classList.toggle('hidden', !open);
  expandButton.setAttribute('aria-expanded', String(open));
  if (open) {
    setArmoryPopover(false);
    clearSelectedPad();
    syncBattleHud();
  }
}

function syncFortressHud(): void {
  const readiness = engine.getFortressReadiness();
  const economy = engine.getEconomyState();
  const ready = readiness.isRockSolid;
  const income = economy.goldPerSec.toFixed(1);
  const population = `${economy.armyPopulation}/${economy.maxArmyCap}`;
  const badge = `${ready ? '固若金汤!' : `壁垒 ${readiness.score}%`} · +${income}刀币/s · 兵力 ${population}`;
  if (fortressStateEl.textContent !== badge) fortressStateEl.textContent = badge;
  fortressStateEl.title = readiness.reason;
  fortressStateEl.classList.toggle('rock-solid', ready);

  const canAct = !engine.ended && !engine.paused && !engine.awaitingDraft;
  const waveAllowsSiegeBanner = engine.mode !== 'campaign' || engine.levelId !== 1 || engine.wave >= 3;
  if (ready && engine.siegeReadyNotified && waveAllowsSiegeBanner && siegeBannerShownAt === 0) {
    siegeBannerShownAt = engine.time;
  }
  if (!ready || !engine.siegeReadyNotified) siegeBannerShownAt = 0;
  const autoCollapsed = engine.autoBattle && siegeBannerShownAt > 0 && (engine.time - siegeBannerShownAt) >= 4.5;
  const showPrompt = ready && engine.siegeReadyNotified && !engine.siegePromptDismissed &&
    waveAllowsSiegeBanner && !autoCollapsed && canAct;
  if (showPrompt) {
    const message = `壁垒稳固 ${readiness.score}% · 税入 +${income}/s，可亲率大军攻城！`;
    if (siegeReadyMessage.textContent !== message) siegeReadyMessage.textContent = message;
  }
  siegeReadyBanner.classList.toggle('hidden', !showPrompt);
  $<HTMLButtonElement>('btn-grand-siege').classList.toggle('siege-ready-pulse', ready && canAct && !showPrompt);

  const { cityLevel, capturedCitiesCount, totalCities, prosperityCost, gold } = economy;
  expandButton.classList.toggle('has-upgrade-dot',
    canAct && gold >= Math.min(50, prosperityCost ?? Infinity, engine.forgeCost));
  if (expandDrawer.classList.contains('hidden')) return;
  expandCityLevel.textContent = `王城繁荣 Lv.${cityLevel}`;
  expandEconomySummary.textContent = `实时税入 +${income}刀币/s · 已占城池 ${capturedCitiesCount}/${totalCities} · 现役兵力 ${population}`;

  // Uniform structured 2-row cards for all 6 Expand Drawer buttons (#007, #088)
  const setExpandBtnHtml = (btn: HTMLButtonElement, iconKey: Parameters<typeof getUiSvg>[0], title: string, cost: string) => {
    const key = `${title}|${cost}`;
    if (btn.dataset.prev !== key) {
      btn.dataset.prev = key;
      btn.innerHTML = `<span class="ea-title">${getUiSvg(iconKey)} ${title}</span><span class="ea-cost">${cost}</span>`;
    }
  };
  setExpandBtnHtml(
    prosperityButton,
    'castle',
    prosperityCost === undefined ? '王城繁荣' : `扩建王城 Lv.${cityLevel}→${cityLevel + 1}`,
    prosperityCost === undefined ? '已达上限' : `${prosperityCost} 刀币`
  );
  prosperityButton.disabled = !canAct || prosperityCost === undefined || gold < prosperityCost;
  feastButton.disabled = !canAct || gold < 35 || engine.armyFeastTimer > 0;
  setExpandBtnHtml(
    feastButton,
    'flame',
    '犒赏三军',
    engine.armyFeastTimer > 0 ? `生效中 ${Math.ceil(engine.armyFeastTimer)}s` : '35 刀币'
  );
  forgeButton.disabled = !canAct || gold < engine.forgeCost;
  setExpandBtnHtml(
    forgeButton,
    'swords',
    `兵器锻造 Lv.${engine.forgeLevel}→${engine.forgeLevel + 1}`,
    `${engine.forgeCost} 刀币`
  );
  for (const button of recruitButtons) {
    const squad = RECRUIT_SQUADS[button.dataset.recruitSquad as RecruitSquad];
    button.disabled = !canAct || gold < squad.cost ||
      economy.armyPopulation + squad.units.length > economy.maxArmyCap + ARMY_BURST_ALLOWANCE;
  }
}

function syncStandingPad(dt = 0.05): void {
  // Only auto-popup radial wheel in Manual mode when NO movement input is held & Hero stays still >= 0.35s (#083)
  if (engine.autoBattle || engine.paused || engine.ended || engine.awaitingDraft) {
    standingPadCandidate = null;
    standingPadDwellSec = 0;
    if (standingSelection) clearSelectedPad();
    return;
  }
  let underfoot: string | null = null;
  let distance = 1.15;
  for (const pad of engine.pads) {
    if (pad.kind) continue;
    const d = Math.hypot(engine.hero.x - pad.x, engine.hero.z - pad.z);
    if (d < distance) {
      distance = d;
      underfoot = pad.id;
    }
  }
  const hasMoveInput = Math.hypot(engine.inputMoveX, engine.inputMoveZ) > 0.08;
  if (!underfoot) {
    standingPadCandidate = null;
    standingPadDwellSec = 0;
    standingPadId = null;
    if (standingSelection) clearSelectedPad();
    return;
  }
  if (hasMoveInput) {
    standingPadDwellSec = 0;
    return;
  }
  if (underfoot !== standingPadCandidate) {
    standingPadCandidate = underfoot;
    standingPadDwellSec = 0;
    return;
  }
  standingPadDwellSec += dt;
  if (standingPadDwellSec < 0.35 || underfoot === standingPadId) return;
  standingPadId = underfoot;
  if (!engine.selectedPadId && armoryPopover.classList.contains('hidden') && expandDrawer.classList.contains('hidden')) {
    standingSelection = true;
    engine.selectedPadId = underfoot;
    renderPadDrawer();
  }
}

function renderPadDrawer(): void {
  const pad = engine.pads.find((p) => p.id === engine.selectedPadId);
  if (!pad) {
    clearSelectedPad();
    return;
  }
  scene3d?.cancelIntroSweep();
  setExpandDrawer(false);
  setArmoryPopover(false);
  battleToastEl.classList.add('hidden');
  toastTimer = 0;
  lastPadDrawerKey = padDrawerKey(pad);

  const isEmptyPad = !pad.kind;
  const elevShort = pad.elevation >= 3 ? '高地+30%伤' : pad.elevation === 2 ? '高台+15%伤' : '平原';

  padDrawerEl.classList.toggle('hidden', isEmptyPad);
  padRadialWheelEl.classList.toggle('hidden', !isEmptyPad);
  screenBattle.classList.add('pad-ui-open');

  const curTitle = pad.kind
    ? `${pad.name} · ${PAD_CONFIGS[pad.kind].name} Lv.${pad.level}`
    : `${pad.name}（空地基）`;
  padDrawerTitle.textContent = curTitle;

  const roleTags: Record<PadBuildingKind, string> = {
    crossbow: '速射点杀 · 压制轻骑',
    ballista: '穿甲重弩 · 远程斩将',
    catapult: '破甲溅射 · 克制重甲冲车',
    beacon: '烈焰灼烧 · 减速破甲',
    flamethrower: '猛火油柜 · 爆燃阻敌',
    barracks: '步卒阻敌 · 延缓推进',
    farm: '屯田生金 · 持续增税'
  };
  const padAdvice = getPadTacticalAdvice(engine.stage, pad);
  if (pad.kind) {
    const lvProfile = getTowerLevelProfile(pad.kind, Math.max(1, Math.min(3, pad.level)) as 1 | 2 | 3);
    const killPart = pad.kind !== 'farm' ? ` · 斩敌 ${pad.totalKills}` : '';
    padDrawerElev.textContent = `${elevShort} · ${lvProfile.tierName} · ${roleTags[pad.kind]}${killPart}`;
  } else {
    padDrawerElev.textContent = `${padAdvice.bonusLabel} · ${padAdvice.tip}`;
  }

  // Real single-source-of-truth tower stats from engine.getTowerEffectiveStats (#047)
  if (pad.kind) {
    const curLv = Math.max(1, Math.min(3, pad.level));
    padDrawerProgress.classList.remove('hidden');
    padDrawerProgressFill.style.width = `${Math.round((curLv / 3) * 100)}%`;
    const curStat = engine.getTowerEffectiveStats(pad, curLv).summaryText;
    if (curLv < 3) {
      const nextStat = engine.getTowerEffectiveStats(pad, curLv + 1).summaryText;
      padDrawerCompare.innerHTML = `<span>Lv.${curLv} ${curStat}</span><span class="pdp-arrow">≫</span><span>Lv.${curLv + 1} ${nextStat}</span>`;
    } else {
      padDrawerCompare.innerHTML = `<span>满级巅峰</span><span>${curStat}</span>`;
    }
  } else {
    padDrawerProgress.classList.add('hidden');
  }

  padDrawerActions.innerHTML = '';
  const options: PadBuildingKind[] = pad.kind ? [pad.kind] : pad.allowedKinds;

  const radialItems: Array<{ icon: string; label: string; cost: string; disabled: boolean; cls: string; onClick: () => void }> = [];

  for (const kind of options) {
    const cfg = PAD_CONFIGS[kind];
    const cost = engine.getPadCost(pad, kind);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pad-build-btn';

    const padSvg = renderPadIconHtml(kind);
    if (cost === null) {
      btn.disabled = true;
      btn.innerHTML = `
        <div class="pb-top"><span><span class="sb-svg-inline">${padSvg}</span> ${cfg.shortName}</span><span class="pb-cost">已满级</span></div>
        <div class="pb-desc">${cfg.desc}</div>
      `;
    } else {
      const canAfford = engine.gold >= cost && !engine.ended && !engine.paused && !engine.awaitingDraft;
      btn.disabled = !canAfford;
      const actionLabel = pad.kind ? `升至 Lv.${pad.level + 1}` : cfg.shortName;
      btn.innerHTML = `
        <div class="pb-top"><span><span class="sb-svg-inline">${padSvg}</span> ${actionLabel}</span><span class="pb-cost">${getUiSvg('banliang_coin')} ${cost}</span></div>
        <div class="pb-desc">${cfg.desc}</div>
      `;
      const doBuild = () => purchaseClick(`pad:${pad.id}`, () => {
        if (engine.buildOrUpgradePad(pad.id, kind)) {
          vibrateTap(10);
          lastPadDrawerKey = '';
          renderPadDrawer();
          syncBattleHud();
        }
      });
      btn.addEventListener('click', doBuild);
      radialItems.push({
        icon: padSvg,
        label: pad.kind ? `升Lv.${pad.level + 1}` : cfg.shortName,
        cost: `${cost}金`,
        disabled: !canAfford,
        cls: pad.kind ? 'upgrade' : '',
        onClick: doBuild
      });
    }
    padDrawerActions.appendChild(btn);
  }
  if (pad.kind) {
    // Support targeting toggle on Wardspire towers AND ballista/flamethrower (#048) + weakest (#TS align)
    const supportsTargeting = Boolean(pad.wardspireTowerId) || pad.kind === 'ballista' || pad.kind === 'flamethrower';
    if (supportsTargeting) {
      const modeLabels: Record<TargetingMode, string> = {
        first: '先头敌军',
        strongest: '最强重甲',
        weakest: '残血',
        closest: '最近威胁'
      };
      const curMode: TargetingMode = pad.targetMode ?? (pad.kind === 'catapult' || pad.kind === 'ballista' ? 'strongest' : 'first');
      const targetBtn = document.createElement('button');
      targetBtn.type = 'button';
      targetBtn.className = 'pad-build-btn pad-target-btn';
      targetBtn.innerHTML = `<div class="pb-top"><span>${getUiSvg('target')} 索敌：${modeLabels[curMode]}</span><span class="pb-cost">点击切换</span></div>`;
      targetBtn.disabled = engine.ended || engine.paused || engine.awaitingDraft;
      targetBtn.addEventListener('click', () => {
        if (engine.cyclePadTargeting(pad.id)) {
          vibrateTap(8);
          lastPadDrawerKey = '';
          renderPadDrawer();
        }
      });
      padDrawerActions.appendChild(targetBtn);
    }
    const refund = engine.getDemolitionRefund(pad);
    const demolish = document.createElement('button');
    demolish.id = 'btn-demolish-pad';
    demolish.type = 'button';
    const isArmed = pendingDemolishPadId === pad.id;
    demolish.className = `pad-build-btn pad-demolish-btn${isArmed ? ' armed' : ''}`;
    demolish.innerHTML = isArmed
      ? `<div class="pb-top"><span>再次点击确认拆除</span><span class="pb-cost">+${refund} 刀币</span></div>`
      : `<div class="pb-top"><span>拆除返还</span><span class="pb-cost">+${refund} 刀币</span></div>`;
    demolish.disabled = engine.ended || engine.paused || engine.awaitingDraft;
    const doDemolish = () => {
      if (pendingDemolishPadId !== pad.id) {
        pendingDemolishPadId = pad.id;
        window.clearTimeout(pendingDemolishTimer);
        pendingDemolishTimer = window.setTimeout(() => {
          pendingDemolishPadId = null;
          lastPadDrawerKey = '';
          if (engine.selectedPadId === pad.id) renderPadDrawer();
        }, 2500);
        lastPadDrawerKey = '';
        renderPadDrawer();
        return;
      }
      pendingDemolishPadId = null;
      window.clearTimeout(pendingDemolishTimer);
      purchaseClick(`pad:${pad.id}`, () => demolishPad(pad.id));
    };
    demolish.addEventListener('click', doDemolish);
    padDrawerActions.appendChild(demolish);
  }

  if (isEmptyPad) {
    const isShortLandscape = window.innerHeight <= 480;
    padRadialWheelEl.classList.toggle('horizontal-bar', isShortLandscape);
    padRadialWheelEl.innerHTML = isShortLandscape ? '' : '<div class="radial-ring-halo"></div>';
    const header = document.createElement('div');
    header.className = 'radial-pad-header';
    header.innerHTML = `<span>${pad.name} · ${elevShort}</span><button type="button" class="radial-close-btn" aria-label="关闭建造轮盘">✕</button>`;
    header.querySelector('.radial-close-btn')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      clearSelectedPad();
    });
    padRadialWheelEl.appendChild(header);

    const compact = window.innerWidth <= 480;
    // Wider 74px radius when >= 5 options so circular wedges never crowd (#082)
    const radius = radialItems.length >= 5 ? 74 : compact ? 64 : 70;
    const rowWrap = isShortLandscape ? document.createElement('div') : null;
    if (rowWrap) {
      rowWrap.className = 'radial-bar-items';
      padRadialWheelEl.appendChild(rowWrap);
    }
    radialItems.forEach((item, idx) => {
      const angle = -Math.PI / 2 + (idx * Math.PI * 2) / Math.max(1, radialItems.length);
      const w = document.createElement('button');
      w.type = 'button';
      w.className = `radial-wedge${item.cls ? ` ${item.cls}` : ''}`;
      w.disabled = item.disabled;
      if (!isShortLandscape) {
        w.style.left = `${Math.round(Math.cos(angle) * radius)}px`;
        w.style.top = `${Math.round(Math.sin(angle) * radius)}px`;
      }
      w.innerHTML = `<span class="rw-icon">${item.icon}</span><span class="rw-name">${item.label}</span><span class="rw-cost">${item.cost}</span>`;
      w.addEventListener('click', (ev) => {
        ev.stopPropagation();
        item.onClick();
      });
      (rowWrap ?? padRadialWheelEl).appendChild(w);
    });
    positionRadialWheel(pad);
  }
  syncQuestGuidePill();
}

function positionRadialWheel(pad: BuildPad | undefined): void {
  if (!pad || !scene3d || padRadialWheelEl.classList.contains('hidden')) return;
  // Short landscape (<= 480px height): dock cleanly as centered horizontal compact bar (#082)
  if (window.innerHeight <= 480) {
    padRadialWheelEl.classList.add('horizontal-bar');
    padRadialWheelEl.style.opacity = '1';
    padRadialWheelEl.style.transform = '';
    return;
  }
  padRadialWheelEl.classList.remove('horizontal-bar');
  const hillY = pad.elevation >= 3 ? 2.6 : pad.elevation === 2 ? 1.65 : 1.15;
  const pt = scene3d.projectWorldToScreen(pad.x, hillY, pad.z);
  if (!pt.visible) {
    padRadialWheelEl.style.opacity = '0';
    return;
  }
  const marginX = window.innerWidth <= 480 ? 108 : 118;
  const minX = Math.min(marginX, window.innerWidth * 0.5);
  const maxX = Math.max(minX, window.innerWidth - marginX);
  const clampedX = Math.max(minX, Math.min(maxX, pt.x));
  // Safe Y clamping that NEVER inverts minY > maxY (#082)
  const minY = Math.min(182, Math.floor(window.innerHeight * 0.44));
  const maxY = Math.max(minY, window.innerHeight - 236);
  const clampedY = Math.max(minY, Math.min(maxY, pt.y));
  padRadialWheelEl.style.opacity = '1';
  padRadialWheelEl.style.transform = `translate3d(${Math.round(clampedX)}px, ${Math.round(clampedY)}px, 0)`;
}

function syncQuestGuidePill(): void {
  const blocked = !inBattle || engine.ended || engine.awaitingDraft ||
    !dialogueBanner.classList.contains('hidden') ||
    !padRadialWheelEl.classList.contains('hidden') ||
    !padDrawerEl.classList.contains('hidden') ||
    !expandDrawer.classList.contains('hidden') ||
    !siegeReadyBanner.classList.contains('hidden');
  if (blocked) {
    questGuidePillEl.classList.add('hidden');
    return;
  }
  const builtTowers = engine.pads.filter(p => p.kind !== null).length;
  const aliveCamps = engine.camps.filter(c => !c.destroyed);
  const affordableEmpty = engine.pads.find(p => !p.kind && p.allowedKinds.some(k => {
    const c = engine.getPadCost(p, k);
    return c !== null && engine.gold >= c;
  }));
  const affordableUpgrade = engine.pads.find(p => p.kind && p.level < 3 && (() => {
    const c = engine.getPadCost(p);
    return c !== null && engine.gold >= c;
  })());

  let label = '';
  let isBuildHint = false;
  if (builtTowers < 1 && affordableEmpty) {
    label = `建造防御塔 (${builtTowers}/1) · 点此直达`;
    isBuildHint = true;
  } else if (affordableUpgrade) {
    label = `升级 ${PAD_CONFIGS[affordableUpgrade.kind!].shortName} 至 Lv.${affordableUpgrade.level + 1}`;
    isBuildHint = true;
  } else if (builtTowers < 3 && affordableEmpty) {
    label = `扩建高台防线 (${builtTowers}/3)`;
    isBuildHint = true;
  } else if (aliveCamps.length > 0) {
    label = `荡平敌军营寨 (${engine.camps.length - aliveCamps.length}/${engine.camps.length})`;
  } else {
    label = `固守咸阳王城 · 迎击决战`;
  }
  // On mobile portrait, hide duplicate upgrade/build guide pill when the 1-tap quick-build button right below it is already ready!
  if (isBuildHint && window.innerWidth <= 768 && !btnQuickBuildEl.disabled) {
    questGuidePillEl.classList.add('hidden');
    return;
  }
  questGuideTextEl.textContent = label;
  questGuidePillEl.classList.remove('hidden');
}

function padDrawerKey(pad: (typeof engine.pads)[number]): string {
  const locked = engine.ended || engine.paused || engine.awaitingDraft;
  const options = pad.kind ? [pad.kind] : pad.allowedKinds;
  const affordable = options.map(kind => {
    const cost = engine.getPadCost(pad, kind);
    return cost !== null && engine.gold >= cost;
  });
  return [pad.id, pad.kind, pad.level, locked, ...affordable].join(':');
}

function renderBattleSynergies(): void {
  const root = $('hud-synergies');
  const key = [...engine.activeSynergies].join(',');
  if (key === root.dataset.active) return;
  root.dataset.active = key;
  root.classList.toggle('hidden', !key);
  root.replaceChildren(...WAR_SYNERGIES.filter(entry => engine.activeSynergies.has(entry.id)).map(entry => {
    const badge = document.createElement('span');
    badge.className = 'hud-syn-chip';
    badge.innerHTML = getSynergySvg(entry.id);
    badge.title = `${entry.name} · ${entry.summary}`;
    badge.setAttribute('aria-label', entry.name);
    return badge;
  }));
}

function syncBattleHud(): void {
  renderBattleSynergies();
  syncSpotlight();
  const trap = engine.stageTrap;
  trapButton.classList.toggle('hidden', !trap || engine.wave < 1);
  if (trap) {
    trapButton.disabled = engine.stageTrapCooldown > 0 || engine.ended;
    const cooldown = Math.ceil(engine.stageTrapCooldown);
    const tp = engine.stageTrapPosition;
    const inKillZone = !cooldown && !engine.ended && !!tp && engine.enemies.some(e =>
      e.hp > 0 && e.charmTimer <= 0 && Math.hypot(e.x - tp.x * 0.72, e.z - tp.z * 0.72) <= 8.5
    );
    trapButton.classList.toggle('trap-kill-ready', inKillZone);
    const cleanTrap = trap.label.replace(/^[^\u4e00-\u9fa5A-Za-z0-9]+/, '').trim();
    const shortTrap = window.innerWidth <= 420 ? cleanTrap.replace(/^放/, '') : cleanTrap;
    const trapTxt = cooldown ? `${shortTrap}·${cooldown}s` : inKillZone ? `${shortTrap}·绝杀!` : cleanTrap;
    const trapKey = `${trap.id}:${trapTxt}`;
    if (trapButton.dataset.prev !== trapKey) {
      trapButton.dataset.prev = trapKey;
      trapButton.innerHTML = `<span class="sb-key trap-key">E</span><span class="trap-svg-inline">${renderStageTrapIconHtml(trap.id)}</span>${trapTxt}`;
    }
    trapButton.title = `${trap.name}（快捷键 E）`;
  }
  syncFortressHud();
  btnCameraFocus.classList.toggle('hidden', engine.siegeFocusCampId === null);
  const hpPct = Math.max(0, Math.min(100, (engine.keepHp / Math.max(1, engine.keepMaxHp)) * 100));
  if (hpPct < lastKeepHpPct - 0.5) {
    const keepBox = hudKeepFill.closest('.keep-hp-box');
    if (keepBox) {
      keepBox.classList.remove('keep-hp-hit');
      void (keepBox as HTMLElement).offsetWidth;
      keepBox.classList.add('keep-hp-hit');
    }
  } else if (hpPct > lastKeepHpPct + 10) {
    hudKeepTrail.style.transition = 'none';
    hudKeepTrail.style.width = `${hpPct}%`;
    void hudKeepTrail.offsetWidth;
    hudKeepTrail.style.transition = '';
  }
  lastKeepHpPct = hpPct;
  hudKeepFill.style.width = `${hpPct}%`;
  hudKeepTrail.style.width = `${hpPct}%`;
  hudKeepText.textContent = `${Math.round(engine.keepHp)} / ${engine.keepMaxHp}`;
  screenBattle.toggleAttribute('data-keep-danger', !engine.ended && hpPct < 45);
  hudKeepFill.parentElement?.classList.toggle('keep-hp-danger', !engine.ended && hpPct < 45);
  hudGoldEl.textContent = engine.gold.toLocaleString('zh-CN', { maximumFractionDigits: 1, useGrouping: false });
  mutatorHud.textContent = engine.endlessMutator ? `♾️ ${ENDLESS_MUTATORS[engine.endlessMutator]}` : '';
  mutatorHud.classList.toggle('hidden', !engine.endlessMutator);

  const aliveCamps = engine.camps.filter((c) => !c.destroyed).length;
  hudCampsEl.textContent = `${aliveCamps}/${engine.camps.length}`;
  // Show camp ironwall shield indicator when active (#064)
  const anyShielded = engine.camps.some((c) => !c.destroyed && c.campShielded);
  hudCampShieldEl.classList.toggle('hidden', !anyShielded);
  // Show hero respawn countdown when recovering (#040)
  if (engine.heroRespawnTimer > 0.05) {
    hudHeroRespawnEl.textContent = `主公休整 ${Math.ceil(engine.heroRespawnTimer)}s`;
    hudHeroRespawnEl.classList.remove('hidden');
  } else {
    hudHeroRespawnEl.classList.add('hidden');
  }

  if (engine.waveActive) {
    hudWaveLabel.textContent = "第" + engine.wave + "波";
    btnNextWave.classList.add('hidden');
  } else if (!engine.hasUpcomingWave) {
    hudWaveLabel.textContent = '敌阵已退 · 夺取敌营';
    btnNextWave.classList.add('hidden');
  } else {
    const compactWave = window.innerWidth <= 420;
    hudWaveLabel.textContent = engine.preBattleBriefingHold ? '战前军议'
      : compactWave ? `${engine.wave + 1}波·${Math.ceil(Math.max(0, engine.prepTimer))}s`
      : `第${engine.wave + 1}波 · ${Math.ceil(Math.max(0, engine.prepTimer))}s`;
    btnNextWave.classList.remove('hidden');
  }

  hudAllusionCountEl.textContent = String(engine.activeAllusions.length);

  // Counter-attack button state
  btnCounterAttack.classList.toggle('active', engine.counterAttackMode);
  $('counter-attack-label').textContent = engine.counterAttackMode ? '调兵回防' : '调兵总攻';
  $('counter-attack-compact').textContent = engine.counterAttackMode ? '回防' : '调兵';

  // Auto-upgrade toggle sync (#058)
  btnAutoUpgrade.classList.toggle('active', engine.autoUpgrade);
  btnAutoUpgrade.setAttribute('aria-pressed', String(engine.autoUpgrade));
  btnAutoUpgrade.textContent = engine.autoUpgrade ? '自动筑城：开' : '自动筑城：关';

  // Hero Musou Ultimate button state
  const ragePct = Math.round(engine.heroRage);
  const ultReady = ragePct >= 100 && !engine.ended;
  ultBarFillEl.style.width = `${ragePct}%`;
  ultPctEl.textContent = ultReady ? '✦ 就绪!' : `${ragePct}%`;
  btnHeroUlt.disabled = !ultReady;
  btnHeroUlt.classList.toggle('ready', ultReady);

  // Multi-Boss HP bar (#061) with delayed white-gold drain trail & hit-flash pulse
  const activeBossList = engine.activeBosses.length > 0
    ? engine.activeBosses
    : (engine.activeBoss ? [engine.activeBoss] : []);
  if (activeBossList.length > 0) {
    const primaryBoss = activeBossList[0];
    const extraCount = activeBossList.length > 1 ? ` (+${activeBossList.length - 1}名统帅)` : '';
    const totalHp = activeBossList.reduce((s, b) => s + b.hp, 0);
    const totalMax = activeBossList.reduce((s, b) => s + b.maxHp, 0);
    bossHpBarEl.classList.remove('hidden');
    bossHpNameEl.innerHTML = `${getUiSvg('crown')} ${primaryBoss.name}${extraCount}`;
    bossHpValEl.textContent = `${totalHp} / ${totalMax}`;
    const bossPct = Math.max(2, (totalHp / Math.max(1, totalMax)) * 100);
    if (primaryBoss.name !== lastBossName) {
      lastBossName = primaryBoss.name;
      lastBossHpPct = bossPct;
      bossHpTrailEl.style.transition = 'none';
      bossHpTrailEl.style.width = `${bossPct}%`;
      void bossHpTrailEl.offsetWidth;
      bossHpTrailEl.style.transition = '';
    } else if (bossPct < lastBossHpPct - 0.4) {
      bossHpBarEl.classList.remove('boss-hit');
      void bossHpBarEl.offsetWidth;
      bossHpBarEl.classList.add('boss-hit');
    }
    lastBossHpPct = bossPct;
    bossHpFillEl.style.width = `${bossPct}%`;
    bossHpTrailEl.style.width = `${bossPct}%`;
  } else {
    bossHpBarEl.classList.add('hidden');
    lastBossName = '';
    lastBossHpPct = 100;
  }

  // Kill Combo pill (3 escalating tiers with bespoke crossed-blade SVG) & Fever Mode screen aura!
  if (engine.killCombo >= 3) {
    hudComboEl.classList.remove('hidden');
    const tier = engine.killCombo >= 25 ? '3' : engine.killCombo >= 10 ? '2' : '1';
    const suffix = engine.killCombo >= 25 ? '连斩·无双' : engine.killCombo >= 10 ? '连斩·破竹' : '连斩';
    hudComboEl.dataset.tier = tier;
    if (hudComboEl.dataset.prev !== `${engine.killCombo}:${tier}`) {
      hudComboEl.dataset.prev = `${engine.killCombo}:${tier}`;
      hudComboEl.innerHTML = `${COMBO_BLADE_SVG}<span>${engine.killCombo} ${suffix}</span>`;
    }
    if (engine.killCombo > lastShownKillCombo) {
      hudComboEl.classList.remove('combo-pop');
      void hudComboEl.offsetWidth;
      hudComboEl.classList.add('combo-pop');
    }
    lastShownKillCombo = engine.killCombo;
  } else {
    hudComboEl.classList.add('hidden');
    delete hudComboEl.dataset.prev;
    lastShownKillCombo = 0;
  }

  // Fever edge glow + unified non-overlapping fever pill (hidden while pad UI is open #004)
  const padUiOpen = !padDrawerEl.classList.contains('hidden') || !padRadialWheelEl.classList.contains('hidden');
  screenBattle.classList.toggle('pad-ui-open', padUiOpen);
  if (engine.feverTimer > 0) {
    feverOverlayEl.classList.remove('hidden');
    feverPillEl.textContent = `✦ 战意沸腾 ${Math.ceil(engine.feverTimer)}s · 攻速+45% 爆币+50%`;
    feverPillEl.classList.toggle('hidden', padUiOpen);
  } else {
    feverOverlayEl.classList.add('hidden');
    feverPillEl.classList.add('hidden');
  }

  // Autonomous Commander HUD state & Smart 1-Tap Quick Build/Upgrade button
  btnAutoBattleEl.classList.toggle('active', engine.autoBattle);
  btnAutoBattleEl.innerHTML = engine.autoBattle
    ? `<svg class="hud-svg-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 16V4h9l3 3v9H4zm3-8h6M7 11h4"/></svg><span class="auto-mode-txt">自动</span>`
    : `<svg class="hud-svg-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 17V3m0 1l11 3-11 4"/></svg><span class="auto-mode-txt">手动</span>`;
  btnAutoBattleEl.title = engine.autoBattle
    ? '当前为默认自动作战，点击一键切为手动亲自指挥'
    : '当前为手动亲自指挥，点击一键切回自动作战';
  btnAutoBattleEl.setAttribute('aria-label', engine.autoBattle ? '自动作战' : '手动指挥');
  btnAutoBattleEl.setAttribute('aria-pressed', String(engine.autoBattle));
  document.body.classList.toggle('manual-mode', !engine.autoBattle);
  manualCommandBar.classList.toggle('hidden', engine.autoBattle);
  for (const button of manualStanceButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.manualStance === engine.manualStance));
  }
  hudAutoIntentEl.textContent = engine.autoBattle
    ? `${engine.autoUpgrade ? '自动筑城中' : '自动巡战（手动筑城）'} · ${engine.autoIntentText}`
    : engine.autoIntentText;

  const rec = engine.getBestBuildRecommendation(spotlightStep === 0 || (spotlightActive && engine.preBattleBriefingHold));
  const qbLabel = $('quick-build-label');
  if (rec) {
    const canAfford = engine.gold >= rec.cost && !engine.ended && !engine.paused && !engine.awaitingDraft;
    btnQuickBuildEl.disabled = !canAfford;
    const qbKey = `${rec.kind}:${rec.shortLabel}:${rec.cost}`;
    if (qbLabel.dataset.prev !== qbKey) {
      qbLabel.dataset.prev = qbKey;
      qbLabel.innerHTML = `<span class="qb-svg-inline">${renderPadIconHtml(rec.kind)}</span>${rec.shortLabel} ${rec.cost}金`;
    }
    btnQuickBuildEl.title = `${rec.shortLabel} · ${rec.cost} 刀币`;
  } else {
    btnQuickBuildEl.disabled = true;
    if (qbLabel.dataset.prev !== 'MAX') {
      qbLabel.dataset.prev = 'MAX';
      qbLabel.textContent = '✓ 全图满级';
    }
    btnQuickBuildEl.title = '全图满级';
  }

  // Redraw Tactical Minimap Radar
  drawMinimap();

  const siegeButton = $<HTMLButtonElement>('btn-grand-siege');
  const siegeCapBlocked = engine.isGrandSiegeCapBlocked();
  const siegeReady = engine.canLaunchGrandSiege();
  siegeButton.disabled = !siegeCapBlocked && !siegeReady;
  siegeButton.classList.toggle('warn', siegeCapBlocked);
  siegeButton.classList.toggle('ready', siegeReady);
  const siegeLabel = siegeCapBlocked ? '兵满·先扩城'
    : engine.grandSiegeCd > 0 ? `攻城 ${Math.ceil(engine.grandSiegeCd)}s`
      : `攻城大军 · ${GRAND_SIEGE_COST}金`;
  if (siegeButton.dataset.prev !== siegeLabel) {
    siegeButton.dataset.prev = siegeLabel;
    siegeButton.innerHTML = `<span class="qb-svg-inline">${SIEGE_BANNER_SVG}</span>${siegeLabel}`;
  }

  // Stratagem cooldowns, affordability & tactical moment pulse (#008 clean cooldown class)
  const liveEnemyPressure = activeBossList.length > 0 || engine.enemies.filter(e => e.hp > 0 && e.charmTimer <= 0).length >= 4;
  const buttons = stratagemSlotsEl.querySelectorAll<HTMLButtonElement>('.strat-btn');
  buttons.forEach((btn) => {
    const sid = btn.dataset.stratId!;
    const s = SIEGE_TACTIC_MAP[sid] ?? STRATAGEM_MAP[sid];
    if (!s) return;
    const cd = (SIEGE_TACTIC_MAP[sid] ? engine.tacticCooldowns[sid] : engine.stratagemCooldowns[sid]) ?? 0;
    const cdOverlay = btn.querySelector<HTMLElement>('.sb-cd-overlay')!;
    if (cd > 0.05) {
      cdOverlay.textContent = `${Math.ceil(cd)}s`;
      cdOverlay.classList.remove('hidden');
      btn.classList.add('on-cooldown');
      btn.disabled = true;
      btn.classList.remove('tactical-pulse');
    } else {
      cdOverlay.classList.add('hidden');
      btn.classList.remove('on-cooldown');
      const disabled = engine.gold < s.cost || engine.ended || engine.paused || engine.awaitingDraft;
      btn.disabled = disabled;
      btn.classList.toggle('insufficient-gold', engine.gold < s.cost);
      btn.classList.toggle('tactical-pulse', !disabled && liveEnemyPressure);
    }
  });

  // Bond pills using bronze SVGs (#088)
  const bondHtml: string[] = [];
  (Object.keys(BOND_INFO) as AllusionBond[]).forEach((b) => {
    const count = engine.bondCounts[b];
    if (count > 0) {
      const info = BOND_INFO[b];
      const cls = count >= 3 ? ' active-synergy' : count >= 2 ? ' active-mini' : '';
      const tip = count >= 6 ? info.synergy6 : count >= 3 ? info.synergy3 : info.synergy2;
      bondHtml.push(
        `<button class="bond-pill${cls}" data-bond="${b}" type="button" title="${tip}"><span class="bond-svg-inline">${getBondSvg(b)}</span>${info.name} ${count}/${count < 2 ? 2 : 3}</button>`
      );
    }
  });
  const nextBondStr = bondHtml.join('');
  if (hudBondsEl.dataset.prev !== nextBondStr) {
    hudBondsEl.dataset.prev = nextBondStr;
    hudBondsEl.innerHTML = nextBondStr;
    hudBondsEl.querySelectorAll<HTMLButtonElement>('.bond-pill').forEach((p) => {
      p.addEventListener('click', () => {
        activeBondFilter = (p.dataset.bond as AllusionBond) || 'ALL';
        openAllusionsModal();
      });
    });
  }

  // Keep Pad drawer cost affordability fresh if open
  if (engine.selectedPadId) {
    const pad = engine.pads.find((p) => p.id === engine.selectedPadId);
    const key = pad ? padDrawerKey(pad) : '';
    if (key !== lastPadDrawerKey) {
      lastPadDrawerKey = key;
      renderPadDrawer();
    }
  } else {
    padRadialWheelEl.classList.add('hidden');
  }
  syncQuestGuidePill();
}

// ==================== MODAL: 36 STRATAGEMS ====================
function openStratagemsModal(): void {
  openOverlayModal(modalStratagems);
  renderStratagemsModal();
}

function renderStratagemsModal(): void {
  const activeSlotsEl = $<HTMLElement>('strat-active-slots');
  activeSlotsEl.innerHTML = '';
  meta.equippedStratagems.forEach((sid, idx) => {
    const s = STRATAGEM_MAP[sid] ?? STRATAGEMS_36[idx];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `slot-chip${targetSlotIndex === idx ? ' targeting' : ''}`;
    btn.innerHTML = `槽位${idx + 1}: <span class="sb-svg-inline">${renderStratagemIconHtml(s.id, s.icon)}</span> ${s.name}`;
    btn.addEventListener('click', () => {
      targetSlotIndex = idx;
      renderStratagemsModal();
    });
    activeSlotsEl.appendChild(btn);
  });

  const categories: Array<'ALL' | StratagemCategory> = [
    'ALL',
    '胜战计',
    '敌战计',
    '攻战计',
    '混战计',
    '并战计',
    '败战计'
  ];
  const tabsEl = $<HTMLElement>('strat-category-tabs');
  tabsEl.innerHTML = '';
  categories.forEach((cat) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `filter-tab${activeStratFilter === cat ? ' active' : ''}`;
    btn.textContent = cat === 'ALL' ? '全部 36 计' : cat;
    btn.addEventListener('click', () => {
      activeStratFilter = cat;
      renderStratagemsModal();
    });
    tabsEl.appendChild(btn);
  });

  const gridEl = $<HTMLElement>('strat-grid');
  gridEl.innerHTML = '';
  const list =
    activeStratFilter === 'ALL'
      ? STRATAGEMS_36
      : STRATAGEMS_36.filter((s) => s.category === activeStratFilter);

  const activeGen = inBattle ? engine.generalId : selectedGeneral;
  for (const s of list) {
    const eqIdx = meta.equippedStratagems.indexOf(s.id);
    const role = getStratagemRoleBadge(s.effectKind);
    const fit = getGeneralStratagemFit(activeGen, s);
    const card = document.createElement('div');
    card.className = `codex-card${eqIdx >= 0 ? ' equipped' : ''}`;
    card.innerHTML = `
      <div class="cc-head">
        <span class="cc-title">${String(s.index).padStart(2, '0')} <span class="sb-svg-inline">${renderStratagemIconHtml(s.id, s.icon)}</span> ${s.name}</span>
        <span class="cc-tag">${s.category} · <em class="strat-role-tag" data-tone="${role.tone}">${role.label}</em> <em class="gen-fit-tag" data-grade="${fit.grade}" title="${fit.reason}">${fit.label}</em></span>
      </div>
      <div class="cc-quote">“${s.quote}”</div>
      <div class="cc-desc">${highlightStatNumbers(s.desc)}</div>
      <div class="cc-foot">
        <span>🪙 ${s.cost} · ⏱ ${s.cooldown}s</span>
        <button class="cc-equip-btn" type="button">
          ${eqIdx >= 0 ? `已装备于槽位${eqIdx + 1}` : `装备至槽位${targetSlotIndex + 1}`}
        </button>
      </div>
    `;
    card.querySelector('.cc-equip-btn')!.addEventListener('click', () => {
      const next = [...meta.equippedStratagems] as [string, string, string];
      const prevIdx = next.indexOf(s.id);
      if (prevIdx >= 0 && prevIdx !== targetSlotIndex) {
        next[prevIdx] = next[targetSlotIndex];
      }
      next[targetSlotIndex] = s.id;
      meta.equippedStratagems = next;
      engine.setEquippedStratagems(next);
      saveMetaAndQueueCloudSync(meta);
      audio.play('build');
      renderStratagemsModal();
      renderLobby();
      if (inBattle) renderBattleStratagemDock();
    });
    gridEl.appendChild(card);
  }
}

// ==================== MODAL: 100 ALLUSIONS CODEX ====================
function openAllusionsModal(): void {
  openOverlayModal(modalAllusions);
  renderAllusionsModal();
}

function renderAllusionsModal(): void {
  const discovered = new Set(meta.discoveredAllusions);
  const activeRunIds = new Set(engine.activeAllusions.map((a) => a.id));
  const milestoneBonus = computeAllusionMilestoneBonus(meta);

  const codexPct = Math.round((discovered.size / 100) * 100);
  $<HTMLElement>('codex-progress-text').innerHTML =
    `已永久点亮 <strong>${discovered.size} / 100</strong> 典故（${codexPct}%） · 里程碑全军攻 <strong>+${Math.round(milestoneBonus.armyAtkBonus * 100)}%</strong> · 本局已激活 <strong>${activeRunIds.size}</strong> 项<div class="ach-prog-track"><div class="ach-prog-fill" style="width:${codexPct}%"></div></div>`;

  // Render Allusion Collection Milestones (#113)
  const milestonesEl = $<HTMLElement>('allusion-milestones-bar');
  milestonesEl.innerHTML = '';
  const claimedSet = new Set(meta.claimedAllusionMilestones ?? []);
  for (const m of ALLUSION_MILESTONES) {
    const reached = discovered.size >= m.target;
    const claimed = claimedSet.has(m.target);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `milestone-chip${claimed ? ' claimed' : reached ? ' claimable' : ''}`;
    btn.disabled = !reached || claimed;
    btn.innerHTML = `<strong>${m.target}典 · ${m.title}</strong><span>${claimed ? '✓ 已领' : reached ? `领 +${m.rewardJade}璧 +${m.rewardTickets}符` : `+${m.rewardJade}璧 · ${m.bonusDesc}`}</span>`;
    btn.title = `${m.bonusDesc}（+${m.rewardJade}和氏璧 +${m.rewardTickets}虎符）`;
    btn.addEventListener('click', () => {
      const res = claimAllusionMilestone(meta, m.target);
      if (!res) return;
      saveMetaAndQueueCloudSync(meta);
      audio.play('victory');
      showAppNotice('百典里程碑封赏', `达成【${res.title}】，获得 +${res.rewardJade} 和氏璧、+${res.rewardTickets} 虎符，${res.bonusDesc}！`);
      renderAllusionsModal();
      renderLobby();
    });
    milestonesEl.appendChild(btn);
  }

  const bonds: Array<'ALL' | AllusionBond> = [
    'ALL',
    'military',
    'defense',
    'economy',
    'scheme',
    'hegemon'
  ];
  const tabsEl = $<HTMLElement>('allusion-bond-tabs');
  tabsEl.innerHTML = '';
  bonds.forEach((b) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `filter-tab${activeBondFilter === b ? ' active' : ''}`;
    btn.innerHTML = b === 'ALL' ? '全部 100 典' : `<span class="bond-svg-inline">${getBondSvg(b)}</span>${BOND_INFO[b].name}`;
    btn.addEventListener('click', () => {
      activeBondFilter = b;
      renderAllusionsModal();
    });
    tabsEl.appendChild(btn);
  });

  // Sub-filters: All / Undiscovered / Rarity (#113)
  const subFilters: Array<{ id: 'ALL' | 'UNDISCOVERED' | AllusionRarity; label: string }> = [
    { id: 'ALL', label: '全部状态' },
    { id: 'UNDISCOVERED', label: `未收录 (${100 - discovered.size})` },
    { id: '天命', label: '天命' },
    { id: '国士', label: '国士' },
    { id: '奇谋', label: '奇谋' },
    { id: '良策', label: '良策' }
  ];
  const subEl = $<HTMLElement>('allusion-sub-filters');
  subEl.innerHTML = '';
  for (const sf of subFilters) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `filter-tab${activeAllusionSubFilter === sf.id ? ' active' : ''}`;
    btn.textContent = sf.label;
    btn.addEventListener('click', () => {
      activeAllusionSubFilter = sf.id;
      renderAllusionsModal();
    });
    subEl.appendChild(btn);
  }

  const summaryEl = $<HTMLElement>('allusion-bond-summary');
  if (activeBondFilter === 'ALL') {
    summaryEl.textContent =
      '五大羁绊：强兵锐士 / 墨守雄关 / 变法富国 / 纵横诡道 / 霸主天命（2件小羁绊，3件与6件触发质变共鸣）';
  } else {
    const bi = BOND_INFO[activeBondFilter];
    summaryEl.innerHTML = `<span class="bond-svg-inline">${getBondSvg(activeBondFilter)}</span><strong>${bi.name}</strong> —— ${bi.synergy2} ｜ ${bi.synergy3} ｜ ${bi.synergy6}`;
  }

  const query = ($<HTMLInputElement>('allusion-search').value || '').trim().toLowerCase();
  const gridEl = $<HTMLElement>('allusion-grid');
  gridEl.innerHTML = '';

  const filtered = ALLUSIONS_100.filter((a) => {
    if (activeBondFilter !== 'ALL' && a.bond !== activeBondFilter) return false;
    if (activeAllusionSubFilter === 'UNDISCOVERED' && discovered.has(a.id)) return false;
    if (
      activeAllusionSubFilter !== 'ALL' &&
      activeAllusionSubFilter !== 'UNDISCOVERED' &&
      a.rarity !== activeAllusionSubFilter
    ) return false;
    if (query) {
      return (
        a.name.toLowerCase().includes(query) ||
        a.story.toLowerCase().includes(query) ||
        a.effectDesc.toLowerCase().includes(query)
      );
    }
    return true;
  });

  for (const a of filtered) {
    const isUnlocked = discovered.has(a.id);
    const isActive = activeRunIds.has(a.id);
    const bi = BOND_INFO[a.bond];
    const card = document.createElement('div');
    card.className = `codex-card${isUnlocked ? ' unlocked' : ' locked'}`;
    card.dataset.rarity = a.rarity;
    card.dataset.rarityTier = getAllusionRarityTier(a.rarity);
    const statChips = getAllusionStatChips(a.mod).map(c => `<span class="allusion-stat-chip">${c}</span>`).join('');
    const arch = getAllusionArchetypeProfile(a);
    card.innerHTML = `
      <div class="cc-head">
        <span class="cc-title">#${String(a.id).padStart(3, '0')} ${a.name}</span>
        <span class="cc-tag"><span class="bond-svg-inline">${getBondSvg(a.bond)}</span>${a.era} · ${a.rarity}</span>
      </div>
      <div class="cc-quote">${a.story}</div>
      <div class="cc-desc">${highlightStatNumbers(a.effectDesc)}</div>
      <div class="allusion-chip-row"><span class="allusion-arch-chip">${arch.archetype} · 战力+${arch.powerScore}</span>${statChips}</div>
      <div class="cc-foot">
        <span>${bi.name}</span>
        <span>${isActive ? '✦ 本局生效' : isUnlocked ? '✓ 已收录' : '待局内抽取'}</span>
      </div>
    `;
    gridEl.appendChild(card);
  }
}

// ==================== MODAL: BETWEEN-WAVE ALLUSION DRAFT (#008, #091, #115) ====================
function clearDraftAutoTimer(): void {
  if (draftAutoTimer !== null) {
    window.clearInterval(draftAutoTimer);
    draftAutoTimer = null;
  }
  draftPaused = false;
  draftHoverPaused = false;
}

function openDraftModal(choices: WarringAllusion[]): void {
  clearDraftAutoTimer();
  const container = $<HTMLElement>('draft-cards');
  container.innerHTML = '';

  // Pass discoveredAllusions so NEW codex cards get priority recommendation (#115)
  const bestIdx = getRecommendedAllusionIndex(choices, engine.bondCounts, meta.discoveredAllusions);

  const choose = (a: WarringAllusion) => {
    clearDraftAutoTimer();
    audio.play('draft_pick');
    vibrateTap(14);
    engine.pickAllusion(a.id);
    saveMetaAndQueueCloudSync(meta);
    modalDraft.classList.add('hidden');
    syncBattleHud();
  };

  choices.forEach((a, idx) => {
    const bi = BOND_INFO[a.bond];
    const curCount = engine.bondCounts[a.bond];
    const isNew = !meta.discoveredAllusions.includes(a.id);
    const isRec = idx === bestIdx;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `draft-card${isRec ? ' recommended' : ''}`;
    btn.dataset.rarity = a.rarity;
    btn.dataset.rarityTier = getAllusionRarityTier(a.rarity);
    btn.style.setProperty('--card-delay', `${(idx * 0.08).toFixed(2)}s`);
    const nextCount = curCount + 1;
    const unlockHint = nextCount === 2 ? `✦ 激活小羁绊：${bi.synergy2}` : nextCount === 3 ? `✦ 激活羁绊：${bi.synergy3}` : nextCount === 6 ? `✦ 激活终极羁绊：${bi.synergy6}` : '';
    const draftChips = getAllusionStatChips(a.mod).map(c => `<span class="allusion-stat-chip">${c}</span>`).join('');
    btn.innerHTML = `
      <div class="cc-head draft-head">
        <span class="badge-pill gold"><span class="bond-svg-inline">${getBondSvg(a.bond)}</span>${bi.name} ${curCount}→${nextCount}</span>
        <span class="cc-tag">${isRec ? '★推荐 · ' : ''}${a.rarity}${isNew ? ' · NEW' : ''}</span>
      </div>
      <h3>#${String(a.id).padStart(3, '0')} ${a.name}</h3>
      <div class="draft-story">${a.story}</div>
      ${draftChips ? `<div class="allusion-chip-row">${draftChips}</div>` : ''}
      <div class="draft-effect">${highlightStatNumbers(a.effectDesc)}${unlockHint ? `<div class="draft-bond-unlock">${unlockHint}</div>` : ''}</div>
    `;
    btn.addEventListener('click', () => choose(a));
    // Auto-pause countdown when hovering or touching a card (#091)
    btn.addEventListener('pointerenter', () => { draftHoverPaused = true; updateSub(); });
    btn.addEventListener('pointerleave', () => { draftHoverPaused = false; updateSub(); });
    btn.addEventListener('touchstart', () => { draftHoverPaused = true; updateSub(); }, { passive: true });
    container.appendChild(btn);
  });

  modalDraft.classList.remove('hidden');

  const totalSecs = Math.max(3, getAutoDraftSeconds(engine.stage, engine.speedMult));
  let remainMs = totalSecs * 1000;
  const subEl = $<HTMLElement>('draft-countdown-sub');
  const pauseBtn = $<HTMLButtonElement>('btn-draft-pause');
  const timerBar = $<HTMLElement>('draft-timer-bar');
  const timerFill = $<HTMLElement>('draft-timer-fill');
  const bestCard = choices[bestIdx];

  const updateSub = () => {
    const secs = Math.max(1, Math.ceil(remainMs / 1000));
    const isPaused = draftPaused || draftHoverPaused;
    if (!engine.autoBattle) {
      subEl.textContent = '点亮新典故将永久收录至百典图鉴，并累积羁绊共鸣';
      return;
    }
    subEl.textContent = isPaused
      ? `倒计时已暂停 · 请细阅典故（推荐【${bestCard.name}】）`
      : `点选任意典故，或 ${secs} 秒后自动习得【${bestCard.name}】继续战斗`;
    timerFill.style.width = `${Math.max(0, Math.min(100, (remainMs / (totalSecs * 1000)) * 100))}%`;
    pauseBtn.setAttribute('aria-pressed', String(draftPaused));
    pauseBtn.textContent = draftPaused ? '继续倒计时' : '暂停选卡';
  };

  pauseBtn.classList.toggle('hidden', !engine.autoBattle);
  timerBar.classList.toggle('hidden', !engine.autoBattle);
  pauseBtn.onclick = () => {
    draftPaused = !draftPaused;
    updateSub();
  };
  updateSub();

  if (engine.autoBattle) {
    draftAutoTimer = window.setInterval(() => {
      if (draftPaused || draftHoverPaused) return;
      remainMs -= 100;
      if (remainMs <= 0) {
        choose(bestCard);
      } else {
        updateSub();
      }
    }, 100);
  }
}

// ==================== MODAL: TECH SHOP ====================
function openTechModal(): void {
  openOverlayModal(modalTech);
  renderTechModal();
}

function renderTechModal(): void {
  $<HTMLElement>('tech-jade-val').textContent = String(meta.jade);
  const listEl = $<HTMLElement>('tech-list');
  listEl.innerHTML = '';

  TECH_CONFIG.forEach((cfg) => {
    const lv = meta.techLevels[cfg.key];
    const maxed = lv >= cfg.maxLevel;
    const cost = getTechCost(cfg.baseCost, lv);
    const item = document.createElement('div');
    item.className = 'tech-item';
    const pips = Array.from({ length: cfg.maxLevel }, (_, idx) => `<span class="tech-pip${idx < lv ? ' filled' : ''}"></span>`).join('');
    item.innerHTML = `
      <h3 class="catalog-icon-head"><span class="tech-svg-inline">${getTechSvg(cfg.key)}</span>${cfg.name} (Lv.${lv}/${cfg.maxLevel})</h3>
      <div class="tech-pip-row" aria-hidden="true">${pips}</div>
      <p>${highlightStatNumbers(cfg.desc)}</p>
      <button class="tech-buy-btn" type="button" ${maxed || meta.jade < cost ? 'disabled' : ''}>
        ${maxed ? '✦ 已达最高级' : `研习升级 · ${cost} 和氏璧`}
      </button>
    `;
    item.querySelector('button')!.addEventListener('click', () => {
      if (maxed || meta.jade < cost) return;
      meta.jade -= cost;
      meta.techLevels[cfg.key] += 1;
      saveMetaAndQueueCloudSync(meta);
      audio.play('build');
      renderTechModal();
      renderLobby();
    });
    listEl.appendChild(item);
  });
}

// ==================== MODAL: 50 CAMPAIGN STAGES (#089, #090) ====================
function renderChapterTabs(id: string, refresh: () => void): void {
  const parent = $<HTMLElement>(id);
  parent.replaceChildren();
  chapterLabels.forEach((label, index) => {
    const chapter = getCampaignStage(index * 10 + 1).chapter;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.setAttribute('aria-pressed', String(activeChapter === chapter));
    button.addEventListener('click', () => {
      activeChapter = chapter;
      refresh();
      if (id === 'campaign-modal-chapters') renderLobby();
      parent.querySelectorAll('button')[index]?.focus();
    });
    parent.appendChild(button);
  });
}

function openCampaignsModal(): void {
  openOverlayModal(modalCampaigns);
  $('campaigns-modal-sub').textContent = `涵盖春原、金秋、海滨、石峡、太行冬雪与咸阳终极决战（共 ${TOTAL_CAMPAIGN_STAGES * 3} 星）`;
  renderChapterTabs('campaign-modal-chapters', openCampaignsModal);
  const grid = $<HTMLElement>('campaign-modal-grid');
  grid.innerHTML = '';
  for (const st of CAMPAIGNS_50.filter(stage => stage.chapter === activeChapter)) {
    const locked = st.id > meta.unlockedLevel;
    const stars = meta.levelStars[st.id] ?? 0;
    const card = document.createElement('div');
    card.className = `codex-card${selectedLevel === st.id ? ' equipped' : ''}${locked ? ' locked' : ''}`;
    const intel = getStageTacticalIntel(st);
    const telem = getStageTelemetryPills(st);
    const campListHtml = st.camps
      .map(c => `<span class="camp-dossier-chip">${getCampSiegeIntel(st, c).breachTip}</span>`)
      .join('');
    // Streamlined 3-line core stage card + collapsible siege intelligence (#090)
    card.innerHTML = `
      <div class="cc-head">
        <span class="cc-title"><span class="biome-svg-inline">${intel.biomeSvg}</span>第${String(st.id).padStart(2, '0')}关 · ${st.name}</span>
        <span class="cc-tag">${BATTLE_ROLE_LABELS[st.battleRole]} · ${st.difficulty}</span>
      </div>
      <div class="cc-quote">${st.eraYear} · 统帅 ${st.bossName} · 荐战力 ${getRecommendedPower(st.id)}</div>
      <details class="stage-intel-fold">
        <summary>军情详情（${intel.biomeLabel} · 荐计：${intel.counterStratagem}）</summary>
        <div class="cc-desc">${st.subtitle}</div>
        <div class="stage-telem-row">
          <span class="stage-telem-pill">${telem.startGoldLabel}</span>
          <span class="stage-telem-pill gold">${telem.rewardJadeLabel}</span>
          <span class="stage-telem-pill">${telem.highGroundLabel}</span>
          <span class="stage-telem-pill">${telem.garrisonLabel}</span>
        </div>
        <div class="camp-dossier-row">${campListHtml}</div>
        <div class="stage-intel-tip"><span>军情：${intel.tacticalTip}</span></div>
      </details>
      <div class="cc-foot">
        <span>${getUiSvg('camp')} ${st.camps.length}敌营 · ${getUiSvg('jade_bi')} 赏${st.rewardJade} · ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</span>
        <button class="cc-equip-btn" type="button" ${locked ? 'disabled' : ''}>
          ${locked ? '需通关前关' : selectedLevel === st.id ? '已选 · 立即出征' : '选定此关'}
        </button>
      </div>
    `;
    card.querySelector('.cc-equip-btn')!.addEventListener('click', () => {
      if (locked) return;
      const alreadySelected = selectedLevel === st.id;
      selectedLevel = st.id;
      renderLobby();
      if (alreadySelected) {
        closeOverlayModal(modalCampaigns);
        void startBattle();
      } else {
        openCampaignsModal();
      }
    });
    grid.appendChild(card);
  }
}

// ==================== UNIFIED PROGRESSIVE FTUE GUIDE (#068) ====================
function clearGuideSpotlights(): void {
  document.querySelectorAll('.guide-spotlight').forEach((el) => el.classList.remove('guide-spotlight'));
}

function showGuideStep(step: number, markDone = true): void {
  clearGuideSpotlights();
  guideStep = step;
  if (step <= 0 || inBattle) {
    guideBarEl.classList.add('hidden');
    if (markDone) {
      meta.onboardingDone = true;
      saveMeta(meta);
    }
    return;
  }

  guideBarEl.classList.remove('hidden');
  guideStepBadgeEl.textContent = '新手引导 · 启程';
  const compact = screenLobby.classList.contains('lobby-newbie-compact');
  const targetId = compact || meta.tickets <= 0 ? 'btn-start-battle' : 'btn-open-relics';
  guideTextEl.textContent = targetId === 'btn-start-battle'
    ? '点击下方高亮的【开始征战】，进入第 1 关战场体验 3 步实战引导！'
    : '可先点【虎符寻宝】抽取传世神兵，或直接点【出征】重温第 1 关实战指引！';
  btnGuideNextEl.textContent = '进入第 1 关 ▸';

  const target = document.getElementById(targetId);
  if (target) {
    target.classList.add('guide-spotlight');
    if (targetId !== 'btn-start-battle') {
      target.scrollIntoView?.({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }
}

// ==================== LOBBY 1-TAP SMART POWER-UP (#072, #100, #102) ====================
function previewOneTapPowerUp(): {
  claimJade: number;
  claimTickets: number;
  spendJade: number;
  plannedUpgrades: Array<{ name: string; fromLv: number; toLv: number; cost: number }>;
  hasCheckIn: boolean;
} {
  ensureDailyReset(meta);
  const idle = computeIdleGranaryReward(meta);
  let claimJade = idle.jade;
  let claimTickets = idle.tickets;
  const checkIn = getCheckInStatus(meta);
  if (checkIn.canClaim) {
    claimJade += checkIn.nextReward.jade;
    claimTickets += checkIn.nextReward.tickets;
  }
  let projectedActivity = dailyQuestActivity(meta);
  for (const q of DAILY_QUESTS) {
    if (!meta.dailyProgress.claimedQuestIds.includes(q.id) && q.getCurrent(meta) >= q.target) {
      claimJade += q.rewardJade;
      claimTickets += q.rewardTickets;
      projectedActivity = Math.min(DAILY_QUEST_MAX_ACTIVITY, projectedActivity + q.activity);
    }
  }
  if (!meta.dailyProgress.claimedGrandChest && projectedActivity >= DAILY_QUEST_MAX_ACTIVITY) {
    claimJade += 200;
    claimTickets += 3;
  }
  for (const ach of ACHIEVEMENTS) {
    if (meta.claimedAchievements.includes(ach.id)) continue;
    const { current, target } = ach.check(meta);
    if (current >= target) {
      claimJade += ach.rewardJade;
      claimTickets += ach.rewardTickets ?? 0;
    }
  }
  let simJade = meta.jade + claimJade;
  const simLevels = { ...meta.techLevels };
  const plannedUpgrades: Array<{ name: string; fromLv: number; toLv: number; cost: number }> = [];
  let spendJade = 0;
  while (true) {
    const affordable = TECH_CONFIG.map((cfg) => {
      const lv = simLevels[cfg.key];
      const cost = getTechCost(cfg.baseCost, lv);
      return { cfg, lv, cost };
    })
      .filter((x) => x.lv < x.cfg.maxLevel && simJade >= x.cost)
      .sort((a, b) => a.cost - b.cost);
    if (affordable.length === 0) break;
    const pick = affordable[0];
    simJade -= pick.cost;
    spendJade += pick.cost;
    simLevels[pick.cfg.key] += 1;
    plannedUpgrades.push({ name: pick.cfg.name, fromLv: pick.lv, toLv: pick.lv + 1, cost: pick.cost });
  }
  return { claimJade, claimTickets, spendJade, plannedUpgrades, hasCheckIn: checkIn.canClaim };
}

function executeOneTapPowerUp(): void {
  ensureDailyReset(meta);
  const beforePower = computeAccountPower(meta);
  let gainedJade = 0;
  let gainedTickets = 0;
  const purchasedList: string[] = [];

  // 1. Claim offline idle granary preserving ticket remainder minutes (#102)
  const idleRes = claimIdleGranary(meta);
  if (idleRes.claimed) {
    gainedJade += idleRes.jade;
    gainedTickets += idleRes.tickets;
  }

  // 2. Claim daily check-in & quests
  const ticketsBeforeDaily = meta.tickets;
  const supplyRes = claimDailySupplyDetailed(meta);
  if (supplyRes.claimed) gainedJade += supplyRes.jade;
  for (const quest of DAILY_QUESTS) gainedJade += claimDailyQuest(meta, quest.id)?.rewardJade ?? 0;
  if (claimDailyQuestChest(meta)) gainedJade += 200;
  gainedTickets += meta.tickets - ticketsBeforeDaily;

  // 3. Claim ready achievements (both Jade & Tickets #100)
  for (const ach of ACHIEVEMENTS) {
    if (meta.claimedAchievements.includes(ach.id)) continue;
    const { current, target } = ach.check(meta);
    if (current >= target) {
      meta.claimedAchievements.push(ach.id);
      meta.jade += ach.rewardJade;
      gainedJade += ach.rewardJade;
      if (ach.rewardTickets) {
        meta.tickets += ach.rewardTickets;
        gainedTickets += ach.rewardTickets;
      }
    }
  }

  // 4. Auto-upgrade cheapest available Shang Yang Tech
  while (true) {
    const affordable = TECH_CONFIG.map((cfg) => {
      const lv = meta.techLevels[cfg.key];
      const cost = getTechCost(cfg.baseCost, lv);
      return { cfg, lv, cost };
    })
      .filter((x) => x.lv < x.cfg.maxLevel && meta.jade >= x.cost)
      .sort((a, b) => a.cost - b.cost);
    if (affordable.length === 0) break;
    const pick = affordable[0];
    meta.jade -= pick.cost;
    meta.techLevels[pick.cfg.key] += 1;
    purchasedList.push(`${pick.cfg.name} Lv.${pick.lv + 1} (-${pick.cost}璧)`);
  }

  saveMetaAndQueueCloudSync(meta);
  renderLobby();
  const deltaPower = computeAccountPower(meta) - beforePower;
  audio.play(purchasedList.length > 0 || gainedJade > 0 ? 'ultimate' : 'ui');

  const summary = [
    gainedJade > 0 ? `• 自动领奖：+${gainedJade} 和氏璧` : '',
    gainedTickets > 0 ? `• 虎符：+${gainedTickets}` : '',
    purchasedList.length > 0 ? `• 变法升级：${purchasedList.join('、')}` : '',
    `• 综合战力：+${deltaPower}（当前 ${computeAccountPower(meta).toLocaleString()}）`
  ].filter(Boolean).join('\n');
  showAppNotice('一键变强完成', summary);
}

function runOneTapPowerUp(): void {
  const plan = previewOneTapPowerUp();
  if (plan.claimJade === 0 && plan.claimTickets === 0 && plan.plannedUpgrades.length === 0) {
    if (meta.tickets > 0) {
      openRelicsModal();
    } else {
      showAppNotice('一键变强', '当前奖励已全领、和氏璧暂不足升级！出征即可赢取更多和氏璧与虎符。');
    }
    return;
  }
  // Confirm before spending Jade on tech upgrades (#072)
  if (plan.spendJade > 0) {
    const upgradeLines = plan.plannedUpgrades
      .map(u => `<li>${u.name} Lv.${u.fromLv} → Lv.${u.toLv}（${u.cost} 和氏璧）</li>`)
      .join('');
    openConfirmDialog({
      title: '确认一键变强',
      bodyHtml: `
        ${plan.claimJade > 0 || plan.claimTickets > 0 ? `<p>将先领取待领奖励：<strong>+${plan.claimJade} 和氏璧${plan.claimTickets > 0 ? ` +${plan.claimTickets} 虎符` : ''}</strong></p>` : ''}
        <p>预计消耗 <strong>${plan.spendJade} 和氏璧</strong> 研习以下科技：</p>
        <ul class="confirm-list">${upgradeLines}</ul>
      `,
      okLabel: `确认消耗 ${plan.spendJade} 璧变强`,
      onConfirm: executeOneTapPowerUp
    });
  } else {
    executeOneTapPowerUp();
  }
}

// ==================== MODAL: 16 WARRING RELICS GACHA (#105-#109) ====================
function openRelicsModal(lastPulls?: PullResult[]): void {
  openOverlayModal(modalRelics);
  const pity = getRelicPityStatus(meta);
  const totals = computeRelicTotals(meta.relicLevels);
  $<HTMLElement>('relic-tickets-val').textContent = String(meta.tickets);
  $<HTMLElement>('relic-jade-val').textContent = String(meta.jade);
  $<HTMLElement>('relic-essence-val').textContent = String(pity.essence);

  // Pity countdown banner (#105)
  $<HTMLElement>('relic-pity-bar').innerHTML = `
    <span class="pity-pill">珍宝保底：还差 <strong>${pity.epicRemaining}</strong> 抽</span>
    <span class="pity-pill orange">绝世保底：还差 <strong>${pity.orangeRemaining}</strong> 抽</span>
    <span class="pity-pill red">传国大保底：还差 <strong>${pity.redRemaining}</strong> 抽</span>
    <span class="pity-pill essence">名宝精粹：<strong>${pity.essence}</strong></span>
  `;

  // Drop rates disclosure (#106)
  $<HTMLElement>('relic-rates-body').innerHTML = `
    <p>基础概率：传国 <strong>${Math.round(RELIC_DROP_RATES['传国'] * 100)}%</strong> ｜ 绝世 <strong>${Math.round(RELIC_DROP_RATES['绝世'] * 100)}%</strong> ｜ 珍宝 <strong>${Math.round(RELIC_DROP_RATES['珍宝'] * 100)}%</strong> ｜ 良器 <strong>${Math.round(RELIC_DROP_RATES['良器'] * 100)}%</strong></p>
    <p>五连/小保底概率：传国 <strong>${Math.round(RELIC_PITY_SLOT_RATES['传国'] * 100)}%</strong> ｜ 绝世 <strong>${Math.round(RELIC_PITY_SLOT_RATES['绝世'] * 100)}%</strong> ｜ 珍宝 <strong>${Math.round(RELIC_PITY_SLOT_RATES['珍宝'] * 100)}%</strong></p>
    <p>保底规则：单抽与五连共享保底（${RELIC_PITY_THRESHOLDS.epic}抽必出珍宝+、${RELIC_PITY_THRESHOLDS.orange}抽必出绝世+、${RELIC_PITY_THRESHOLDS.red}抽必出传国），同品阶优先抽取未满星名宝；满星溢出自动返还和氏璧与名宝精粹，可在下方定向兑换任意未满星名宝！</p>
  `;

  // Total relic stats & overflow conversions (#108)
  const overflowParts: string[] = [];
  if (totals.critDmgBonus > 0) overflowParts.push(`超额暴击转暴伤 +${Math.round(totals.critDmgBonus * 100)}%`);
  if (totals.stratagemPowerBonus > 0) overflowParts.push(`超额冷却转计策威力 +${Math.round(totals.stratagemPowerBonus * 100)}%`);
  $<HTMLElement>('relic-totals-bar').innerHTML = `
    <span>名宝总加成：主公攻 +${Math.round(totals.heroAtk * 100)}% · 塔伤 +${Math.round(totals.towerDmg * 100)}% · 塔速 +${Math.round(totals.towerRate * 100)}% · 暴击 +${Math.round(totals.critChance * 100)}%（上限35%）· 冷却 -${Math.round(totals.stratagemCd * 100)}%（上限35%）</span>
    ${overflowParts.length ? `<strong class="overflow-bonus-tag">${overflowParts.join(' · ')}</strong>` : ''}
  `;

  // Mixed payment dynamic button labels (#008, #109)
  const pay1 = computeRelicPullPayment(meta, 1);
  const pay5 = computeRelicPullPayment(meta, 5);
  $<HTMLButtonElement>('btn-pull-1').innerHTML = `${getUiSvg('tiger_tally')} 单次寻宝（${pay1.label}）`;
  $<HTMLButtonElement>('btn-pull-5').innerHTML = `${getUiSvg('relic_vault')} <span>虎符五连抽（${pay5.label} · 必出珍宝以上！）</span>`;

  const tray = $<HTMLElement>('gacha-reveal-tray');
  if (lastPulls && lastPulls.length > 0) {
    tray.classList.remove('hidden');
    tray.innerHTML = '';
    for (const r of lastPulls) {
      const card = document.createElement('div');
      card.className = `pull-card${r.relic.rarity === '传国' || r.relic.rarity === '绝世' ? ' pull-rare-glow' : ''}`;
      card.style.borderColor = r.relic.color;
      const pityTag = r.pityTriggered ? ` · 保底` : '';
      const subText = r.isNew
        ? `✦ 新获得 ★1${pityTag}`
        : r.refundJade > 0
          ? `满星折返 +${r.refundJade}璧 +${r.refundEssence}精粹`
          : `升星至 ★${r.newLevel}${pityTag}`;
      card.innerHTML = `
        <div class="pc-icon">${getRelicSvg(r.relic.id)}</div>
        <div class="pc-name" style="color:${r.relic.color}">[${r.relic.rarity}] ${r.relic.name}</div>
        <div class="pc-sub">${subText}</div>
      `;
      tray.appendChild(card);
    }
  } else {
    tray.classList.add('hidden');
  }

  const grid = $<HTMLElement>('relics-grid');
  grid.innerHTML = '';
  const ownedRelicCount = WARRING_RELICS.filter(r => (meta.relicLevels[r.id] || 0) > 0).length;
  const totalRelicStars = WARRING_RELICS.reduce((sum, r) => sum + (meta.relicLevels[r.id] || 0), 0);
  const vaultSummary = document.createElement('div');
  vaultSummary.className = 'vault-summary-bar';
  vaultSummary.innerHTML = `<span>藏宝进度：<strong>${ownedRelicCount} / ${WARRING_RELICS.length}</strong> 件 · 总星级 <strong>${totalRelicStars} / ${WARRING_RELICS.length * 5}</strong> ★</span><div class="ach-prog-track"><div class="ach-prog-fill" style="width:${Math.round((totalRelicStars / (WARRING_RELICS.length * 5)) * 100)}%"></div></div>`;
  grid.appendChild(vaultSummary);
  for (const r of WARRING_RELICS) {
    const lv = meta.relicLevels[r.id] || 0;
    const starInfo = getRelicStarSummary(r, Math.max(1, lv));
    const nextStarInfo = lv > 0 && lv < 5 ? getRelicStarSummary(r, lv + 1) : null;
    const exCost = RELIC_ESSENCE_EXCHANGE_COST[r.rarity];
    const canExchange = lv < 5 && pity.essence >= exCost;
    const card = document.createElement('div');
    card.className = `codex-card${lv > 0 ? ' unlocked' : ' locked'}${r.rarity === '传国' || r.rarity === '绝世' ? ' relic-high-tier' : ''}`;
    if (lv > 0) card.style.borderColor = r.color;
    card.innerHTML = `
      <div class="cc-head">
        <span class="cc-title catalog-icon-head"><span class="relic-svg-inline">${getRelicSvg(r.id)}</span>${r.name}</span>
        <span class="cc-tag" style="color:${r.color}">${r.rarity}</span>
      </div>
      <div class="cc-desc">${highlightStatNumbers(r.desc)}</div>
      <div class="relic-star-detail">${starInfo.summary}${nextStarInfo ? ` <span class="relic-next-star">→ ${nextStarInfo.summary}</span>` : ''}</div>
      <div class="cc-foot">
        <span>${lv > 0 ? '★'.repeat(lv) + '☆'.repeat(5 - lv) : '未收集'}</span>
        ${lv < 5
          ? `<button class="cc-equip-btn relic-exchange-btn" type="button" ${canExchange ? '' : 'disabled'}>精粹兑 · ${exCost}</button>`
          : '<span>✦ 已满星</span>'}
      </div>
    `;
    const exBtn = card.querySelector<HTMLButtonElement>('.relic-exchange-btn');
    exBtn?.addEventListener('click', () => {
      const res = exchangeEssenceForRelic(meta, r.id);
      if (!res.ok) return;
      saveMetaAndQueueCloudSync(meta);
      audio.play('ultimate');
      showAppNotice('精粹定向兑换成功', `消耗 ${res.cost} 名宝精粹，【${r.name}】升至 ★${res.newLevel}！`);
      openRelicsModal();
      renderLobby();
    });
    grid.appendChild(card);
  }
}

function handleRelicPull(count: 1 | 5): void {
  const payment = computeRelicPullPayment(meta, count);
  if (!payment.canAfford) {
    showAppNotice('虎符与和氏璧不足', `本次寻宝需 ${payment.label}。通关、每日奇局与每日悬赏均可免费获得虎符！`);
    return;
  }
  const doPull = () => {
    const paid = payForRelicPull(meta, count);
    if (!paid) return;
    const results = pullRelics(meta, count);
    saveMetaAndQueueCloudSync(meta);
    audio.play(results.some((r) => r.relic.rarity === '传国' || r.relic.rarity === '绝世') ? 'ultimate' : 'victory');
    openRelicsModal(results);
    renderLobby();
    if (guideStep === 1) showGuideStep(0);
  };
  // Confirm before consuming Jade on gacha (#109)
  if (payment.usesJade) {
    openConfirmDialog({
      title: `确认${count === 5 ? '五连寻宝' : '单次寻宝'}`,
      bodyHtml: `<p>当前虎符不足 ${count} 枚，将采用混合扣费：<strong>${payment.label}</strong>。</p><p>和氏璧亦可用于「商鞅变法」永久科技，确认继续寻宝吗？</p>`,
      okLabel: `确认消耗 ${payment.label}`,
      onConfirm: doPull
    });
  } else {
    doPull();
  }
}

// ==================== MODAL: DAILY QUESTS & 7-DAY CHECK-IN (#098, #099) ====================
function openQuestsModal(): void {
  ensureDailyReset(meta);
  openOverlayModal(modalQuests);

  const activity = dailyQuestActivity(meta);
  const checkIn = getCheckInStatus(meta);
  $('check-in-cycle-title').textContent = checkIn.isNoviceCycle
    ? `首周七日军饷（已累计 ${checkIn.noviceDaysCompleted}/7 日 · 断签不清零）`
    : `常驻七日周常补给（当前第 ${checkIn.day}/7 日 · 1日容错）`;
  $('check-in-cycle-hint').textContent = checkIn.isNoviceCycle
    ? '第 7 日必送绝世名宝 + 5 虎符！'
    : '第 7 日重赏 +350 和氏璧 + 3 虎符！';

  $('check-in-days').replaceChildren(...checkIn.rewards.map((rw) => {
    const tile = document.createElement('li');
    const isChecked = rw.day < checkIn.day || (rw.day === checkIn.day && !checkIn.canClaim);
    tile.classList.toggle('checked', isChecked);
    tile.classList.toggle('grand-day', Boolean(rw.guaranteedOrangeRelic));
    if (rw.day === checkIn.day) tile.setAttribute('aria-current', 'step');
    tile.innerHTML = `<strong>第${rw.day}日</strong><small>+${rw.jade}璧${rw.guaranteedOrangeRelic ? ' · 绝世宝' : ` +${rw.tickets}符`}</small>`;
    tile.title = `${rw.label}：+${rw.jade} 和氏璧 +${rw.tickets} 虎符${rw.guaranteedOrangeRelic ? ' + 随机绝世名宝' : ''}`;
    return tile;
  }));
  const checkInBtn = $<HTMLButtonElement>('btn-claim-check-in');
  checkInBtn.disabled = !checkIn.canClaim;
  const nr = checkIn.nextReward;
  checkInBtn.textContent = checkIn.canClaim
    ? `领取第${nr.day}日军饷 · +${nr.jade}和氏璧 +${nr.tickets}虎符${nr.guaranteedOrangeRelic ? ' +绝世名宝' : ''}`
    : '今日军饷已领取';

  $<HTMLElement>('daily-act-val').textContent = `${activity} / ${DAILY_QUEST_MAX_ACTIVITY}`;
  $<HTMLElement>('daily-act-fill').style.width = `${Math.min(100, (activity / DAILY_QUEST_MAX_ACTIVITY) * 100)}%`;
  const grandBtn = $<HTMLButtonElement>('btn-claim-grand-chest');
  const canGrand = activity >= DAILY_QUEST_MAX_ACTIVITY && !meta.dailyProgress.claimedGrandChest;
  grandBtn.disabled = !canGrand;
  grandBtn.textContent = meta.dailyProgress.claimedGrandChest
    ? '✓ 今日金箱已领'
    : '领取 (+200和氏璧 +3虎符)';

  const list = $<HTMLElement>('daily-quests-list');
  list.innerHTML = '';
  for (const q of DAILY_QUESTS) {
    const cur = q.getCurrent(meta);
    const claimed = meta.dailyProgress.claimedQuestIds.includes(q.id);
    const done = cur >= q.target;
    const item = document.createElement('div');
    item.className = 'tech-item';
    const qPct = Math.min(100, Math.round((Math.min(cur, q.target) / Math.max(1, q.target)) * 100));
    item.innerHTML = `
      <h3 class="catalog-icon-head"><span class="ach-svg-inline">${getQuestSvg(q.id)}</span>${q.title}</h3>
      <div class="ach-prog-track"><div class="ach-prog-fill" style="width:${qPct}%"></div></div>
      <p>进度：${Math.min(cur, q.target)} / ${q.target} ｜ 奖励：+${q.rewardJade}和氏璧 +${q.rewardTickets}虎符 +${q.activity}活跃</p>
      <button class="tech-buy-btn" type="button" ${!done || claimed ? 'disabled' : ''}>
        ${claimed ? '✓ 已领取' : done ? '✦ 领取悬赏' : '进行中'}
      </button>
    `;
    item.querySelector('button')!.addEventListener('click', () => {
      if (!claimDailyQuest(meta, q.id)) return;
      saveMetaAndQueueCloudSync(meta);
      audio.play('victory');
      openQuestsModal();
      renderLobby();
    });
    list.appendChild(item);
  }
}

// ==================== MODAL: ACHIEVEMENTS (#089, #100) ====================
function openAchievementsModal(): void {
  openOverlayModal(modalAchievements);
  $('achievements-title-text').textContent = `战国军功勋章（${ACHIEVEMENTS.length} 项军功伟业）`;
  const grid = $<HTMLElement>('achievements-grid');
  grid.innerHTML = '';
  const doneCount = ACHIEVEMENTS.filter(a => a.check(meta).current >= a.check(meta).target).length;
  const achSummary = document.createElement('div');
  achSummary.className = 'vault-summary-bar';
  achSummary.innerHTML = `<span>勋章达成：<strong>${doneCount} / ${ACHIEVEMENTS.length}</strong> 项 · 已领 <strong>${meta.claimedAchievements.length}</strong> 项</span><div class="ach-prog-track"><div class="ach-prog-fill" style="width:${Math.round((doneCount / ACHIEVEMENTS.length) * 100)}%"></div></div>`;
  grid.appendChild(achSummary);
  for (const ach of ACHIEVEMENTS) {
    const claimed = meta.claimedAchievements.includes(ach.id);
    const { current, target } = ach.check(meta);
    const done = current >= target;
    const card = document.createElement('div');
    card.className = `codex-card${done && !claimed ? ' equipped' : claimed ? ' unlocked' : ' locked'}`;
    const aPct = Math.min(100, Math.round((Math.min(current, target) / Math.max(1, target)) * 100));
    const rewardLabel = `+${ach.rewardJade}璧${ach.rewardTickets ? ` +${ach.rewardTickets}符` : ''}`;
    card.innerHTML = `
      <div class="cc-head">
        <span class="cc-title catalog-icon-head"><span class="ach-svg-inline">${getAchievementSvg(ach.id)}</span>${ach.title}</span>
        <span class="cc-tag">${rewardLabel}</span>
      </div>
      <div class="cc-desc">${highlightStatNumbers(ach.desc)}</div>
      <div class="ach-prog-track"><div class="ach-prog-fill" style="width:${aPct}%"></div></div>
      <div class="cc-foot">
        <span>进度：${Math.min(current, target)} / ${target}</span>
        <button class="cc-equip-btn" type="button" ${!done || claimed ? 'disabled' : ''}>
          ${claimed ? '✓ 已领取' : done ? '✦ 领取赏赐' : '未达成'}
        </button>
      </div>
    `;
    card.querySelector('.cc-equip-btn')!.addEventListener('click', () => {
      if (!done || claimed) return;
      meta.claimedAchievements.push(ach.id);
      meta.jade += ach.rewardJade;
      if (ach.rewardTickets) meta.tickets += ach.rewardTickets;
      saveMetaAndQueueCloudSync(meta);
      audio.play('victory');
      openAchievementsModal();
      renderLobby();
    });
    grid.appendChild(card);
  }
}

// ==================== MODAL: RANKS & MILESTONE REWARDS (#116) ====================
function openRanksModal(): void {
  openOverlayModal(modalRanks);
  const { current, next, merit, progressPct } = getPlayerRank(meta);
  $('rank-crest').innerHTML = `<span class="rank-seal-inline">${renderRankSealSvg(current.tier)}</span>${current.name}`;
  $('rank-merit').textContent = next
    ? `军功 ${merit} / ${next.meritRequired} · 下一爵位 ${next.name}`
    : `军功 ${merit} · 已达最高爵位`;
  $<HTMLProgressElement>('rank-progress').value = progressPct;
  $('rank-buffs').textContent = `永久加成 · 主公与塔伤害 +${Math.round(current.atkBonus * 100)}% · 刀币倍率 +${Math.round(current.goldBonus * 100)}% · 战力 +${current.powerBonus}`;

  const rankMilestonesEl = $<HTMLElement>('rank-milestones-bar');
  rankMilestonesEl.innerHTML = '';
  const claimedTiers = new Set(meta.claimedRankRewards ?? []);
  for (const rm of RANK_MILESTONE_REWARDS) {
    const reached = current.tier >= rm.tier;
    const claimed = claimedTiers.has(rm.tier);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `milestone-chip${claimed ? ' claimed' : reached ? ' claimable' : ''}`;
    btn.disabled = !reached || claimed;
    btn.innerHTML = `<strong>${rm.tier}阶 · ${rm.title}</strong><span>${claimed ? '✓ 已领' : reached ? `领 +${rm.rewardJade}璧 +${rm.rewardTickets}符` : rm.perk}</span>`;
    btn.title = `${rm.perk}（+${rm.rewardJade}和氏璧 +${rm.rewardTickets}虎符）`;
    btn.addEventListener('click', () => {
      const res = claimRankReward(meta, rm.tier);
      if (!res) return;
      saveMetaAndQueueCloudSync(meta);
      audio.play('victory');
      showAppNotice('晋爵封赏到账', `领取【${res.title}】：+${res.rewardJade} 和氏璧、+${res.rewardTickets} 虎符！`);
      openRanksModal();
      renderLobby();
    });
    rankMilestonesEl.appendChild(btn);
  }

  $('rank-grid').replaceChildren(...WARRING_RANKS_20.map(rank => {
    const item = document.createElement('li');
    if (rank.tier === current.tier) item.setAttribute('aria-current', 'step');
    item.className = rank.tier <= current.tier ? 'rank-unlocked' : 'rank-locked';
    const name = document.createElement('strong');
    name.className = 'rank-row-head';
    name.innerHTML = `<span class="rank-seal-inline">${renderRankSealSvg(rank.tier)}</span>${rank.name}`;
    const requirement = document.createElement('small');
    requirement.textContent = `${rank.meritRequired}军功 · 伤+${Math.round(rank.atkBonus * 100)}% · 币+${Math.round(rank.goldBonus * 100)}%`;
    item.append(name, requirement);
    return item;
  }));
}

// ==================== MODAL: RESULT (#006, #086, #088, #089, #110, #119, #122, #125) ====================
function openResultModal(
  victory: boolean,
  stats: Battle3DStats,
  rewardJade: number,
  stars = 0,
  extra?: {
    beforeRank: ReturnType<typeof getPlayerRank>;
    afterRank: ReturnType<typeof getPlayerRank>;
    rewardTickets: number;
    challengeEval?: ChallengeEvaluation | null;
    runScore?: number;
  }
): void {
  const banner = $<HTMLElement>('result-banner');
  const sub = $<HTMLElement>('result-sub');
  const quote = $('result-narrative-quote');
  const script = LEVEL_SCRIPTS[engine.stage.id];
  const line = victory ? script.victory : script.defeat;
  const totalWaves = engine.mode === 'campaign' ? script.waves.length : 0;
  const blitz = victory && totalWaves >= 4 && stats.wave <= 2 && stats.campsDestroyed === stats.totalCamps;
  const waveProgress = stats.wave === 0 ? '尚未迎敌'
    : `第 ${stats.wave}${totalWaves ? ` / ${totalWaves}` : ''} 波`;
  quote.classList.toggle('hidden', engine.mode !== 'campaign');
  const speakerName = line.speaker === '白起' ? GENERAL_PROFILES[engine.generalId].name : line.speaker;
  quote.textContent = `${speakerName}：「${line.text}」`;

  const modePrefix = engine.mode === 'weekly' ? '周赛秘境' : engine.mode === 'daily' ? '今日奇局' : engine.mode === 'endless' ? '无尽烽火' : `第${engine.stage.id}关`;
  if (victory) {
    const starSpans = [0, 1, 2].map((idx) => {
      const earned = idx < stars;
      return `<span class="result-star-pop${earned ? ' earned' : ''}" style="--star-delay:${(0.12 + idx * 0.16).toFixed(2)}s">${earned ? '★' : '☆'}</span>`;
    }).join('');
    banner.innerHTML = `${modePrefix}大捷 · ${engine.stage.name} <span class="result-stars-inline">${starSpans}</span>`;
  } else if (engine.mode === 'endless') {
    banner.textContent = `无尽烽火 · 坚守第 ${stats.wave} 波`;
  } else {
    banner.textContent = `${modePrefix}血战 · 虽败犹荣`;
  }
  sub.textContent = victory
    ? `守住王城，拔除 ${stats.campsDestroyed} 座敌营，关隘安然无恙！`
    : engine.mode === 'endless'
      ? `累计斩敌 ${stats.enemiesSlain} 人，最高记录第 ${meta.bestEndlessWave} 波！`
      : `${waveProgress} · 速往变法科技馆强军再战！`;

  // Friend challenge comparison card (#122)
  const challengeCardEl = $<HTMLElement>('result-challenge-card');
  if (extra?.challengeEval) {
    const ev = extra.challengeEval;
    challengeCardEl.className = `result-challenge-card ${ev.won ? 'won' : ev.tied ? 'tied' : 'lost'}`;
    challengeCardEl.innerHTML = `
      <div class="rcc-head">${getUiSvg('swords')} <strong>挑战对决 · ${ev.summary}</strong></div>
      <div class="rcc-scores"><span>你的得分 <strong>${ev.myScore}</strong></span><span>${ev.challenger} 得分 <strong>${ev.targetScore}</strong></span></div>
      <button id="btn-counter-challenge" class="btn-secondary" type="button">发出回击战书</button>
    `;
    challengeCardEl.querySelector('#btn-counter-challenge')?.addEventListener('click', async () => {
      const counterUrl = buildChallengeUrl(window.location.href, {
        levelId: engine.stage.id,
        seed: activeRunSeed,
        targetScore: ev.myScore,
        challenger: meta.nickname || '大秦名将',
        weekly: engine.mode === 'weekly'
      });
      try {
        await navigator.clipboard.writeText(`【战国烽火录 3D】我接下你的战书打出 ${ev.myScore} 分，来回击同局种子！${counterUrl}`);
        showAppNotice('回击战书已复制', '发给战友即可继续同种子对决！');
      } catch {
        showAppNotice('回击战书链接', counterUrl);
      }
    });
  } else {
    challengeCardEl.className = 'result-challenge-card hidden';
    challengeCardEl.innerHTML = '';
  }

  // Rank promotion decree & next-milestone retention hook!
  const rankUpEl = document.getElementById('result-rank-up');
  if (rankUpEl) {
    const promoted = extra && extra.afterRank.current.tier > extra.beforeRank.current.tier;
    const afterInfo = extra?.afterRank ?? getPlayerRank(meta);
    if (victory && promoted && extra) {
      rankUpEl.textContent = `军功晋爵 · ${extra.beforeRank.current.name} → ${extra.afterRank.current.name}（永久攻击/刀币收益提升）`;
      rankUpEl.classList.remove('hidden');
      vibrateTap([16, 28, 22]);
    } else if (afterInfo.next) {
      const need = Math.max(1, afterInfo.next.meritRequired - afterInfo.merit);
      rankUpEl.textContent = `晋爵进度 · ${afterInfo.current.name} → ${afterInfo.next.name}（${Math.round(afterInfo.progressPct)}% · 再获 ${need} 战功晋升）`;
      rankUpEl.classList.remove('hidden');
    } else {
      rankUpEl.classList.add('hidden');
    }
  }

  // Missing-star transparency hint when victory < 3 stars (#089 dynamic camps count)
  const starHintEl = document.getElementById('result-star-hint');
  if (starHintEl) {
    if (victory && stars < 3 && engine.mode === 'campaign') {
      const keepPct = Math.round((engine.keepHp / Math.max(1, engine.keepMaxHp)) * 100);
      const reasons: string[] = [];
      if (keepPct < 72) reasons.push(`王城余血 ${keepPct}%（需 ≥72%）`);
      if (stats.campsDestroyed < stats.totalCamps) reasons.push(`敌营 ${stats.campsDestroyed}/${stats.totalCamps}`);
      if (Math.round(stats.elapsed) > 124) reasons.push(`耗时 ${Math.round(stats.elapsed)}s（需 ≤124s）`);
      starHintEl.textContent = reasons.length
        ? `三星条件提示：${reasons.join(' · ')}`
        : `提示：稳守王城血量 ≥72% 并速破 ${stats.totalCamps} 座敌营即可夺取满星！`;
      starHintEl.classList.remove('hidden');
    } else {
      starHintEl.classList.add('hidden');
    }
  }

  const nextStageBtn = $<HTMLButtonElement>('btn-next-stage');
  const retryBtn = $<HTMLButtonElement>('btn-retry-battle');
  const lobbyBtn = $<HTMLButtonElement>('btn-result-lobby');
  const nextTeaserEl = document.getElementById('result-next-teaser');
  // ONLY show Next Stage CTA on Campaign victories (#119)
  const hasNext = victory && engine.mode === 'campaign' && engine.levelId < TOTAL_CAMPAIGN_STAGES;
  nextStageBtn.classList.toggle('hidden', !hasNext);
  retryBtn.classList.toggle('btn-primary-hero', !hasNext);
  retryBtn.classList.toggle('btn-secondary', hasNext);
  // Accurate upgrade check (#110)
  const techAffordable = hasAffordableTechUpgrade(meta);
  const canUpgradeInLobby = techAffordable || meta.tickets >= 1;
  lobbyBtn.innerHTML = canUpgradeInLobby
    ? `返回主营 <span class="btn-lobby-upgrade-dot">可强化</span>`
    : '返回主营';
  const powerupBtn = document.getElementById('btn-result-powerup') as HTMLButtonElement | null;
  if (powerupBtn) {
    if (meta.tickets >= 1) {
      powerupBtn.innerHTML = `${getUiSvg('tiger_tally')} 立刻抽神兵 (×${meta.tickets})`;
      powerupBtn.dataset.action = 'relics';
      powerupBtn.classList.remove('hidden');
    } else if (techAffordable) {
      powerupBtn.innerHTML = `${getUiSvg('scale')} 立刻研变法`;
      powerupBtn.dataset.action = 'tech';
      powerupBtn.classList.remove('hidden');
    } else {
      powerupBtn.classList.add('hidden');
    }
  }
  const sealEl = document.getElementById('result-victory-seal');
  if (sealEl) {
    sealEl.textContent = engine.mode === 'endless' ? '烽火' : victory ? '大捷' : '血战';
    sealEl.classList.toggle('defeat', !victory && engine.mode !== 'endless');
  }
  if (hasNext) {
    const nxt = getCampaignStage(engine.levelId + 1);
    const nxtScript = LEVEL_SCRIPTS[nxt.id];
    nextStageBtn.textContent = `挑战第 ${nxt.id} 关 · ${nxt.name}`;
    if (nextTeaserEl) {
      const special = nxtScript?.supplyCut ? ' · 断南路粮道敌攻防-25%' : '';
      nextTeaserEl.textContent = `下关军情 · ${nxt.eraYear} ${nxt.bossName}（${nxt.camps.length}路敌营${special}）`;
      nextTeaserEl.classList.remove('hidden');
    }
  } else if (nextTeaserEl) {
    nextTeaserEl.classList.add('hidden');
  }

  // Single-line inline-flex reward pills + proper unit sizing (#006) & folded secondary stats (#086)
  const ticketBadge = extra && extra.rewardTickets > 0
    ? `<span class="res-reward-pill">${getUiSvg('tiger_tally')}+${extra.rewardTickets} 虎符</span>`
    : '';
  const statsEl = $<HTMLElement>('result-stats');
  statsEl.innerHTML = `
    <div class="res-stat-box res-stat-hero" style="--stat-delay:0.04s">
      <span>战功封赏</span>
      <div class="res-reward-row">
        <span class="res-reward-pill">${getUiSvg('jade_bi')}+<strong class="res-roll-num" data-target="${rewardJade}">${rewardJade}</strong> 和氏璧</span>
        ${ticketBadge}
      </div>
    </div>
    <div class="res-stat-box" style="--stat-delay:0.09s"><span>${victory ? '推进波次' : '坚守波次'}</span><strong>${waveProgress}${blitz ? ' · 速战' : ''}</strong></div>
    <div class="res-stat-box" style="--stat-delay:0.14s"><span>斩杀敌军</span><strong><span class="res-roll-num" data-target="${stats.enemiesSlain}">${stats.enemiesSlain}</span></strong></div>
    <div class="res-stat-box" style="--stat-delay:0.19s"><span>作战耗时</span><strong><span class="res-roll-num" data-target="${Math.round(stats.elapsed)}">${Math.round(stats.elapsed)}</span><span class="res-unit">s</span></strong></div>
  `;
  const secondaryStatsEl = $<HTMLElement>('result-stats-secondary');
  secondaryStatsEl.innerHTML = `
    <div class="res-stat-box"><span>拔除敌营</span><strong>${stats.campsDestroyed} / ${stats.totalCamps}</strong></div>
    <div class="res-stat-box"><span>施展计策</span><strong>${stats.stratagemsUsed} 次</strong></div>
    <div class="res-stat-box"><span>习得典故</span><strong>${stats.allusionsPicked} 项</strong></div>
  `;
  const rollEls = Array.from(statsEl.querySelectorAll<HTMLElement>('.res-roll-num'));
  if (rollEls.length && typeof requestAnimationFrame === 'function') {
    const startTs = performance.now();
    const stepRoll = (now: number) => {
      const p = Math.min(1, (now - startTs) / 520);
      const eased = 1 - (1 - p) ** 3;
      for (const el of rollEls) {
        const target = Number(el.dataset.target || '0');
        el.textContent = String(Math.round(target * eased));
      }
      if (p < 1) requestAnimationFrame(stepRoll);
    };
    requestAnimationFrame(stepRoll);
  }
  const fusions = WAR_SYNERGIES.filter(entry => engine.activeSynergies.has(entry.id));
  const resultSynergies = $('result-synergies');
  resultSynergies.innerHTML = fusions.map(entry => `<span class="syn-svg-wrap">${getSynergySvg(entry.id)}</span>${entry.name}`).join('　');
  resultSynergies.classList.toggle('hidden', !victory || fusions.length === 0);
  const rank = getPlayerRank(meta).current;
  // Support Victory Posters for Endless Mode too + inject nickname & shareUrl (#125)
  const canGeneratePoster = victory || engine.mode === 'endless';
  victoryPoster = canGeneratePoster ? {
    stageName: engine.mode === 'endless' ? `无尽烽火 · ${engine.stage.name}` : `第${engine.stage.id}关 · ${engine.stage.name}`,
    chapterName: engine.stage.chapterName,
    faction: engine.playerFactionChar,
    stars,
    generalName: GENERAL_PROFILES[engine.generalId].name,
    rankName: rank.name,
    rankTier: rank.tier,
    kills: stats.enemiesSlain,
    citiesCaptured: stats.campsDestroyed,
    totalCamps: stats.totalCamps,
    elapsed: stats.elapsed,
    wave: stats.wave,
    totalWaves,
    synergies: fusions.map(entry => entry.name),
    towersBuilt: stats.towersBuilt,
    accountPower: computeAccountPower(meta),
    weaponName: HERO_WEAPON_MAP[engine.heroWeaponId].name,
    nickname: meta.nickname,
    shareUrl: typeof window !== 'undefined' ? window.location.origin : undefined,
    mode: engine.mode === 'endless' ? 'endless' : engine.mode === 'weekly' ? 'weekly' : 'campaign',
    endlessWave: stats.wave
  } : null;
  $('result-share-summary').classList.add('hidden');
  posterPreview.removeAttribute('src');
  posterPreview.classList.add('hidden');
  $('btn-result-leaderboard').classList.toggle('hidden', !victory && engine.mode !== 'endless');
  posterButton.classList.toggle('hidden', !victoryPoster);
  copyPosterButton.classList.toggle('hidden', !victoryPoster);
  copyChallengeButton.classList.toggle('hidden', !victory || engine.mode === 'endless');
  setArmoryPopover(false);
  modalResult.classList.remove('hidden');
}

function closeAllModals(): void {
  leaderboardModal.close();
  edictModal.close();
  modalConfirm.classList.add('hidden');
  confirmOnOk = null;
  activeOverlayModal = null;
  modalTriggerEl = null;
  modalSettings.classList.add('hidden');
  settingsTrigger = null;
  modalStratagems.classList.add('hidden');
  modalAllusions.classList.add('hidden');
  modalDraft.classList.add('hidden');
  modalTech.classList.add('hidden');
  modalResult.classList.add('hidden');
  modalRanks.classList.add('hidden');
  modalSaveTransfer.classList.add('hidden');
  setArmoryPopover(false);
  modalCampaigns.classList.add('hidden');
  modalAchievements.classList.add('hidden');
  modalRelics.classList.add('hidden');
  modalQuests.classList.add('hidden');
  if (inBattle && !engine.awaitingDraft) {
    engine.paused = false;
  }
}

// ==================== INPUT: KEYBOARD & VIRTUAL JOYSTICK ====================
const keysDown = new Set<string>();
let joyVecX = 0;
let joyVecZ = 0;

function syncHeroInput(): void {
  let x = joyVecX;
  let z = joyVecZ;
  if (keysDown.has('KeyA') || keysDown.has('ArrowLeft')) x -= 1;
  if (keysDown.has('KeyD') || keysDown.has('ArrowRight')) x += 1;
  if (keysDown.has('KeyW') || keysDown.has('ArrowUp')) z -= 1;
  if (keysDown.has('KeyS') || keysDown.has('ArrowDown')) z += 1;
  engine.inputMoveX = x;
  engine.inputMoveZ = z;
  if (Math.hypot(x, z) > 0.1) {
    controlsHintEl.classList.add('hidden');
  }
}

window.addEventListener('keydown', (e) => {
  if (!modalConfirm.classList.contains('hidden')) {
    if (e.code === 'Escape') closeConfirmDialog();
    return;
  }
  if (!modalSettings.classList.contains('hidden')) {
    const activeTag = document.activeElement?.tagName ?? '';
    if (e.code === 'Escape') {
      closeSettings();
      return;
    }
    // Space resumes from pause/settings modal when not focused inside an interactive form control (#095)
    if (e.code === 'Space' && !e.repeat && inBattle && !/^(INPUT|TEXTAREA|SELECT|BUTTON|SUMMARY|A)$/i.test(activeTag)) {
      e.preventDefault();
      closeSettings(true);
      return;
    }
    if (e.code === 'Tab') {
      const controls = [...modalSettings.querySelectorAll<HTMLElement>('button, input, summary, a')]
        .filter(control => control.getClientRects().length > 0);
      const boundary = e.shiftKey ? controls[0] : controls.at(-1);
      if (document.activeElement === boundary) {
        e.preventDefault();
        (e.shiftKey ? controls.at(-1) : controls[0])?.focus();
      }
    }
    return;
  }
  if (e.code === 'Escape') {
    const openClosableModal = document.querySelector<HTMLElement>('.modal-overlay:not(.hidden) .modal-close');
    if (openClosableModal) {
      openClosableModal.click();
      return;
    }
  }
  const target = e.target instanceof HTMLElement ? e.target : undefined;
  if (!inBattle || engine.ended || fieldGuide.open || edictModal.open ||
      isBattleTypingTarget(target?.tagName, target?.isContentEditable) || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Escape') {
    if (engine.selectedPadId) {
      clearSelectedPad();
      return;
    }
    if (!expandDrawer.classList.contains('hidden')) {
      setExpandDrawer(false);
      return;
    }
    if (!armoryPopover.classList.contains('hidden')) {
      setArmoryPopover(false);
      return;
    }
  }
  // Pass real e.repeat into getBattleHotkeyButton (#095)
  const buttonId = getBattleHotkeyButton(e.code, e.repeat);
  if (buttonId) {
    e.preventDefault();
    $<HTMLButtonElement>(buttonId).click();
    return;
  }
  if (/^(Key[WASDQ]|Arrow(Up|Down|Left|Right)|Digit[1-3])$/.test(e.code)) dismissBriefing();
  keysDown.add(e.code);
  syncHeroInput();

  if (/^Digit[1-3]$/.test(e.code) && !e.repeat) {
    const card = stratagemSlotsEl.querySelectorAll<HTMLButtonElement>('.strat-btn')[Number(e.code.slice(-1)) - 1];
    card?.click();
  }
  // Route KeyQ through btnHeroUlt.click() so 85ms hitstop & gold/red flash fire cleanly (#095)
  if (e.code === 'KeyQ' && !e.repeat) btnHeroUlt.click();
  if (e.code === 'KeyE' && !e.repeat) trapButton.click();
});

window.addEventListener('keyup', (e) => {
  keysDown.delete(e.code);
  syncHeroInput();
});

// Prevent stuck Hero movement on window blur / tab switch (#080)
window.addEventListener('blur', () => {
  keysDown.clear();
  resetJoystick();
});

// Touch/Pointer Virtual Joystick with dynamic radius & lostpointercapture safety (#079, #080)
const joystickZone = $<HTMLElement>('joystick-zone');
const joystickKnob = $<HTMLElement>('joystick-knob');
let joyPointerId: number | null = null;

function updateJoystickFromClient(clientX: number, clientY: number): void {
  const rect = joystickZone.getBoundingClientRect();
  const maxJoyRadius = Math.max(24, rect.width * 0.36);
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  let dx = clientX - cx;
  let dy = clientY - cy;
  const dist = Math.hypot(dx, dy);
  if (dist > maxJoyRadius) {
    dx = (dx / dist) * maxJoyRadius;
    dy = (dy / dist) * maxJoyRadius;
  }
  joystickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  joyVecX = dx / maxJoyRadius;
  joyVecZ = dy / maxJoyRadius;
  syncHeroInput();
}

function resetJoystick(): void {
  joyPointerId = null;
  joyVecX = 0;
  joyVecZ = 0;
  joystickKnob.style.transform = 'translate(0px, 0px)';
  syncHeroInput();
}

joystickZone.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  joyPointerId = e.pointerId;
  try {
    joystickZone.setPointerCapture(e.pointerId);
  } catch { /* ignore unsupported capture */ }
  updateJoystickFromClient(e.clientX, e.clientY);
});

joystickZone.addEventListener('pointermove', (e) => {
  if (joyPointerId !== e.pointerId) return;
  e.stopPropagation();
  updateJoystickFromClient(e.clientX, e.clientY);
});

joystickZone.addEventListener('pointerup', (e) => {
  if (joyPointerId === e.pointerId) resetJoystick();
});
joystickZone.addEventListener('pointercancel', resetJoystick);
joystickZone.addEventListener('lostpointercapture', resetJoystick);

// ==================== BUTTON WIRING ====================
$<HTMLButtonElement>('btn-start-battle').addEventListener('click', () => {
  void startBattle('campaign');
});
$<HTMLButtonElement>('btn-start-daily').addEventListener('click', () => {
  const dc = getDailyChallenge(getTodayStr());
  void startBattle('daily', dc.stageId, [...dc.mutators]);
});
$<HTMLButtonElement>('btn-start-weekly').addEventListener('click', () => {
  const weekly = getWeeklyTrial();
  // Launch real 'weekly' mode with active engine mutator & seed (#118, #119)
  void startBattle('weekly', weekly.levelId, [weeklyMutatorToEngineMutator(weekly.mutator)], weekly.seed);
});
$<HTMLButtonElement>('btn-accept-challenge').addEventListener('click', () => {
  if (!incomingChallenge) return;
  const ch = incomingChallenge;
  if (ch.weekly) {
    const weekly = getWeeklyTrial();
    void startBattle('weekly', ch.levelId, [weeklyMutatorToEngineMutator(weekly.mutator)], ch.seed, ch);
  } else {
    void startBattle('campaign', ch.levelId, [], ch.seed, ch);
  }
});
$<HTMLButtonElement>('btn-start-endless').addEventListener('click', () => {
  void startBattle('endless', Math.min(TOTAL_CAMPAIGN_STAGES, Math.max(2, meta.unlockedLevel)));
});
questGuidePillEl.addEventListener('click', () => {
  audio.play('ui');
  scene3d?.cancelIntroSweep();
  const affordablePad =
    engine.pads.find(p => !p.kind && p.allowedKinds.some(k => {
      const c = engine.getPadCost(p, k);
      return c !== null && engine.gold >= c;
    }))
    ?? engine.pads.find(p => p.kind && p.level < 3 && (() => {
      const c = engine.getPadCost(p);
      return c !== null && engine.gold >= c;
    })());
  if (affordablePad) {
    engine.selectedPadId = affordablePad.id;
    scene3d?.focusCinematic(affordablePad.x, affordablePad.z);
    renderPadDrawer();
    return;
  }
  const aliveCamp = engine.camps.find(c => !c.destroyed);
  if (aliveCamp) {
    scene3d?.focusCinematic(aliveCamp.x, aliveCamp.z);
    showToast('军令指引', `敌军营寨「${aliveCamp.name}」尚存，点击敌营可令全军破城！`);
  }
});
btnClaimIdleEl.addEventListener('click', () => {
  const res = claimIdleGranary(meta);
  if (!res.claimed) return;
  saveMetaAndQueueCloudSync(meta);
  audio.play('victory');
  renderLobby();
  showAppNotice(
    '离线屯田收益到账',
    `累计 ${res.minutes} 分钟，获得 +${res.jade} 和氏璧${res.tickets > 0 ? ` +${res.tickets} 虎符` : ''}！（距下 1 枚虎符还差 ${res.nextTicketInMin} 分钟）`
  );
});
$<HTMLButtonElement>('btn-open-relics').addEventListener('click', () => {
  audio.play('ui');
  openRelicsModal();
});
$<HTMLButtonElement>('btn-one-tap-power').addEventListener('click', runOneTapPowerUp);
$<HTMLButtonElement>('btn-replay-guide').addEventListener('click', () => {
  audio.play('ui');
  meta.stageOneSpotlightSkipped = false;
  guideReplayRequested = true;
  saveMeta(meta);
  showGuideStep(1, false);
});
btnQuickBuildEl.addEventListener('click', () => purchaseClick('quick-build', () => {
  if (engine.quickBestBuildOrUpgrade(spotlightStep === 0)) {
    syncBattleHud();
  }
}));
btnGuideNextEl.addEventListener('click', () => {
  audio.play('ui');
  if (!inBattle) {
    selectedLevel = 1;
    guideReplayRequested = true;
    void startBattle('campaign', 1);
  } else {
    showGuideStep(0);
  }
});
$<HTMLButtonElement>('btn-guide-skip').addEventListener('click', () => {
  audio.play('ui');
  guideReplayRequested = false;
  showGuideStep(0);
});
$<HTMLButtonElement>('btn-pull-1').addEventListener('click', () => handleRelicPull(1));
$<HTMLButtonElement>('btn-pull-5').addEventListener('click', () => handleRelicPull(5));
$<HTMLButtonElement>('btn-claim-check-in').addEventListener('click', () => {
  const res = claimDailySupplyDetailed(meta);
  if (!res.claimed) return;
  saveMetaAndQueueCloudSync(meta);
  audio.play(res.bonusRelicId ? 'ultimate' : 'victory');
  const bonusNote = res.bonusRelicId
    ? `，并获赠绝世名宝！`
    : res.bonusEssence
      ? ` + ${res.bonusEssence} 名宝精粹！`
      : '！';
  showAppNotice('每日军饷到账', `第 ${res.day} 日签到完成：+${res.jade} 和氏璧 +${res.tickets} 虎符${bonusNote}`);
  openQuestsModal();
  renderLobby();
});
$<HTMLButtonElement>('btn-open-quests').addEventListener('click', () => {
  audio.play('ui');
  openQuestsModal();
});
$<HTMLButtonElement>('btn-claim-grand-chest').addEventListener('click', () => {
  if (!claimDailyQuestChest(meta)) return;
  saveMetaAndQueueCloudSync(meta);
  audio.play('ultimate');
  openQuestsModal();
  renderLobby();
});
$<HTMLButtonElement>('btn-open-campaigns').addEventListener('click', openCampaignsModal);
$<HTMLButtonElement>('btn-sticky-stages').addEventListener('click', openCampaignsModal);
$('btn-expand-lobby-modes').addEventListener('click', () => {
  lobbyFullExpanded = true;
  renderLobby();
  if (guideStep === 1) showGuideStep(1, false);
});
$('btn-open-ranks').addEventListener('click', openRanksModal);
$('action-spotlight-dismiss').addEventListener('click', () => {
  meta.stageOneSpotlightSkipped = true;
  spotlightActive = false;
  saveMeta(meta);
  syncSpotlight();
});

// ==================== LEADERBOARD (#123, #124) ====================
const leaderboardModal = $<HTMLDialogElement>('leaderboard-modal');
const nicknameInput = $<HTMLInputElement>('leaderboard-nickname');
const leaderboardButtons = [...leaderboardModal.querySelectorAll<HTMLButtonElement>('[data-board]')];
let activeBoard: LeaderboardBoard = 'stages1to3';
let leaderboardRequest = 0;

async function refreshLeaderboard(): Promise<void> {
  const request = ++leaderboardRequest;
  const status = $('leaderboard-status');
  const head = $('leaderboard-head');
  const table = $('leaderboard-entries');
  const selfBar = $('leaderboard-self-bar');
  status.textContent = '正在读取榜单…';
  table.replaceChildren();
  selfBar.classList.add('hidden');
  for (const button of leaderboardButtons) button.setAttribute('aria-pressed', String(button.dataset.board === activeBoard));

  const metricHead = activeBoard === 'endless' ? '最高波次' : '星数';
  head.innerHTML = `<tr><th scope="col">名次</th><th scope="col">主公</th><th scope="col">名将</th><th scope="col">得分</th><th scope="col">${metricHead}</th><th scope="col">用时</th></tr>`;

  const weekKey = activeBoard === 'weekly' ? getWeeklyTrial().weekKey : undefined;
  const entries = await fetchLeaderboard(activeBoard, weekKey);
  if (request !== leaderboardRequest || !leaderboardModal.open) return;
  status.textContent = entries === null ? '暂时无法连接榜单，请刷新重试。' : entries.length ? '' : '暂无上榜战绩，快去抢占榜首！';
  entries?.forEach((entry, index) => {
    const row = document.createElement('tr');
    const isSelf = entry.player_id === meta.playerId;
    if (isSelf) row.classList.add('lb-self-row');
    const genName = GENERAL_PROFILES[entry.general_id as GeneralId]?.name ?? entry.general_id ?? '—';
    const metricVal = activeBoard === 'endless' ? `第${getLeaderboardEntryWave(entry)}波` : `${entry.stars}★`;
    const values = [
      String(index + 1),
      isSelf ? `${entry.nickname} (我)` : entry.nickname,
      genName,
      Number(entry.score).toLocaleString(),
      metricVal,
      `${entry.clear_sec}s`
    ];
    for (const value of values) row.insertCell().textContent = value;
    table.append(row);
  });

  if (entries && entries.length > 0) {
    const selfRank = findSelfLeaderboardRank(entries, meta.playerId);
    if (selfRank) {
      const mVal = activeBoard === 'endless' ? `第${getLeaderboardEntryWave(selfRank.entry)}波` : `${selfRank.entry.stars}★`;
      selfBar.textContent = `我的排名：第 ${selfRank.rank} 名 · ${selfRank.entry.nickname} · ${Number(selfRank.entry.score).toLocaleString()} 分 (${mVal})`;
    } else {
      const localHint = activeBoard === 'endless'
        ? `本地最高第 ${meta.bestEndlessWave} 波`
        : activeBoard === 'weekly'
          ? `本周最高 ${meta.weeklyClearedWeek === weekKey ? (meta.weeklyBestScore ?? 0) : 0} 分`
          : `前三关累计 ${computeStages1To3TotalScore(meta)} 分`;
      selfBar.textContent = `我的战绩：暂未进入当前榜单（${localHint}）`;
    }
    selfBar.classList.remove('hidden');
  }
}

function openLeaderboard(board: LeaderboardBoard): void {
  activeBoard = board;
  nicknameInput.value = meta.nickname;
  if (!leaderboardModal.open) leaderboardModal.showModal();
  void refreshLeaderboard();
}

$('btn-lobby-leaderboard').addEventListener('click', () => openLeaderboard('stages1to3'));
$('btn-result-leaderboard').addEventListener('click', () =>
  openLeaderboard(engine.mode === 'endless' ? 'endless' : engine.mode === 'weekly' ? 'weekly' : 'stages1to3')
);
$('btn-leaderboard-refresh').addEventListener('click', () => void refreshLeaderboard());
for (const button of leaderboardButtons) button.addEventListener('click', () => {
  const b = button.dataset.board;
  activeBoard = b === 'endless' ? 'endless' : b === 'weekly' ? 'weekly' : 'stages1to3';
  void refreshLeaderboard();
});
nicknameInput.addEventListener('change', () => {
  meta.nickname = nicknameInput.value.trim().slice(0, 20);
  initializeCloudProfile(meta);
  nicknameInput.value = meta.nickname;
  saveMetaAndQueueCloudSync(meta);
});

// ==================== CLOUD SAVE & OFFLINE TRANSFER (#126, #127, #128) ====================
const cloudPlayerId = $<HTMLInputElement>('cloud-player-id');
const cloudRestoreId = $<HTMLInputElement>('cloud-restore-id');
const cloudLastSyncEl = $('cloud-last-sync');
const cloudSaveStatus = $('cloud-save-status');
const cloudBackup = $<HTMLButtonElement>('btn-cloud-backup');
const cloudRestore = $<HTMLButtonElement>('btn-cloud-restore');
const undoRestoreBtn = $<HTMLButtonElement>('btn-undo-restore');

function formatCloudError(code?: CloudErrorCode): string {
  switch (code) {
    case 'offline': return '当前网络离线，无法连接云存档服务。';
    case 'not_found': return '未找到该编号对应的云存档，请核对编号是否正确。';
    case 'timeout': return '云存档请求超时，请稍后重试。';
    case 'server_error': return '云存档服务器繁忙，请稍后再试。';
    default: return '云存档数据格式无效，请确认编号或重新备份。';
  }
}

function summarizeProgress(m: MetaProgress): string {
  const stars = Object.values(m.levelStars || {}).reduce((a, b) => a + b, 0);
  const relicStars = Object.values(m.relicLevels || {}).reduce((a, b) => a + b, 0);
  return `解锁第 <strong>${m.unlockedLevel}</strong> 关 · 星数 <strong>${stars}</strong> · 和氏璧 <strong>${m.jade}</strong> · 名宝 <strong>${relicStars}★</strong> · 胜场 <strong>${m.wins}</strong>`;
}

function updateCloudModalMetaUi(): void {
  cloudPlayerId.value = meta.playerId;
  cloudLastSyncEl.textContent = meta.lastCloudSyncAt
    ? `上次云同步：${new Date(meta.lastCloudSyncAt).toLocaleString('zh-CN', { hour12: false })}`
    : '尚未完成云端备份（关键养成与战局结算后将自动防抖同步）';
  undoRestoreBtn.classList.toggle('hidden', !hasLocalBackup());
}

function setCloudArchiveBusy(busy: boolean): void {
  cloudBackup.disabled = cloudRestore.disabled = cloudRestoreId.disabled = busy;
}

function applyRestoredProgress(restored: MetaProgress, keepBackup = true): void {
  if (keepBackup) saveLocalBackupBeforeRestore(meta);
  if (!restored.playerId) restored.playerId = meta.playerId;
  initializeCloudProfile(restored);
  meta = engine.meta = restored;
  audio.applySettings(meta.settings);
  selectedLevel = meta.unlockedLevel;
  activeChapter = getCampaignStage(selectedLevel).chapter;
  lobbyFullExpanded = false;
  saveMeta(meta);
  renderLobby();
  updateCloudModalMetaUi();
}

function confirmAndApplyRestore(restored: MetaProgress, sourceLabel: string, onDone?: () => void): void {
  openConfirmDialog({
    title: `确认${sourceLabel}覆盖当前存档`,
    bodyHtml: `
      <p><strong>当前本机进度：</strong><br>${summarizeProgress(meta)}</p>
      <p><strong>即将恢复进度：</strong><br>${summarizeProgress(restored)}</p>
      <p class="confirm-note">覆盖前将自动保存一份本机回滚快照，若误操作可点击「撤销上次恢复」一键还原。</p>
    `,
    okLabel: '确认覆盖恢复',
    onConfirm: () => {
      applyRestoredProgress(restored, true);
      saveCodeField.value = exportSaveCode(meta);
      onDone?.();
    }
  });
}

$('btn-copy-cloud-id').addEventListener('click', async () => {
  const id = (meta.playerId || '').trim();
  if (!id) return;
  try {
    await navigator.clipboard.writeText(id);
    cloudSaveStatus.textContent = '已复制本机云存档编号，换设备粘贴到下方恢复框即可！';
  } catch {
    cloudPlayerId.focus();
    cloudPlayerId.select();
    cloudSaveStatus.textContent = '已选中本机云存档编号，请手动复制。';
  }
});

cloudBackup.addEventListener('click', async () => {
  setCloudArchiveBusy(true);
  cloudSaveStatus.textContent = '正在备份至云端…';
  const res = await syncCloudSaveDetailed(meta);
  setCloudArchiveBusy(false);
  updateCloudModalMetaUi();
  cloudSaveStatus.textContent = res.ok
    ? '云端备份完成！本机进度已安全保存。'
    : `备份失败：${formatCloudError(res.errorCode)}`;
});

cloudRestore.addEventListener('click', async () => {
  const playerId = cloudRestoreId.value.trim();
  if (!/^[a-f0-9-]{32,36}$/i.test(playerId)) {
    cloudSaveStatus.textContent = '请在恢复框中输入有效的 32~36 位原设备云存档编号。';
    return;
  }
  setCloudArchiveBusy(true);
  cloudSaveStatus.textContent = '正在读取远端云存档…';
  const res = await fetchCloudSaveDetailed(playerId);
  setCloudArchiveBusy(false);
  if (!res.ok || !res.data) {
    cloudSaveStatus.textContent = `读取失败：${formatCloudError(res.errorCode)}`;
    return;
  }
  if (modalSaveTransfer.classList.contains('hidden') || inBattle) return;
  const incoming = res.data;
  confirmAndApplyRestore(incoming, '云存档', () => {
    cloudSaveStatus.textContent = '云存档已安全恢复！如误恢复可点击「撤销上次恢复」。';
    showAppNotice('云存档已恢复', `已解锁至第 ${selectedLevel} 关。`);
  });
});

undoRestoreBtn.addEventListener('click', () => {
  const prev = restoreLocalBackup();
  if (!prev) {
    showAppNotice('暂无回滚快照', '未找到可撤销的本机备份。');
    return;
  }
  clearLocalBackup();
  applyRestoredProgress(prev, false);
  saveCodeField.value = exportSaveCode(meta);
  cloudSaveStatus.textContent = '已撤销上次恢复，还原至恢复前的本机存档！';
  showAppNotice('已撤销恢复', `已还原至第 ${selectedLevel} 关。`);
});

$('btn-open-save').addEventListener('click', () => {
  cloudRestoreId.value = '';
  cloudSaveStatus.textContent = '';
  saveCodeField.value = exportSaveCode(meta);
  updateCloudModalMetaUi();
  openOverlayModal(modalSaveTransfer);
});
$('btn-copy-save-code').addEventListener('click', async () => {
  const code = exportSaveCode(meta);
  saveCodeField.value = code;
  try {
    await navigator.clipboard.writeText(code);
    showAppNotice('已复制存档码', '可在另一台设备导入恢复（转发换行自动兼容）。');
  } catch {
    saveCodeField.focus();
    saveCodeField.select();
    showAppNotice('存档码已选中', '请使用系统复制功能。');
  }
});
$('btn-import-save-code').addEventListener('click', () => {
  const restored = importSaveCode(saveCodeField.value);
  if (!restored) {
    showAppNotice('存档码无效', '请重新复制完整的 ZG3D1 存档码。');
    return;
  }
  confirmAndApplyRestore(restored, '离线存档码', () => {
    closeOverlayModal(modalSaveTransfer);
    showAppNotice('存档已恢复', `已解锁至第 ${selectedLevel} 关（支持在存档弹窗内一键撤销）。`);
  });
});
$<HTMLButtonElement>('btn-unlock-all-stages').addEventListener('click', () => {
  if (!import.meta.env.DEV) return;
  lobbyFullExpanded = true;
  meta.unlockedLevel = TOTAL_CAMPAIGN_STAGES;
  saveMeta(meta);
  audio.play('victory');
  renderLobby();
});
$<HTMLButtonElement>('btn-next-stage').addEventListener('click', () => {
  if (engine.mode === 'campaign' && engine.levelId < TOTAL_CAMPAIGN_STAGES) {
    selectedLevel = engine.levelId + 1;
    void startBattle('campaign', selectedLevel);
  }
});
$<HTMLButtonElement>('btn-open-stratagems').addEventListener('click', openStratagemsModal);
$<HTMLButtonElement>('btn-lobby-stratagems-inline').addEventListener('click', openStratagemsModal);
$<HTMLButtonElement>('btn-open-allusions').addEventListener('click', openAllusionsModal);
$<HTMLButtonElement>('btn-open-tech').addEventListener('click', openTechModal);
$<HTMLButtonElement>('btn-open-achievements').addEventListener('click', () => {
  audio.play('ui');
  openAchievementsModal();
});
// Clicking Lobby Daily Supply opens the 7-day check-in calendar inside Quests modal (#099)
$<HTMLButtonElement>('btn-daily-supply').addEventListener('click', () => {
  audio.play('ui');
  openQuestsModal();
});

btnHeroUlt.addEventListener('click', () => {
  if (engine.castHeroUltimate()) {
    vibrateTap([18, 22, 34]);
    scene3d?.triggerHitstop(0.085);
    screenBattle.setAttribute('data-ult-flash', 'true');
    window.clearTimeout(ultFlashTimer);
    ultFlashTimer = window.setTimeout(() => screenBattle.removeAttribute('data-ult-flash'), 440);
    syncBattleHud();
  }
});

btnQualityEl.addEventListener('click', () => {
  meta.graphicsQuality = meta.graphicsQuality === 'high' ? 'eco' : 'high';
  saveMeta(meta);
  const qualityHtml = meta.graphicsQuality === 'high'
    ? `<svg class="cmd-svg-icon" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M9 2.5L10.8 7.2L15.5 9L10.8 10.8L9 15.5L7.2 10.8L2.5 9L7.2 7.2L9 2.5Z"/></svg> 高清`
    : `<svg class="cmd-svg-icon" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="3" y="5.5" width="10" height="7" rx="1.2"/><path d="M13 8v2M6.5 9h3"/></svg> 省电`;
  btnQualityEl.innerHTML = qualityHtml;
  scene3d?.setGraphicsQuality(meta.graphicsQuality);
  audio.play('ui');
  showToast('画质切换', meta.graphicsQuality === 'high' ? '已切换至【高清画质 + 3D 天气粒子】' : '已切换至【省电流畅模式】');
});

minimapCanvas.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  const rect = minimapCanvas.getBoundingClientRect();
  const nx = (e.clientX - rect.left) / rect.width;
  const nz = (e.clientY - rect.top) / rect.height;
  minimapTapFx = { x: nx * minimapCanvas.width, y: nz * minimapCanvas.height, at: performance.now() };
  vibrateTap(8);
  const worldX = nx * 48 - 24;
  const worldZ = nz * 48 - 24;
  if (Math.hypot(worldX, worldZ) < 11) {
    engine.focusCameraHome();
  }
  const wasAuto = engine.autoBattle;
  engine.issueManualGroundOrder(worldX, worldZ);
  if (wasAuto) {
    showToast('雷达调遣', '已切入临时驰援，主公正向标定位置疾驰！');
  }
  syncBattleHud();
});

engine.interactiveEdicts = true;
edictModal.addEventListener('cancel', event => event.preventDefault());
trapButton.addEventListener('click', () => {
  if (engine.triggerStageTrap()) {
    vibrateTap(26);
    syncBattleHud();
  }
});
$<HTMLButtonElement>('btn-next-wave').addEventListener('click', () => {
  audio.play('drum');
  vibrateTap(16);
  engine.triggerNextWaveNow();
  syncBattleHud();
});

const btnGrid = $<HTMLButtonElement>('btn-toggle-grid');
btnGrid.addEventListener('click', () => {
  const active = scene3d?.toggleElevationGrid() ?? false;
  btnGrid.classList.toggle('active', active);
  btnGrid.setAttribute('aria-pressed', String(active));
});

btnAutoUpgrade.addEventListener('click', () => {
  engine.toggleAutoUpgrade();
  syncBattleHud();
});

btnAutoBattleEl.addEventListener('click', () => {
  audio.play('ui');
  vibrateTap(10);
  engine.toggleAutoBattle();
  rememberBattleMode();
  syncBattleHud();
});

$<HTMLButtonElement>('btn-return-auto').addEventListener('click', () => {
  engine.setAutoBattle(true);
  rememberBattleMode();
  syncBattleHud();
  btnAutoBattleEl.focus();
});

for (const button of manualStanceButtons) {
  button.addEventListener('click', () => {
    engine.setManualStance(button.dataset.manualStance as ManualArmyStance);
    syncBattleHud();
  });
}

$<HTMLButtonElement>('btn-speed').addEventListener('click', (e) => {
  audio.play('ui');
  vibrateTap(10);
  engine.speedMult = engine.speedMult === 1 ? 2 : 1;
  (e.currentTarget as HTMLButtonElement).textContent = engine.speedMult > 1 ? '2x' : '1x';
  (e.currentTarget as HTMLButtonElement).classList.toggle('active', engine.speedMult > 1);
});

function rememberBattleMode(): void {
  if (!meta.settings.rememberBattleMode) return;
  meta.settings.preferredAutoBattle = engine.autoBattle;
  saveMeta(meta);
}

// Populate Desktop Keyboard Shortcuts legend inside Settings (#095)
const hotkeyListEl = $('settings-hotkey-list');
hotkeyListEl.innerHTML = BATTLE_HOTKEY_LEGEND
  .map(item => `<div class="hotkey-row"><dt><kbd>${item.key}</kbd></dt><dd>${item.label}</dd></div>`)
  .join('');

function openSettings(event: Event): void {
  settingsTrigger = event.currentTarget as HTMLElement;
  pausedBeforeSettings = engine.paused;
  if (inBattle) {
    engine.paused = true;
    keysDown.clear();
    resetJoystick();
  }
  for (const key of volumeKeys) $<HTMLInputElement>(key).valueAsNumber = meta.settings[key];
  for (const key of flagKeys) $<HTMLInputElement>(key).checked = meta.settings[key];
  $('settings-battle-actions').classList.toggle('hidden', !inBattle);
  $('settings-battle-tools').classList.toggle('hidden', !inBattle);
  $<HTMLDetailsElement>('settings-controls').open = !inBattle;
  setArmoryPopover(false);
  modalSettings.classList.remove('hidden');
  $('btn-close-settings').focus();
}

function closeSettings(resume = false): void {
  modalSettings.classList.add('hidden');
  if (inBattle && !engine.awaitingDraft && !engine.ended) engine.paused = !resume && pausedBeforeSettings;
  settingsTrigger?.focus();
  settingsTrigger = null;
}

for (const id of ['btn-open-settings', 'btn-pause']) {
  $(id).addEventListener('click', openSettings);
}
$('btn-close-settings').addEventListener('click', () => closeSettings());
$('btn-settings-resume').addEventListener('click', () => closeSettings(true));
$('btn-settings-restart').addEventListener('click', () => void startBattle(activeMode, selectedLevel, activeDailyMutators, activeRunSeed));
$('btn-settings-lobby').addEventListener('click', returnToLobby);
for (const key of volumeKeys) {
  const slider = $<HTMLInputElement>(key);
  slider.addEventListener('input', () => {
    meta.settings[key] = slider.valueAsNumber;
    audio.applySettings(meta.settings);
  });
  slider.addEventListener('change', () => saveMeta(meta));
}
for (const key of flagKeys) {
  const checkbox = $<HTMLInputElement>(key);
  checkbox.addEventListener('change', () => {
    meta.settings[key] = checkbox.checked;
    if (key === 'rememberBattleMode' && inBattle) rememberBattleMode();
    saveMeta(meta);
  });
}

$<HTMLButtonElement>('btn-mute').addEventListener('click', (e) => {
  const muted = audio.toggleMute();
  const btn = e.currentTarget as HTMLButtonElement;
  btn.innerHTML = muted
    ? `<svg class="hud-svg-icon" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h3l4-3v10l-4-3H3V7Z"/><path d="M12.5 7l3 4m0-4l-3 4"/></svg> 静音`
    : `<svg class="hud-svg-icon" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h3l4-3v10l-4-3H3V7Z"/><path d="M13 6.5a3.5 3.5 0 0 1 0 5"/></svg> 声音`;
  btn.setAttribute('aria-pressed', String(muted));
});

$<HTMLButtonElement>('btn-close-pad').addEventListener('click', () => {
  clearSelectedPad();
});

btnCounterAttack.addEventListener('click', () => {
  const active = engine.toggleCounterAttack();
  showToast('军令切换', active ? '全军进入【调兵总攻】！向敌营发起猛攻！' : '全军转入【调兵回防】！拱卫咸阳王城！');
  syncBattleHud();
});

$<HTMLButtonElement>('btn-battle-allusions').addEventListener('click', openAllusionsModal);
armoryButton.addEventListener('click', () => {
  const open = armoryPopover.classList.contains('hidden');
  if (open) {
    setExpandDrawer(false);
    clearSelectedPad();
  }
  setArmoryPopover(open);
});
btnTacticPage.addEventListener('click', () => {
  if (tacticTab === 'stratagem') return;
  tacticPages[tacticTab] = 1 - tacticPages[tacticTab];
  setTacticTab(tacticTab);
});
window.matchMedia('(max-width: 760px), (max-height: 480px)').addEventListener('change', () => setArmoryPopover(false));
$<HTMLButtonElement>('btn-grand-siege').addEventListener('click', orderGrandSiege);
btnCameraFocus.addEventListener('click', () => {
  engine.focusCameraHome();
  syncBattleHud();
});
expandButton.addEventListener('click', () => setExpandDrawer(expandDrawer.classList.contains('hidden')));
$<HTMLButtonElement>('btn-close-expand').addEventListener('click', () => setExpandDrawer(false));
$<HTMLButtonElement>('btn-lead-siege').addEventListener('click', leadArmyToSiege);
$<HTMLButtonElement>('btn-dismiss-siege').addEventListener('click', () => {
  engine.siegePromptDismissed = true;
  syncBattleHud();
});
function demolishPad(padId: string): number {
  const refund = engine.demolishPad(padId);
  if (inBattle) {
    lastPadDrawerKey = '';
    if (engine.selectedPadId === padId) renderPadDrawer();
    syncBattleHud();
  }
  return refund;
}

function feastArmy(): boolean {
  const bought = engine.feastArmy();
  if (inBattle) syncBattleHud();
  return bought;
}

function forgeWeapons(): boolean {
  const bought = engine.forgeWeapons();
  if (inBattle) syncBattleHud();
  return bought;
}

function toggleCameraMode(): ReturnType<War3DScene['toggleCameraMode']> {
  const mode = scene3d?.toggleCameraMode() ?? 'ortho';
  cameraModeButton.innerHTML = mode === 'perspective'
    ? `<svg class="cmd-svg-icon" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M3 13.5L9 4.5l6 9H3Z"/></svg> 等距`
    : `<svg class="cmd-svg-icon" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="2.5" y="5" width="9" height="8" rx="1.5"/><path d="M11.5 7.5L15.5 5.5v7l-4-2"/></svg> 透视`;
  cameraModeButton.setAttribute('aria-pressed', String(mode === 'perspective'));
  return mode;
}

feastButton.addEventListener('click', () => purchaseClick('feast', feastArmy));
forgeButton.addEventListener('click', () => purchaseClick('forge', forgeWeapons));
cameraModeButton.addEventListener('click', toggleCameraMode);

function recruitSquad(kind: RecruitSquad): boolean {
  const recruited = engine.recruitSquad(kind);
  if (inBattle) syncBattleHud();
  return recruited;
}
function upgradeCityProsperity(): boolean {
  const upgraded = engine.upgradeCityProsperity();
  if (inBattle) syncBattleHud();
  return upgraded;
}
for (const button of recruitButtons) {
  button.addEventListener('click', () => recruitSquad(button.dataset.recruitSquad as RecruitSquad));
}
prosperityButton.addEventListener('click', () => purchaseClick('prosperity', upgradeCityProsperity));
document.querySelectorAll<HTMLButtonElement>('[data-tactic-tab]').forEach(button =>
  button.addEventListener('click', () => {
    setTacticTab(button.dataset.tacticTab as TacticTab);
    setArmoryPopover(false);
  }));
$<HTMLButtonElement>('btn-battle-swap-strat').addEventListener('click', () => {
  if (tacticTab === 'stratagem') {
    openStratagemsModal();
  } else {
    tacticPages[tacticTab] = 1 - tacticPages[tacticTab];
    setTacticTab(tacticTab);
  }
});

$<HTMLInputElement>('allusion-search').addEventListener('input', renderAllusionsModal);

document.querySelectorAll<HTMLButtonElement>('[data-close-modal]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.closeModal!;
    closeOverlayModal($(id));
  });
});

$<HTMLButtonElement>('btn-retry-battle').addEventListener('click', () =>
  void startBattle(activeMode, selectedLevel, activeDailyMutators, activeRunSeed)
);
$<HTMLButtonElement>('btn-result-lobby').addEventListener('click', returnToLobby);
document.getElementById('btn-result-powerup')?.addEventListener('click', (ev) => {
  const action = (ev.currentTarget as HTMLElement).dataset.action;
  returnToLobby();
  if (action === 'relics') openRelicsModal();
  else openTechModal();
});
posterButton.addEventListener('click', () => {
  if (!victoryPoster) return;
  const url = renderVictoryPosterDataUrl(victoryPoster);
  if (!url) {
    showAppNotice('战报图生成失败', '当前浏览器无法生成 PNG，请重试。');
    return;
  }
  posterPreview.src = url;
  posterPreview.classList.remove('hidden');
  const download = document.createElement('a');
  download.href = url;
  download.download = `zhanguo-3d-${engine.mode}-stage${engine.stage.id}.png`;
  download.click();
  showAppNotice('战报海报已生成', 'PNG 已发起下载，战报预览已打开。');
});
copyPosterButton.addEventListener('click', async () => {
  const poster = victoryPoster;
  if (!poster) return;
  try {
    await navigator.clipboard.writeText(getVictoryPosterShareText(poster));
    showAppNotice('已复制战报文字', '可粘贴战报摘要与游戏链接。');
  } catch {
    const summary = $<HTMLTextAreaElement>('result-share-summary');
    summary.value = getVictoryPosterShareText(poster);
    summary.classList.remove('hidden');
    summary.focus();
    summary.select();
  }
});
copyChallengeButton.addEventListener('click', async () => {
  const score = Math.round(engine.stats.enemiesSlain * 20 + engine.stats.campsDestroyed * 400 + Math.max(0, 1200 - engine.stats.elapsed * 8));
  const url = buildChallengeUrl(window.location.href, {
    levelId: engine.stage.id,
    seed: activeRunSeed,
    targetScore: score,
    challenger: meta.nickname || '大秦名将',
    weekly: engine.mode === 'weekly'
  });
  try {
    await navigator.clipboard.writeText(`【战国烽火录 3D】我在第 ${engine.stage.id} 关打出 ${score} 分，点链接挑战同地图同种子！${url}`);
    showAppNotice('同局挑战链接已复制', '发给好友点开即可直接挑战你这局的同种子战局！');
  } catch {
    showAppNotice('同局挑战链接', url);
  }
});
$<HTMLButtonElement>('btn-export-replay').addEventListener('click', () => {
  if (!lastReplayLog) return;
  const blob = new Blob([JSON.stringify(lastReplayLog, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `zhanguo-3d-v6.0.0-replay-w${engine.wave}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

window.addEventListener('resize', () => {
  if (scene3d) scene3d.resize();
});

// ==================== MAIN 60FPS RENDER LOOP ====================
let lastTs = performance.now();
let hudAcc = 0;

function tick(now: number): void {
  const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
  lastTs = now;

  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) battleToastEl.classList.add('hidden');
  }
  if (inBattle && !engine.ended && toastTimer <= 0 && pendingPowerWarning !== undefined &&
      dialogueBanner.classList.contains('hidden')) {
    showToast('强敌预警', `本关推荐战力 ${pendingPowerWarning}，建议先点大厅【一键变强】或抽取名宝提升战力！`);
    pendingPowerWarning = undefined;
  }
  if (cutinTimer > 0) {
    cutinTimer -= dt;
    if (cutinTimer <= 0) cutinBannerEl.classList.add('hidden');
  }

  const battleRunning = inBattle && !engine.ended;
  if (battleRunning) audio.setCombatIntensity(engine.activeBoss || engine.grandSiegeMusicTimer > 0 ? 'boss' :
    engine.waveActive ? 'battle' : 'calm');
  if (!inBattle) audio.setCombatIntensity('calm');
  // Smooth BGM ducking during draft/edict screens instead of hard pause (#015)
  const inDraftOrEdict = battleRunning && (engine.awaitingDraft || !!engine.pendingEdictChoices);
  audio.setMusicDucked(inDraftOrEdict);
  audio.setMusicPaused(document.hidden || (battleRunning && engine.paused && !inDraftOrEdict));
  audio.updateCombatAudio(dt);
  if (inBattle) {
    dialogue.update(dt, engine.paused || engine.awaitingDraft);
    renderDialogue();
    engine.stepFrame(dt);
    syncStandingPad(dt);
    scene3d?.render(padDrawerEl);
    if (engine.selectedPadId) {
      positionRadialWheel(engine.pads.find(p => p.id === engine.selectedPadId));
    }
    hudAcc += dt;
    if (hudAcc >= 0.1) {
      hudAcc = 0;
      syncBattleHud();
    }
  }

  requestAnimationFrame(tick);
}

// ==================== PLAYTEST AUTOMATION HOOK ====================
declare global {
  interface Window {
    __OHMYGAME_PLAYTEST__?: {
      snapshot: () => ReturnType<War3DEngine['snapshot']>;
      getRenderStats: () => ReturnType<War3DScene['getRenderStats']> | undefined;
      getRankInfo: (progress?: MetaProgress) => ReturnType<typeof getPlayerRank>;
      exportSaveCode: (progress?: MetaProgress) => string;
      importSaveCode: typeof importSaveCode;
      getCameraFocusState: () => ReturnType<War3DScene['getCameraView']> &
        Pick<War3DEngine, 'siegeFocusCampId' | 'siegeCaptureHoldTimer' | 'playerFactionChar'>;
      reset: (general?: GeneralId, levelId?: number) => Promise<void>;
      selectLevel: (levelId: number) => void;
      setSeed: (seed: number) => void;
      step: (ms: number) => void;
      startBattle: () => Promise<void>;
      buildPad: (padId: string, kind: PadBuildingKind) => boolean;
      castStratagem: (id: string) => boolean;
      launchGrandSiege: () => boolean;
      getFortressReadiness: War3DEngine['getFortressReadiness'];
      getEconomyState: War3DEngine['getEconomyState'];
      recruitSquad: War3DEngine['recruitSquad'];
      demolishPad: War3DEngine['demolishPad'];
      feastArmy: War3DEngine['feastArmy'];
      forgeWeapons: War3DEngine['forgeWeapons'];
      toggleCameraMode: War3DScene['toggleCameraMode'];
      getCaravansCount: () => number;
      upgradeCityProsperity: War3DEngine['upgradeCityProsperity'];
      leadArmyToSiege: War3DEngine['leadArmyToSiege'];
      castTactic: (id: string) => boolean;
      setTacticTab: (tab: TacticTab) => void;
      castHeroUltimate: () => boolean;
      fillRage: () => void;
      triggerWave: () => void;
      triggerStageTrap: () => boolean;
      toggleCounterAttack: () => boolean;
      toggleElevationGrid: () => boolean;
      getPads: () => BuildPad[];
      setAutoBattle: War3DEngine['setAutoBattle'];
      setManualStance: War3DEngine['setManualStance'];
      issueManualGroundOrder: War3DEngine['issueManualGroundOrder'];
      issueManualCampOrder: War3DEngine['issueManualCampOrder'];
      getManualCommandState: () => Pick<War3DEngine, 'autoBattle' | 'manualStance' | 'manualRallyPoint' | 'manualTargetCampId'>;
    };
  }
}

window.__OHMYGAME_PLAYTEST__ = {
  snapshot: () => engine.snapshot(),
  getRenderStats: () => scene3d?.getRenderStats(),
  getRankInfo: (progress = meta) => getPlayerRank(progress),
  exportSaveCode: (progress = meta) => exportSaveCode(progress),
  importSaveCode,
  setAutoBattle: (enabled) => {
    engine.setAutoBattle(enabled);
    syncBattleHud();
  },
  setManualStance: (stance) => {
    engine.setManualStance(stance);
    syncBattleHud();
  },
  issueManualGroundOrder: (x, z) => {
    engine.issueManualGroundOrder(x, z);
    syncBattleHud();
  },
  issueManualCampOrder: (campId) => {
    const accepted = engine.issueManualCampOrder(campId);
    syncBattleHud();
    return accepted;
  },
  getManualCommandState: () => ({
    autoBattle: engine.autoBattle,
    manualStance: engine.manualStance,
    manualRallyPoint: engine.manualRallyPoint && { ...engine.manualRallyPoint },
    manualTargetCampId: engine.manualTargetCampId
  }),
  getCameraFocusState: () => ({
    siegeFocusCampId: engine.siegeFocusCampId,
    siegeCaptureHoldTimer: engine.siegeCaptureHoldTimer,
    playerFactionChar: engine.playerFactionChar,
    ...(scene3d?.getCameraView() ?? { camX: 0, camZ: 1.5, zoom: 1 })
  }),
  reset: async (general = 'baiqi', levelId = selectedLevel) => {
    if (startingBattle) return;
    selectedGeneral = general;
    selectedLevel = levelId;
    await startBattle();
  },
  selectLevel: (levelId: number) => {
    meta.unlockedLevel = Math.max(meta.unlockedLevel, Math.min(TOTAL_CAMPAIGN_STAGES, levelId));
    selectedLevel = Math.max(1, Math.min(TOTAL_CAMPAIGN_STAGES, levelId));
    activeChapter = getCampaignStage(selectedLevel).chapter;
    renderLobby();
  },
  setSeed: (seed: number) => engine.setSeed(seed),
  step: (ms: number) => {
    const steps = Math.max(1, Math.round(ms / 50));
    for (let i = 0; i < steps; i++) engine.step(0.05);
    if (inBattle) {
      syncStandingPad();
      scene3d?.render(padDrawerEl);
      syncBattleHud();
    }
  },
  startBattle,
  buildPad: (padId, kind) => {
    const ok = engine.buildOrUpgradePad(padId, kind);
    syncBattleHud();
    return ok;
  },
  launchGrandSiege: orderGrandSiege,
  getFortressReadiness: () => engine.getFortressReadiness(),
  getEconomyState: () => engine.getEconomyState(),
  recruitSquad,
  demolishPad,
  feastArmy,
  forgeWeapons,
  toggleCameraMode,
  getCaravansCount: () => engine.taxCaravans.length,
  upgradeCityProsperity,
  leadArmyToSiege,
  castTactic: (id) => {
    const cast = engine.castTactic(id);
    if (inBattle) syncBattleHud();
    return cast;
  },
  setTacticTab,
  castStratagem: (id) => {
    const ok = engine.castStratagem(id);
    syncBattleHud();
    return ok;
  },
  castHeroUltimate: () => {
    const ok = engine.castHeroUltimate();
    syncBattleHud();
    return ok;
  },
  fillRage: () => {
    engine.heroRage = 100;
    syncBattleHud();
  },
  triggerStageTrap: () => {
    const triggered = engine.triggerStageTrap();
    syncBattleHud();
    return triggered;
  },
  triggerWave: () => {
    engine.triggerNextWaveNow();
    syncBattleHud();
  },
  toggleCounterAttack: () => {
    const active = engine.toggleCounterAttack();
    syncBattleHud();
    return active;
  },
  toggleElevationGrid: () => scene3d?.toggleElevationGrid() ?? false,
  getPads: () => engine.pads
};

// Paint the lobby before procedural scene setup.
renderLobby();
requestAnimationFrame(tick);
// Periodic 30s Lobby refresh for live Idle Granary & Weekly Countdown updates (#103)
window.setInterval(() => {
  if (!inBattle && !document.hidden) renderLobby();
}, 30_000);
if (!meta.onboardingDone) {
  setTimeout(() => {
    if (!inBattle && guideStep === 0 && !meta.onboardingDone) showGuideStep(1, false);
  }, 280);
}

function scheduleScenePrefetch(): void {
  const prefetch = () => { void loadScene3D().catch(() => undefined); };
  if ('requestIdleCallback' in window) window.requestIdleCallback(prefetch);
  else setTimeout(prefetch, 200);
}

if (typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes.includes('paint')) {
  const lobbyPaint = new PerformanceObserver((entries, observer) => {
    if (!entries.getEntriesByName('first-contentful-paint').length) return;
    observer.disconnect();
    scheduleScenePrefetch();
  });
  lobbyPaint.observe({ type: 'paint', buffered: true });
} else {
  requestAnimationFrame(() => requestAnimationFrame(scheduleScenePrefetch));
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').catch(error => {
      console.warn('Offline setup failed', error);
    });
  });
}

window.addEventListener('pagehide', () => saveMeta(meta));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    audio.setMusicPaused(true);
    if (inBattle && !engine.ended && !engine.paused) {
      engine.paused = true;
      keysDown.clear();
      resetJoystick();
      syncBattleHud();
    }
  } else if (!inBattle) {
    renderLobby();
    if (!modalQuests.classList.contains('hidden')) openQuestsModal();
  }
});
