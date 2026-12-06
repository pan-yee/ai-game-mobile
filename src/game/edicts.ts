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

export const WAR_EDICTS = data as readonly WarEdict[];
