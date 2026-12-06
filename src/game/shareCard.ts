import { TOTAL_CAMPAIGN_STAGES } from './campaigns50';
import { DEFAULT_META, normalizeSettings, type MetaProgress } from './storage';
import { STRATAGEM_MAP } from './stratagems36';
import { isHeroWeaponId } from './weapons';
import { hasGoldenRankInsignia } from './ranks20';

export interface VictoryPosterData {
  stageName: string;
  chapterName: string;
  faction: string;
  stars: number;
  generalName: string;
  rankName: string;
  rankTier?: number;
  kills: number;
  citiesCaptured: number;
  totalCamps?: number;
  elapsed?: number;
  towersBuilt: number;
  accountPower: number;
  weaponName: string;
}

export function getVictoryPosterShareText(data: VictoryPosterData): string {
  return `《战国烽火录 3D》· 大捷战报\n${data.chapterName} · ${data.stageName}\n${data.generalName} · ${data.rankName} · ${data.stars}星\nhttps://ai-game-zhanguo-3d.pages.dev`;
}

export function renderVictoryPosterDataUrl(data: VictoryPosterData): string {
  if (typeof document === 'undefined') return '';
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 540;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    const lacquer = ctx.createLinearGradient(0, 0, 960, 540);
    lacquer.addColorStop(0, '#301b16');
    lacquer.addColorStop(0.55, '#171514');
    lacquer.addColorStop(1, '#3a2116');
    ctx.fillStyle = lacquer;
    ctx.fillRect(0, 0, 960, 540);

    ctx.strokeStyle = '#cba663';
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 18, 924, 504);
    ctx.lineWidth = 1;
    ctx.strokeRect(27, 27, 906, 486);
    for (const [x, y, sx, sy] of [[34, 34, 1, 1], [926, 34, -1, 1], [34, 506, 1, -1], [926, 506, -1, -1]]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(sx, sy);
      ctx.beginPath();
      ctx.moveTo(0, 34);
      ctx.lineTo(0, 0);
      ctx.lineTo(34, 0);
      ctx.moveTo(6, 26);
      ctx.lineTo(6, 6);
      ctx.lineTo(26, 6);
      ctx.stroke();
      ctx.restore();
    }

    const write = (value: string, x: number, y: number, size: number, color: string, maxWidth: number, bold = false) => {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `${bold ? 'bold ' : ''}${size}px "Songti SC", SimSun, "Microsoft YaHei", serif`;
      ctx.fillStyle = color;
      ctx.fillText(value, x, y, maxWidth);
    };
    ctx.save();
    ctx.translate(821, 141);
    ctx.rotate(-0.12);
    ctx.fillStyle = '#a8292f';
    ctx.fillRect(-39, -39, 78, 78);
    ctx.strokeStyle = '#e29379';
    ctx.strokeRect(-33, -33, 66, 66);
    write(data.faction, 0, 2, 43, '#ffe0bf', 60, true);
    ctx.restore();

    write('《战国烽火录 3D》· 大捷战报', 480, 78, 42, '#ffe0a0', 820, true);
    write(`${data.chapterName} · ${data.stageName}`, 480, 140, 30, '#eed4af', 575);
    const stars = Math.max(0, Math.min(3, Math.floor(data.stars) || 0));
    write('★'.repeat(stars) + '☆'.repeat(3 - stars), 480, 202, 64, '#ffc968', 440, true);
    if (hasGoldenRankInsignia(data.rankTier ?? 0)) {
      write(data.generalName, 330, 270, 32, '#ffe6bc', 200, true);
      ctx.fillStyle = '#745021';
      ctx.fillRect(447, 244, 297, 52);
      ctx.strokeStyle = '#ffd884';
      ctx.strokeRect(447, 244, 297, 52);
      ctx.beginPath();
      ctx.moveTo(478, 250);
      ctx.lineTo(496, 270);
      ctx.lineTo(478, 290);
      ctx.lineTo(460, 270);
      ctx.lineTo(478, 250);
      ctx.stroke();
      write('爵', 478, 271, 18, '#fff0b7', 30, true);
      write(data.rankName, 615, 270, 36, '#fff0b7', 216, true);
    } else {
      write(`${data.generalName} · ${data.rankName}`, 480, 270, 32, '#ffe6bc', 800, true);
    }

    const stats: [string, string | number][] = [
      ['斩敌数', data.kills],
      [data.totalCamps === undefined ? '攻占城池' : '拔除敌营', data.totalCamps === undefined ? data.citiesCaptured : `${data.citiesCaptured} / ${data.totalCamps}`],
      data.elapsed === undefined ? ['筑城数', data.towersBuilt] : ['作战耗时', `${Math.round(data.elapsed)}s`],
      ['综合战力', data.accountPower]
    ];
    stats.forEach(([label, value], index) => {
      const x = 68 + index * 210;
      ctx.fillStyle = '#261c17';
      ctx.fillRect(x, 310, 194, 88);
      ctx.strokeStyle = '#8b623b';
      ctx.strokeRect(x, 310, 194, 88);
      write(label, x + 97, 334, 18, '#ddbd94', 174);
      write(String(value), x + 97, 371, 32, '#ffe0a0', 174, true);
    });
    write(`神兵 · ${data.weaponName}`, 480, 431, 23, '#ead2a6', 800);
    write('ai-game-zhanguo-3d.pages.dev · 手机/PC秒开', 480, 480, 18, '#cba663', 800);
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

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
    case 'graphicsQuality':
      return value === 'high' || value === 'eco';
    case 'unlockedLevel':
      return isCount(value, TOTAL_CAMPAIGN_STAGES) && value > 0;
    case 'equippedStratagems':
      return Array.isArray(value) && value.length === 3 &&
        value.every(id => typeof id === 'string' && Object.hasOwn(STRATAGEM_MAP, id));
    case 'discoveredAllusions':
      return Array.isArray(value) && value.every(id => isCount(id, 100) && id > 0);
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
      if (key === 'levelStars' || key === 'relicLevels') {
        for (const [id, level] of Object.entries(value)) {
          const validId = key === 'levelStars'
            ? /^[1-9]\d*$/.test(id) && Number(id) <= TOTAL_CAMPAIGN_STAGES
            : /^[a-z][a-z0-9_]*$/i.test(id) && !Object.hasOwn(Object.prototype, id);
          if (!validId || !isCount(level, key === 'levelStars' ? 3 : 5)) throw new Error('Invalid save level');
        }
        merged[key] = value;
      } else {
        if (key === 'techLevels' && Object.keys(fallback).some(tech => Object.hasOwn(value, tech) && !isCount(value[tech], 5))) {
          throw new Error('Invalid technology level');
        }
        merged[key] = mergeSaveFields(fallback, value);
      }
    } else {
      merged[key] = value;
    }
  }
  return merged;
}

export function importSaveCode(code: string): MetaProgress | null {
  try {
    const cleaned = code.trim();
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
