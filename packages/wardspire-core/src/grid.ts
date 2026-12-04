import { err, ok, type Result } from "./result.js";

const gridBrand: unique symbol = Symbol("Grid");

export interface CellAddress {
  readonly x: number;
  readonly y: number;
}

export interface GridCell extends CellAddress {
  /** A discrete logical elevation. Rendering decides how it is projected. */
  readonly z: number;
}

export interface GridDefinition {
  readonly width: number;
  readonly height: number;
  /** Row-major z values. Its length must equal width × height. */
  readonly elevations: readonly number[];
}

export type GridError =
  | {
      readonly code: "invalid-grid-width";
      readonly value: number;
    }
  | {
      readonly code: "invalid-grid-height";
      readonly value: number;
    }
  | {
      readonly code: "grid-size-overflow";
      readonly width: number;
      readonly height: number;
    }
  | {
      readonly code: "elevation-count-mismatch";
      readonly expected: number;
      readonly actual: number;
    }
  | {
      readonly code: "invalid-elevation";
      readonly index: number;
      readonly value: number | undefined;
    };

export interface Grid {
  readonly [gridBrand]: true;
  readonly width: number;
  readonly height: number;
  readonly cells: readonly GridCell[];

  cellAt(address: CellAddress): GridCell | undefined;
}

function isPositiveSafeInteger(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

function isValidAddressPart(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

class ValidatedGrid implements Grid {
  public readonly [gridBrand] = true;

  public constructor(
    public readonly width: number,
    public readonly height: number,
    public readonly cells: readonly GridCell[],
  ) {}

  public cellAt(address: CellAddress): GridCell | undefined {
    if (!isValidAddressPart(address.x) || !isValidAddressPart(address.y)) {
      return undefined;
    }

    if (address.x >= this.width || address.y >= this.height) {
      return undefined;
    }

    return this.cells[address.y * this.width + address.x];
  }
}

export function createGrid(
  definition: GridDefinition,
): Result<Grid, GridError> {
  if (!isPositiveSafeInteger(definition.width)) {
    return err({ code: "invalid-grid-width", value: definition.width });
  }

  if (!isPositiveSafeInteger(definition.height)) {
    return err({ code: "invalid-grid-height", value: definition.height });
  }

  const cellCount = definition.width * definition.height;
  if (!Number.isSafeInteger(cellCount)) {
    return err({
      code: "grid-size-overflow",
      width: definition.width,
      height: definition.height,
    });
  }

  if (definition.elevations.length !== cellCount) {
    return err({
      code: "elevation-count-mismatch",
      expected: cellCount,
      actual: definition.elevations.length,
    });
  }

  const cells: GridCell[] = [];
  for (let index = 0; index < cellCount; index += 1) {
    const z = definition.elevations[index];
    if (z === undefined || !Number.isSafeInteger(z)) {
      return err({ code: "invalid-elevation", index, value: z });
    }

    cells.push(
      Object.freeze({
        x: index % definition.width,
        y: Math.floor(index / definition.width),
        z,
      }),
    );
  }

  return ok(
    Object.freeze(
      new ValidatedGrid(
        definition.width,
        definition.height,
        Object.freeze(cells),
      ),
    ),
  );
}
