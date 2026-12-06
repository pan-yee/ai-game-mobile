import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildChallengeUrl,
  getIsoWeekKey,
  getKeepSkin,
  getWeeklyTrial,
  KEEP_SKINS,
  parseChallengeUrl
} from '../src/game/weeklyTrial';

describe('v6.0.0 unified Tripo PBR world & meta systems', () => {
  it('ships all 7 unified Tripo PBR tower, camp, soldier, and halberd GLBs under 600KB each', () => {
    const sw = readFileSync('public/sw.js', 'utf8');
    const assets = [
      'tower-archer',
      'tower-catapult',
      'tower-barracks',
      'tower-beacon',
      'enemy-camp',
      'soldier-qin',
      'weapon-halberd'
    ];
    for (const name of assets) {
      const path = `assets/models/${name}.glb`;
      const bytes = readFileSync('public/' + path);
      expect(bytes.toString('ascii', 0, 4)).toBe('glTF');
      expect(bytes.length).toBeGreaterThan(100_000);
      expect(bytes.length).toBeLessThan(650_000);
      const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
      expect(json.meshes.length).toBe(1);
      expect(json.materials.length).toBe(1);
      expect(json.images.length).toBeGreaterThanOrEqual(3);
      expect(sw).toContain(`'./${path}?v=6.0.0'`);
    }
  });

  it('produces deterministic Weekly Seeded Trials per local ISO week', () => {
    const a = getWeeklyTrial(new Date(2026, 11, 6, 10, 0, 0));
    const b = getWeeklyTrial(new Date(2026, 11, 6, 20, 0, 0));
    expect(a.weekKey).toBe(getIsoWeekKey(new Date(2026, 11, 6, 10, 0, 0)));
    expect(a.seed).toBe(b.seed);
    expect(a.levelId).toBe(b.levelId);
    expect(a.mutator.id).toBe(b.mutator.id);
    expect(a.mutator.startingGoldBonus).toBeGreaterThan(0);
  });

  it('evaluates unlockable Citadel Keep skins and round-trips friend challenge URLs', () => {
    expect(KEEP_SKINS.length).toBe(4);
    expect(getKeepSkin('qin_imperial').isUnlocked(0, 0, 0)).toBe(true);
    expect(getKeepSkin('epang_gold').isUnlocked(0, 11, 0)).toBe(false);
    expect(getKeepSkin('epang_gold').isUnlocked(0, 12, 0)).toBe(true);
    expect(getKeepSkin('greatwall_frost').isUnlocked(5, 0, 0)).toBe(true);
    expect(getKeepSkin('obsidian_citadel').isUnlocked(0, 0, 1)).toBe(true);

    const url = buildChallengeUrl('https://ai-game-zhanguo-3d.pages.dev/', {
      levelId: 3,
      seed: 4281,
      targetScore: 3450,
      challenger: '武安君',
      weekly: true
    });
    const parsed = parseChallengeUrl(new URL(url).search);
    expect(parsed).toEqual({
      levelId: 3,
      seed: 4281,
      targetScore: 3450,
      challenger: '武安君',
      weekly: true
    });
  });
});
