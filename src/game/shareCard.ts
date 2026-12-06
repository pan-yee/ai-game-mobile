import { TOTAL_CAMPAIGN_STAGES } from './campaigns50';
import { RELIC_MAP } from './retention';
import {
  DEFAULT_META,
  TECH_MAX_LEVEL,
  isValidDateStr,
  isValidWeekKey,
  normalizeSettings,
  type MetaProgress
} from './storage';
import { STRATAGEM_MAP } from './stratagems36';
import { isHeroWeaponId } from './weapons';
import { isKeepSkinId } from './weeklyTrial';
export { getVictoryPosterShareText, renderVictoryPosterDataUrl, type VictoryPosterData } from './posterCard';

const SAVE_PREFIX = 'ZG3D1:';
const MAX_CODE_LENGTH = 65_536;

function checksum(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function exportSaveCode(meta: MetaProgress): string {
  const bytes = new TextEncoder().encode(JSON.stringify(meta));
  const binary = Array.from(bytes, byte => String.fromCharCode(byte)).join('');
  return `${SAVE_PREFIX}${checksum(bytes)}:${btoa(binary)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isCount(value: unknown, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= max;
}

function validSaveField(key: string, value: unknown, fallback: unknown): boolean {
  switch (key) {
    case 'playerId':
      return typeof value === 'string' && (value === '' || /^[a-f0-9-]{32,36}$/i.test(value));
    case 'nickname':
      return typeof value === 'string' && value.length <= 20;
    case 'equippedWeapon':
      return isHeroWeaponId(value);
    case 'keepSkin':
      return isKeepSkinId(value);
    case 'lastDailyDate':
    case 'dailyChallengeClearedDate':
    case 'dailyProgressDate':
      return value === '' || isValidDateStr(value);
    case 'weeklyClearedWeek':
      return value === '' || isValidWeekKey(value);
    case 'graphicsQuality':
      return value === 'high' || value === 'eco';
    case 'unlockedLevel':
      return isCount(value, TOTAL_CAMPAIGN_STAGES) && value > 0;
    case 'noviceCheckInDays':
      return isCount(value, 7);
    case 'relicPityEpic':
      return isCount(value, 5);
    case 'relicPityOrange':
      return isCount(value, 15);
    case 'relicPityRed':
      return isCount(value, 40);
    case 'idleTicketProgressMin':
      return isCount(value, 179);
    case 'equippedStratagems':
      return Array.isArray(value) && value.length === 3 &&
        value.every(id => typeof id === 'string' && Object.hasOwn(STRATAGEM_MAP, id));
    case 'discoveredAllusions':
    case 'claimedAllusionMilestones':
      return Array.isArray(value) && value.every(id => isCount(id, 100) && id > 0);
    case 'claimedRankRewards':
      return Array.isArray(value) && value.every(id => isCount(id, 20) && id > 0);
    default:
      if (Array.isArray(fallback)) return Array.isArray(value) && value.every(id => typeof id === 'string');
      if (typeof fallback === 'number') return isCount(value);
      if (isRecord(fallback)) return isRecord(value);
      return typeof value === typeof fallback;
  }
}

function mergeSaveFields(defaults: Record<string, unknown>, input: Record<string, unknown>): Record<string, unknown> {
  const merged = { ...defaults };
  for (const [key, fallback] of Object.entries(defaults)) {
    if (!Object.hasOwn(input, key)) continue;
    const value = input[key];
    if (key === 'settings') {
      merged[key] = normalizeSettings(value);
      continue;
    }
    if (key === 'dailyStreak' && !isCount(value, 7)) throw new Error('Invalid daily streak');
    if (!validSaveField(key, value, fallback)) throw new Error('Invalid save field');

    if (isRecord(fallback)) {
      if (!isRecord(value)) throw new Error('Invalid save object');
      if (key === 'levelStars' || key === 'relicLevels' || key === 'stageBestScores') {
        for (const [id, level] of Object.entries(value)) {
          const validId =
            key === 'relicLevels'
              ? Object.hasOwn(RELIC_MAP, id)
              : /^[1-9]\d*$/.test(id) && Number(id) <= TOTAL_CAMPAIGN_STAGES;
          const maxVal = key === 'levelStars' ? 3 : key === 'relicLevels' ? 5 : 1_000_000;
          if (!validId || !isCount(level, maxVal)) throw new Error('Invalid save level');
        }
        merged[key] = value;
      } else {
        if (
          key === 'techLevels' &&
          Object.keys(fallback).some(tech => Object.hasOwn(value, tech) && !isCount(value[tech], TECH_MAX_LEVEL))
        ) {
          throw new Error('Invalid technology level');
        }
        merged[key] = mergeSaveFields(fallback, value);
      }
    } else if (key === 'lastIdleClaimMs' && typeof value === 'number') {
      merged[key] = Math.min(value, Date.now());
    } else {
      merged[key] = value;
    }
  }
  return merged;
}

export function importSaveCode(code: string): MetaProgress | null {
  try {
    // Strip all internal whitespace (newlines/spaces added by WeChat/QQ forwarding) (#128)
    const cleaned = code.replace(/\s+/g, '');
    if (cleaned.length > MAX_CODE_LENGTH || !cleaned.startsWith(SAVE_PREFIX)) return null;
    const [expected, base64, extra] = cleaned.slice(SAVE_PREFIX.length).split(':');
    if (extra !== undefined || !/^[0-9a-f]{8}$/.test(expected) || !base64) return null;
    const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
    if (checksum(bytes) !== expected) return null;
    const parsed: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!isRecord(parsed) || !Object.keys(DEFAULT_META).some(key => Object.hasOwn(parsed, key))) return null;
    const defaults = { ...structuredClone(DEFAULT_META) };
    if (Object.hasOwn(parsed, 'weaponCustomized')) defaults.weaponCustomized = false;
    return mergeSaveFields(defaults, parsed) as unknown as MetaProgress;
  } catch {
    return null;
  }
}
