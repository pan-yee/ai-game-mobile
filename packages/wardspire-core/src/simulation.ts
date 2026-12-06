import type { Grid } from "./grid.js";
import {
  createEntityId,
  createPathId,
  type EntityId,
  type IdentifierError,
  type PathId,
} from "./identity.js";
import {
  samplePath,
  type Path,
  type WorldPosition,
} from "./path.js";
import { err, ok, type Result } from "./result.js";

const positiveSafeIntegerBrand: unique symbol = Symbol("PositiveSafeInteger");
type PositiveSafeInteger = number & {
  readonly [positiveSafeIntegerBrand]: true;
};

export interface SpawnEnemyCommand {
  readonly type: "spawn-enemy";
  readonly enemyId: string;
  readonly pathId: string;
  readonly hitPoints: number;
  /** Abstract path-distance units travelled per simulation tick. */
  readonly movementPerTick: number;
}

export interface DamageEnemyCommand {
  readonly type: "damage-enemy";
  readonly enemyId: string;
  readonly amount: number;
}

interface SetEnemySpeedCommand {
  readonly type: "set-enemy-speed";
  readonly enemyId: string;
  readonly speed: number;
}

interface PushEnemyBackCommand {
  readonly type: "push-enemy-back";
  readonly enemyId: string;
  readonly distance: number;
}

export type SimulationCommand = SpawnEnemyCommand | DamageEnemyCommand | SetEnemySpeedCommand | PushEnemyBackCommand;

export type CommandRejectionReason =
  | {
      readonly code: "invalid-command";
    }
  | {
      readonly code: "invalid-enemy-id";
      readonly cause: IdentifierError;
    }
  | {
      readonly code: "invalid-path-id";
      readonly cause: IdentifierError;
    }
  | {
      readonly code: "invalid-hit-points";
      readonly value: number;
    }
  | {
      readonly code: "invalid-movement-per-tick";
      readonly value: number;
    }
  | {
      readonly code: "invalid-damage-amount";
      readonly value: number;
    }
  | {
      readonly code: "path-not-found";
      readonly pathId: PathId;
    }
  | {
      readonly code: "enemy-already-exists";
      readonly enemyId: EntityId;
    }
  | {
      readonly code: "enemy-not-found";
      readonly enemyId: EntityId;
    };

interface TickEvent {
  readonly tick: number;
}

export type SimulationEvent =
  | (TickEvent & {
      readonly type: "command-rejected";
      readonly commandIndex: number;
      readonly commandType: SimulationCommand["type"] | "unknown";
      readonly reason: CommandRejectionReason;
    })
  | (TickEvent & {
      readonly type: "enemy-spawned";
      readonly enemyId: EntityId;
      readonly pathId: PathId;
      readonly position: WorldPosition;
    })
  | (TickEvent & {
      readonly type: "enemy-damaged";
      readonly enemyId: EntityId;
      readonly amount: number;
      readonly remainingHitPoints: number;
    })
  | (TickEvent & {
      readonly type: "enemy-defeated";
      readonly enemyId: EntityId;
    })
  | (TickEvent & {
      readonly type: "enemy-reached-goal";
      readonly enemyId: EntityId;
      readonly pathId: PathId;
      readonly position: WorldPosition;
    });

export interface EnemySnapshot {
  readonly id: EntityId;
  readonly pathId: PathId;
  readonly hitPoints: number;
  readonly movementPerTick: number;
  readonly pathDistance: number;
  readonly position: WorldPosition;
}

export interface SimulationSnapshot {
  readonly tick: number;
  readonly enemies: readonly EnemySnapshot[];
}

export interface SimulationFrame {
  readonly tick: number;
  readonly events: readonly SimulationEvent[];
  readonly snapshot: SimulationSnapshot;
}

export interface SimulationDefinition {
  readonly grid: Grid;
  readonly paths: readonly Path[];
  readonly ticksPerSecond?: number;
}

export type SimulationError =
  | {
      readonly code: "invalid-ticks-per-second";
      readonly value: number;
    }
  | {
      readonly code: "duplicate-path-id";
      readonly pathId: PathId;
    }
  | {
      readonly code: "path-grid-mismatch";
      readonly pathId: PathId;
    };

export type SimulationStepError = {
  readonly code: "tick-overflow";
};

export interface Simulation {
  readonly grid: Grid;
  readonly paths: readonly Path[];
  readonly ticksPerSecond: number;
  readonly tick: number;

  snapshot(): SimulationSnapshot;
  step(
    commands?: readonly SimulationCommand[],
  ): Result<SimulationFrame, SimulationStepError>;
}

interface EnemyState {
  readonly id: EntityId;
  readonly path: Path;
  hitPoints: PositiveSafeInteger;
  readonly movementPerTick: PositiveSafeInteger;
  speedOverride?: number;
  pathDistance: number;
  position: WorldPosition;
}

type ParsedCommand =
  | { readonly ok: true; readonly command: SimulationCommand }
  | {
      readonly ok: false;
      readonly commandType: SimulationCommand["type"] | "unknown";
    };

function isUnknownRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseCommand(value: unknown): ParsedCommand {
  if (!isUnknownRecord(value)) {
    return { ok: false, commandType: "unknown" };
  }

  if (value["type"] === "spawn-enemy") {
    if (
      typeof value["enemyId"] !== "string" ||
      typeof value["pathId"] !== "string" ||
      typeof value["hitPoints"] !== "number" ||
      typeof value["movementPerTick"] !== "number"
    ) {
      return { ok: false, commandType: "spawn-enemy" };
    }

    return {
      ok: true,
      command: {
        type: "spawn-enemy",
        enemyId: value["enemyId"],
        pathId: value["pathId"],
        hitPoints: value["hitPoints"],
        movementPerTick: value["movementPerTick"],
      },
    };
  }

  if (value["type"] === "set-enemy-speed") {
    const { enemyId, speed } = value;
    if (typeof enemyId !== "string" || typeof speed !== "number" || !Number.isSafeInteger(speed) || speed < 0) {
      return { ok: false, commandType: "set-enemy-speed" };
    }
    return { ok: true, command: { type: "set-enemy-speed", enemyId, speed } };
  }

  if (value["type"] === "push-enemy-back") {
    const { enemyId, distance } = value;
    if (typeof enemyId !== "string" || typeof distance !== "number" || !Number.isSafeInteger(distance) || distance < 0) {
      return { ok: false, commandType: "push-enemy-back" };
    }
    return { ok: true, command: { type: "push-enemy-back", enemyId, distance } };
  }

  if (value["type"] === "damage-enemy") {
    if (
      typeof value["enemyId"] !== "string" ||
      typeof value["amount"] !== "number"
    ) {
      return { ok: false, commandType: "damage-enemy" };
    }

    return {
      ok: true,
      command: {
        type: "damage-enemy",
        enemyId: value["enemyId"],
        amount: value["amount"],
      },
    };
  }

  return { ok: false, commandType: "unknown" };
}

function createPositiveSafeInteger(
  value: number,
): PositiveSafeInteger | undefined {
  if (!Number.isSafeInteger(value) || value <= 0) {
    return undefined;
  }

  // The brand is introduced only after positivity and safe-integer checks.
  return value as PositiveSafeInteger;
}

function freezePosition(position: WorldPosition): WorldPosition {
  return Object.freeze({
    x: position.x,
    y: position.y,
    z: position.z,
  });
}

class DeterministicSimulation implements Simulation {
  readonly #pathsById: ReadonlyMap<PathId, Path>;
  readonly #enemies = new Map<EntityId, EnemyState>();
  #tick = 0;

  public constructor(
    public readonly grid: Grid,
    public readonly paths: readonly Path[],
    public readonly ticksPerSecond: number,
    pathsById: ReadonlyMap<PathId, Path>,
  ) {
    this.#pathsById = pathsById;
  }

  public get tick(): number {
    return this.#tick;
  }

  public snapshot(): SimulationSnapshot {
    const enemies = [...this.#enemies.values()]
      // Relational string comparison is locale-independent, so snapshot order
      // does not change with the host's ICU or locale configuration.
      .sort((left, right) =>
        left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
      )
      .map<EnemySnapshot>((enemy) =>
        Object.freeze({
          id: enemy.id,
          pathId: enemy.path.id,
          hitPoints: enemy.hitPoints,
          movementPerTick: enemy.speedOverride ?? enemy.movementPerTick,
          pathDistance: enemy.pathDistance,
          position: freezePosition(enemy.position),
        }),
      );

    return Object.freeze({
      tick: this.#tick,
      enemies: Object.freeze(enemies),
    });
  }

  public step(
    commands: readonly SimulationCommand[] = [],
  ): Result<SimulationFrame, SimulationStepError> {
    if (this.#tick === Number.MAX_SAFE_INTEGER) {
      return err({ code: "tick-overflow" });
    }

    this.#tick += 1;
    const events: SimulationEvent[] = [];

    for (let index = 0; index < commands.length; index += 1) {
      const parsed = parseCommand(commands[index]);
      if (!parsed.ok) {
        events.push(
          Object.freeze({
            type: "command-rejected",
            tick: this.#tick,
            commandIndex: index,
            commandType: parsed.commandType,
            reason: Object.freeze({ code: "invalid-command" }),
          }),
        );
        continue;
      }

      this.#applyCommand(parsed.command, index, events);
    }

    this.#advanceEnemies(events);

    const frame = Object.freeze({
      tick: this.#tick,
      events: Object.freeze(events),
      snapshot: this.snapshot(),
    });

    return ok(frame);
  }

  #reject(
    events: SimulationEvent[],
    commandIndex: number,
    commandType: SimulationCommand["type"],
    reason: CommandRejectionReason,
  ): void {
    events.push(
      Object.freeze({
        type: "command-rejected",
        tick: this.#tick,
        commandIndex,
        commandType,
        reason: Object.freeze(reason),
      }),
    );
  }

  #applyCommand(
    command: SimulationCommand,
    commandIndex: number,
    events: SimulationEvent[],
  ): void {
    switch (command.type) {
      case "spawn-enemy":
        this.#spawnEnemy(command, commandIndex, events);
        return;
      case "set-enemy-speed": {
        const id = createEntityId(command.enemyId);
        const enemy = id.ok ? this.#enemies.get(id.value) : undefined;
        if (enemy) enemy.speedOverride = command.speed;
        return;
      }
      case "push-enemy-back": {
        const id = createEntityId(command.enemyId);
        const enemy = id.ok ? this.#enemies.get(id.value) : undefined;
        if (enemy) {
          enemy.pathDistance = Math.max(0, enemy.pathDistance - command.distance);
          const sampled = samplePath(enemy.path, enemy.pathDistance);
          if (sampled.ok) {
            enemy.position = freezePosition(sampled.value.position);
          }
        }
        return;
      }
      case "damage-enemy":
        this.#damageEnemy(command, commandIndex, events);
        return;
    }
  }

  #spawnEnemy(
    command: SpawnEnemyCommand,
    commandIndex: number,
    events: SimulationEvent[],
  ): void {
    const enemyId = createEntityId(command.enemyId);
    if (!enemyId.ok) {
      this.#reject(events, commandIndex, command.type, {
        code: "invalid-enemy-id",
        cause: enemyId.error,
      });
      return;
    }

    const pathId = createPathId(command.pathId);
    if (!pathId.ok) {
      this.#reject(events, commandIndex, command.type, {
        code: "invalid-path-id",
        cause: pathId.error,
      });
      return;
    }

    const hitPoints = createPositiveSafeInteger(command.hitPoints);
    if (hitPoints === undefined) {
      this.#reject(events, commandIndex, command.type, {
        code: "invalid-hit-points",
        value: command.hitPoints,
      });
      return;
    }

    const movementPerTick = createPositiveSafeInteger(command.movementPerTick);
    if (movementPerTick === undefined) {
      this.#reject(events, commandIndex, command.type, {
        code: "invalid-movement-per-tick",
        value: command.movementPerTick,
      });
      return;
    }

    const path = this.#pathsById.get(pathId.value);
    if (path === undefined) {
      this.#reject(events, commandIndex, command.type, {
        code: "path-not-found",
        pathId: pathId.value,
      });
      return;
    }

    if (this.#enemies.has(enemyId.value)) {
      this.#reject(events, commandIndex, command.type, {
        code: "enemy-already-exists",
        enemyId: enemyId.value,
      });
      return;
    }

    const sampled = samplePath(path, 0);
    if (!sampled.ok) {
      throw new Error("A validated path rejected its origin");
    }

    const position = freezePosition(sampled.value.position);
    this.#enemies.set(enemyId.value, {
      id: enemyId.value,
      path,
      hitPoints,
      movementPerTick,
      pathDistance: 0,
      position,
    });

    events.push(
      Object.freeze({
        type: "enemy-spawned",
        tick: this.#tick,
        enemyId: enemyId.value,
        pathId: path.id,
        position,
      }),
    );
  }

  #damageEnemy(
    command: DamageEnemyCommand,
    commandIndex: number,
    events: SimulationEvent[],
  ): void {
    const enemyId = createEntityId(command.enemyId);
    if (!enemyId.ok) {
      this.#reject(events, commandIndex, command.type, {
        code: "invalid-enemy-id",
        cause: enemyId.error,
      });
      return;
    }

    const amount = createPositiveSafeInteger(command.amount);
    if (amount === undefined) {
      this.#reject(events, commandIndex, command.type, {
        code: "invalid-damage-amount",
        value: command.amount,
      });
      return;
    }

    const enemy = this.#enemies.get(enemyId.value);
    if (enemy === undefined) {
      this.#reject(events, commandIndex, command.type, {
        code: "enemy-not-found",
        enemyId: enemyId.value,
      });
      return;
    }

    const remainingHitPoints = Math.max(0, enemy.hitPoints - amount);
    events.push(
      Object.freeze({
        type: "enemy-damaged",
        tick: this.#tick,
        enemyId: enemy.id,
        amount,
        remainingHitPoints,
      }),
    );

    if (remainingHitPoints === 0) {
      this.#enemies.delete(enemy.id);
      events.push(
        Object.freeze({
          type: "enemy-defeated",
          tick: this.#tick,
          enemyId: enemy.id,
        }),
      );
      return;
    }

    const validatedRemainingHitPoints =
      createPositiveSafeInteger(remainingHitPoints);
    if (validatedRemainingHitPoints === undefined) {
      throw new Error("Remaining hit points invariant was violated");
    }
    enemy.hitPoints = validatedRemainingHitPoints;
  }

  #advanceEnemies(events: SimulationEvent[]): void {
    for (const enemy of [...this.#enemies.values()]) {
      const remainingDistance = enemy.path.totalLength - enemy.pathDistance;
      const speed = enemy.speedOverride ?? enemy.movementPerTick;
      if (speed >= remainingDistance) {
        const sampled = samplePath(enemy.path, enemy.path.totalLength);
        if (!sampled.ok) {
          throw new Error("A validated path rejected its total length");
        }

        this.#enemies.delete(enemy.id);
        events.push(
          Object.freeze({
            type: "enemy-reached-goal",
            tick: this.#tick,
            enemyId: enemy.id,
            pathId: enemy.path.id,
            position: freezePosition(sampled.value.position),
          }),
        );
        continue;
      }

      enemy.pathDistance += speed;
      const sampled = samplePath(enemy.path, enemy.pathDistance);
      if (!sampled.ok) {
        throw new Error("A validated enemy distance was rejected");
      }
      enemy.position = freezePosition(sampled.value.position);
    }
  }
}

export function createSimulation(
  definition: SimulationDefinition,
): Result<Simulation, SimulationError> {
  const ticksPerSecond = definition.ticksPerSecond ?? 20;
  if (!Number.isSafeInteger(ticksPerSecond) || ticksPerSecond <= 0) {
    return err({ code: "invalid-ticks-per-second", value: ticksPerSecond });
  }

  const pathsById = new Map<PathId, Path>();
  for (const path of definition.paths) {
    if (path.grid !== definition.grid) {
      return err({ code: "path-grid-mismatch", pathId: path.id });
    }

    if (pathsById.has(path.id)) {
      return err({ code: "duplicate-path-id", pathId: path.id });
    }

    pathsById.set(path.id, path);
  }

  return ok(
    new DeterministicSimulation(
      definition.grid,
      Object.freeze([...definition.paths]),
      ticksPerSecond,
      pathsById,
    ),
  );
}
