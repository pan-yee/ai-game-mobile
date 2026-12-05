import weaponData from '../../data/hero-weapons.json';

export type HeroWeaponId =
  | 'goujian_sword' | 'bronze_ge' | 'qin_crossbow' | 'battle_axe'
  | 'mohist_flame' | 'thunder_scroll' | 'iron_mace' | 'ganjiang_twin';

export interface HeroWeaponSpec {
  id: HeroWeaponId;
  name: string;
  icon: string;
  rarity: '良兵' | '名器' | '绝世' | '神兵';
  shortDesc: string;
  atkMult: number;
  rangeBonus: number;
  rateMult: number;
  critBonus: number;
  cleaveCount: number;
  armorBonus: number;
  projectileStyle: 'slash' | 'bolt' | 'flame' | 'lightning' | 'wave';
  colorHex: number;
}

export const HERO_WEAPONS = weaponData as HeroWeaponSpec[];
export const HERO_WEAPON_MAP = Object.fromEntries(
  HERO_WEAPONS.map(weapon => [weapon.id, weapon])
) as Record<HeroWeaponId, HeroWeaponSpec>;

export const GENERAL_DEFAULT_WEAPONS = {
  baiqi: 'goujian_sword',
  sunbin: 'thunder_scroll',
  limu: 'qin_crossbow'
} as const;

export function isHeroWeaponId(value: unknown): value is HeroWeaponId {
  return typeof value === 'string' && Object.hasOwn(HERO_WEAPON_MAP, value);
}