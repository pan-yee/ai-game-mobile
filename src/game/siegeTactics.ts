import cards from '../../data/siege-tactics.json';

export type TacticDoctrine = 'siege' | 'defense';
export interface SiegeTactic {
  id: string;
  name: string;
  icon: string;
  cost: number;
  cooldown: number;
  description: string;
  doctrine: TacticDoctrine;
}

export const SIEGE_TACTICS = cards as readonly SiegeTactic[];
export const SIEGE_TACTIC_MAP: Partial<Record<string, SiegeTactic>> = Object.assign(
  Object.create(null), Object.fromEntries(SIEGE_TACTICS.map(card => [card.id, card]))
);

export interface SiegePoint { x: number; z: number; y?: number }
export interface SiegeVfxEvent {
  burningBoulders?: boolean;
  kind: 'arrow' | 'trebuchet' | 'logs' | 'oil' | 'breach' | 'collapse' | 'flood' | 'smoke' | 'horn' | 'traps' | 'morale' | 'barrier' | 'tunnel' | 'oxen' | 'caltrops' | 'fire_field';
  radius?: number;
  from: SiegePoint;
  to?: SiegePoint;
  count?: number;
  road?: readonly SiegePoint[];
}
