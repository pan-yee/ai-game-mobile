import { exportSaveCode, importSaveCode } from './shareCard';
import type { MetaProgress } from './storage';
import type { GeneralId } from './war3dEngine';

// The v4.0.0 Worker validates submissions server-side.
const API = 'https://zhanguo-3d-api.pan-yee.workers.dev';
const pendingSaves = new Map<string, Promise<boolean>>();
export type LeaderboardBoard = 'stages1to3' | 'endless';
export interface LeaderboardEntry {
  player_id: string;
  nickname: string;
  general_id: string;
  score: number;
  stars: number;
  clear_sec: number;
}

export function initializeCloudProfile(meta: MetaProgress): void {
  if (!meta.playerId && typeof crypto !== 'undefined') {
    meta.playerId = typeof crypto.randomUUID === 'function' ? crypto.randomUUID()
      : Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
  }
  if (meta.playerId && !meta.nickname) meta.nickname = `秦将·${meta.playerId.slice(-4)}`;
}

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T | null> {
  if (typeof window === 'undefined' || window.navigator.onLine === false) return null;
  try {
    const response = await fetch(API + path, {
      method,
      ...(body === undefined ? {} : {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }),
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) return null;
    const result = await response.json();
    return result?.ok === true ? result as T : null;
  } catch {
    return null;
  }
}

export async function syncCloudSave(meta: MetaProgress): Promise<boolean> {
  if (!meta.playerId) return false;
  const playerId = meta.playerId;
  const path = '/api/save/' + encodeURIComponent(playerId);
  const body = {
    nickname: meta.nickname,
    save: exportSaveCode(meta),
    stars: Object.values(meta.levelStars).reduce((sum, stars) => sum + stars, 0),
    wins: meta.wins
  };
  const previous = pendingSaves.get(playerId);
  const backup = (previous ?? Promise.resolve()).then(async () => await request(path, 'PUT', body) !== null);
  pendingSaves.set(playerId, backup);
  const saved = await backup;
  if (pendingSaves.get(playerId) === backup) pendingSaves.delete(playerId);
  return saved;
}

export async function pullCloudSave(playerId: string): Promise<MetaProgress | null> {
  const result = await request<{ found: boolean; save: unknown }>('/api/save/' + encodeURIComponent(playerId));
  if (!result?.found || typeof result.save !== 'string') return null;
  const restored = importSaveCode(result.save);
  if (restored) restored.playerId = playerId;
  return restored;
}

export async function fetchLeaderboard(board: LeaderboardBoard): Promise<LeaderboardEntry[] | null> {
  const result = await request<{ entries: LeaderboardEntry[] }>(`/api/leaderboard?board=${board}`);
  return Array.isArray(result?.entries) ? result.entries : null;
}

export async function submitLeaderboardScore(
  meta: MetaProgress, score: { board: LeaderboardBoard; generalId: GeneralId; score: number; stars: number; clearSec: number }
): Promise<boolean> {
  if (!meta.playerId) return false;
  return await request('/api/leaderboard', 'POST', {
    ...score, playerId: meta.playerId, nickname: meta.nickname
  }) !== null;
}

export function sendTelemetry(
  meta: MetaProgress, event: string, stageId: number, payload: Record<string, unknown>
): void {
  if (meta.playerId) void request('/api/telemetry', 'POST', {
    playerId: meta.playerId, event, stageId, payload
  }).catch(() => {});
}
