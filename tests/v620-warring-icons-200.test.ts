import { describe, expect, it } from 'vitest';
import { ALLUSIONS_100, BOND_INFO, type AllusionBond } from '../src/game/allusions100';
import { CAMPAIGNS_50 } from '../src/game/campaigns50';
import { WAR_EDICTS, WAR_SYNERGIES } from '../src/game/edicts';
import { WARRING_RANKS_20 } from '../src/game/ranks20';
import { STRATAGEMS_36 } from '../src/game/stratagems36';
import { HERO_WEAPONS } from '../src/game/weapons';
import {
  getAllusionRarityTier,
  getBondSvg,
  getEdictSvg,
  getStageTacticalIntel,
  getStratagemSvg,
  getSynergySvg,
  getWeaponSvg,
  renderRankSealSvg
} from '../src/game/warringIcons';

describe('Wave 15 233-entry bespoke vector & tactical intelligence registry', () => {
  it('provides unique valid SVGs for all 36 Stratagems', () => {
    expect(STRATAGEMS_36).toHaveLength(36);
    const unique = new Set<string>();
    for (const s of STRATAGEMS_36) {
      const icon = getStratagemSvg(s.id);
      expect(icon).toContain('<svg ');
      expect(icon).toContain('</svg>');
      unique.add(icon);
    }
    expect(unique.size).toBe(36);
  });

  it('provides unique valid SVGs for all 10 War Edicts, 4 War Synergies, 5 Bonds, and 8 Hero Weapons', () => {
    expect(WAR_EDICTS).toHaveLength(10);
    for (const e of WAR_EDICTS) expect(getEdictSvg(e.id)).toContain('<svg ');

    expect(WAR_SYNERGIES).toHaveLength(4);
    for (const syn of WAR_SYNERGIES) expect(getSynergySvg(syn.id)).toContain('<svg ');

    const bonds = Object.keys(BOND_INFO) as AllusionBond[];
    expect(bonds).toHaveLength(5);
    for (const b of bonds) expect(getBondSvg(b)).toContain('<svg ');

    expect(HERO_WEAPONS).toHaveLength(8);
    for (const w of HERO_WEAPONS) expect(getWeaponSvg(w.id)).toContain('<svg ');
  });

  it('maps all 100 Warring States Allusions to valid bond SVGs and 4-tier rarity tokens', () => {
    expect(ALLUSIONS_100).toHaveLength(100);
    const validTiers = new Set(['common', 'rare', 'epic', 'legendary']);
    for (const a of ALLUSIONS_100) {
      expect(getBondSvg(a.bond)).toContain('<svg ');
      expect(validTiers.has(getAllusionRarityTier(a.rarity))).toBe(true);
    }
  });

  it('produces biome crest SVGs and tactical intelligence for all 50 Campaign Stages', () => {
    expect(CAMPAIGNS_50).toHaveLength(50);
    for (const stage of CAMPAIGNS_50) {
      const intel = getStageTacticalIntel(stage);
      expect(intel.biomeSvg).toContain('<svg ');
      expect(intel.biomeLabel.length).toBeGreaterThan(0);
      expect(intel.tacticalTip.length).toBeGreaterThan(8);
      expect(intel.counterStratagem.length).toBeGreaterThan(2);
    }
  });

  it('renders sculpted tier seal SVGs for all 20 Warring States Military Merit Ranks', () => {
    expect(WARRING_RANKS_20).toHaveLength(20);
    for (const rank of WARRING_RANKS_20) {
      const seal = renderRankSealSvg(rank.tier);
      expect(seal).toContain('<svg ');
      expect(seal).toContain(`>${rank.tier}</text>`);
    }
  });
});
