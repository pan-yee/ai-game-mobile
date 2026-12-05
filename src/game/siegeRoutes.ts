import type { SiegePoint } from './siegeTactics.ts';

export function siegeRoadPoint(road: readonly SiegePoint[], progress: number): SiegePoint {
  let total = 0;
  for (let i = 1; i < road.length; i++) total += Math.hypot(road[i].x - road[i - 1].x, road[i].z - road[i - 1].z);
  let distance = total * Math.max(0, Math.min(1, progress));
  for (let i = 1; i < road.length; i++) {
    const a = road[i - 1];
    const b = road[i];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (distance <= length && length > 0) return { x: a.x + (b.x - a.x) * distance / length, z: a.z + (b.z - a.z) * distance / length };
    distance -= length;
  }
  return road[road.length - 1];
}

export function distanceToSiegeRoad(road: readonly SiegePoint[], point: SiegePoint): number {
  let closest = Infinity;
  for (let i = 1; i < road.length; i++) {
    const a = road[i - 1];
    const x = road[i].x - a.x;
    const z = road[i].z - a.z;
    const projection = Math.max(0, Math.min(1, ((point.x - a.x) * x + (point.z - a.z) * z) / (x * x + z * z || 1)));
    closest = Math.min(closest, Math.hypot(point.x - a.x - x * projection, point.z - a.z - z * projection));
  }
  return closest;
}
