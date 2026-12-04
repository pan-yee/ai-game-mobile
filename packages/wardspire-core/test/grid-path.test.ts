import { describe, expect, it } from "vitest";

import {
  createGrid,
  createPath,
  samplePath,
  type Result,
} from "../src/index.js";

function valueOf<T, E>(result: Result<T, E>): T {
  expect(result.ok).toBe(true);
  if (!result.ok) {
    throw new Error(`Expected success, received ${JSON.stringify(result.error)}`);
  }
  return result.value;
}

describe("grid", () => {
  it("maps row-major elevations to immutable logical cells", () => {
    const grid = valueOf(
      createGrid({
        width: 3,
        height: 2,
        elevations: [0, 1, 2, 3, 4, 5],
      }),
    );

    expect(grid.cellAt({ x: 2, y: 1 })).toEqual({ x: 2, y: 1, z: 5 });
    expect(grid.cellAt({ x: 3, y: 1 })).toBeUndefined();
    expect(Object.isFrozen(grid.cells)).toBe(true);
  });

  it("rejects dimensions and elevations that cannot form a valid grid", () => {
    expect(
      createGrid({ width: 0, height: 1, elevations: [] }),
    ).toEqual({
      ok: false,
      error: { code: "invalid-grid-width", value: 0 },
    });

    expect(
      createGrid({ width: 2, height: 2, elevations: [0, 0] }),
    ).toEqual({
      ok: false,
      error: {
        code: "elevation-count-mismatch",
        expected: 4,
        actual: 2,
      },
    });
  });
});

describe("path", () => {
  it("keeps movement cost independent from grid elevation", () => {
    const grid = valueOf(
      createGrid({
        width: 3,
        height: 1,
        elevations: [0, 2, 1],
      }),
    );
    const path = valueOf(
      createPath(grid, {
        id: "main",
        cells: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 2, y: 0 },
        ],
        segmentLengths: [400, 600],
      }),
    );

    expect(path.totalLength).toBe(1_000);
    expect(path.waypoints.map(({ x, y, z }) => ({ x, y, z }))).toEqual([
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 0, z: 2 },
      { x: 2, y: 0, z: 1 },
    ]);

    const sample = valueOf(samplePath(path, 200));
    expect(sample.segmentIndex).toBe(0);
    expect(sample.segmentRatio).toBe(0.5);
    expect(sample.position).toEqual({ x: 0.5, y: 0, z: 1 });
  });

  it("rejects paths that leave the grid or contain zero-length steps", () => {
    const grid = valueOf(
      createGrid({ width: 2, height: 1, elevations: [0, 0] }),
    );

    expect(
      createPath(grid, {
        id: "outside",
        cells: [
          { x: 0, y: 0 },
          { x: 2, y: 0 },
        ],
      }),
    ).toMatchObject({
      ok: false,
      error: { code: "path-cell-not-found", index: 1 },
    });

    expect(
      createPath(grid, {
        id: "duplicate",
        cells: [
          { x: 0, y: 0 },
          { x: 0, y: 0 },
        ],
      }),
    ).toMatchObject({
      ok: false,
      error: { code: "duplicate-consecutive-waypoint", index: 1 },
    });
  });
});
