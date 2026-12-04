import type { CellAddress, Grid, GridCell } from "./grid.js";
import {
  createPathId,
  type IdentifierError,
  type PathId,
} from "./identity.js";
import { err, ok, type Result } from "./result.js";

const pathBrand: unique symbol = Symbol("Path");

export const DEFAULT_SEGMENT_LENGTH = 1_000;

export interface PathDefinition {
  readonly id: string;
  readonly cells: readonly CellAddress[];
  /**
   * Abstract movement cost for every segment. This deliberately does not derive
   * travel time from 3D geometry. Defaults to 1000 units per segment.
   */
  readonly segmentLengths?: readonly number[];
}

export interface PathSegment {
  readonly index: number;
  readonly from: GridCell;
  readonly to: GridCell;
  readonly length: number;
  readonly startDistance: number;
  readonly endDistance: number;
}

export interface Path {
  readonly [pathBrand]: true;
  readonly id: PathId;
  readonly grid: Grid;
  readonly waypoints: readonly GridCell[];
  readonly segments: readonly PathSegment[];
  readonly totalLength: number;
}

export type PathError =
  | {
      readonly code: "invalid-path-id";
      readonly cause: IdentifierError;
    }
  | {
      readonly code: "too-few-waypoints";
      readonly actual: number;
    }
  | {
      readonly code: "path-cell-not-found";
      readonly index: number;
      readonly address: CellAddress | undefined;
    }
  | {
      readonly code: "duplicate-consecutive-waypoint";
      readonly index: number;
      readonly address: CellAddress;
    }
  | {
      readonly code: "segment-length-count-mismatch";
      readonly expected: number;
      readonly actual: number;
    }
  | {
      readonly code: "invalid-segment-length";
      readonly index: number;
      readonly value: number | undefined;
    }
  | {
      readonly code: "path-length-overflow";
    };

export interface WorldPosition {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface PathSample {
  readonly position: WorldPosition;
  readonly segmentIndex: number;
  readonly segmentRatio: number;
}

export type PathSampleError = {
  readonly code: "invalid-path-distance";
  readonly value: number;
};

export function createPath(
  grid: Grid,
  definition: PathDefinition,
): Result<Path, PathError> {
  const id = createPathId(definition.id);
  if (!id.ok) {
    return err({ code: "invalid-path-id", cause: id.error });
  }

  if (definition.cells.length < 2) {
    return err({
      code: "too-few-waypoints",
      actual: definition.cells.length,
    });
  }

  const waypoints: GridCell[] = [];
  for (let index = 0; index < definition.cells.length; index += 1) {
    const address = definition.cells[index];
    if (address === undefined) {
      return err({
        code: "path-cell-not-found",
        index,
        address: undefined,
      });
    }

    const cell = grid.cellAt(address);
    if (cell === undefined) {
      return err({
        code: "path-cell-not-found",
        index,
        address: Object.freeze({ x: address.x, y: address.y }),
      });
    }

    const previous = waypoints[index - 1];
    if (previous !== undefined && previous.x === cell.x && previous.y === cell.y) {
      return err({
        code: "duplicate-consecutive-waypoint",
        index,
        address: Object.freeze({ x: address.x, y: address.y }),
      });
    }

    waypoints.push(cell);
  }

  const segmentCount = waypoints.length - 1;
  const suppliedLengths = definition.segmentLengths;
  if (suppliedLengths !== undefined && suppliedLengths.length !== segmentCount) {
    return err({
      code: "segment-length-count-mismatch",
      expected: segmentCount,
      actual: suppliedLengths.length,
    });
  }

  const segments: PathSegment[] = [];
  let totalLength = 0;
  for (let index = 0; index < segmentCount; index += 1) {
    const from = waypoints[index];
    const to = waypoints[index + 1];
    const length = suppliedLengths?.[index] ?? DEFAULT_SEGMENT_LENGTH;

    if (from === undefined || to === undefined) {
      throw new Error("Path waypoint invariant was violated");
    }

    if (!Number.isSafeInteger(length) || length <= 0) {
      return err({ code: "invalid-segment-length", index, value: length });
    }

    const endDistance = totalLength + length;
    if (!Number.isSafeInteger(endDistance)) {
      return err({ code: "path-length-overflow" });
    }

    segments.push(
      Object.freeze({
        index,
        from,
        to,
        length,
        startDistance: totalLength,
        endDistance,
      }),
    );
    totalLength = endDistance;
  }

  const path: Path = {
    [pathBrand]: true,
    id: id.value,
    grid,
    waypoints: Object.freeze(waypoints),
    segments: Object.freeze(segments),
    totalLength,
  };

  return ok(Object.freeze(path));
}

function sampleValidatedDistance(path: Path, distance: number): PathSample {
  const boundedDistance = Math.min(distance, path.totalLength);

  for (const segment of path.segments) {
    if (boundedDistance <= segment.endDistance) {
      const segmentRatio =
        (boundedDistance - segment.startDistance) / segment.length;

      return Object.freeze({
        position: Object.freeze({
          x: segment.from.x + (segment.to.x - segment.from.x) * segmentRatio,
          y: segment.from.y + (segment.to.y - segment.from.y) * segmentRatio,
          z: segment.from.z + (segment.to.z - segment.from.z) * segmentRatio,
        }),
        segmentIndex: segment.index,
        segmentRatio,
      });
    }
  }

  throw new Error("Path segment invariant was violated");
}

export function samplePath(
  path: Path,
  distance: number,
): Result<PathSample, PathSampleError> {
  if (!Number.isFinite(distance) || distance < 0) {
    return err({ code: "invalid-path-distance", value: distance });
  }

  return ok(sampleValidatedDistance(path, distance));
}
