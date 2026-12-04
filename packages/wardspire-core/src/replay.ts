import { err, ok, type Result } from "./result.js";
import {
  createSimulation,
  type SimulationCommand,
  type SimulationDefinition,
  type SimulationError,
  type SimulationSnapshot,
  type SimulationStepError,
} from "./simulation.js";

export interface ReplayTickEntry {
  readonly tick: number;
  readonly commands: readonly SimulationCommand[];
}

export interface ReplayLog {
  readonly version: 1;
  readonly ticksPerSecond: number;
  readonly totalTicks: number;
  readonly entries: readonly ReplayTickEntry[];
}

export class ReplayRecorder {
  readonly #ticksPerSecond: number;
  readonly #entries: ReplayTickEntry[] = [];
  #totalTicks = 0;

  public constructor(ticksPerSecond = 20) {
    this.#ticksPerSecond = ticksPerSecond;
  }

  public recordTick(tick: number, commands: readonly SimulationCommand[]): void {
    this.#totalTicks = Math.max(this.#totalTicks, tick);
    if (commands.length > 0) {
      this.#entries.push(
        Object.freeze({
          tick,
          commands: Object.freeze([...commands]),
        }),
      );
    }
  }

  public exportLog(): ReplayLog {
    return Object.freeze({
      version: 1,
      ticksPerSecond: this.#ticksPerSecond,
      totalTicks: this.#totalTicks,
      entries: Object.freeze([...this.#entries]),
    });
  }
}

export type ReplayError = SimulationError | SimulationStepError;

/**
 * Replays a recorded Wardspire command log from tick 0 to totalTicks,
 * guaranteeing bit-identical deterministic final SimulationSnapshot.
 */
export function replaySimulation(
  definition: SimulationDefinition,
  log: ReplayLog,
): Result<SimulationSnapshot, ReplayError> {
  const simRes = createSimulation({
    ...definition,
    ticksPerSecond: log.ticksPerSecond,
  });
  if (!simRes.ok) {
    return err(simRes.error);
  }

  const byTick = new Map<number, readonly SimulationCommand[]>();
  for (const entry of log.entries) {
    byTick.set(entry.tick, entry.commands);
  }

  const sim = simRes.value;
  for (let tick = 1; tick <= log.totalTicks; tick += 1) {
    const stepRes = sim.step(byTick.get(tick) ?? []);
    if (!stepRes.ok) {
      return err(stepRes.error);
    }
  }

  return ok(sim.snapshot());
}
