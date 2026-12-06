import { describe, expect, it } from 'vitest';
import { ALLUSIONS_100 } from '../src/game/allusions100';
import { CAMPAIGNS_50 } from '../src/game/campaigns50';
import { DAILY_QUESTS, WARRING_RELICS } from '../src/game/retention';
import { ACHIEVEMENTS, TECH_CONFIG } from '../src/game/storage';
import { STRATAGEMS_36 } from '../src/game/stratagems36';
import { KEEP_SKINS } from '../src/game/weeklyTrial';
import {
  getAchievementSvg,
  getAllusionStatChips,
  getKeepSkinSvg,
  getQuestSvg,
  getRelicSvg,
  getStageTelemetryPills,
  getStratagemRoleBadge,
  getTechSvg
} from '../src/game/warringCatalogMeta';

describe('Wave 16 226-entry catalog enrichment registry', () => {
  it('provides unique valid SVGs for all 16 Warring Relics', () => {
    expect(WARRING_RELICS).toHaveLength(16);
    const unique = new Set<string>();
    for (const r of WARRING_RELICS) {
      const icon = getRelicSvg(r.id);
      expect(icon).toContain('<svg ');
      unique.add(icon);
    }
    expect(unique.size).toBe(16);
  });

  it('provides unique valid SVGs for all 33 Achievements, 4 Tech Trees, 4 Keep Skins, and 7 Daily Quests', () => {
    expect(ACHIEVEMENTS).toHaveLength(33);
    const achSet = new Set(ACHIEVEMENTS.map(a => getAchievementSvg(a.id)));
    expect(achSet.size).toBe(33);

    expect(TECH_CONFIG).toHaveLength(4);
    const techSet = new Set(TECH_CONFIG.map(t => getTechSvg(t.key)));
    expect(techSet.size).toBe(4);

    expect(KEEP_SKINS).toHaveLength(4);
    const skinSet = new Set(KEEP_SKINS.map(s => getKeepSkinSvg(s.id)));
    expect(skinSet.size).toBe(4);

    expect(DAILY_QUESTS).toHaveLength(7);
    for (const q of DAILY_QUESTS) expect(getQuestSvg(q.id)).toContain('<svg ');
  });

  it('provides tactical role badges for all 36 Stratagems', () => {
    expect(STRATAGEMS_36).toHaveLength(36);
    for (const s of STRATAGEMS_36) {
      const role = getStratagemRoleBadge(s.effectKind);
      expect(role.label.length).toBeGreaterThan(2);
      expect(role.tone.length).toBeGreaterThan(2);
    }
  });

  it('generates structured stat chips for all 100 Allusions', () => {
    expect(ALLUSIONS_100).toHaveLength(100);
    for (const a of ALLUSIONS_100) {
      const chips = getAllusionStatChips(a.mod);
      expect(chips.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('generates threat & reward telemetry pills for all 50 Campaign Stages', () => {
    expect(CAMPAIGNS_50).toHaveLength(50);
    for (const st of CAMPAIGNS_50) {
      const t = getStageTelemetryPills(st);
      expect(t.startGoldLabel).toContain(String(st.startGold));
      expect(t.rewardJadeLabel).toContain(String(st.rewardJade));
      expect(t.highGroundLabel).toContain('高台');
      expect(t.garrisonLabel.length).toBeGreaterThan(4);
    }
  });
});
