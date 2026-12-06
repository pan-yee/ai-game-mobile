import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchLeaderboard, initializeCloudProfile, pullCloudSave, sendTelemetry, submitLeaderboardScore, syncCloudSave
} from '../src/game/cloudApi';
import { DEFAULT_META } from '../src/game/storage';

const api = 'https://zhanguo-3d-api.pan-yee.workers.dev';

describe('production cloud client', () => {
  const fetchMock = vi.fn<typeof fetch>();
  const browser = { navigator: { onLine: true } };
  let meta = structuredClone(DEFAULT_META);

  beforeEach(() => {
    vi.stubGlobal('window', browser);
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    browser.navigator.onLine = true;
    meta = structuredClone(DEFAULT_META);
    initializeCloudProfile(meta);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('creates a stable profile and round-trips Unicode progress through cloud save', async () => {
    const playerId = meta.playerId;
    expect(playerId).toMatch(/^[a-f0-9-]{36}$/i);
    expect(meta.nickname).toBe(`秦将·${playerId.slice(-4)}`);
    meta.nickname = '秦将·孙膑';
    meta.wins = 1;
    meta.levelStars = { 1: 3 };
    initializeCloudProfile(meta);
    expect(meta.playerId).toBe(playerId);

    fetchMock.mockResolvedValueOnce(Response.json({ ok: true }));
    await expect(syncCloudSave(meta)).resolves.toBe(true);
    const [url, request] = fetchMock.mock.calls[0];
    const backup = JSON.parse(String(request?.body));
    expect(url).toBe(`${api}/api/save/${playerId}`);
    expect(request?.method).toBe('PUT');
    expect(backup).toMatchObject({ nickname: '秦将·孙膑', stars: 3, wins: 1 });
    fetchMock.mockResolvedValueOnce(Response.json({ ok: true, found: true, save: backup.save }));
    await expect(pullCloudSave(playerId)).resolves.toMatchObject({ playerId, nickname: meta.nickname, levelStars: { 1: 3 } });
    expect(fetchMock.mock.calls[1][1]?.method).toBe('GET');
  });

  it('loads both boards and sends score and telemetry requests with the current profile', async () => {
    const entry = { player_id: meta.playerId, nickname: meta.nickname, general_id: 'limu', score: 4000, stars: 3, clear_sec: 45 };
    for (const board of ['stages1to3', 'endless'] as const) {
      fetchMock.mockResolvedValueOnce(Response.json({ ok: true, board, entries: [entry] }));
      await expect(fetchLeaderboard(board)).resolves.toEqual([entry]);
      expect(fetchMock).toHaveBeenLastCalledWith(`${api}/api/leaderboard?board=${board}`, expect.objectContaining({ method: 'GET' }));
    }
    fetchMock.mockResolvedValue(Response.json({ ok: true }));
    const score = { board: 'stages1to3', generalId: 'limu', score: 4000, stars: 3, clearSec: 45 } as const;
    await expect(submitLeaderboardScore(meta, score)).resolves.toBe(true);
    expect(JSON.parse(String(fetchMock.mock.lastCall?.[1]?.body))).toEqual({ ...score, playerId: meta.playerId, nickname: meta.nickname });
    sendTelemetry(meta, 'battle_end', 1, { stars: 3 });
    expect(fetchMock.mock.lastCall?.[0]).toBe(api + '/api/telemetry');
    expect(JSON.parse(String(fetchMock.mock.lastCall?.[1]?.body))).toEqual({
      playerId: meta.playerId, event: 'battle_end', stageId: 1, payload: { stars: 3 }
    });
  });

  it('handles offline, rejected requests, malformed responses and missing saves', async () => {
    browser.navigator.onLine = false;
    await expect(syncCloudSave(meta)).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    browser.navigator.onLine = true;
    fetchMock.mockRejectedValue(new TypeError('network unavailable'));
    await expect(pullCloudSave(meta.playerId)).resolves.toBeNull();
    await expect(fetchLeaderboard('endless')).resolves.toBeNull();
    await expect(submitLeaderboardScore(meta, { board: 'endless', generalId: 'baiqi', score: 1, stars: 0, clearSec: 1 })).resolves.toBe(false);
    expect(() => sendTelemetry(meta, 'battle_end', 1, {})).not.toThrow();
    fetchMock.mockResolvedValueOnce(new Response('bad JSON'));
    await expect(fetchLeaderboard('endless')).resolves.toBeNull();
    fetchMock.mockResolvedValueOnce(Response.json({ ok: true, found: false }));
    await expect(pullCloudSave(meta.playerId)).resolves.toBeNull();
    fetchMock.mockResolvedValueOnce(Response.json({ ok: true, found: true, save: 'invalid' }));
    await expect(pullCloudSave(meta.playerId)).resolves.toBeNull();
  });
});
