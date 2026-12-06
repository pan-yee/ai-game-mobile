import data from '../../data/war-edicts.json';

export type WarEdictId =
  | 'split_crossbow'
  | 'wildfire_beacon'
  | 'shatter_catapult'
  | 'baiqi_frenzy'
  | 'iron_vanguard'
  | 'gold_harvest'
  | 'stratagem_master'
  | 'oil_inferno'
  | 'cavalry_trample'
  | 'keep_aegis';

export interface WarEdict {
  id: WarEdictId;
  name: string;
  rarity: 'rare' | 'epic' | 'legendary';
  icon: string;
  summary: string;
  tag: string;
}

export const WAR_EDICTS = data.edicts as readonly WarEdict[];

export type WarSynergyId =
  | 'fire_arrow_rain'
  | 'meteor_apocalypse'
  | 'blood_asura'
  | 'imperial_aegis'
  | 'wealth_and_guile';

export interface WarSynergy {
  id: WarSynergyId;
  name: string;
  icon: string;
  rarity: 'legendary';
  pair: readonly [WarEdictId, WarEdictId];
  summary: string;
}

export const WAR_SYNERGIES = data.synergies.map(({ pair, ...entry }): WarSynergy => ({
  ...entry, id: entry.id as WarSynergyId, rarity: 'legendary',
  pair: [pair[0] as WarEdictId, pair[1] as WarEdictId]
}));

export function previewWarSynergy(owned: ReadonlySet<WarEdictId>, choice: WarEdictId): WarSynergy | undefined {
  return WAR_SYNERGIES.find(entry => entry.pair.includes(choice) &&
    entry.pair.every(id => id === choice || owned.has(id)));
}
