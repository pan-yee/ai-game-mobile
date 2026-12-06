export {
  createGrid,
  type CellAddress,
  type Grid,
  type GridCell,
  type GridDefinition,
  type GridError,
} from "./grid.js";

export {
  createEntityId,
  createPathId,
  type EntityId,
  type IdentifierError,
  type IdentifierKind,
  type PathId,
} from "./identity.js";

export {
  createPath,
  DEFAULT_SEGMENT_LENGTH,
  samplePath,
  type Path,
  type PathDefinition,
  type PathError,
  type PathSample,
  type PathSampleError,
  type PathSegment,
  type WorldPosition,
} from "./path.js";

export {
  createSimulation,
  type CommandRejectionReason,
  type DamageEnemyCommand,
  type EnemySnapshot,
  type Simulation,
  type SimulationCommand,
  type SimulationDefinition,
  type SimulationError,
  type SimulationEvent,
  type SimulationFrame,
  type SimulationSnapshot,
  type SimulationStepError,
  type SpawnEnemyCommand,
} from "./simulation.js";

export {
  computeElevationAdvantage,
  MAX_GRID_TOWER_LEVEL,
  TOWER_BASE_STATS,
  WardspireTowerManager,
  type ElevationAdvantage,
  type GridTowerBaseStat,
  type GridTowerKind,
  type GridTowerSnapshot,
  type GridTowerSpec,
  type TargetingMode,
  type TowerAttackEvent,
  type TowerError,
  type TowerTargetCandidate,
  type TowerTickModifiers,
} from "./towers.js";

export {
  ReplayRecorder,
  replaySimulation,
  type ReplayError,
  type ReplayLog,
  type ReplayTickEntry,
} from "./replay.js";

export type { Result } from "./result.js";
export { SpatialHashGrid } from "./spatialHash.js";
