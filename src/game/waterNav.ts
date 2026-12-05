import type { SceneArchetype } from './campaignTemplates.ts';

export type WaterPoint = { x: number; z: number };
type Edge = { a: WaterPoint; b: WaterPoint };
type Polygon = { edges: Edge[]; minX: number; maxX: number; minZ: number; maxZ: number };

export type WaterSurface = {
  outline: WaterPoint[];
  color: number;
  y: number;
  ice?: boolean;
  shore?: boolean;
  decorative?: boolean;
};

export type BridgeDeck = WaterPoint & {
  yaw: number;
  length: number;
  width: number;
  kind: 'stone' | 'timber' | 'pier';
};

export type WaterNav = {
  surfaces: WaterSurface[];
  bridges: BridgeDeck[];
  stream?: { axis: WaterPoint[]; width: number; ice: boolean };
  moat?: { inner: WaterPoint[]; outer: WaterPoint[] };
  regions: Polygon[];
  decks: Polygon[];
  nodes: WaterPoint[];
  links: number[][];
};

const clearance = 0.025;
const epsilon = 1e-8;

function distance(a: WaterPoint, b: WaterPoint) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function along(a: WaterPoint, b: WaterPoint, t: number): WaterPoint {
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}

function edges(points: WaterPoint[]): Edge[] {
  return points.map((a, i) => ({ a, b: points[(i + 1) % points.length] }));
}

function polygon(points: WaterPoint[]): Polygon {
  return {
    edges: edges(points),
    minX: Math.min(...points.map(p => p.x)), maxX: Math.max(...points.map(p => p.x)),
    minZ: Math.min(...points.map(p => p.z)), maxZ: Math.max(...points.map(p => p.z))
  };
}

function deckPoint(deck: BridgeDeck, lateral: number, forward: number): WaterPoint {
  const sin = Math.sin(deck.yaw);
  const cos = Math.cos(deck.yaw);
  return { x: deck.x + cos * lateral + sin * forward, z: deck.z - sin * lateral + cos * forward };
}

function intersection(a: WaterPoint, b: WaterPoint, c: WaterPoint, d: WaterPoint) {
  const rx = b.x - a.x;
  const rz = b.z - a.z;
  const sx = d.x - c.x;
  const sz = d.z - c.z;
  const det = rx * sz - rz * sx;
  if (Math.abs(det) < epsilon) return null;
  const t = ((c.x - a.x) * sz - (c.z - a.z) * sx) / det;
  const u = ((c.x - a.x) * rz - (c.z - a.z) * rx) / det;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}

function roadCrossings(roads: readonly (readonly WaterPoint[])[], a: WaterPoint, b: WaterPoint) {
  const hits: WaterPoint[] = [];
  for (const road of roads) {
    for (let j = 1; j < road.length; j++) {
      const t = intersection(a, b, road[j - 1], road[j]);
      if (t !== null) hits.push(along(a, b, t));
    }
  }
  return hits;
}

export function buildWaterNav(
  stage: { sceneArchetype: SceneArchetype; hasRiver: boolean },
  roads: readonly (readonly WaterPoint[])[]
): WaterNav {
  const nav: WaterNav = { surfaces: [], bridges: [], regions: [], decks: [], nodes: [], links: [] };
  const corners: WaterPoint[] = [];
  const a = stage.sceneArchetype;
  if (a === 'xianyang') {
    const span = (r: number) => [{ x: -r, z: -r }, { x: r, z: -r }, { x: r, z: r }, { x: -r, z: r }];
    const inner = span(12.2);
    const outer = span(15);
    const center = inner.map((p, i) => along(p, outer[i], 0.5));
    nav.moat = { inner, outer };
    corners.push(...outer);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      nav.surfaces.push({ outline: [inner[i], inner[j], outer[j], outer[i]], color: 0x40978d, y: 0.021 });
      const midpoint = along(center[i], center[j], 0.5);
      // Along-bank roads can enter the moat near a corner. Put their crossing
      // on the same side with enough room for the whole deck to clear the rim.
      const hit = roadCrossings(roads, center[i], center[j])[0] ?? midpoint;
      const limit = 12.2 - 3.35 / 2;
      const lateral = (v: number) => Math.max(-limit, Math.min(limit, v));
      nav.bridges.push({
        x: i % 2 ? midpoint.x : lateral(hit.x), z: i % 2 ? lateral(hit.z) : midpoint.z,
        yaw: i % 2 ? Math.PI / 2 : 0, length: 15 - 12.2 + 0.93, width: 3.35, kind: 'stone'
      });
    }
  } else if (a === 'coast') {
    const coast = [
      { x: -26, z: -48 }, { x: -24, z: -34 }, { x: -22, z: -25 },
      { x: -22.8, z: -17 }, { x: -25, z: -9 }, { x: -24, z: -3 },
      { x: -26.5, z: 7 }, { x: -26, z: 17 }, { x: -23, z: 29 }, { x: -25, z: 47 }
    ];
    const shore = (shift: number, west: number) => [
      ...coast.map(p => ({ x: p.x + shift, z: p.z })), { x: west, z: 48 }, { x: west, z: -48 }
    ];
    nav.surfaces.push(
      { outline: shore(2, -52), color: 0xbda46e, y: 0.018, decorative: true },
      { outline: shore(0, -54), color: 0x438f91, y: 0.021, shore: true },
      { outline: shore(-6.5, -54), color: 0x386e80, y: 0.023 }
    );
    corners.push(...coast);
    const pierWest = -29.53;
    const pierEast = -22.35;
    nav.bridges.push({
      x: (pierWest + pierEast) / 2, z: -17.4, yaw: Math.PI / 2,
      length: pierEast - pierWest, width: 1.48, kind: 'pier'
    });
  } else if (stage.hasRiver || a === 'maling' || a === 'changping' || a === 'snow_pass') {
    const ice = a === 'snow_pass';
    const brook = a === 'maling';
    const axis = [-30, -23, -16, -9, 0, 9, 16, 23, 30].map((x, i) => ({
      x, z: (brook ? -15.6 : 13.8) + Math.sin(i * 0.74) * (brook ? 1.25 : 1.1)
    }));
    const width = brook ? 1.63 : 2.58;
    const bank = (offset: number) => axis.map(p => ({ x: p.x, z: p.z + offset }));
    const north = bank(-width / 2);
    const south = bank(width / 2);
    nav.stream = { axis, width, ice };
    nav.surfaces.push({
      outline: [...north, ...south.slice().reverse()],
      color: ice ? 0x90bcca : brook ? 0x5e8c82 : 0x78959a, y: 0.021, ice, shore: true
    });
    corners.push(...north, ...south);
    for (let i = 1; i < axis.length; i++) {
      for (const hit of roadCrossings(roads, axis[i - 1], axis[i])) {
        if (nav.bridges.some(p => distance(p, hit) < 3)) continue;
        nav.bridges.push({ ...hit, yaw: 0, length: width + 0.86, width: 2.9, kind: 'timber' });
      }
    }
    if (brook || !nav.bridges.length) {
      nav.bridges.push({ ...axis[4], yaw: 0, length: width + 0.86, width: 1.35, kind: 'timber' });
    }
  }

  nav.regions = nav.surfaces.filter(s => !s.decorative).map(s => polygon(s.outline));
  nav.decks = nav.bridges.map(deck => polygon([
    deckPoint(deck, -deck.width / 2, -deck.length / 2),
    deckPoint(deck, deck.width / 2, -deck.length / 2),
    deckPoint(deck, deck.width / 2, deck.length / 2),
    deckPoint(deck, -deck.width / 2, deck.length / 2)
  ]));
  const addNode = (p: WaterPoint) => {
    // Streams run past the playable bounds, so their end caps cannot become
    // alternate crossings. The coastal pier sits outside the battle courtyard.
    if ((a === 'coast' || (Math.abs(p.x) <= 22 && Math.abs(p.z) <= 22)) &&
        !isPointInWater(nav, p.x, p.z)) nav.nodes.push(p);
  };
  for (const deck of nav.bridges) {
    for (const sign of [-1, 1]) addNode(deckPoint(deck, 0, sign * (deck.length / 2 - clearance)));
  }
  for (const p of corners) {
    for (const dx of [-clearance, clearance]) {
      for (const dz of [-clearance, clearance]) addNode({ x: p.x + dx, z: p.z + dz });
    }
  }
  nav.links = nav.nodes.map((p, i) =>
    nav.nodes.map((q, j) => i === j ? 0 : j < i ? Infinity : segmentCost(nav, p, q)));
  return nav;
}

function project(p: WaterPoint, { a, b }: Edge): WaterPoint {
  const x = b.x - a.x;
  const z = b.z - a.z;
  const t = ((p.x - a.x) * x + (p.z - a.z) * z) / (x * x + z * z || 1);
  return along(a, b, Math.max(0, Math.min(1, t)));
}

function contains(poly: Polygon, x: number, z: number, padding: number): boolean {
  if (x < poly.minX - padding || x > poly.maxX + padding ||
      z < poly.minZ - padding || z > poly.maxZ + padding) return false;
  let inside = false;
  for (const edge of poly.edges) {
    const { a, b } = edge;
    const cross = (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x);
    if (Math.abs(cross) < epsilon && (x - a.x) * (x - b.x) + (z - a.z) * (z - b.z) <= epsilon) return true;
    if ((a.z > z) !== (b.z > z) && x < a.x + (b.x - a.x) * (z - a.z) / (b.z - a.z)) inside = !inside;
    if (padding > 0 && distance({ x, z }, project({ x, z }, edge)) <= padding) return true;
  }
  return inside;
}

export function isPointInWater(nav: WaterNav, x: number, z: number, padding = 0): boolean {
  return nav.regions.some(poly => contains(poly, x, z, padding)) &&
    !nav.decks.some(poly => contains(poly, x, z, 0));
}

export function getBridgeSurfaceHeight(nav: WaterNav, x: number, z: number): number {
  let height = 0;
  nav.bridges.forEach((deck, i) => {
    if (!contains(nav.decks[i], x, z, 0)) return;
    const t = 0.5 + ((x - deck.x) * Math.sin(deck.yaw) + (z - deck.z) * Math.cos(deck.yaw)) / deck.length;
    const crown = Math.sin(Math.PI * t);
    height = Math.max(height, deck.kind === 'pier' ? 0.41 : deck.kind === 'stone' ? 0.14 + crown * 0.76 : 0.18 + crown * 0.06);
  });
  return height;
}

export function snapOutOfWater(nav: WaterNav, x: number, z: number): WaterPoint {
  const p = { x, z };
  if (!isPointInWater(nav, x, z)) return p;
  let nearest = p;
  let best = Infinity;
  const consider = (q: WaterPoint) => {
    const d = distance(p, q);
    if (d < best && !isPointInWater(nav, q.x, q.z)) {
      best = d;
      nearest = q;
    }
  };
  for (const poly of [...nav.regions, ...nav.decks]) {
    for (const edge of poly.edges) {
      const q = project(p, edge);
      consider(q);
      const length = distance(edge.a, edge.b);
      const dx = (edge.b.z - edge.a.z) / length * clearance;
      const dz = (edge.a.x - edge.b.x) / length * clearance;
      consider({ x: q.x + dx, z: q.z + dz });
      consider({ x: q.x - dx, z: q.z - dz });
    }
  }
  for (const q of nav.nodes) consider(q);
  return nearest;
}

// Split the sweep at every water/deck boundary. A dry endpoint alone cannot
// rule out tunnelling through a narrow strip or a corner of the moat.
function firstWater(nav: WaterNav, a: WaterPoint, b: WaterPoint): number {
  const overlaps = (poly: Polygon) => Math.min(a.x, b.x) <= poly.maxX && Math.max(a.x, b.x) >= poly.minX &&
    Math.min(a.z, b.z) <= poly.maxZ && Math.max(a.z, b.z) >= poly.minZ;
  const regions = nav.regions.filter(overlaps);
  if (!regions.length) return Infinity;
  const cuts = [0, 1];
  for (const poly of [...regions, ...nav.decks.filter(overlaps)]) {
    for (const edge of poly.edges) {
      const t = intersection(a, b, edge.a, edge.b);
      if (t !== null) cuts.push(t);
    }
  }
  cuts.sort((x, y) => x - y);
  for (let i = 0; i < cuts.length; i++) {
    const start = along(a, b, cuts[i]);
    const mid = along(a, b, (cuts[i] + (cuts[i + 1] ?? 1)) / 2);
    if (isPointInWater(nav, start.x, start.z) || isPointInWater(nav, mid.x, mid.z)) return cuts[i];
  }
  return Infinity;
}

function segmentCost(nav: WaterNav, a: WaterPoint, b: WaterPoint) {
  return firstWater(nav, a, b) === Infinity ? distance(a, b) : Infinity;
}

export function computeBridgeAwareWaypoints(
  nav: WaterNav, fromX: number, fromZ: number, toX: number, toZ: number
): WaterPoint[] {
  const from = snapOutOfWater(nav, fromX, fromZ);
  const to = snapOutOfWater(nav, toX, toZ);
  if (segmentCost(nav, from, to) < Infinity) return [to];

  // A visibility graph allows approach from either bank and routes around
  // bends or moat corners, including paths that need more than one crossing.
  const nodes = [...nav.nodes, to];
  const goal = nodes.length - 1;
  const costs = nodes.map(p => segmentCost(nav, from, p));
  const previous = nodes.map(() => -1);
  const visited = new Set<number>();
  const exits = nav.nodes.map(p => segmentCost(nav, p, to));
  while (true) {
    let next = -1;
    let best = Infinity;
    for (let i = 0; i < nodes.length; i++) {
      if (!visited.has(i) && costs[i] < best) {
        best = costs[i];
        next = i;
      }
    }
    if (next < 0) return [];
    if (next === goal) {
      const path: WaterPoint[] = [];
      for (let i = goal; i >= 0; i = previous[i]) {
        if (distance(from, nodes[i]) > epsilon) path.push(nodes[i]);
      }
      return path.reverse();
    }
    visited.add(next);
    for (let i = 0; i < nodes.length; i++) {
      if (visited.has(i)) continue;
      const cost = best + (i === goal ? exits[next] : nav.links[Math.min(i, next)][Math.max(i, next)]);
      if (cost < costs[i]) {
        costs[i] = cost;
        previous[i] = next;
      }
    }
  }
}

export function resolveWaterStep(nav: WaterNav, curX: number, curZ: number, nextX: number, nextZ: number): WaterPoint {
  const from = snapOutOfWater(nav, curX, curZ);
  const to = { x: nextX, z: nextZ };
  const hit = firstWater(nav, from, to);
  if (hit === Infinity) return to;
  const span = distance(from, to);
  const bank = along(from, to, Math.max(0, hit - clearance / (span || 1)));
  const x = to.x - bank.x;
  const z = to.z - bank.z;
  let best = bank;
  let closest = distance(bank, to);
  const slide = (dx: number, dz: number) => {
    const end = { x: bank.x + dx, z: bank.z + dz };
    const remaining = distance(end, to);
    if (remaining < closest && firstWater(nav, bank, end) === Infinity) {
      best = end;
      closest = remaining;
    }
  };
  slide(x, 0);
  slide(0, z);
  for (const poly of [...nav.regions, ...nav.decks]) {
    for (const edge of poly.edges) {
      if (distance(bank, project(bank, edge)) > clearance * 2) continue;
      const length = distance(edge.a, edge.b);
      const tx = (edge.b.x - edge.a.x) / length;
      const tz = (edge.b.z - edge.a.z) / length;
      const dot = x * tx + z * tz;
      slide(dot * tx, dot * tz);
    }
  }
  return best;
}
