import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SceneArchetype } from './campaigns10.ts';
import type { PadBuildingKind } from './war3dEngine.ts';

type Point = { x: number; z: number };
type XYZ = [number, number, number];

export interface TerrainBuildContext {
  terrainGroup: THREE.Group;
  isClearOfKeySpots: (x: number, z: number, radius: number) => boolean;
  roads: readonly (readonly Point[])[];
  pads: readonly Point[];
  camps: readonly Point[];
  animatedSceneProps: AnimatedSceneProp[];
  rand: () => number;
}

export interface AnimatedSceneProp {
  object: THREE.Object3D;
  kind: 'flame' | 'smoke' | 'wheel';
  phase: number;
  height: number;
  originX?: number;
  originZ?: number;
}

const wood = 0x553728;
const timber = 0x86583b;
const bronze = 0x52624c;
const gild = 0xc6a04c;
const ember = 0xffa63b;
const plaster = 0xeadfcb;
const stone = 0x8b8a83;

const boxGeo = new THREE.BoxGeometry();
const postGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
const taperGeo = new THREE.CylinderGeometry(0.38, 0.5, 1, 4);
const spikeGeo = new THREE.ConeGeometry(0.5, 1, 7);
const rockGeo = new THREE.IcosahedronGeometry(0.5, 0);
const wheelGeo = new THREE.TorusGeometry(0.45, 0.06, 5, 18);
const shared = new WeakSet<object>();
const materials = new Map<number, THREE.MeshStandardMaterial>();
const glow = new THREE.MeshStandardMaterial({
  color: ember, emissive: 0xff841e, emissiveIntensity: 1.6, roughness: 0.82
});
const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 });
shared.add(glow);
shared.add(matte);

function paint(color: number) {
  let material = materials.get(color);
  if (!material) {
    material = new THREE.MeshStandardMaterial({ color, roughness: 0.86, flatShading: true });
    materials.set(color, material);
    shared.add(material);
  }
  return material;
}

function freeze(object: THREE.Object3D) {
  object.updateMatrix();
  object.matrixAutoUpdate = false;
}

function part(
  parent: THREE.Group, geo: THREE.BufferGeometry, color: number | THREE.MeshStandardMaterial,
  x: number, y: number, z: number, w: number, h: number, d: number,
  rx = 0, ry = 0, rz = 0
) {
  const mesh = new THREE.Mesh(geo, typeof color === 'number' ? paint(color) : color);
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = mesh.material !== glow;
  mesh.receiveShadow = true;
  freeze(mesh);
  shared.add(geo);
  parent.add(mesh);
  return mesh;
}

function box(g: THREE.Group, c: number, x: number, y: number, z: number, w: number, h: number, d: number) {
  return part(g, boxGeo, c, x, y, z, w, h, d);
}

function beam(g: THREE.Group, color: number, a: XYZ, b: XYZ, width: number, round = false) {
  const start = new THREE.Vector3(...a);
  const axis = new THREE.Vector3(...b).sub(start);
  const center = start.addScaledVector(axis, 0.5);
  const mesh = part(g, round ? postGeo : boxGeo, color, center.x, center.y, center.z, width, axis.length(), width);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
  freeze(mesh);
}

// Bake static opaque details into one vertex-colored mesh per shadow class.
// Moving flags, mechanisms and flames stay in their own local groups.
function batch(group: THREE.Group) {
  const buckets = [[], []] as THREE.BufferGeometry[][];
  for (const child of [...group.children]) {
    if (!(child instanceof THREE.Mesh) || child.material === glow) continue;
    const geo = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
    geo.applyMatrix4(child.matrix);
    const color = child.material.color as THREE.Color;
    const colors = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.deleteAttribute('uv');
    buckets[child.castShadow ? 1 : 0].push(geo);
    group.remove(child);
  }
  buckets.forEach((parts, index) => {
    if (!parts.length) return;
    const mesh = new THREE.Mesh(mergeGeometries(parts), matte);
    parts.forEach(geo => geo.dispose());
    mesh.castShadow = index === 1;
    mesh.receiveShadow = true;
    freeze(mesh);
    group.add(mesh);
  });
}

function instanceStatic(group: THREE.Group) {
  const buckets = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]>();
  for (const object of [...group.children]) {
    if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.MeshStandardMaterial)) continue;
    const key = object.geometry.id + '/' + object.material.id;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(object);
    else buckets.set(key, [object]);
    group.remove(object);
  }
  for (const bucket of buckets.values()) {
    const { geometry, material } = bucket[0];
    const mesh = new THREE.InstancedMesh(geometry, material, bucket.length);
    bucket.forEach((object, i) => mesh.setMatrixAt(i, object.matrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    freeze(mesh);
    group.add(mesh);
  }
}

export function clearScenePropGroup(group: THREE.Group) {
  const geometries = new Set<THREE.BufferGeometry>();
  const localMaterials = new Set<THREE.Material>();
  group.traverse(object => {
    if (object instanceof THREE.InstancedMesh) object.dispose();
    if (!(object instanceof THREE.Mesh)) return;
    if (!shared.has(object.geometry)) geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!shared.has(material)) localMaterials.add(material);
    }
  });
  geometries.forEach(geometry => geometry.dispose());
  localMaterials.forEach(material => material.dispose());
  group.clear();
}

const styles = {
  hangu:    { wall: 0xb78955, base: 0x8d8579, roof: 0x343b45, post: 0x963e2b, banner: 0x22222a },
  maling:   { wall: 0x796a55, base: 0xa5a398, roof: 0x38404a, post: 0x784531, banner: 0xa03c32 },
  coast:    { wall: 0xa8a18b, base: 0x787b76, roof: 0x3b5257, post: 0x80543f, banner: 0x396966 },
  changping:{ wall: 0x987f60, base: 0x777d7d, roof: 0x30363e, post: 0x564235, banner: 0x643238 },
  snow_pass:{ wall: 0x858e98, base: 0x626b77, roof: 0x414d5f, post: 0x684438, banner: 0x793d38 },
  xianyang: { wall: plaster, base: 0xbcb4a8, roof: 0x252833, post: 0x9c412e, banner: 0x22222a }
} satisfies Record<SceneArchetype, Record<string, number>>;

function roofHeight(u: number, v: number) {
  return 0.18 + 0.82 * (1 - Math.abs(v)) ** 2 + 0.24 * Math.abs(u) ** 8 * Math.abs(v) ** 3;
}

function roofX(u: number, v: number) {
  return u * (0.37 + 0.13 * Math.abs(v));
}

function makeRoof() {
  const points: number[] = [];
  const indices: number[] = [];
  const columns = 48;
  const rows = 12;
  for (let j = 0; j <= rows; j++) {
    const v = 2 * j / rows - 1;
    for (let i = 0; i <= columns; i++) {
      const u = 2 * i / columns - 1;
      points.push(roofX(u, v), roofHeight(u, v) + (i % 2) * 0.052, v * 0.5);
      if (i === columns || j === rows) continue;
      const k = j * (columns + 1) + i;
      indices.push(k, k + columns + 1, k + 1, k + 1, k + columns + 1, k + columns + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const roofGeo = makeRoof();

function roof(g: THREE.Group, color: number, trim: number, y: number, w: number, d: number, h: number) {
  part(g, roofGeo, color, 0, y, 0, w, h, d);
  beam(g, trim, [-0.39 * w, y + h, 0], [0.39 * w, y + h, 0], 0.064);
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const edge = (v: number): XYZ => [roofX(side, v) * w, y + roofHeight(side, v) * h, v * d * 0.5];
      for (let j = 0; j < 4; j++) beam(g, trim, edge(end * j / 4), edge(end * (j + 1) / 4), 0.045);
      const eave = (u: number): XYZ => [roofX(u, end) * w, y + roofHeight(u, end) * h, end * d / 2];
      for (let j = 0; j < 4; j++) beam(g, trim, eave(side * j / 4), eave(side * (j + 1) / 4), 0.037);
    }
    part(g, rockGeo, trim, side * w * 0.39, y + h + 0.08, 0, 0.13, 0.22, 0.12);
  }
}

function pavilion(g: THREE.Group, a: SceneArchetype, y: number, w: number, d: number, h: number, gilded: boolean, enclosed = true) {
  const s = styles[a];
  box(g, wood, 0, y + 0.05, 0, w, 0.1, d);
  if (enclosed) {
    box(g, s.wall, 0, y + h / 2, -d * 0.08, w * 0.76, h, d * 0.65);
    for (const x of [-0.28, -0.14, 0, 0.14, 0.28]) {
      box(g, wood, x * w, y + h * 0.62, d * 0.25, w * 0.105, h * 0.48, 0.04);
      for (const offset of [-0.025, 0.025]) box(g, timber, (x + offset) * w, y + h * 0.62, d * 0.28, 0.024, h * 0.48, 0.028);
    }
  }
  for (const x of [-0.45, -0.15, 0.15, 0.45]) {
    for (const z of [-0.43, 0.43]) {
      const px = x * w;
      const pz = z * d;
      part(g, postGeo, s.post, px, y + h / 2, pz, 0.13, h, 0.13);
      box(g, s.base, px, y + 0.07, pz, 0.19, 0.12, 0.19);
      box(g, timber, px, y + h - 0.06, pz, 0.26, 0.12, 0.22);
    }
  }
  box(g, wood, 0, y + h, 0, w * 1.1, 0.09, d * 1.08);
  roof(g, s.roof, gilded ? gild : s.roof, y + h, w * 1.2, d * 1.24, w * 0.22);
  if (a === 'snow_pass') part(g, roofGeo, 0xe1edf3, 0, y + h + 0.028, 0, w * 1.03, w * 0.23, d * 0.79);
}

function flag(g: THREE.Group, flags: THREE.Object3D[], color: number, x: number, y: number, z: number, size = 1) {
  beam(g, wood, [x, y, z], [x, y + size, z], size * 0.04, true);
  const cloth = new THREE.Group();
  cloth.position.set(x, y + size * 0.91, z);
  cloth.scale.setScalar(size);
  box(cloth, gild, 0.27, 0, 0, 0.63, 0.038, 0.045);
  box(cloth, color, 0.26, -0.26, 0, 0.48, 0.49, 0.032);
  box(cloth, gild, 0.26, -0.45, 0, 0.48, 0.029, 0.038);
  part(cloth, rockGeo, gild, 0.26, -0.21, 0, 0.24, 0.23, 0.061);
  batch(cloth);
  flags.push(cloth);
  g.add(cloth);
}

function lantern(g: THREE.Group, x: number, y: number, z: number, s: number) {
  part(g, postGeo, glow, x, y, z, s, s * 1.24, s);
  for (const dy of [-0.66, 0.66]) part(g, postGeo, gild, x, y + s * dy, z, s * 1.12, s * 0.11, s * 1.12);
  box(g, wood, x, y + s, z, 0.026, s * 0.72, 0.026);
}

function brazier(g: THREE.Group, x: number, y: number, z: number, s: number, items?: AnimatedSceneProp[], smoke = 0) {
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    beam(g, bronze, [x + Math.cos(a) * s * 0.35, y, z + Math.sin(a) * s * 0.35], [x, y + s * 0.55, z], s * 0.11);
  }
  part(g, postGeo, bronze, x, y + s * 0.5, z, s * 0.89, s * 0.29, s * 0.89);
  part(g, postGeo, gild, x, y + s * 0.64, z, s, s * 0.075, s);
  const fire = new THREE.Group();
  fire.position.set(x, y + s * 0.65, z);
  for (const dx of [-0.19, 0, 0.16]) {
    part(fire, rockGeo, glow, dx * s, s * 0.25, 0, s * 0.4, s * (0.68 - Math.abs(dx)), s * 0.37, 0, 0, dx);
  }
  g.add(fire);
  items?.push({ object: fire, kind: 'flame', height: fire.position.y, phase: x - z });
  for (let i = 0; items && i < smoke; i++) {
    const puff = new THREE.Group();
    puff.position.set(x, y + s, z);
    part(puff, rockGeo, 0xadb0aa, 0, 0, 0, s, s, s).castShadow = false;
    g.add(puff);
    items.push({ object: puff, kind: 'smoke', height: puff.position.y, phase: i / smoke, originX: x, originZ: z });
  }
  return fire;
}

function drum(g: THREE.Group, x: number, y: number, z: number, s: number) {
  beam(g, wood, [x - s * 0.44, y, z], [x + s * 0.35, y + s * 0.6, z], s * 0.13);
  beam(g, wood, [x + s * 0.44, y, z], [x - s * 0.35, y + s * 0.6, z], s * 0.13);
  part(g, postGeo, 0x8c362b, x, y + s * 0.55, z, s, s * 0.5, s, Math.PI / 2);
  part(g, postGeo, 0xd6b77f, x, y + s * 0.55, z + s * 0.27, s * 0.88, 0.045, s * 0.88, Math.PI / 2);
}

function barricade(g: THREE.Group, x: number, z: number, length: number, y = 0) {
  box(g, wood, x, y + 0.32, z, length, 0.12, 0.12);
  for (let i = -length / 2 + 0.13; i < length / 2; i += 0.27) {
    beam(g, timber, [x + i, y, z - 0.32], [x + i, y + 0.65, z + 0.39], 0.065, true);
    beam(g, wood, [x + i, y, z + 0.32], [x + i, y + 0.58, z - 0.36], 0.065, true);
    part(g, spikeGeo, timber, x + i, y + 0.68, z + 0.42, 0.09, 0.18, 0.09, Math.PI / 4);
  }
}

function masonry(g: THREE.Group, color: number, x: number, y: number, z: number, w: number, h: number, d: number) {
  box(g, color, x, y + h / 2, z, w, h, d);
  const light = new THREE.Color(color).multiplyScalar(1.14).getHex();
  const rows = Math.ceil(h / 0.24);
  for (let row = 0; row < rows; row++) {
    const cy = y + (row + 0.45) * h / rows;
    for (let col = -w / 2 + 0.25 + (row % 2) * 0.23; col < w / 2 - 0.06; col += 0.46) {
      const brick = Math.min(0.42, (w / 2 - col) * 2);
      box(g, light, x + col, cy, z + d / 2, brick, h / rows * 0.81, 0.055);
      box(g, light, x - col, cy, z - d / 2, brick, h / rows * 0.81, 0.055);
    }
    for (let col = -d / 2 + 0.25 + (row % 2) * 0.23; col < d / 2 - 0.06; col += 0.46) {
      const brick = Math.min(0.42, (d / 2 - col) * 2);
      box(g, light, x + w / 2, cy, z + col, 0.055, h / rows * 0.81, brick);
      box(g, light, x - w / 2, cy, z - col, 0.055, h / rows * 0.81, brick);
    }
  }
}

function parapet(g: THREE.Group, color: number, x: number, y: number, z: number, w: number, d: number) {
  for (const side of [-1, 1]) {
    box(g, color, x, y, z + side * d / 2, w, 0.13, 0.14);
    box(g, color, x + side * w / 2, y, z, 0.14, 0.13, d);
    for (let i = -w / 2 + 0.15; i < w / 2 - 0.08; i += 0.37) box(g, color, x + i, y + 0.14, z + side * d / 2, 0.21, 0.19, 0.16);
    for (let i = -d / 2 + 0.15; i < d / 2 - 0.08; i += 0.37) box(g, color, x + side * w / 2, y + 0.14, z + i, 0.16, 0.19, 0.21);
  }
}

function bellRack(g: THREE.Group, x: number, y: number, z: number, count: number) {
  for (const sign of [-1, 1]) box(g, timber, x + sign * 0.47, y + 0.38, z, 0.08, 0.76, 0.10);
  box(g, wood, x, y + 0.75, z, 1.05, 0.085, 0.13);
  for (let i = 0; i < count; i++) {
    const dx = count === 1 ? 0 : (i / (count - 1) - 0.5) * 0.72;
    box(g, gild, x + dx, y + 0.59, z, 0.022, 0.24, 0.022);
    part(g, taperGeo, bronze, x + dx, y + 0.42 - i * 0.027, z, count === 1 ? 0.38 : 0.16, 0.25 + i * 0.05, 0.17, 0, Math.PI / 4);
  }
}

export function buildWarringRoyalKeep(a: SceneArchetype, flags: THREE.Object3D[], items: AnimatedSceneProp[]): THREE.Group {
  const g = new THREE.Group();
  const s = styles[a];
  const imperial = a === 'xianyang';
  const coast = a === 'coast';
  const qi = a === 'maling';
  const snow = a === 'snow_pass';
  if (imperial) {
    for (let i = 0; i < 3; i++) {
      const w = 5.1 - i * 0.75;
      masonry(g, plaster, 0, i * 0.32, -0.15, w, 0.32, w * 0.84);
      for (let j = 0; j < 4; j++) {
        box(g, plaster, 0, i * 0.32 + j * 0.08 + 0.04, 2.42 - i * 0.34 - j * 0.09, 1.13, 0.08, 0.38);
      }
      for (const side of [-1, 1]) {
        const z = -0.15 + w * 0.42;
        beam(g, plaster, [side * 0.63, i * 0.32 + 0.18, z], [side * (w / 2 - 0.04), i * 0.32 + 0.18, z], 0.085);
        for (let x = 0.65; x < w / 2; x += 0.32) box(g, plaster, side * x, i * 0.32 + 0.2, z, 0.10, 0.4, 0.10);
      }
    }
    pavilion(g, a, 0.98, 3.05, 2.55, 0.98, true);
    pavilion(g, a, 2.23, 2.18, 1.72, 0.66, true);
    for (let i = 0; i < 9; i++) brazier(g, (i < 5 ? -1 : 1) * (0.88 + (i % 5) * 0.29), 0.33, 1.65, 0.23, items);
    bellRack(g, 0, 0.35, -2.1, 5);
  } else {
    const top = coast ? 0.92 : 1.32;
    masonry(g, s.base, 0, 0, -0.25, 4.9, 0.36, 2.8);
    if (coast || snow) masonry(g, s.wall, 0, 0.36, -0.25, 4.65, top - 0.36, 2.64);
    else box(g, s.wall, 0, (top + 0.36) / 2, -0.25, 4.65, top - 0.36, 2.64);
    for (let i = 0; i < 3; i++) box(g, i % 2 ? s.base : s.wall, 0, 0.46 + i * (top - 0.4) / 3, 1.075, 4.67, 0.05, 0.055);
    box(g, snow ? 0xe1edf3 : s.base, 0, top, -0.25, 4.95, 0.16, 2.85);
    parapet(g, snow ? 0xd5e2ed : coast || qi ? timber : s.base, 0, top + 0.08, -0.25, 4.8, 2.68);
    if (qi) {
      for (const side of [-1, 1]) {
        for (let i = 0; i < 12; i++) {
          const x = side * (0.87 + i * 0.13);
          const h = 0.39 + (i % 3) * 0.04;
          part(g, postGeo, i % 2 ? wood : timber, x, top + h / 2, 1.13, 0.135, h, 0.135);
          part(g, spikeGeo, timber, x, top + h + 0.08, 1.13, 0.14, 0.16, 0.14);
        }
      }
    }
    if (coast) {
      for (let i = 0; i < 19; i++) box(g, i % 2 ? timber : wood, (i - 9) * 0.235, top + 0.09, 0.78, 0.22, 0.05, 0.62);
    }
    box(g, wood, 0, 0.49, 1.105, 1.12, 0.99, 0.12);
    part(g, postGeo, wood, 0, 0.84, 1.13, 1.12, 0.13, 0.76, Math.PI / 2);
    for (const side of [-1, 1]) {
      box(g, s.base, side * 0.61, 0.46, 1.18, 0.17, 0.94, 0.16);
      for (let i = 0; i < 3; i++) {
        const x = side * (0.14 + i * 0.14);
        box(g, timber, x, 0.44, 1.18, 0.085, 0.85, 0.04);
        box(g, gild, x, 0.35 + i * 0.14, 1.211, 0.06, 0.06, 0.05);
      }
    }
    pavilion(g, a, top + 0.09, coast ? 2.05 : 2.85, 1.75, 0.77, a === 'hangu', !coast);
    if (!coast && !qi) pavilion(g, a, top + 1.06, 1.95, 1.15, 0.55, a === 'hangu');
    if (qi || a === 'changping') {
      barricade(g, -1.56, 1.9, 1.32);
      barricade(g, 1.56, 1.9, 1.32);
    }
    if (a === 'changping') bellRack(g, -1.8, top + 0.09, -0.94, 1);
    if (a === 'hangu' || a === 'changping') drum(g, 1.78, top + 0.13, -0.76, 0.57);
    if (a === 'hangu') drum(g, -1.78, top + 0.13, -0.76, 0.57);
  }
  for (const sign of [-1, 1]) {
    flag(g, flags, s.banner, sign * 1.94, imperial ? 0.65 : coast ? 1 : 1.4, 0.69, 0.92);
    if (!imperial) brazier(g, sign * 0.94, 0, 1.7, 0.49, items, a === 'changping' ? 3 : 0);
    if (qi || snow || imperial) lantern(g, sign * 1.2, imperial ? 1.72 : 1.94, imperial ? 1.28 : 0.94, 0.20);
  }
  batch(g);
  return g;
}

function watchtower(g: THREE.Group, a: SceneArchetype, y: number, h: number, w: number, gilded: boolean) {
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      beam(g, wood, [x * w * 0.55, y, z * w * 0.55], [x * w * 0.39, y + h, z * w * 0.39], 0.14);
    }
    beam(g, timber, [-w * 0.48, y + 0.08, x * w * 0.47], [w * 0.41, y + h, x * w * 0.4], 0.085);
    beam(g, timber, [w * 0.48, y + 0.08, x * w * 0.47], [-w * 0.41, y + h, x * w * 0.4], 0.085);
  }
  for (let i = 0; i < 6; i++) box(g, timber, 0, y + h * i / 6, w * (0.62 - i * 0.025), 0.36, 0.06, 0.075);
  pavilion(g, a, y + h, w, w, w * 0.5, gilded, false);
}

function beacon(g: THREE.Group, a: SceneArchetype, height: number, items: AnimatedSceneProp[], s = 1) {
  const style = styles[a];
  masonry(g, style.base, 0, 0, 0, 1.68 * s, 0.31 * s, 1.68 * s);
  part(g, taperGeo, style.wall, 0, height * 0.5, 0, 2.2 * s, height, 2.2 * s, 0, Math.PI / 4);
  for (let i = 1; i < 5; i++) {
    const width = s * (1.54 - i * 0.07);
    box(g, i % 2 ? style.base : style.wall, 0, i * height / 5, 0, width, 0.055, width);
  }
  box(g, style.base, 0, height, 0, 1.37 * s, 0.18, 1.37 * s);
  parapet(g, a === 'snow_pass' ? plaster : style.base, 0, height + 0.15, 0, 1.25 * s, 1.25 * s);
  const fireAndSmoke = new THREE.Group();
  brazier(fireAndSmoke, 0, height + 0.09, 0, 0.63 * s, items, 5);
  batch(fireAndSmoke);
  g.add(fireAndSmoke);
  return fireAndSmoke;
}

function millet(g: THREE.Group, x: number, y: number, z: number, w: number, d: number) {
  box(g, 0x937347, x, y + 0.09, z, w, 0.18, d);
  for (let i = -w / 2 + 0.12; i < w / 2; i += 0.22) {
    box(g, 0xd2a43e, x + i, y + 0.2, z, 0.13, 0.13, d * 0.9);
    for (let j = -d / 2 + 0.16; j < d / 2; j += 0.26) {
      part(g, rockGeo, 0xe3bb54, x + i, y + 0.29, z + j, 0.15, 0.22, 0.14);
    }
  }
}

function wheel(g: THREE.Group, x: number, y: number, z: number, scale: number) {
  const rim = new THREE.Group();
  rim.position.set(x, y, z);
  rim.scale.setScalar(scale);
  part(rim, wheelGeo, wood, 0, 0, 0, 1, 1, 1);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    beam(rim, timber, [0, 0, 0], [Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0], 0.052);
  }
  part(rim, postGeo, bronze, 0, 0, 0, 0.18, 0.17, 0.18, Math.PI / 2);
  batch(rim);
  g.add(rim);
  return rim;
}

export function buildWarringPadStructure(kind: PadBuildingKind, level: number, a: SceneArchetype) {
  const root = new THREE.Group();
  const s = styles[a];
  const items: AnimatedSceneProp[] = [];
  let turretHead: THREE.Group | null = null;
  let crystalSpin: THREE.Group | null = null;
  const gilded = level >= 3;
  if (kind === 'crossbow') {
    part(root, postGeo, s.base, 0, 0.16, 0, 2.15, 0.32, 2.15);
    part(root, postGeo, s.wall, 0, 0.36, 0, 1.97, 0.12, 1.97);
    const deck = 0.41 + 0.64 + level * 0.23;
    watchtower(root, a, 0.41, deck - 0.41, 1.26, gilded);
    if (level >= 2) parapet(root, timber, 0, deck + 0.13, 0, 1.38, 1.38);
    if (gilded) pavilion(root, a, deck + 0.98, 0.91, 0.91, 0.31, true, false);
    turretHead = new THREE.Group();
    turretHead.position.set(0, deck + 0.27, 0);
    box(turretHead, bronze, 0, 0, 0, 0.17, 0.27, 0.25);
    box(turretHead, timber, 0, 0.15, 0.09, 0.19, 0.12, 1.16);
    for (const sign of [-1, 1]) {
      beam(turretHead, wood, [0, 0.17, 0.31], [sign * 0.57, 0.17, 0.13], 0.079);
      beam(turretHead, gild, [sign * 0.57, 0.17, 0.13], [0, 0.17, -0.31], 0.018);
    }
    beam(turretHead, bronze, [0, 0.24, -0.23], [0, 0.24, 0.73], 0.046);
  } else if (kind === 'catapult') {
    const deck = 0.28 + level * 0.18;
    masonry(root, s.base, 0, 0, 0, 2.09, deck, 1.92);
    parapet(root, gilded ? gild : s.wall, 0, deck, 0, 1.95, 1.78);
    turretHead = new THREE.Group();
    turretHead.position.y = deck;
    for (const sign of [-1, 1]) {
      for (const z of [-0.57, 0.57]) beam(turretHead, timber, [sign * 0.51, 0.04, z], [sign * 0.33, 1, 0], 0.105);
      box(turretHead, wood, sign * 0.51, 0.05, 0, 0.12, 0.1, 1.4);
      beam(turretHead, 0xa18465, [0, 0.7, -0.49], [sign * 0.47, 0.1, -0.7], 0.023);
    }
    beam(turretHead, bronze, [-0.49, 0.98, 0], [0.49, 0.98, 0], 0.105);
    beam(turretHead, wood, [0, 0.61, -0.64], [0, 1.4, 0.78], 0.13);
    part(turretHead, rockGeo, glow, 0, 1.42, 0.77, 0.25, 0.28, 0.24);
    for (let i = 0; i < level + 2; i++) part(root, rockGeo, s.base, 0.74 - (i % 2) * 0.19, deck + 0.16 + Math.floor(i / 2) * 0.1, -0.64, 0.29, 0.29, 0.29);
  } else if (kind === 'beacon') {
    crystalSpin = beacon(root, a, 1.18 + level * 0.43, items);
    if (gilded) box(root, gild, 0, 1.05, 0, 1.43, 0.08, 1.43);
  } else if (kind === 'barracks') {
    const base = level * 0.1;
    masonry(root, s.base, 0, 0, 0, 1.98, base, 1.66);
    pavilion(root, a, base, 1.64, 1.26, 0.7 + base, gilded);
    if (level >= 2) lantern(root, -0.59, base + 0.59, 0.83, 0.17);
    if (gilded) pavilion(root, a, 1.27, 0.87, 0.78, 0.34, true);
    barricade(root, 0.44, 0.93, 0.82);
    drum(root, -0.64, base, 0.77, 0.48);
    flag(root, [], 0x92362d, 0.84, base, 0.73, 1.16);
    box(root, timber, -0.93, 0.29, 0.02, 0.13, 0.09, 0.85);
    for (const z of [-0.25, 0, 0.25]) {
      beam(root, wood, [-0.9, 0, z], [-1.02, 0.84, z], 0.043);
      part(root, rockGeo, bronze, -1.02, 0.84, z, 0.13, 0.18, 0.08);
    }
  } else {
    for (let i = 0; i < level + 1; i++) millet(root, -0.36, i * 0.1, 0.76 - i * 0.46, 1.26, 0.44);
    const granary = new THREE.Group();
    granary.position.set(0.64, 0.11, -0.42);
    box(granary, timber, 0, 0.36, 0, 0.76, 0.64, 0.68);
    box(granary, wood, 0, 0.34, 0.36, 0.28, 0.48, 0.05);
    roof(granary, 0xb38e46, gilded ? gild : timber, 0.68, 0.97, 0.94, 0.34);
    batch(granary);
    freeze(granary);
    root.add(granary);
    if (level >= 2) {
      box(root, 0x699491, 0.7, 0.08, 0.51, 0.57, 0.09, 0.96);
      crystalSpin = wheel(root, 0.7, 0.48, 0.62, 0.88);
      items.push({ kind: 'wheel', object: crystalSpin, height: 0.48, phase: 0 });
    }
  }
  if (turretHead) {
    batch(turretHead);
    root.add(turretHead);
  }
  batch(root);
  return { root, turretHead, crystalSpin, items };
}

export function buildWarringEnemyCamp(
  color: number, a: SceneArchetype, flags: THREE.Object3D[], items?: AnimatedSceneProp[]
) {
  const g = new THREE.Group();
  watchtower(g, a, 0.12, 2.17, 1.43, false);
  flag(g, flags, color, 0.73, 2.37, 0.62, 1.72);
  for (const side of [-1, 1]) {
    const x = side * 1.96;
    const z = 0.71 * side;
    box(g, wood, x, 0.14, z, 1.42, 0.18, 1.6);
    const tent = new THREE.Group();
    tent.position.set(x, 0, z);
    box(tent, color, 0, 0.35, 0, 1.27, 0.49, 1.38);
    for (const slope of [-1, 1]) {
      part(tent, boxGeo, color, slope * 0.36, 0.85, 0, 0.99, 0.062, 1.59, 0, 0, -slope * 0.66);
      beam(tent, timber, [0, 1.17, 0.79], [slope * 0.72, 0.56, 0.79], 0.062);
    }
    beam(tent, timber, [0, 1.17, -0.82], [0, 1.17, 0.82], 0.06);
    batch(tent);
    freeze(tent);
    g.add(tent);
    box(g, 0x312b27, x, 0.41, z + 0.69, 0.42, 0.62, 0.04);
    beam(g, timber, [x, 0.17, z + 0.83], [x, 1.31, z + 0.55], 0.06);
  }
  for (let i = 0; i < 48; i++) {
    const angle = i * Math.PI / 24;
    if (i >= 9 && i <= 15) continue;
    const x = Math.cos(angle) * 2.93;
    const z = Math.sin(angle) * 2.93;
    const height = 0.9 + (i % 3) * 0.09;
    part(g, postGeo, i % 2 ? wood : timber, x, height / 2 + 0.1, z, 0.33, height, 0.33);
    part(g, spikeGeo, timber, x, height + 0.22, z, 0.32, 0.25, 0.32);
  }
  brazier(g, -0.65, 0.14, 1.72, 0.68, items, a === 'changping' ? 2 : 0);
  drum(g, 0.98, 0.15, 1.64, 0.75);
  batch(g);
  return g;
}

export function updateAnimatedSceneProps(items: AnimatedSceneProp[], t: number) {
  for (const { object, kind, phase, height, originX = 0, originZ = 0 } of items) {
    if (kind === 'wheel') {
      object.rotation.z = -t * 1.4;
    } else if (kind === 'flame') {
      object.scale.set(1 + Math.sin(t * 11 + phase) * 0.09, 1 + Math.sin(t * 16 + phase) * 0.22, 1);
      object.rotation.z = Math.sin(t * 7 + phase) * 0.08;
    } else {
      const age = (t * 0.49 + phase) % 1;
      object.position.set(originX + age * 0.46, height + age * 2.2, originZ - age * 0.32);
      object.rotation.y = age * 2;
      object.scale.setScalar(Math.sin(Math.PI * age) * (0.49 + age * 0.69));
    }
  }
}

// Low-relief features use the road geometry for crossings. Tall scenery stays
// outside the play area and is checked with its full footprint before placement.
function landmark(ctx: TerrainBuildContext, x: number, z: number, radius: number) {
  if (!ctx.isClearOfKeySpots(x, z, radius + 2.6)) return false;
  if (Math.hypot(x, z) < 11.8 + radius) return false;
  if (ctx.camps.some(c => Math.hypot(x - c.x, z - c.z) < 4 + radius)) return false;
  return ctx.roads.every(road => road.slice(1).every((b, i) => {
    const a = road[i];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const t = THREE.MathUtils.clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    return Math.hypot(x - a.x - t * dx, z - a.z - t * dz) > radius + 1.65;
  }));
}

function tree(g: THREE.Group, kind: 'pine' | 'maple' | 'plum' | 'snow' | 'scholar', x: number, z: number, s: number, turn: number) {
  const pine = kind === 'pine' || kind === 'snow';
  const colors = kind === 'plum' ? [0xd98e9c, 0xe9aab4, 0xb56883]
    : kind === 'maple' ? [0xb9482d, 0xc8772e, 0xd99a33]
    : kind === 'scholar' ? [0xc29938, 0xd7a53e, 0xa4803c]
    : [0x334e37, 0x4b6443, 0x59704b];
  const end: XYZ = [x + Math.cos(turn) * s * 0.22, s * 1.25, z + Math.sin(turn) * s * 0.22];
  beam(g, wood, [x, 0, z], [x - s * 0.17, s * 0.58, z], s * 0.24, true);
  beam(g, kind === 'scholar' ? 0xe3cda6 : timber, [x - s * 0.17, s * 0.54, z], end, s * 0.20, true);
  for (let i = 0; i < 5; i++) {
    const angle = turn + i * 2.4;
    const reach = (pine ? 0.65 - i * 0.09 : 0.67) * s;
    const bx = end[0] + Math.cos(angle) * reach;
    const bz = end[2] + Math.sin(angle) * reach;
    const y = s * (0.86 + i * (pine ? 0.16 : 0.10));
    beam(g, timber, [x - s * 0.12, y - s * 0.39, z], [bx, y, bz], s * 0.09, true);
    for (let j = 0; j < 3; j++) {
      const px = bx + Math.cos(angle + j * 2.1) * s * 0.19;
      const pz = bz + Math.sin(angle + j * 2.1) * s * 0.19;
      const size = s * (pine ? 1.08 - i * 0.12 : 0.76);
      part(g, rockGeo, colors[(i + j) % colors.length], px, y, pz, size, size * (pine ? 0.45 : 0.65), size, 0, angle);
      if (kind === 'snow') part(g, rockGeo, 0xe4edf1, px, y + size * 0.15, pz, size * 0.92, size * 0.27, size * 0.88);
    }
  }
}

function bamboo(g: THREE.Group, x: number, z: number, rand: () => number) {
  for (let i = 0; i < 17; i++) {
    const bx = x + (rand() - 0.5) * 2.15;
    const bz = z + (rand() - 0.5) * 2.15;
    const height = 0.95 + rand() * 1.62;
    const lean = (rand() - 0.5) * 0.46;
    beam(g, 0x4b7443, [bx, 0, bz], [bx + lean, height, bz], 0.078, true);
    for (let j = 1; j <= 4; j++) {
      const t = j / 5;
      part(g, postGeo, 0x98a45c, bx + lean * t, height * t, bz, 0.092, 0.038, 0.092);
      const dx = j % 2 ? 0.24 : -0.24;
      part(g, rockGeo, j % 2 ? 0x608e49 : 0x3f703c, bx + lean * t + dx, height * t + 0.16, bz, 0.58, 0.16, 0.16, 0, j * 0.7, dx);
    }
  }
}

function cliffs(g: THREE.Group, a: SceneArchetype, ctx: TerrainBuildContext) {
  const colors = a === 'hangu' ? [0xb98450, 0xc7975d, 0xa87543]
    : a === 'maling' ? [0x757972, 0x888d80, 0x666f66]
    : a === 'coast' ? [0x4d5b5b, 0x66706a, 0x515f61]
    : [0x59676f, 0x68757d, 0x77848a];
  // Split into sectors so offscreen mountains can be culled as a group.
  for (let sector = 0; sector < 6; sector++) {
    const rocks = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const angle = (sector + i / 7) * Math.PI / 3;
      if (a === 'coast' && Math.cos(angle) < 0.18) continue;
      const radius = (a === 'hangu' ? 26 : 27.5) + ctx.rand() * 5;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const width = 5 + ctx.rand() * 4;
      if (!landmark(ctx, x, z, width * 0.56)) continue;
      const height = (a === 'coast' ? 3.4 : 7) + ctx.rand() * 6;
      part(rocks, rockGeo, colors[i % 3], x, height * 0.27, z, width * 1.3, height * 1.18, width, 0.14, angle);
      part(rocks, rockGeo, colors[(i + 1) % 3], x - Math.cos(angle) * 0.56, height * 0.48, z, width, height * 0.98, width * 0.83, 0, angle + 0.4);
      part(rocks, rockGeo, a === 'snow_pass' ? 0xe1eaf0 : a === 'maling' ? 0x657449 : colors[1], x, height * 0.85, z, width * 0.82, height * 0.32, width * 0.7, 0.08, angle);
      if (a === 'hangu' && i % 3 === 0) {
        const px = x - Math.cos(angle) * width * 0.41;
        const pz = z - Math.sin(angle) * width * 0.41;
        const walkway = new THREE.Group();
        walkway.position.set(px, height * 0.38, pz);
        walkway.rotation.y = -angle;
        for (let j = -6; j <= 6; j++) {
          box(walkway, timber, 0, 0, j * 0.25, 1, 0.11, 0.23);
          if (j % 3 === 0) beam(walkway, wood, [-0.48, 0.53, j * 0.25], [0.4, -0.63, j * 0.25], 0.09);
        }
        box(walkway, timber, -0.47, 0.51, 0, 0.08, 0.07, 3.3);
        batch(walkway);
        freeze(walkway);
        rocks.add(walkway);
      }
    }
    batch(rocks);
    freeze(rocks);
    g.add(rocks);
  }
}

// A shallow strip tessellated in world space. Waves, rapids and shore foam
// are geometry, and the road surface remains visible at every crossing.
function water(g: THREE.Group, color: number, outline: readonly Point[], y: number, ice = false, shore = false) {
  const shape = new THREE.Shape(outline.map(p => new THREE.Vector2(p.x, -p.z)));
  const geometry = new THREE.ShapeGeometry(shape);
  const material = new THREE.MeshStandardMaterial({
    color, roughness: ice ? 0.32 : 0.37, metalness: 0.06,
    transparent: ice, opacity: ice ? 0.82 : 1
  });
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 waterPoint;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nwaterPoint = position.xy;'
    );
    shader.fragmentShader = 'varying vec2 waterPoint;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
       float ripples = sin(waterPoint.x * 3.6 + sin(waterPoint.y * 0.9) * 2.0 + waterPoint.y * 1.55);
       float sheen = smoothstep(0.6, 1.0, ripples) * (0.5 + 0.5 * sin(waterPoint.x * 1.36 - waterPoint.y * 0.63));
       diffuseColor.rgb *= 0.93 + 0.18 * sheen;`
    );
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = y;
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  freeze(mesh);
  const layer = new THREE.Group();
  layer.add(mesh);
  g.add(layer);
  if (shore) {
    for (let i = 1; i < outline.length; i++) {
      const a = outline[i - 1];
      const b = outline[i];
      beam(g, ice ? 0xc2d8e1 : 0xc6cfbb, [a.x, y, a.z], [b.x, y, b.z], ice ? 0.055 : 0.075);
    }
  }
}

function crossing(a: Point, b: Point, c: Point, d: Point) {
  const rx = b.x - a.x;
  const rz = b.z - a.z;
  const sx = d.x - c.x;
  const sz = d.z - c.z;
  const det = rx * sz - rz * sx;
  if (Math.abs(det) < 0.001) return null;
  const t = ((c.x - a.x) * sz - (c.z - a.z) * sx) / det;
  const u = ((c.x - a.x) * rz - (c.z - a.z) * rx) / det;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: a.x + rx * t, z: a.z + rz * t, yaw: Math.atan2(rx, rz) };
}

function bridge(g: THREE.Group, x: number, z: number, yaw: number, length: number, imperial: boolean, footbridge = false) {
  const deck = new THREE.Group();
  deck.position.set(x, 0, z);
  deck.rotation.y = yaw;
  const width = footbridge ? 1.35 : imperial ? 3.35 : 2.9;
  const surface = imperial ? plaster : 0x927559;
  const runs = Math.ceil(length / 0.25);
  const step = length / runs;
  const rise = (t: number) => imperial ? 0.07 + Math.sin(Math.PI * t) * 0.76 : 0.11 + Math.sin(Math.PI * t) * 0.06;
  for (let i = 0; i < runs; i++) {
    const t = (i + 0.5) / runs;
    const lz = (t - 0.5) * length;
    box(deck, surface, 0, rise(t), lz, width, 0.14, step * 0.99);
    if (imperial) box(deck, 0xc8bda6, 0, rise(t) + 0.079, lz, 1.03, 0.026, step * 0.91);
    if (!imperial && i % 5 === 2) {
      part(deck, postGeo, wood, 0, 0.042, lz, 0.31, width + 0.38, 0.31, 0, 0, Math.PI / 2);
    }
  }
  for (const side of [-1, 1]) {
    const bx = side * (width * 0.5 - 0.08);
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const lz = (t - 0.5) * length;
      const h = imperial ? 0.29 : 0.23;
      box(deck, imperial ? plaster : timber, bx, rise(t) + h * 0.5, lz, 0.09, h, 0.09);
      if (i < 8) beam(deck, imperial ? plaster : wood, [bx, rise(t) + h, lz], [bx, rise(t + 0.125) + h, lz + length / 8], 0.057);
    }
    if (imperial) {
      for (const end of [-1, 1]) {
        const px = side * (width / 2 + 0.26);
        const pz = end * (length / 2 + 0.13);
        box(deck, 0xc9bfae, px, 0.11, pz, 0.46, 0.22, 0.46);
        part(deck, postGeo, plaster, px, 0.78, pz, 0.22, 1.36, 0.22);
        box(deck, plaster, px, 1.33, pz, 0.52, 0.12, 0.18);
        part(deck, rockGeo, plaster, px, 1.51, pz, 0.31, 0.29, 0.29);
      }
    }
  }
  batch(deck);
  freeze(deck);
  g.add(deck);
}

function stream(g: THREE.Group, a: SceneArchetype, ctx: TerrainBuildContext) {
  const ice = a === 'snow_pass';
  const brook = a === 'maling';
  // Keep the stream outside the inner courtyard. Its bend shifts away from
  // the eastern camp, leaving the confluence open for the play camera.
  const axis = [-30, -23, -16, -9, 0, 9, 16, 23, 30].map((x, i) => ({
    x, z: (brook ? -15.6 : 13.8) + Math.sin(i * 0.74) * (brook ? 1.25 : 1.1)
  }));
  const width = brook ? 1.63 : 2.58;
  const edge = (offset: number) => axis.map(p => ({ x: p.x, z: p.z + offset }));
  water(g, ice ? 0x90bcca : brook ? 0x5e8c82 : 0x78959a, [...edge(-width / 2), ...edge(width / 2).reverse()], 0.021, ice, true);
  const decks: Point[] = [];
  for (const road of ctx.roads) {
    for (let j = 1; j < road.length; j++) {
      for (let i = 1; i < axis.length; i++) {
        const hit = crossing(road[j - 1], road[j], axis[i - 1], axis[i]);
        if (!hit || decks.some(p => Math.hypot(p.x - hit.x, p.z - hit.z) < 3)) continue;
        decks.push(hit);
        if (!ice) bridge(g, hit.x, hit.z, hit.yaw, width + 0.86, false);
      }
    }
  }
  if (brook) {
    const p = axis.find(point => landmark(ctx, point.x, point.z, 1.4));
    if (p) bridge(g, p.x, p.z, 0, width + 0.7, false, true);
  }
  for (let i = 0; i < 150; i++) {
    const k = Math.floor(ctx.rand() * (axis.length - 1));
    const t = ctx.rand();
    const x = THREE.MathUtils.lerp(axis[k].x, axis[k + 1].x, t);
    const z = THREE.MathUtils.lerp(axis[k].z, axis[k + 1].z, t) + (ctx.rand() < 0.5 ? -1 : 1) * (width * 0.49 + ctx.rand() * 0.74);
    if (!landmark(ctx, x, z, 0.25)) continue;
    const scale = 0.14 + ctx.rand() * 0.38;
    part(g, rockGeo, ice ? 0xd3e1e8 : i % 2 ? 0x9d9988 : 0x6e7979, x, 0.04, z, scale, scale * 0.54, scale * 0.91, 0, t * 7).castShadow = false;
  }
}

function imperialGround(g: THREE.Group, ctx: TerrainBuildContext) {
  const inner = 12.2;
  const outer = 15;
  const span = (radius: number) => [
    { x: -radius, z: -radius }, { x: radius, z: -radius },
    { x: radius, z: radius }, { x: -radius, z: radius }
  ];
  const inside = span(inner);
  const outside = span(outer);
  const bridges: Point[] = [];
  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4;
    water(g, 0x40978d, [inside[i], inside[next], outside[next], outside[i]], 0.021);
    const center = span((inner + outer) / 2);
    let hit: ReturnType<typeof crossing> = null;
    for (const road of ctx.roads) {
      for (let j = 1; j < road.length && !hit; j++) hit = crossing(road[j - 1], road[j], center[i], center[next]);
    }
    hit ??= { x: (center[i].x + center[next].x) / 2, z: (center[i].z + center[next].z) / 2, yaw: i % 2 ? Math.PI / 2 : 0 };
    bridges.push(hit);
    bridge(g, hit.x, hit.z, hit.yaw, outer - inner + 0.93, true);
    for (const radius of [inner, outer]) {
      const edge = span(radius);
      for (let n = 0; n < 40; n++) {
        const t = (n + 0.5) / 40;
        const x = THREE.MathUtils.lerp(edge[i].x, edge[next].x, t);
        const z = THREE.MathUtils.lerp(edge[i].z, edge[next].z, t);
        if (Math.hypot(x - hit.x, z - hit.z) > 2.4 &&
            (radius === inner ? ctx.roads.every(road => road.slice(1).every((b, j) => {
              const aa = road[j];
              return !(x >= Math.min(aa.x, b.x) - 1.62 && x <= Math.max(aa.x, b.x) + 1.62 &&
                z >= Math.min(aa.z, b.z) - 1.62 && z <= Math.max(aa.z, b.z) + 1.62);
            })) : landmark(ctx, x, z, 0.28))) {
          box(g, n % 3 ? plaster : 0xd0c6b3, x, 0.10, z, i % 2 ? 0.27 : radius / 20 - 0.018, 0.19, i % 2 ? radius / 20 - 0.018 : 0.27);
        }
      }
    }
  }
  for (let i = -10; i <= 10; i++) {
    for (let j = -10; j <= 10; j++) {
      if (Math.hypot(i, j) > 11.1) continue;
      box(g, (i * 7 + j * 11) % 5 ? 0xd8cdbc : 0xccc0ad, i, 0.012, j, 0.985, 0.019, 0.985).castShadow = false;
    }
  }
  for (const hit of bridges) {
    const side = Math.abs(hit.x) > Math.abs(hit.z);
    for (const sign of [-1, 1]) {
      const x = side ? Math.sign(hit.x) * 17.4 : hit.x + sign * 4.3;
      const z = side ? hit.z + sign * 4.3 : Math.sign(hit.z) * 17.4;
      if (landmark(ctx, x, z, 1.1)) tree(g, sign === -1 ? 'plum' : 'pine', x, z, 1.45, sign);
    }
  }
}

function coastGround(g: THREE.Group, ctx: TerrainBuildContext) {
  const coast = [
    { x: -26, z: -48 }, { x: -24, z: -34 }, { x: -22, z: -25 },
    { x: -22.8, z: -17 }, { x: -25, z: -9 }, { x: -24, z: -3 },
    { x: -26.5, z: 7 }, { x: -26, z: 17 }, { x: -23, z: 29 }, { x: -25, z: 47 }
  ];
  water(g, 0xbda46e, [...coast.map(p => ({ x: p.x + 2, z: p.z })), { x: -52, z: 48 }, { x: -52, z: -48 }], 0.018);
  water(g, 0x438f91, [...coast, { x: -54, z: 48 }, { x: -54, z: -48 }], 0.021, false, true);
  water(g, 0x386e80, [...coast.map(p => ({ x: p.x - 6.5, z: p.z })), { x: -54, z: 48 }, { x: -54, z: -48 }], 0.023);
  for (let i = 0; i < 13; i++) {
    const z = -29 + i * 4.4;
    const x = -31 - ctx.rand() * 5;
    part(g, rockGeo, i % 2 ? 0x535f60 : 0x677270, x, 0.24, z, 1.45 + ctx.rand() * 2, 1.2 + ctx.rand() * 0.9, 1.7, 0, i);
  }
  for (let i = 0; i < 23; i++) {
    const x = -29.4 + i * 0.27;
    box(g, i % 2 ? timber : wood, x, 0.35, -17.4, 0.26, 0.12, 1.48);
    if (i % 4 === 0) {
      for (const z of [-18.16, -16.64]) part(g, postGeo, wood, x, 0.32, z, 0.17, 0.68, 0.17);
    }
  }
  for (let i = 0; i < 10; i++) {
    const t = i / 9;
    const z = -20.4 + t * 4.2;
    const w = 1.24 * (0.23 + Math.sin(t * Math.PI) * 0.77);
    box(g, wood, -30, 0.16, z, w, 0.26, 0.47);
    box(g, timber, -30, 0.29, z, w * 0.8, 0.09, 0.40);
    for (const sign of [-1, 1]) box(g, wood, -30 + sign * w / 2, 0.38, z, 0.09, 0.22, 0.47);
  }
  beam(g, wood, [-30, 0.38, -18.1], [-30, 2.45, -18.1], 0.1);
  beam(g, timber, [-30.57, 1.88, -18.1], [-29.43, 2.1, -18.1], 0.07);
}

export function buildWarringSceneTerrain(a: SceneArchetype, ctx: TerrainBuildContext) {
  const g = new THREE.Group();
  if (a !== 'xianyang') cliffs(g, a, ctx);
  if (a === 'maling' || a === 'changping' || a === 'snow_pass') stream(g, a, ctx);
  if (a === 'coast') coastGround(g, ctx);
  if (a === 'xianyang') imperialGround(g, ctx);

  const start = ctx.rand() * Math.PI * 2;
  const grove = new THREE.Group();
  const treeKind = a === 'snow_pass' ? 'snow' : a === 'maling' ? 'maple' : 'pine';
  for (let i = 0; i < 65; i++) {
    const angle = start + i * 2.39996;
    const radius = (a === 'xianyang' ? 18.3 : 13.9) + ctx.rand() * (a === 'xianyang' ? 5 : 12);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (!landmark(ctx, x, z, 1.2) || (a === 'coast' && x < -20)) continue;
    if (a === 'xianyang' && Math.max(Math.abs(x), Math.abs(z)) < 16.9) continue;
    if (a === 'maling' && i % 3 !== 0) {
      bamboo(grove, x, z, ctx.rand);
    } else {
      tree(g, a === 'xianyang' && i % 3 === 0 ? 'plum' : treeKind, x, z, 1.1 + ctx.rand() * 0.57, angle);
    }
  }
  if (grove.children.length) {
    instanceStatic(grove);
    freeze(grove);
    g.add(grove);
  }

  if (a === 'hangu') {
    for (const side of [-1, 1]) {
      const candidates = [[14, -11], [16, -1], [14, 11], [22, -9], [23, 2], [23, 10]];
      const location = candidates.find(([x, z]) => landmark(ctx, x * side, z, 1.35));
      if (!location) continue;
      const tower = new THREE.Group();
      tower.position.set(location[0] * side, 0, location[1]);
      beacon(tower, a, 3.25, ctx.animatedSceneProps, 1.08);
      batch(tower);
      freeze(tower);
      g.add(tower);
    }
    for (let i = 0; i < 3; i++) {
      const z = -15.5 - i * 1.66;
      const x = [-2, 2, -10, 10, 17].find(candidate => landmark(ctx, candidate, z, 2.15));
      if (x === undefined) continue;
      box(g, 0xa38651, x, i * 0.13 + 0.12, z, 3.8, 0.25 + i * 0.23, 1.52);
      millet(g, x, 0.25 + i * 0.23, z, 3.63, 1.37);
    }
  } else if (a !== 'xianyang') {
    let details = 0;
    for (let i = 0; i < 80 && details < 6; i++) {
      const angle = i * 0.59 + start;
      const radius = 14.7 + i % 7 * 0.86;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (!landmark(ctx, x, z, 1.52) || (a === 'coast' && x < -19)) continue;
      if (a === 'maling') {
        if (details === 0) tree(g, 'scholar', x, z, 2.1, angle);
        else barricade(g, x, z, 1.55);
      } else if (a === 'changping') {
        for (let j = 0; j < 4; j++) {
          const s = 0.63 - j * 0.115;
          part(g, rockGeo, j % 2 ? 0x88908e : 0x677378, x, 0.15 + j * 0.15, z, s, 0.26, s * 0.8, 0, j);
        }
        if (details % 2) {
          const broken = wheel(g, x + 0.83, 0.24, z + 0.19, 0.87);
          broken.rotation.set(0.5, 0.3, angle);
          freeze(broken);
          beam(g, timber, [x - 0.72, 0, z], [x - 0.5, 0.76, z + 0.16], 0.04);
          beam(g, wood, [x - 0.58, 0, z + 0.41], [x - 0.87, 0.60, z + 0.45], 0.04);
        } else {
          brazier(g, x + 0.76, 0, z, 0.43, ctx.animatedSceneProps, 3);
        }
      } else {
        brazier(g, x, 0, z, 0.65, ctx.animatedSceneProps);
        if (a === 'snow_pass') lantern(g, x + 0.62, 1.05, z, 0.24);
        if (a === 'coast') {
          for (const sign of [-1, 1]) beam(g, bronze, [x + sign * 0.18, 0.37, z + 0.19], [x + sign * 0.36, 0.6, z + 0.29], 0.048);
        }
      }
      details++;
    }
  }
  batch(g);
  freeze(g);
  ctx.terrainGroup.add(g);
}
