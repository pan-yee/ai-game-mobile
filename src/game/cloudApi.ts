import { exportSaveCode, importSaveCode } from './shareCard';
import {
  computeStageBestScore,
  computeStages1To3TotalScore,
  recordStageBestScore,
  saveMeta,
  type MetaProgress
} from './storage';
import type { GeneralId } from './war3dEngine';

export { computeStageBestScore, computeStages1To3TotalScore, recordStageBestScore };

// The v4.0.0 Worker validates submissions server-side.
const API = 'https://zhanguo-3d-api.pan-yee.workers.dev';
const pendingSaves = new Map<string, Promise<CloudResult<true>>>();

export type LeaderboardBoard = 'stages1to3' | 'endless' | 'weekly';

export interface LeaderboardEntry {
  player_id: string;
  nickname: string;
  general_id: string;
  score: number;
  stars: number;
  clear_sec: number;
  best_wave?: number;
  week_key?: string;
}

export type CloudErrorCode = 'offline' | 'not_found' | 'timeout' | 'server_error' | 'invalid';

export interface CloudResult<T> {
  ok: boolean;
  data?: T;
  errorCode?: CloudErrorCode;
  status?: number;
}

export function initializeCloudProfile(meta: MetaProgress): void {
  if (!meta.playerId && typeof crypto !== 'undefined') {
    meta.playerId = typeof crypto.randomUUID === 'function' ? crypto.randomUUID()
      : Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
  }
  if (meta.playerId && !meta.nickname) meta.nickname = `秦将·${meta.playerId.slice(-4)}`;
}

async function requestDetailed<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  keepalive = false
): Promise<CloudResult<T>> {
  if (typeof window === 'undefined' || window.navigator.onLine === false) {
    return { ok: false, errorCode: 'offline' };
  }
  try {
    const response = await fetch(API + path, {
      method,
      ...(body === undefined ? {} : {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }),
      ...(keepalive ? { keepalive: true } : {}),
      signal: AbortSignal.timeout(8000)
    });
    if (response.status === 404) {
      return { ok: false, errorCode: 'not_found', status: 404 };
    }
    if (!response.ok) {
      return {
        ok: false,
        errorCode: response.status >= 500 ? 'server_error' : 'invalid',
        status: response.status
      };
    }
    const result = await response.json();
    if (result?.ok !== true) {
      return { ok: false, errorCode: 'invalid', status: response.status };
    }
    return { ok: true, data: result as T, status: response.status };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'TimeoutError' || name === 'AbortError') {
      return { ok: false, errorCode: 'timeout' };
    }
    return { ok: false, errorCode: 'offline' };
  }
}

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T | null> {
  const res = await requestDetailed<T>(path, method, body);
  return res.ok && res.data !== undefined ? res.data : null;
}

function buildSavePayload(meta: MetaProgress) {
  return {
    nickname: meta.nickname,
    save: exportSaveCode(meta),
    stars: Object.values(meta.levelStars).reduce((sum, stars) => sum + stars, 0),
    wins: meta.wins
  };
}

export async function syncCloudSaveDetailed(meta: MetaProgress): Promise<CloudResult<true>> {
  if (!meta.playerId) return { ok: false, errorCode: 'invalid' };
  const playerId = meta.playerId;
  const path = '/api/save/' + encodeURIComponent(playerId);
  const body = buildSavePayload(meta);
  const previous = pendingSaves.get(playerId);
  const backup: Promise<CloudResult<true>> = (previous ?? Promise.resolve()).then(async () => {
    const res = await requestDetailed(path, 'PUT', body);
    if (res.ok) {
      meta.lastCloudSyncAt = Date.now();
      saveMeta(meta);
      return { ok: true, data: true as const, status: res.status };
    }
    return { ok: false, errorCode: res.errorCode, status: res.status };
  });
  pendingSaves.set(playerId, backup);
  const saved = await backup;
  if (pendingSaves.get(playerId) === backup) pendingSaves.delete(playerId);
  return saved;
}

export async function syncCloudSave(meta: MetaProgress): Promise<boolean> {
  const res = await syncCloudSaveDetailed(meta);
  return res.ok;
}

export async function fetchCloudSaveDetailed(playerId: string): Promise<CloudResult<MetaProgress>> {
  if (!playerId || !playerId.trim()) return { ok: false, errorCode: 'invalid' };
  const res = await requestDetailed<{ found: boolean; save: unknown }>('/api/save/' + encodeURIComponent(playerId));
  if (!res.ok) return { ok: false, errorCode: res.errorCode, status: res.status };
  if (!res.data?.found) return { ok: false, errorCode: 'not_found', status: res.status };
  if (typeof res.data.save !== 'string') return { ok: false, errorCode: 'invalid', status: res.status };
  const restored = importSaveCode(res.data.save);
  if (!restored) return { ok: false, errorCode: 'invalid', status: res.status };
  restored.playerId = playerId;
  return { ok: true, data: restored, status: res.status };
}

export async function pullCloudSave(playerId: string): Promise<MetaProgress | null> {
  const res = await fetchCloudSaveDetailed(playerId);
  return res.ok && res.data ? res.data : null;
}

export const fetchCloudSave = pullCloudSave;

// ==================== DEBOUNCED AUTO CLOUD SYNC & PAGEHIDE FLUSH (#126) ====================
let queuedMeta: MetaProgress | null = null;
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let pagehideRegistered = false;

function flushWithBeaconOrKeepalive(): void {
  if (!queuedMeta || !queuedMeta.playerId) return;
  const meta = queuedMeta;
  queuedMeta = null;
  if (syncTimer !== null) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  if (typeof window === 'undefined' || window.navigator.onLine === false) return;
  const url = API + '/api/save/' + encodeURIComponent(meta.playerId);
  const payload = JSON.stringify(buildSavePayload(meta));
  // Prefer keepalive PUT (matches Worker PUT /api/save/:id endpoint), fallback to sendBeacon if fetch fails
  try {
    void fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true
    }).catch(() => {});
  } catch {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      try {
        navigator.sendBeacon(url, new Blob([payload], { type: 'application/json' }));
      } catch {
        // Ignore beacon errors during unload
      }
    }
  }
}

export function installCloudSyncLifecycleHooks(): void {
  if (pagehideRegistered || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  pagehideRegistered = true;
  window.addEventListener('pagehide', flushWithBeaconOrKeepalive);
}

export function queueCloudSync(meta: MetaProgress, delayMs = 3500): void {
  if (!meta.playerId) return;
  installCloudSyncLifecycleHooks();
  queuedMeta = meta;
  if (syncTimer !== null) {
    clearTimeout(syncTimer);
  }
  syncTimer = setTimeout(() => {
    syncTimer = null;
    void flushCloudSync();
  }, Math.max(0, delayMs));
}

export async function flushCloudSync(): Promise<boolean> {
  if (syncTimer !== null) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  const meta = queuedMeta;
  queuedMeta = null;
  if (!meta || !meta.playerId) return false;
  return syncCloudSave(meta);
}

export function saveMetaAndQueueCloudSync(meta: MetaProgress, delayMs = 3500): void {
  saveMeta(meta);
  queueCloudSync(meta, delayMs);
}

// ==================== LEADERBOARD & TELEMETRY (#123/#124) ====================
export async function fetchLeaderboard(
  board: LeaderboardBoard,
  weekKey?: string
): Promise<LeaderboardEntry[] | null> {
  const query = board === 'weekly' && weekKey
    ? `?board=${board}&weekKey=${encodeURIComponent(weekKey)}`
    : `?board=${board}`;
  const result = await request<{ entries: LeaderboardEntry[] }>(`/api/leaderboard${query}`);
  return Array.isArray(result?.entries) ? result.entries : null;
}

export function getLeaderboardEntryWave(entry: LeaderboardEntry): number {
  if (typeof entry.best_wave === 'number' && Number.isFinite(entry.best_wave) && entry.best_wave > 0) {
    return Math.round(entry.best_wave);
  }
  if (entry.stars > 0) return Math.round(entry.stars);
  return Math.max(0, Math.floor(entry.score / 100));
}

export function findSelfLeaderboardRank(
  entries: readonly LeaderboardEntry[],
  playerId: string
): { rank: number; entry: LeaderboardEntry } | null {
  if (!playerId) return null;
  const idx = entries.findIndex(e => e.player_id === playerId);
  return idx >= 0 ? { rank: idx + 1, entry: entries[idx] } : null;
}

export async function submitLeaderboardScore(
  meta: MetaProgress,
  score: {
    board: LeaderboardBoard;
    generalId: GeneralId;
    score: number;
    stars: number;
    clearSec: number;
    bestWave?: number;
    weekKey?: string;
  }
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
