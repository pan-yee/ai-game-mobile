import { describe, expect, it } from "vitest";

import {
  createGrid,
  createPath,
  createSimulation,
  type Result,
  type Simulation,
  type SimulationCommand,
  type SimulationFrame,
} from "../src/index.js";

function valueOf<T, E>(result: Result<T, E>): T {
  expect(result.ok).toBe(true);
  if (!result.ok) {
    throw new Error(`Expected success, received ${JSON.stringify(result.error)}`);
  }
  return result.value;
}

function makeSimulation(): Simulation {
  const grid = valueOf(
    createGrid({
      width: 3,
      height: 1,
      elevations: [0, 1, 0],
    }),
  );
  const path = valueOf(
    createPath(grid, {
      id: "lane-a",
      cells: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 2, y: 0 },
      ],
    }),
  );

  return valueOf(
    createSimulation({
      grid,
      paths: [path],
      ticksPerSecond: 20,
    }),
  );
}

function step(
  simulation: Simulation,
  commands: readonly SimulationCommand[] = [],
): SimulationFrame {
  return valueOf(simulation.step(commands));
}

describe("simulation", () => {
  it("spawns, moves, damages, and removes enemies at fixed-tick boundaries", () => {
    const simulation = makeSimulation();

    const spawned = step(simulation, [
      {
        type: "spawn-enemy",
        enemyId: "slime-1",
        pathId: "lane-a",
        hitPoints: 10,
        movementPerTick: 250,
      },
    ]);

    expect(spawned.tick).toBe(1);
    expect(spawned.events.map((event) => event.type)).toEqual([
      "enemy-spawned",
    ]);
    expect(spawned.snapshot.enemies[0]).toMatchObject({
      id: "slime-1",
      pathDistance: 250,
      position: { x: 0.25, y: 0, z: 0.25 },
    });

    const damaged = step(simulation, [
      { type: "damage-enemy", enemyId: "slime-1", amount: 3 },
    ]);
    expect(damaged.events).toMatchObject([
      {
        type: "enemy-damaged",
        enemyId: "slime-1",
        remainingHitPoints: 7,
      },
    ]);
    expect(damaged.snapshot.enemies[0]).toMatchObject({
      hitPoints: 7,
      pathDistance: 500,
    });

    for (let tick = 0; tick < 5; tick += 1) {
      step(simulation);
    }
    const reachedGoal = step(simulation);

    expect(reachedGoal.events).toMatchObject([
      {
        type: "enemy-reached-goal",
        enemyId: "slime-1",
        pathId: "lane-a",
        position: { x: 2, y: 0, z: 0 },
      },
    ]);
    expect(reachedGoal.snapshot.enemies).toEqual([]);
  });

  it("makes command failures explicit without corrupting state", () => {
    const simulation = makeSimulation();

    const frame = step(simulation, [
      {
        type: "spawn-enemy",
        enemyId: "bad-speed",
        pathId: "lane-a",
        hitPoints: 10,
        movementPerTick: 0,
      },
      { type: "damage-enemy", enemyId: "missing", amount: 2 },
    ]);

    expect(frame.events).toMatchObject([
      {
        type: "command-rejected",
        commandIndex: 0,
        reason: { code: "invalid-movement-per-tick", value: 0 },
      },
      {
        type: "command-rejected",
        commandIndex: 1,
        reason: { code: "enemy-not-found", enemyId: "missing" },
      },
    ]);
    expect(frame.snapshot.enemies).toEqual([]);
  });

  it("removes a defeated enemy before movement in the same tick", () => {
    const simulation = makeSimulation();
    step(simulation, [
      {
        type: "spawn-enemy",
        enemyId: "slime-1",
        pathId: "lane-a",
        hitPoints: 2,
        movementPerTick: 250,
      },
    ]);

    const defeated = step(simulation, [
      { type: "damage-enemy", enemyId: "slime-1", amount: 2 },
    ]);

    expect(defeated.events.map((event) => event.type)).toEqual([
      "enemy-damaged",
      "enemy-defeated",
    ]);
    expect(defeated.snapshot.enemies).toEqual([]);
  });

  it("produces identical frames for identical command streams", () => {
    const left = makeSimulation();
    const right = makeSimulation();
    const commandStream: readonly (readonly SimulationCommand[])[] = [
      [
        {
          type: "spawn-enemy",
          enemyId: "slime-1",
          pathId: "lane-a",
          hitPoints: 5,
          movementPerTick: 333,
        },
      ],
      [],
      [{ type: "damage-enemy", enemyId: "slime-1", amount: 1 }],
      [],
    ];

    const leftFrames = commandStream.map((commands) => step(left, commands));
    const rightFrames = commandStream.map((commands) => step(right, commands));

    expect(leftFrames).toEqual(rightFrames);
  });
});
