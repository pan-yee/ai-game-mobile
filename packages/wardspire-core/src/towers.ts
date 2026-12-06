import type { CellAddress, Grid, GridCell } from "./grid.js";
import {
  createEntityId,
  type EntityId,
  type IdentifierError,
} from "./identity.js";
import type { WorldPosition } from "./path.js";
import { err, ok, type Result } from "./result.js";
import type { DamageEnemyCommand, EnemySnapshot } from "./simulation.js";
import { SpatialHashGrid } from "./spatialHash.js";

type IndexedTowerTarget = { x: number; z: number; candidate: TowerTargetCandidate; order: number };

export type GridTowerKind = "crossbow" | "catapult" | "beacon";

export type TargetingMode = "first" | "strongest" | "weakest" | "closest";

export interface ElevationAdvantage {
  readonly deltaZ: number;
  readonly rangeMultiplier: number;
  readonly damageMultiplier: number;
}

export interface GridTowerSpec {
  readonly id: string;
  readonly owner: string;
  readonly kind: GridTowerKind;
  readonly cell: CellAddress;
  readonly level?: number;
  readonly targeting?: TargetingMode;
}

export interface GridTowerSnapshot {
  readonly id: EntityId;
  readonly owner: string;
  readonly kind: GridTowerKind;
  readonly cell: GridCell;
  readonly level: number;
  readonly targeting: TargetingMode;
  readonly cooldownTicks: number;
  readonly baseRangeCells: number;
  readonly totalKills: number;
}

export interface TowerAttackEvent {
  readonly tick: number;
  readonly towerId: EntityId;
  readonly owner: string;
  readonly kind: GridTowerKind;
  readonly level: number;
  readonly from: WorldPosition;
  readonly targetId: EntityId;
  readonly hitEnemyIds: readonly EntityId[];
  readonly targetPosition: WorldPosition;
  readonly damage: number;
  readonly splashRadiusCells: number;
  readonly slowTicks: number;
  readonly burnTicks: number;
  readonly elevationBonus: ElevationAdvantage;
}

export type TowerError =
  | { readonly code: "invalid-tower-id"; readonly cause: IdentifierError }
  | { readonly code: "cell-out-of-bounds"; readonly cell: CellAddress }
  | { readonly code: "tower-already-exists"; readonly towerId: EntityId }
  | { readonly code: "cell-occupied"; readonly cell: CellAddress }
  | { readonly code: "tower-not-found"; readonly towerId: EntityId }
  | { readonly code: "tower-max-level"; readonly towerId: EntityId; readonly maxLevel: number };

export interface TowerTargetCandidate {
  readonly enemy: EnemySnapshot;
  readonly faction: string;
  readonly hostileTo: (owner: string) => boolean;
}

export interface TowerTickModifiers {
  readonly rangeMult?: number;
  readonly rateMult?: number;
  readonly damageMult?: number;
  readonly extraBolts?: number;
  readonly splashMult?: number;
  readonly beaconSplashMult?: number;
  readonly splitBolts?: number;
  readonly onDamage?: (kind: GridTowerKind, enemyId: EntityId, damage: number) => number;
}

export const MAX_GRID_TOWER_LEVEL = 3;

export interface GridTowerBaseStat {
  readonly rangeCells: number;
  readonly damage: number;
  readonly damagePerLevel: number;
  readonly cooldownTicks: number;
  readonly splashCells: number;
  readonly slowTicks: number;
  readonly burnTicks: number;
}

export const TOWER_BASE_STATS: Readonly<Record<GridTowerKind, GridTowerBaseStat>> = {
  crossbow: {
    rangeCells: 4.5,
    damage: 14,
    damagePerLevel: 6,
    cooldownTicks: 14, // 0.7s @ 20Hz
    splashCells: 0,
    slowTicks: 0,
    burnTicks: 0,
  },
  catapult: {
    rangeCells: 6.0,
    damage: 34,
    damagePerLevel: 14,
    cooldownTicks: 40, // 2.0s @ 20Hz
    splashCells: 1.7,
    slowTicks: 0,
    burnTicks: 40,
  },
  beacon: {
    rangeCells: 4.8,
    damage: 11,
    damagePerLevel: 5,
    cooldownTicks: 24, // 1.2s @ 20Hz
    splashCells: 2.0,
    slowTicks: 50, // 2.5s slow aura
    burnTicks: 30, // 1.5s base burn (#049)
  },
};

/**
 * Pure elevation combat math leveraging Wardspire's discrete GridCell.z height.
 * High ground ("居高临下") grants range & damage bonuses; low ground suffers slight range loss.
 */
export function computeElevationAdvantage(
  towerZ: number,
  targetZ: number,
): ElevationAdvantage {
  const deltaZ = towerZ - targetZ;
  if (deltaZ > 0) {
    return Object.freeze({
      deltaZ,
      rangeMultiplier: Math.min(1.36, 1 + deltaZ * 0.14),
      damageMultiplier: Math.min(1.35, 1 + deltaZ * 0.15),
    });
  }
  if (deltaZ < 0) {
    return Object.freeze({
      deltaZ,
      rangeMultiplier: Math.max(0.84, 1 + deltaZ * 0.08),
      damageMultiplier: 1,
    });
  }
  return Object.freeze({
    deltaZ: 0,
    rangeMultiplier: 1,
    damageMultiplier: 1,
  });
}

interface MutableGridTower {
  readonly id: EntityId;
  owner: string;
  readonly kind: GridTowerKind;
  readonly cell: GridCell;
  level: number;
  targeting: TargetingMode;
  cooldownTicks: number;
  totalKills: number;
}

function cellKey(cell: CellAddress): string {
  return `${cell.x},${cell.y}`;
}

export class WardspireTowerManager {
  readonly #grid: Grid;
  readonly #towers = new Map<EntityId, MutableGridTower>();
  readonly #occupiedCells = new Map<string, EntityId>();
  readonly #targetGrid = new SpatialHashGrid<IndexedTowerTarget>(4);
  readonly #targetScratch: IndexedTowerTarget[] = [];

  public get size(): number {
    return this.#towers.size;
  }

  public constructor(grid: Grid) {
    this.#grid = grid;
  }

  public deploy(spec: GridTowerSpec): Result<GridTowerSnapshot, TowerError> {
    const idRes = createEntityId(spec.id);
    if (!idRes.ok) {
      return err({ code: "invalid-tower-id", cause: idRes.error });
    }
    const cell = this.#grid.cellAt(spec.cell);
    if (!cell) {
      return err({ code: "cell-out-of-bounds", cell: spec.cell });
    }
    if (this.#towers.has(idRes.value)) {
      return err({ code: "tower-already-exists", towerId: idRes.value });
    }
    const key = cellKey(cell);
    if (this.#occupiedCells.has(key)) {
      return err({ code: "cell-occupied", cell });
    }

    const level = Math.max(1, Math.min(MAX_GRID_TOWER_LEVEL, spec.level ?? 1));
    const tower: MutableGridTower = {
      id: idRes.value,
      owner: spec.owner,
      kind: spec.kind,
      cell,
      level,
      targeting: spec.targeting ?? "first",
      cooldownTicks: 2,
      totalKills: 0,
    };
    this.#towers.set(tower.id, tower);
    this.#occupiedCells.set(key, tower.id);
    return ok(this.#toSnapshot(tower));
  }

  public remove(towerId: string): boolean {
    const id = createEntityId(towerId);
    if (!id.ok) return false;
    const tower = this.#towers.get(id.value);
    if (!tower) return false;
    this.#occupiedCells.delete(cellKey(tower.cell));
    return this.#towers.delete(tower.id);
  }

  public upgrade(towerIdRaw: string): Result<GridTowerSnapshot, TowerError> {
    const idRes = createEntityId(towerIdRaw);
    if (!idRes.ok) {
      return err({ code: "invalid-tower-id", cause: idRes.error });
    }
    const tower = this.#towers.get(idRes.value);
    if (!tower) {
      return err({ code: "tower-not-found", towerId: idRes.value });
    }
    if (tower.level >= MAX_GRID_TOWER_LEVEL) {
      return err({
        code: "tower-max-level",
        towerId: tower.id,
        maxLevel: MAX_GRID_TOWER_LEVEL,
      });
    }
    tower.level += 1;
    return ok(this.#toSnapshot(tower));
  }

  public setOwner(towerIdRaw: string, newOwner: string): void {
    const idRes = createEntityId(towerIdRaw);
    if (!idRes.ok) return;
    const tower = this.#towers.get(idRes.value);
    if (tower) tower.owner = newOwner;
  }

  public setTargeting(towerIdRaw: string, mode: TargetingMode): boolean {
    const idRes = createEntityId(towerIdRaw);
    if (!idRes.ok) return false;
    const tower = this.#towers.get(idRes.value);
    if (!tower) return false;
    tower.targeting = mode;
    return true;
  }

  public recordKill(towerIdRaw: string): void {
    const idRes = createEntityId(towerIdRaw);
    if (!idRes.ok) return;
    const tower = this.#towers.get(idRes.value);
    if (tower) tower.totalKills += 1;
  }

  public getAtCell(cell: CellAddress): GridTowerSnapshot | undefined {
    const id = this.#occupiedCells.get(cellKey(cell));
    if (!id) return undefined;
    const t = this.#towers.get(id);
    return t ? this.#toSnapshot(t) : undefined;
  }

  public snapshot(): readonly GridTowerSnapshot[] {
    return Object.freeze(
      [...this.#towers.values()]
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .map((t) => this.#toSnapshot(t)),
    );
  }

  /**
   * Advances all deployed Wardspire grid towers by 1 deterministic tick,
   * returning both visual attack events and validated DamageEnemyCommands
   * to be applied on the next Wardspire Simulation.step().
   */
  public stepTick(
    tick: number,
    candidates: readonly TowerTargetCandidate[],
    modifiersByOwner?: (owner: string, tower: Pick<GridTowerSnapshot, 'id'>) => TowerTickModifiers,
    cooldownSpeed?: (towerId: EntityId) => number,
  ): {
    readonly commands: readonly DamageEnemyCommand[];
    readonly attacks: readonly TowerAttackEvent[];
  } {
    const commands: DamageEnemyCommand[] = [];
    const attacks: TowerAttackEvent[] = [];
    const grid = this.#targetGrid;
    grid.clear();
    this.#targetScratch.length = 0;
    if (this.#towers.size === 0) return { commands, attacks };
    candidates.forEach((candidate, order) => grid.insert({
      x: candidate.enemy.position.x, z: candidate.enemy.position.y, candidate, order
    }));

    for (const tower of this.#towers.values()) {
      const speed = cooldownSpeed?.(tower.id) ?? 1;
      if (speed <= 0) continue;
      if (tower.cooldownTicks > 0) {
        tower.cooldownTicks = Math.max(0, tower.cooldownTicks - speed);
        continue;
      }

      const base = TOWER_BASE_STATS[tower.kind];
      const mods = modifiersByOwner?.(tower.owner, tower) ?? {};
      const rangeMult = mods.rangeMult ?? 1;
      const rateMult = mods.rateMult ?? 1;
      const damageMult = mods.damageMult ?? 1;
      const splashMult = mods.splashMult ?? 1;

      const baseRange = (base.rangeCells + (tower.level - 1) * 0.65) * rangeMult;

      // Filter hostiles within elevation-adjusted range
      const inRange: Array<{
        candidate: TowerTargetCandidate;
        dist: number;
        elev: ElevationAdvantage;
      }> = [];

      const local = grid.queryRadius(tower.cell.x, tower.cell.y, baseRange * 1.36, this.#targetScratch);
      local.sort((a, b) => a.order - b.order);
      for (const { candidate: c } of local) {
        if (!c.hostileTo(tower.owner)) continue;
        const elev = computeElevationAdvantage(tower.cell.z, c.enemy.position.z);
        const effRange = baseRange * elev.rangeMultiplier;
        const d = Math.hypot(
          c.enemy.position.x - tower.cell.x,
          c.enemy.position.y - tower.cell.y,
        );
        if (d <= effRange) {
          inRange.push({ candidate: c, dist: d, elev });
        }
      }

      if (inRange.length === 0) continue;

      // Select target deterministically
      inRange.sort((a, b) => {
        if (tower.targeting === "strongest") {
          return b.candidate.enemy.hitPoints - a.candidate.enemy.hitPoints;
        }
        if (tower.targeting === "weakest") {
          return a.candidate.enemy.hitPoints - b.candidate.enemy.hitPoints;
        }
        if (tower.targeting === "closest") {
          return a.dist - b.dist;
        }
        return b.candidate.enemy.pathDistance - a.candidate.enemy.pathDistance;
      });

      const shots =
        tower.kind === "crossbow"
          ? tower.level + (mods.extraBolts ?? 0)
          : 1;

      const emitShot = (
        picked: (typeof inRange)[number],
        damageScale = 1,
      ): void => {
        const rawDmg =
          (base.damage + (tower.level - 1) * base.damagePerLevel) *
          picked.elev.damageMultiplier *
          damageMult *
          damageScale;
        const damage = Math.max(1, Math.round(rawDmg));
        const splashRadiusCells =
          base.splashCells > 0
            ? (base.splashCells + (tower.level - 1) * 0.32) * splashMult * (tower.kind === "beacon" ? mods.beaconSplashMult ?? 1 : 1)
            : 0;

        const hitEnemyIds: EntityId[] = [];

        // Apply direct or splash DamageEnemyCommands into Wardspire Simulation
        if (splashRadiusCells > 0) {
          const position = picked.candidate.enemy.position;
          const splash = grid.queryRadius(position.x, position.y, splashRadiusCells, this.#targetScratch);
          splash.sort((a, b) => a.order - b.order);
          for (const { candidate: other } of splash) {
            if (!other.hostileTo(tower.owner)) continue;
            const sd = Math.hypot(
              other.enemy.position.x - picked.candidate.enemy.position.x,
              other.enemy.position.y - picked.candidate.enemy.position.y,
            );
            if (sd <= splashRadiusCells) {
              const falloff = 1 - (sd / splashRadiusCells) * 0.35;
              hitEnemyIds.push(other.enemy.id);
              commands.push({
                type: "damage-enemy",
                enemyId: other.enemy.id,
                amount: mods.onDamage?.(tower.kind, other.enemy.id, Math.max(1, Math.round(damage * falloff))) ?? Math.max(1, Math.round(damage * falloff)),
              });
            }
          }
          if (hitEnemyIds.length === 0) {
            hitEnemyIds.push(picked.candidate.enemy.id);
          }
        } else {
          hitEnemyIds.push(picked.candidate.enemy.id);
          commands.push({
            type: "damage-enemy",
            enemyId: picked.candidate.enemy.id,
            amount: mods.onDamage?.(tower.kind, picked.candidate.enemy.id, damage) ?? damage,
          });
        }

        attacks.push(
          Object.freeze({
            tick,
            towerId: tower.id,
            owner: tower.owner,
            kind: tower.kind,
            level: tower.level,
            from: Object.freeze({
              x: tower.cell.x,
              y: tower.cell.y,
              z: tower.cell.z,
            }),
            targetId: picked.candidate.enemy.id,
            hitEnemyIds: Object.freeze(hitEnemyIds),
            targetPosition: picked.candidate.enemy.position,
            damage,
            splashRadiusCells,
            slowTicks: base.slowTicks > 0 ? base.slowTicks + (tower.level - 1) * 14 : 0,
            burnTicks: base.burnTicks > 0 ? base.burnTicks + (tower.level - 1) * 15 : 0,
            elevationBonus: picked.elev,
          }),
        );
      };

      const hitPrimaryIds = new Set<EntityId>();
      for (let s = 0; s < shots; s += 1) {
        const picked = inRange[s % inRange.length];
        if (!picked) break;
        hitPrimaryIds.add(picked.candidate.enemy.id);
        emitShot(picked, 1);
      }

      // Crossbow splitBolts (#050): bounce up to splitBolts nearby enemies within 3 cells
      // of the primary target; if alone (e.g. Boss), fire a 50% damage bonus follow-up bolt!
      const splitCount = tower.kind === "crossbow" ? Math.max(0, mods.splitBolts ?? 0) : 0;
      if (splitCount > 0 && inRange[0]) {
        const primary = inRange[0];
        const pPos = primary.candidate.enemy.position;
        const nearby = grid.queryRadius(pPos.x, pPos.y, 3, this.#targetScratch);
        nearby.sort((a, b) => a.order - b.order);
        const bounceTargets: Array<(typeof inRange)[number]> = [];
        const usedIds = new Set<EntityId>(hitPrimaryIds);
        for (const { candidate: c } of nearby) {
          if (bounceTargets.length >= splitCount) break;
          if (!c.hostileTo(tower.owner) || usedIds.has(c.enemy.id)) continue;
          const d = Math.hypot(c.enemy.position.x - pPos.x, c.enemy.position.y - pPos.y);
          if (d <= 3) {
            usedIds.add(c.enemy.id);
            bounceTargets.push({
              candidate: c,
              dist: Math.hypot(c.enemy.position.x - tower.cell.x, c.enemy.position.y - tower.cell.y),
              elev: computeElevationAdvantage(tower.cell.z, c.enemy.position.z),
            });
          }
        }
        // Fallback to any other in-range enemy if fewer than splitCount nearby
        if (bounceTargets.length < splitCount) {
          for (const entry of inRange) {
            if (bounceTargets.length >= splitCount) break;
            if (usedIds.has(entry.candidate.enemy.id)) continue;
            usedIds.add(entry.candidate.enemy.id);
            bounceTargets.push(entry);
          }
        }
        if (bounceTargets.length > 0) {
          for (const bTarget of bounceTargets) {
            emitShot(bTarget, 0.85);
          }
        } else {
          // Primary target is alone (e.g. Boss fight): fire a 50% damage follow-up bolt!
          emitShot(primary, 0.5);
        }
      }

      const baseCd = Math.max(
        5,
        Math.round((base.cooldownTicks - (tower.level - 1) * 2) / Math.max(0.25, rateMult)),
      );
      tower.cooldownTicks = baseCd;
    }

    return { commands, attacks };
  }

  #toSnapshot(t: MutableGridTower): GridTowerSnapshot {
    const base = TOWER_BASE_STATS[t.kind];
    return Object.freeze({
      id: t.id,
      owner: t.owner,
      kind: t.kind,
      cell: t.cell,
      level: t.level,
      targeting: t.targeting,
      cooldownTicks: t.cooldownTicks,
      baseRangeCells: base.rangeCells + (t.level - 1) * 0.65,
      totalKills: t.totalKills,
    });
  }
}
