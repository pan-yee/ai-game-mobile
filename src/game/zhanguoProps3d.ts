import * as THREE from 'three';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BridgeDeck, WaterNav } from './waterNav.ts';
import type { SceneArchetype } from './campaigns10.ts';
import { bannerTex, contactShadow, createReliefTextures, fireGlowHalo, glowHalo, surfaceNormalMap, surfaceTexture, waterFlowTime } from './textures3d';
import type { ReliefSurface } from './textures3d';
import { applyVertexWind } from './wind3d';
import type { HeroWeaponId } from './weapons';
import type { AllyUnitClass, EnemyArchetype, GeneralId, PadBuildingKind } from './war3dEngine.ts';

export const PLAYER_FACTION_STYLES = {
  baiqi: { char: '秦', bg: '#1b1816', border: '#f4c752', text: '#ffd866', trimHex: 0xb8291e },
  sunbin: { char: '齊', bg: '#8f1f1a', border: '#f4c752', text: '#ffe285', trimHex: 0x2b6cb0 },
  limu: { char: '趙', bg: '#17485c', border: '#f4c752', text: '#ffe285', trimHex: 0x22889c }
} as const satisfies Record<GeneralId, { char: string; bg: string; border: string; text: string; trimHex: number }>;

export type VisualArchetype = SceneArchetype | 'storm_pass';

type Point = { x: number; z: number };
type XYZ = [number, number, number];

export interface SculptedTreePlacement {
  x: number;
  y?: number;
  z: number;
  scale: number;
  yaw: number;
  variant: 'pine' | 'cypress';
}

export interface TerrainBuildContext {
  terrainGroup: THREE.Group;
  waterNav: WaterNav;
  isClearOfKeySpots: (x: number, z: number, radius: number, allowCourtyard?: boolean) => boolean;
  roads: readonly (readonly Point[])[];
  pads: readonly Point[];
  camps: readonly Point[];
  animatedSceneProps: AnimatedSceneProp[];
  treePlacements?: SculptedTreePlacement[];
  rand: () => number;
  storm: boolean;
  snow: boolean;
}

export interface AnimatedSceneProp {
  object: THREE.Object3D;
  kind: 'flame' | 'wheel';
  phase: number;
  hearth?: { size: number; nextPuff: number };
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
const bastionGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
const wheelGeo = new THREE.TorusGeometry(0.45, 0.06, 5, 18);
const shared = new WeakSet<object>();
const materials = new Map<number, THREE.MeshStandardMaterial>();
const glow = new THREE.MeshStandardMaterial({
  color: ember, emissive: 0xff841e, emissiveIntensity: 1.6, roughness: 0.82
});
const flameParts = [-0.19, 0, 0.16].map(dx => rockGeo.clone()
  .scale(0.4, 0.68 - Math.abs(dx), 0.37).rotateZ(dx).translate(dx, 0.25, 0));
const flameGeometry = mergeGeometries(flameParts)!;
flameParts.forEach(geometry => geometry.dispose());
const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 });
shared.add(glow);
shared.add(matte);
const cliffMaterials = new Map<boolean, THREE.MeshStandardMaterial>();
function cliffMaterial(storm: boolean) {
  let material = cliffMaterials.get(storm);
  if (!material) {
    const rockMap = surfaceTexture('cliffGrainTex');
    const rockNormal = surfaceNormalMap('cliffGrainTex');
    material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: false,
      map: rockMap,
      normalMap: rockNormal,
      normalScale: new THREE.Vector2(0.58, 0.58),
      roughness: storm ? 0.92 : 0.96,
      metalness: 0.0,
      envMapIntensity: 0.20
    });
    cliffMaterials.set(storm, material);
    shared.add(material);
  }
  return material;
}

function paint(color: number) {
  let material = materials.get(color);
  if (!material) {
    material = new THREE.MeshStandardMaterial({ color, roughness: 0.86, flatShading: true });
    materials.set(color, material);
    shared.add(material);
  }
  return material;
}

const texturedMaterials = new Map<string, THREE.MeshStandardMaterial>();
const aoMaterials = new WeakMap<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();

interface Eave { y: number; halfWidth: number; halfDepth: number }
const eavesByGroup = new WeakMap<THREE.Group, Eave[]>();

export function applyBakedArchitecturalAO(geometry: THREE.BufferGeometry, eaves: readonly Eave[] = [], recess = 0) {
  const position = geometry.getAttribute('position');
  const source = geometry.getAttribute('color');
  const colors = new Float32Array(position.count * 3);
  const smooth = THREE.MathUtils.smoothstep;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    const base = 0.24 * (1 - smooth(y, 0, 0.75));
    let shelter = 0;
    for (const eave of eaves) {
      const drop = eave.y - y;
      if (drop <= 0 || drop >= 0.5) continue;
      const edge = Math.min(eave.halfWidth - Math.abs(position.getX(i)), eave.halfDepth - Math.abs(position.getZ(i)));
      shelter = Math.max(shelter, 0.30 * smooth(drop, 0, 0.045) * (1 - smooth(drop, 0.08, 0.5)) * smooth(edge, 0, 0.16));
    }
    const occlusion = 1 - (1 - base) * (1 - shelter) * (1 - recess);
    colors[i * 3] = (source?.getX(i) ?? 1) * (1 - occlusion * 0.88);
    colors[i * 3 + 1] = (source?.getY(i) ?? 1) * (1 - occlusion);
    colors[i * 3 + 2] = (source?.getZ(i) ?? 1) * (1 - occlusion * 1.10);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

export function texturedStone(color: number, kind: Parameters<typeof surfaceTexture>[0], roughness = 0.86) {
  const key = `${kind}:${color}:${roughness}`;
  let material = texturedMaterials.get(key);
  if (!material) {
    const map = surfaceTexture(kind);
    const normalMap = surfaceNormalMap(kind);
    material = new THREE.MeshStandardMaterial({
      color, map, normalMap, bumpMap: normalMap ? null : map, bumpScale: 0.026,
      roughness, metalness: kind === 'bronzeMetalTex' ? 0.70 : 0
    });
    texturedMaterials.set(key, material);
    shared.add(material);
  }
  return material;
}

function bronzeMaterial() {
  return texturedStone(0xd6ad73, 'bronzeMetalTex', 0.28);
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

function box(g: THREE.Group, c: number | THREE.MeshStandardMaterial, x: number, y: number, z: number, w: number, h: number, d: number) {
  return part(g, boxGeo, c, x, y, z, w, h, d);
}

function beam(g: THREE.Group, color: number | THREE.MeshStandardMaterial, a: XYZ, b: XYZ, width: number, round = false) {
  const start = new THREE.Vector3(...a);
  const axis = new THREE.Vector3(...b).sub(start);
  const center = start.addScaledVector(axis, 0.5);
  const mesh = part(g, round ? postGeo : boxGeo, color, center.x, center.y, center.z, width, axis.length(), width);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
  freeze(mesh);
}

// Bake static opaque details into one vertex-colored mesh per shadow class.
// Moving flags, mechanisms and flames stay in their own local groups.
function batch(group: THREE.Group, vertexMaterial = matte, ownedGeometry?: ReadonlySet<THREE.BufferGeometry>, architecture = false) {
  const eaves = architecture ? eavesByGroup.get(group) : undefined;
  const buckets = [[], []] as THREE.BufferGeometry[][];
  const mapped = new Map<THREE.MeshStandardMaterial, THREE.Mesh[]>();
  for (const child of [...group.children]) {
    if (!(child instanceof THREE.Mesh) || child.material === glow || child.userData.sharedResources) continue;
    if (child.material.map || child.material.metalness > 0) {
      const entries = mapped.get(child.material) ?? [];
      entries.push(child);
      mapped.set(child.material, entries);
      continue;
    }
    const geo = child.geometry.index ? child.geometry.toNonIndexed()
      : ownedGeometry?.has(child.geometry) ? child.geometry : child.geometry.clone();
    geo.applyMatrix4(child.matrix);
    const color = child.material.color as THREE.Color;
    if (!geo.hasAttribute('color')) {
      const colors = new Float32Array(geo.attributes.position.count * 3);
      for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    if (architecture) applyBakedArchitecturalAO(geo, eaves, child.userData.recess);
    if (!vertexMaterial.bumpMap && !vertexMaterial.map && !vertexMaterial.normalMap) geo.deleteAttribute('uv');
    buckets[child.castShadow ? 1 : 0].push(geo);
    group.remove(child);
  }
  for (const [material, meshes] of mapped) {
    if ((!architecture && meshes.length < 2) || meshes.some(mesh => !mesh.geometry.attributes.uv)) continue;
    const parts = meshes.map(mesh => {
      const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      geometry.applyMatrix4(mesh.matrix);
      if (architecture) applyBakedArchitecturalAO(geometry, eaves, mesh.userData.recess);
      return geometry;
    });
    const merged = mergeGeometries(parts);
    parts.forEach(geo => geo.dispose());
    if (!merged) continue;
    group.remove(...meshes);
    let bakedMaterial = material;
    if (architecture) {
      bakedMaterial = aoMaterials.get(material) ?? material.clone();
      bakedMaterial.vertexColors = true;
      aoMaterials.set(material, bakedMaterial);
      shared.add(bakedMaterial);
    }
    const mesh = new THREE.Mesh(merged, bakedMaterial);
    mesh.castShadow = meshes.some(source => source.castShadow);
    mesh.receiveShadow = true;
    freeze(mesh);
    group.add(mesh);
  }
  buckets.forEach((parts, index) => {
    if (!parts.length) return;
    const mesh = new THREE.Mesh(mergeGeometries(parts), vertexMaterial);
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
    if (!(object instanceof THREE.Mesh) || object.userData.sharedResources || !(object.material instanceof THREE.MeshStandardMaterial)) continue;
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
    if (material.customProgramCacheKey() === 'wind-canopy') mesh.customDepthMaterial = canopyDepth;
    freeze(mesh);
    group.add(mesh);
  }
}

export function disposeOwnedPropGeometry(mesh: THREE.Mesh): void {
  if (!mesh.userData.sharedResources && !shared.has(mesh.geometry)) mesh.geometry.dispose();
}

export function clearScenePropGroup(group: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const localMaterials = new Set<THREE.Material>();
  group.traverse(object => {
    if (object instanceof THREE.InstancedMesh) object.dispose();
    if (object instanceof THREE.Sprite && !object.userData.sharedResources && !shared.has(object.material)) localMaterials.add(object.material);
    if (!(object instanceof THREE.Mesh) || object.userData.sharedResources) return;
    if (!shared.has(object.geometry)) geometries.add(object.geometry);
    if (object.userData.sharedMaterial) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!shared.has(material)) localMaterials.add(material);
    }
  });
  geometries.forEach(geometry => geometry.dispose());
  localMaterials.forEach(material => material.dispose());
  group.clear();
}

export function buildOilBarrel3D() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const lacquer = new THREE.MeshStandardMaterial({ color: 0x972923, roughness: 0.84 });
  const seams = new THREE.MeshStandardMaterial({ color: 0x63201a, roughness: 0.89 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x474047, roughness: 0.8, metalness: 0.65 });
  const timber = new THREE.MeshStandardMaterial({ color: 0x674227, roughness: 0.89 });
  const amber = new THREE.MeshStandardMaterial({ color: 0xffdc8c, emissive: 0xff6b15, emissiveIntensity: 2 });
  const profile = [[0.36, 0.04], [0.43, 0.08], [0.51, 0.31], [0.54, 0.62],
    [0.51, 0.93], [0.43, 1.16], [0.36, 1.2]].map(([r, y]) => new THREE.Vector2(r, y));

  function part(geometry: THREE.BufferGeometry, material: THREE.Material, y = 0): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    mesh.castShadow = true;
    body.add(mesh);
    return mesh;
  }

  part(new THREE.LatheGeometry(profile, 28), seams);
  const staveProfile = profile.map(point => new THREE.Vector2(point.x + 0.011, point.y));
  const staves = new THREE.LatheGeometry(staveProfile, 2, 0.025, Math.PI / 7 - 0.05);
  for (let i = 0; i < 14; i++) part(staves, lacquer).rotation.y = i * Math.PI / 7;
  part(new THREE.CylinderGeometry(0.38, 0.4, 0.08, 24), timber, 1.16);
  for (const y of [0.23, 1.01]) {
    const band = [[0.476, -0.064], [0.505, -0.047], [0.505, 0.047], [0.476, 0.064]]
      .map(([r, height]) => new THREE.Vector2(r, height));
    part(new THREE.LatheGeometry(band, 28), iron, y);
  }
  part(new THREE.CylinderGeometry(0.12, 0.15, 0.085, 12), iron, 1.22);
  const wick = part(new THREE.CylinderGeometry(0.028, 0.038, 0.2, 8), timber, 1.33);
  wick.rotation.z = -0.44;
  const spark = part(new THREE.OctahedronGeometry(0.105), amber, 1.44);
  spark.position.x = 0.06;
  spark.castShadow = false;
  const fuseHalo = fireGlowHalo(0.95);
  fuseHalo.position.copy(spark.position);
  body.add(fuseHalo);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 0.97, 40),
    new THREE.MeshBasicMaterial({ color: 0xff773e, transparent: true, opacity: 0.54, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  root.add(ring);
  return { root, body, spark, ring, fuseHalo };
}

const styles = {
  hangu:    { wall: 0xb78955, base: 0x8d8579, roof: 0x343b45, post: 0x963e2b, banner: 0x22222a },
  maling:   { wall: 0x796a55, base: 0xa5a398, roof: 0x38404a, post: 0x784531, banner: 0xa03c32 },
  coast:    { wall: 0xa8a18b, base: 0x787b76, roof: 0x3b5257, post: 0x80543f, banner: 0x396966 },
  changping:{ wall: 0x987f60, base: 0x777d7d, roof: 0x30363e, post: 0x564235, banner: 0x643238 },
  storm_pass: { wall: 0x465663, base: 0x323f4c, roof: 0x25353f, post: 0x684438, banner: 0x793d38 },
  snow_pass:{ wall: 0x858e98, base: 0x626b77, roof: 0x414d5f, post: 0x684438, banner: 0x793d38 },
  xianyang: { wall: plaster, base: 0xbcb4a8, roof: 0x252833, post: 0x9c412e, banner: 0x22222a }
} satisfies Record<VisualArchetype, Record<string, number>>;

function roofHeight(u: number, v: number) {
  return 0.18 + 0.82 * (1 - Math.abs(v)) ** 2 + 0.40 * Math.abs(u) ** 8 * Math.abs(v) ** 4;
}

function roofX(u: number, v: number) {
  return u * (0.37 + 0.13 * Math.abs(v));
}

function makeRoof() {
  const points: number[] = [];
  const uv: number[] = [];
  const indices: number[] = [];
  const columns = 48;
  const rows = 12;
  for (let j = 0; j <= rows; j++) {
    const v = 2 * j / rows - 1;
    for (let i = 0; i <= columns; i++) {
      const u = 2 * i / columns - 1;
      uv.push(i / columns, j / rows);
      points.push(roofX(u, v), roofHeight(u, v) + (i % 2) * 0.072, v * 0.5);
      if (i === columns || j === rows) continue;
      const k = j * (columns + 1) + i;
      indices.push(k, k + columns + 1, k + 1, k + 1, k + columns + 1, k + columns + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const roofGeo = makeRoof();

function roof(g: THREE.Group, color: number, trim: number, y: number, w: number, d: number, h: number) {
  const eaves = eavesByGroup.get(g) ?? [];
  eaves.push({ y: y + 0.05, halfWidth: w / 2, halfDepth: d / 2 });
  eavesByGroup.set(g, eaves);
  part(g, roofGeo, texturedStone(color, 'roofTileTex'), 0, y, 0, w, h, d);
  beam(g, trim, [-0.39 * w, y + h, 0], [0.39 * w, y + h, 0], 0.064);
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const edge = (v: number): XYZ => [roofX(side, v) * w, y + roofHeight(side, v) * h, v * d * 0.5];
      for (let j = 0; j < 4; j++) beam(g, trim, edge(end * j / 4), edge(end * (j + 1) / 4), 0.045);
      const eave = (u: number): XYZ => [roofX(u, end) * w, y + roofHeight(u, end) * h, end * d / 2];
      for (let j = 0; j < 4; j++) beam(g, trim, eave(side * j / 4), eave(side * (j + 1) / 4), 0.037);
    }
    part(g, taperGeo, bronzeMaterial(), side * w * 0.38, y + h + 0.09, 0, 0.12, 0.24, 0.12);
    for (const end of [-1, 1]) {
      part(g, rockGeo, bronzeMaterial(), side * w * 0.5, y + roofHeight(side, end) * h + 0.045, end * d / 2, 0.13, 0.15, 0.13);
    }
  }
}

function pavilion(g: THREE.Group, a: VisualArchetype, y: number, w: number, d: number, h: number, gilded: boolean, enclosed = true) {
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
      part(g, postGeo, texturedStone(s.post, 'timberWoodTex'), px, y + h / 2, pz, 0.13, h, 0.13);
      box(g, s.base, px, y + 0.07, pz, 0.19, 0.12, 0.19);
      box(g, timber, px, y + h - 0.06, pz, 0.26, 0.12, 0.22);
    }
  }
  box(g, wood, 0, y + h, 0, w * 1.1, 0.09, d * 1.08);
  roof(g, s.roof, gilded ? gild : s.roof, y + h, w * 1.2, d * 1.24, w * 0.22);
  if (a === 'snow_pass') part(g, roofGeo, 0xe1edf3, 0, y + h + 0.028, 0, w * 1.03, w * 0.23, d * 0.79);
}

const flagGeometry = new THREE.PlaneGeometry(0.48, 0.49, 7, 7);
const flagDepth = applyVertexWind(new THREE.MeshDepthMaterial({
  depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide
}), 'cloth');
shared.add(flagGeometry);

function flag(g: THREE.Group, flags: THREE.Object3D[], color: number, x: number, y: number, z: number, size = 1, char = '秦') {
  beam(g, wood, [x, y, z], [x, y + size, z], size * 0.04, true);
  const cloth = new THREE.Group();
  cloth.position.set(x, y + size * 0.91, z);
  cloth.scale.setScalar(size);
  box(cloth, gild, 0.27, 0, 0, 0.63, 0.038, 0.045);
  const key = 'wind:' + char + color;
  let textile = texturedMaterials.get(key);
  if (!textile) {
    textile = applyVertexWind(new THREE.MeshStandardMaterial({
      map: bannerTex(char, '#' + color.toString(16).padStart(6, '0'), '#ba9746', '#f4d17d'),
      roughness: 0.88, side: THREE.DoubleSide
    }), 'cloth');
    texturedMaterials.set(key, textile);
    shared.add(textile);
  }
  const textileMesh = new THREE.Mesh(flagGeometry, textile);
  textileMesh.name = 'flag-textile';
  textileMesh.position.set(0.26, -0.26, 0);
  textileMesh.castShadow = true;
  textileMesh.customDepthMaterial = flagDepth;
  cloth.add(textileMesh);
  flags.push(cloth);
  g.add(cloth);
}

function lantern(g: THREE.Group, x: number, y: number, z: number, s: number) {
  part(g, postGeo, glow, x, y, z, s, s * 1.24, s);
  const halo = glowHalo(s * 4.8);
  halo.userData.sceneryHalo = true;
  halo.position.set(x, y, z);
  g.add(halo);
  for (const dy of [-0.66, 0.66]) part(g, postGeo, gild, x, y + s * dy, z, s * 1.12, s * 0.11, s * 1.12);
  box(g, wood, x, y + s, z, 0.026, s * 0.72, 0.026);
}

function brazier(g: THREE.Group, x: number, y: number, z: number, s: number, items?: AnimatedSceneProp[]) {
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    beam(g, bronze, [x + Math.cos(a) * s * 0.35, y, z + Math.sin(a) * s * 0.35], [x, y + s * 0.55, z], s * 0.11);
  }
  part(g, postGeo, bronzeMaterial(), x, y + s * 0.5, z, s * 0.89, s * 0.29, s * 0.89);
  part(g, postGeo, gild, x, y + s * 0.64, z, s, s * 0.075, s);
  const fire = new THREE.Group();
  fire.name = 'brazier-fire';
  fire.position.set(x, y + s * 0.65, z);
  part(fire, flameGeometry, glow, 0, 0, 0, s, s, s).userData.sceneryFlame = true;
  const halo = fireGlowHalo(s * 3.3);
  halo.position.y = s * 0.37;
  halo.userData.sceneryHalo = true;
  fire.add(halo);
  g.add(fire);
  items?.push({
    object: fire, kind: 'flame', phase: x - z,
    hearth: { size: s, nextPuff: 0 }
  });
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
  box(g, texturedStone(color, color === plaster ? 'marbleTileTex' : 'stoneBrickTex'), x, y + h / 2, z, w, h, d);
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
  const facing = texturedStone(color, color === plaster ? 'marbleTileTex' : 'stoneBrickTex');
  for (const side of [-1, 1]) {
    box(g, facing, x, y, z + side * d / 2, w, 0.13, 0.14).userData.recess = 0.13;
    box(g, color, x + side * w / 2, y, z, 0.14, 0.13, d).userData.recess = 0.13;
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

export function buildWarringRoyalKeep(
  a: VisualArchetype, flags: THREE.Object3D[], items: AnimatedSceneProp[], winter = a === 'snow_pass', rankTier = 0
): THREE.Group {
  const keep = new THREE.Group();
  const g = new THREE.Group();
  g.name = 'procedural-keep';
  keep.add(g);
  const s = styles[a];
  const imperial = a === 'xianyang';
  const coast = a === 'coast';
  const qi = a === 'maling';
  const snow = a === 'snow_pass';
  const storm = a === 'storm_pass';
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
    for (let i = 0; i < 9; i++) {
      const x = (i < 5 ? -1 : 1) * (0.77 + (i % 5) * 0.31);
      tripod(g, x, 0.35, 1.75, 0.28);
    }
    bellRack(g, 0, 0.35, -2.1, 5);
  } else {
    const top = coast ? 0.92 : 1.32;
    masonry(g, s.base, 0, 0, -0.25, 4.9, 0.36, 2.8);
    if (coast || snow || storm) masonry(g, s.wall, 0, 0.36, -0.25, 4.65, top - 0.36, 2.64);
    else box(g, texturedStone(s.wall, 'rammedEarthTex'), 0, (top + 0.36) / 2, -0.25, 4.65, top - 0.36, 2.64);
    for (let i = 0; i < 3; i++) box(g, i % 2 ? s.base : s.wall, 0, 0.46 + i * (top - 0.4) / 3, 1.075, 4.67, 0.05, 0.055);
    box(g, snow ? 0xe1edf3 : s.base, 0, top, -0.25, 4.95, 0.16, 2.85);
    parapet(g, snow ? 0xd5e2ed : coast || qi ? timber : s.base, 0, top + 0.08, -0.25, 4.8, 2.68);
    const stairStone = texturedStone(s.base, 'stoneBrickTex', 0.9);
    for (let step = 0; step < 6; step++) {
      const height = (top + 0.08) * (step + 1) / 6;
      box(g, stairStone, 0, height / 2, 2.15 - step * 0.19, 1.32, height, 0.24).userData.recess = step * 0.024;
    }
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
    drum(g, 1.78, top + 0.13, -0.76, 0.57);
    drum(g, -1.78, top + 0.13, -0.76, 0.57);
  }
  for (const sign of [-1, 1]) {
    flag(keep, flags, winter ? 0xa02838 : s.banner, sign * 1.94, imperial ? 0.65 : coast ? 1 : 1.4, 0.69, 0.92,
      winter ? '秦' : qi || coast ? '齊' : a === 'changping' ? '趙' : '秦');
    masonry(g, imperial ? plaster : s.base, sign * 2.26, 0, -1.59, 0.55, 0.69, 0.77);
    pavilionAt(g, a, sign * 2.26, 0.69, -1.59, 0.55);
    box(g, texturedStone(imperial ? plaster : s.wall, imperial ? 'marbleTileTex' : 'rammedEarthTex'),
      sign * 2.27, 0.29, -0.78, 0.39, 0.58, 1.25);
    brazier(keep, sign * 0.94, imperial ? 0.32 : 0, imperial ? 2.38 : 1.7, imperial ? 0.62 : 0.49, items);
    lantern(keep, sign * 1.2, imperial ? 1.72 : 1.94, imperial ? 1.28 : 0.94, 0.20);
  }
  const crownHeight = imperial ? 3.85 : coast || qi ? 2.56 : 3.69;
  for (let rank = 1; rank <= Math.min(rankTier, 3); rank++) {
    for (const side of [-1, 1]) {
      const x = side * (0.38 + rank * 0.2);
      beam(g, gild, [x, crownHeight - 0.09, -0.18], [x + side * 0.16, crownHeight + rank * 0.11, -0.18], 0.07, true);
      box(g, gild, side * 1.48, 1.4 + rank * 0.19, 0.73, 0.40, 0.04, 0.08);
      flag(keep, flags, 0xa12834, side * (1.22 + rank * 0.31), 0.69 + (rank % 2) * 0.34, -0.86 + rank * 0.36, 0.57, '秦');
    }
  }
  keep.add(contactShadow(6, 4.6));
  batch(g, matte, undefined, true);
  batch(keep, matte, undefined, true);
  return keep;
}

function pavilionAt(g: THREE.Group, a: VisualArchetype, x: number, y: number, z: number, size: number) {
  const corner = new THREE.Group();
  corner.position.set(x, y, z);
  pavilion(corner, a, 0, size, size, size * 0.55, a === 'xianyang', false);
  batch(corner, matte, undefined, true);
  g.add(corner);
}

function tripod(g: THREE.Group, x: number, y: number, z: number, size: number) {
  for (let i = 0; i < 3; i++) {
    const angle = i * Math.PI * 2 / 3;
    beam(g, bronze, [x + Math.cos(angle) * size * 0.32, y, z + Math.sin(angle) * size * 0.32],
      [x + Math.cos(angle) * size * 0.26, y + size * 0.5, z + Math.sin(angle) * size * 0.26], size * 0.15, true);
  }
  part(g, postGeo, bronze, x, y + size * 0.57, z, size, size * 0.46, size);
  part(g, postGeo, gild, x, y + size * 0.82, z, size * 1.02, size * 0.10, size * 1.02);
  for (const sign of [-1, 1]) box(g, bronze, x + sign * size * 0.42, y + size * 0.9, z, size * 0.16, size * 0.25, size * 0.24);
}

export function buildHillBastion(a: VisualArchetype, height: number) {
  const root = new THREE.Group();
  const imperial = a === 'xianyang';
  const texture = imperial ? 'marbleTileTex' : 'stoneBrickTex';
  const base = texturedStone(imperial ? 0xd9ccba : styles[a].base, texture);
  const cap = texturedStone(imperial ? plaster : a === 'storm_pass' ? 0x495967 : 0xaaa69a, texture);
  for (const [diameter, y, h] of [[5.25, 0.12, 0.24], [4.94, 0.30, 0.19], [4.66, height * 0.51, height * 0.66], [4.8, height - 0.09, 0.22]]) {
    part(root, bastionGeo, y > height * 0.8 ? cap : base, 0, y, 0, diameter, h, diameter, 0, Math.PI / 8);
  }
  // The inner platform stays open for the tower base and pad interaction frame.
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    const nx = Math.sin(angle);
    const nz = Math.cos(angle);
    for (const tangent of [-0.61, 0, 0.61]) {
      part(root, boxGeo, styles[a].base, nx * 2.06 + nz * tangent, height + 0.13,
        nz * 2.06 - nx * tangent, 0.28, 0.30, 0.30, 0, angle);
    }
    part(root, boxGeo, styles[a].base, nx * 2.23, height * 0.45, nz * 2.23,
      0.35, height * 0.72, 0.27, 0, angle);
    part(root, boxGeo, styles[a].base, nx * 2.06, height - 0.045, nz * 2.06,
      1.64, 0.18, 0.27, 0, angle);
  }
  root.add(contactShadow(6.1));
  batch(root, matte, undefined, true);
  return root;
}

const plinthMaterials = new Map<string, THREE.MeshStandardMaterial>();
function plinthMaterial(kind: ReliefSurface, color: number) {
  const key = kind + '/' + color;
  let material = plinthMaterials.get(key);
  if (!material) {
    const { albedo, normalMap } = createReliefTextures(kind);
    material = new THREE.MeshStandardMaterial({ color, map: albedo, normalMap, roughness: 0.96 });
    shared.add(material);
    plinthMaterials.set(key, material);
  }
  return material;
}

function buildPlinth(sides: number, profile: readonly (readonly [number, number])[], height: number,
  rim: THREE.MeshStandardMaterial, paving: THREE.MeshStandardMaterial, decorate?: (root: THREE.Group) => void) {
  const root = new THREE.Group();
  const wall = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y * height)), sides);
  const floorRadius = profile[profile.length - 1][0];
  const floor = new THREE.CircleGeometry(floorRadius, sides).rotateX(-Math.PI / 2).rotateY(Math.PI / 2);
  // Lathe and floor are local inputs to the architectural batch.
  for (const [geometry, material, y] of [[wall, rim, 0], [floor, paving, height * 0.88]] as const) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    mesh.castShadow = true;
    mesh.userData.recess = geometry === floor ? 0.09 : 0;
    freeze(mesh);
    root.add(mesh);
  }
  decorate?.(root);
  batch(root, matte, undefined, true);
  wall.dispose();
  floor.dispose();
  root.add(contactShadow(profile[0][0] * 2.32));
  return root;
}

export function buildCourtyardTerrace(archetype: VisualArchetype, hillH: number) {
  const cold = archetype === 'snow_pass' || archetype === 'storm_pass';
  return buildPlinth(8, [[2.30, 0], [2.30, 0.17], [2.24, 0.31], [2.13, 0.31], [2.10, 0.76],
    [2.16, 0.88], [2.10, 1], [1.94, 1], [1.89, 0.88]], hillH,
    plinthMaterial('stoneBrick', cold ? 0x8193a6 : 0xa89a86),
    plinthMaterial('flagstone', cold ? 0xb1bec8 : 0xe1cfb5), root => {
      const metal = texturedStone(0xa79260, 'bronzeMetalTex', 0.82);
      for (let i = 0; i < 4; i++) {
        const angle = i * Math.PI / 2 + Math.PI / 4;
        const x = Math.sin(angle) * 1.99;
        const z = Math.cos(angle) * 1.99;
        part(root, postGeo, metal, x, hillH + 0.023, z, 0.27, 0.055, 0.27);
        part(root, taperGeo, metal, x, hillH + 0.101, z, 0.19, 0.12, 0.19);
      }
    });
}

export function buildEnemyCampPlinth(archetype: VisualArchetype) {
  const cold = archetype === 'snow_pass' || archetype === 'storm_pass';
  return buildPlinth(12, [[4.2, 0], [4.14, 0.49], [3.97, 0.78], [3.88, 1], [3.73, 0.88]], 0.16,
    plinthMaterial('stoneBrick', cold ? 0x596575 : 0x6d5943),
    plinthMaterial(cold ? 'flagstone' : 'meadow', cold ? 0xa5adb4 : 0xbba381));
}

export function buildTreasureChest() {
  const root = new THREE.Group();
  const lacquer = texturedStone(0xa34a39, 'timberWoodTex', 0.83);
  const bronzeTrim = texturedStone(0xd5af64, 'bronzeMetalTex', 0.78);
  box(root, lacquer, 0, 0.26, 0, 1.08, 0.43, 0.78);
  const vault = new THREE.Shape();
  vault.moveTo(-0.41, 0);
  vault.quadraticCurveTo(-0.36, 0.28, 0, 0.28);
  vault.quadraticCurveTo(0.36, 0.28, 0.41, 0);
  vault.closePath();
  const lid = new THREE.ExtrudeGeometry(vault, { depth: 1.08, bevelSize: 0.027, bevelThickness: 0.022,
    bevelSegments: 1, curveSegments: 4 }).rotateY(Math.PI / 2).translate(-0.54, 0.46, 0);
  const lidMesh = new THREE.Mesh(lid, lacquer);
  lidMesh.castShadow = true;
  freeze(lidMesh);
  root.add(lidMesh);
  box(root, bronzeTrim, 0, 0.46, 0, 1.13, 0.062, 0.84);
  box(root, bronzeTrim, 0, 0.35, 0.406, 0.15, 0.17, 0.06);
  for (const x of [-0.42, 0.42]) {
    for (const y of [0.15, 0.38]) {
      part(root, postGeo, bronzeTrim, x, y, 0.395, 0.067, 0.032, 0.067, Math.PI / 2);
    }
  }
  batch(root, matte, undefined, true);
  lid.dispose();
  const halo = fireGlowHalo(3.2);
  halo.position.y = 0.67;
  root.add(halo);
  return root;
}

function watchtower(g: THREE.Group, a: VisualArchetype, y: number, h: number, w: number, gilded: boolean, covered = true) {
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      beam(g, wood, [x * w * 0.55, y, z * w * 0.55], [x * w * 0.39, y + h, z * w * 0.39], 0.14);
    }
    beam(g, timber, [-w * 0.48, y + 0.08, x * w * 0.47], [w * 0.41, y + h, x * w * 0.4], 0.085);
    beam(g, timber, [w * 0.48, y + 0.08, x * w * 0.47], [-w * 0.41, y + h, x * w * 0.4], 0.085);
  }
  for (let i = 0; i < 6; i++) box(g, timber, 0, y + h * i / 6, w * (0.62 - i * 0.025), 0.36, 0.06, 0.075);
  if (covered) pavilion(g, a, y + h, w, w, w * 0.5, gilded, false);
  else box(g, timber, 0, y + h, 0, w * 1.13, 0.14, w * 1.13);
}

function beacon(g: THREE.Group, a: VisualArchetype, height: number, items: AnimatedSceneProp[], s = 1) {
  const style = styles[a];
  masonry(g, style.base, 0, 0, 0, 1.68 * s, 0.31 * s, 1.68 * s);
  part(g, taperGeo, style.wall, 0, height * 0.5, 0, 2.2 * s, height, 2.2 * s, 0, Math.PI / 4);
  for (let i = 1; i < 5; i++) {
    const width = s * (1.54 - i * 0.07);
    box(g, i % 2 ? style.base : style.wall, 0, i * height / 5, 0, width, 0.055, width);
  }
  box(g, style.base, 0, height, 0, 1.37 * s, 0.18, 1.37 * s);
  parapet(g, a === 'snow_pass' ? plaster : style.base, 0, height + 0.15, 0, 1.25 * s, 1.25 * s);
  const beaconFire = new THREE.Group();
  brazier(beaconFire, 0, height + 0.09, 0, 0.63 * s, items);
  batch(beaconFire, matte, undefined, true);
  g.add(beaconFire);
  return beaconFire;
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

function wheel(g: THREE.Group, x: number, y: number, z: number, scale: number, rimColor = wood) {
  const rim = new THREE.Group();
  rim.position.set(x, y, z);
  rim.scale.setScalar(scale);
  part(rim, wheelGeo, rimColor, 0, 0, 0, 1, 1, 1);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    beam(rim, timber, [0, 0, 0], [Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0], 0.052);
  }
  part(rim, postGeo, bronze, 0, 0, 0, 0.18, 0.17, 0.18, Math.PI / 2);
  batch(rim);
  g.add(rim);
  return rim;
}

export function factionGlyph(faction: string) {
  return ({ 齐: '齊', 赵: '趙', 魏: '魏', 楚: '楚', 燕: '燕', 韩: '韓', 秦: '秦' } as Record<string, string>)[faction] ?? faction.slice(0, 1);
}

function sword(g: THREE.Group, x: number, color: number, length: number) {
  const blade = polishedArmor(color);
  box(g, wood, x, -0.04, 0, 0.10, 0.29, 0.11);
  part(g, sculptedForm, polishedArmor(gild), x, 0.10, 0, 0.29, 0.096, 0.12);
  part(g, taperGeo, blade, x, 0.10 + length * 0.395, 0, 0.23, length * 0.79, 0.10);
  part(g, swordPoint, blade, x, 0.10 + length * 0.885, 0, 0.175, length * 0.20, 0.076);
  part(g, rockGeo, gild, x, -0.22, 0, 0.14, 0.12, 0.14);
}

function crossbow(g: THREE.Group) {
  box(g, timber, 0, 0.03, 0.19, 0.15, 0.13, 0.78);
  box(g, bronze, 0, 0.13, 0.23, 0.13, 0.16, 0.33);
  for (const sign of [-1, 1]) {
    beam(g, gild, [0, 0.08, 0.44], [sign * 0.45, 0.085, 0.32], 0.052);
    beam(g, wood, [sign * 0.45, 0.085, 0.32], [0, 0.085, 0], 0.013);
  }
}

export function buildHeroWeapon(id: HeroWeaponId) {
  const g = new THREE.Group();
  switch (id) {
    case 'goujian_sword':
      sword(g, 0, 0xb9a85e, 0.94);
      break;
    case 'ganjiang_twin':
      sword(g, -0.13, 0x70bfd4, 0.94);
      sword(g, 0.14, 0xd76b39, 0.76);
      break;
    case 'bronze_ge':
      beam(g, timber, [0, -0.4, 0], [0, 1.13, 0], 0.079, true);
      box(g, gild, 0, 0.91, 0, 0.13, 0.28, 0.13);
      part(g, spikeGeo, 0xaeb67e, 0.23, 1.02, 0, 0.17, 0.48, 0.075, 0, 0, -Math.PI / 2.8);
      break;
    case 'qin_crossbow':
      crossbow(g);
      break;
    case 'battle_axe':
      beam(g, timber, [0, -0.27, 0], [0, 0.63, 0], 0.10, true);
      part(g, rockGeo, 0xb99852, 0.17, 0.62, 0, 0.47, 0.42, 0.12);
      part(g, rockGeo, gild, 0.32, 0.62, 0, 0.16, 0.53, 0.08);
      break;
    case 'mohist_flame':
      part(g, postGeo, bronze, 0, 0.07, 0.16, 0.31, 0.58, 0.31, Math.PI / 2);
      beam(g, gild, [0, 0.07, 0.18], [0, 0.08, 0.59], 0.145, true);
      part(g, rockGeo, glow, 0, 0.08, 0.63, 0.11, 0.12, 0.15);
      break;
    case 'thunder_scroll':
      box(g, 0xf4d694, 0, 0.28, 0, 0.32, 0.47, 0.08);
      for (const x of [-0.17, 0.17]) part(g, postGeo, bronze, x, 0.28, 0, 0.095, 0.57, 0.095);
      for (const y of [0.18, 0.29, 0.4]) box(g, 0x514960, -0.01, y, 0.046, 0.15, 0.025, 0.015);
      break;
    case 'iron_mace':
      beam(g, wood, [0, -0.21, 0], [0, 0.30, 0], 0.10, true);
      part(g, taperGeo, 0x69747b, 0, 0.56, 0, 0.23, 0.64, 0.23, 0, Math.PI / 4);
      for (const y of [0.28, 0.49, 0.73]) box(g, gild, 0, y, 0, 0.21, 0.044, 0.21);
      break;
  }
  batch(g);
  return g;
}

type UnitModel = AllyUnitClass | EnemyArchetype;

function infantry(g: THREE.Group, kind: UnitModel, color: number, mounted = false) {
  const heavy = kind === 'heavy' || kind === 'boss';
  const head = 0xc8a075;
  const slate = 0x303943;
  part(g, taperGeo, color, 0, 0.76, 0, 0.55, 0.69, 0.39, 0, Math.PI / 4);
  part(g, rockGeo, head, 0, 1.29, 0.01, 0.31, 0.35, 0.30);
  part(g, postGeo, kind === 'archer' ? slate : bronze, 0, 1.4, 0, 0.36, 0.17, 0.36);
  part(g, spikeGeo, heavy ? gild : slate, 0, 1.56, 0, heavy ? 0.24 : 0.12, 0.22, 0.16);
  for (const sign of [-1, 1]) {
    beam(g, heavy ? gild : color, [sign * 0.24, 1.05, 0], [sign * 0.30, 0.76, 0.22], heavy ? 0.23 : 0.14);
    if (mounted) beam(g, slate, [sign * 0.14, 0.51, 0], [sign * 0.29, 0.06, 0.14], 0.14);
  }
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 4; j++) box(g, (i + j) % 2 ? bronze : slate, (j - 1.5) * 0.101, 0.75 + i * 0.10, 0.178, 0.096, 0.096, 0.058);
  }
  if (kind === 'halberdier' || heavy || kind === 'infantry') {
    part(g, taperGeo, heavy ? gild : bronze, -0.31, 0.71, 0.34, heavy ? 0.47 : 0.33, heavy ? 0.83 : 0.66, 0.093, 0, Math.PI / 4);
    box(g, color, -0.31, 0.72, 0.40, 0.26, 0.47, 0.026);
  }
  if (kind === 'sapper') {
    part(g, postGeo, wood, 0, 0.83, -0.29, 0.44, 0.59, 0.42);
    for (const y of [0.62, 1.02]) part(g, postGeo, bronze, 0, y, -0.29, 0.46, 0.072, 0.44);
    beam(g, wood, [-0.43, 0.46, 0.28], [-0.52, 1.36, 0.28], 0.1);
    part(g, taperGeo, slate, -0.52, 1.37, 0.28, 0.34, 0.19, 0.12, 0, Math.PI / 4);
  }
  if (kind === 'mohist_pyro') {
    part(g, postGeo, bronze, 0, 0.83, -0.27, 0.37, 0.56, 0.32);
    for (const y of [0.61, 1.05]) part(g, postGeo, gild, 0, y, -0.27, 0.39, 0.062, 0.34);
  }
  const hand = new THREE.Group();
  hand.position.set(0.34, 0.84, 0.29);
  hand.scale.setScalar(kind === 'halberdier' ? 0.9 : 0.72);
  hand.add(buildHeroWeapon(kind === 'archer' ? 'qin_crossbow' : kind === 'mohist_pyro' ? 'mohist_flame'
    : kind === 'halberdier' || kind === 'cavalry' ? 'bronze_ge' : 'goujian_sword'));
  g.add(hand);
}

export interface UnitRig {
  root: THREE.Group;
  body: THREE.Group;
  flags: THREE.Object3D[];
  wheels: THREE.Group[];
  legs: THREE.Group[];
}

const horseFormGeo = new THREE.IcosahedronGeometry(0.5, 1);

function horse(g: THREE.Group, legs: THREE.Group[], x: number, z: number, coat: number, detailed = false) {
  const form = detailed ? horseFormGeo : rockGeo;
  part(g, form, coat, x, 0.86, z, 0.66, 0.67, 1.29);
  beam(g, coat, [x, 0.89, z + 0.25], [x, 1.39, z + 0.47], 0.37);
  part(g, form, coat, x, 1.41, z + 0.57, 0.31, 0.35, 0.58, 0.33);
  part(g, form, wood, x, 1.31, z + 0.77, 0.22, 0.22, 0.21);
  part(g, rockGeo, gild, x, 1.47, z + 0.62, 0.30, 0.27, 0.34);
  part(g, rockGeo, bronze, x, 0.94, z + 0.33, 0.66, 0.60, 0.44);
  beam(g, wood, [x, 0.91, z - 0.45], [x, 0.53, z - 0.81], 0.12);
  for (const side of [-1, 1]) {
    if (detailed) {
      part(g, form, 0x221d18, x + side * 0.139, 1.45, z + 0.64, 0.056, 0.044, 0.062);
      beam(g, wood, [x + side * 0.14, 1.51, z + 0.52], [x + side * 0.12, 1.33, z + 0.77], 0.034, true);
      part(g, form, 0x30221e, x + side * 0.092, 1.32, z + 0.845, 0.051, 0.039, 0.037);
    }
    part(g, spikeGeo, coat, x + side * 0.09, 1.61, z + 0.43, 0.11, 0.29, 0.11);
    for (const end of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(x + side * 0.20, 0.70, z + end * 0.34);
      beam(leg, coat, [0, 0, 0], [0, -0.42, end * 0.11], 0.16, detailed);
      beam(leg, wood, [0, -0.42, end * 0.11], [0, -0.69, end * 0.04], 0.11, detailed);
      if (detailed) {
        part(leg, form, coat, 0, -0.39, end * 0.105, 0.19, 0.23, 0.22);
        part(leg, taperGeo, 0x382a27, 0, -0.66, end * 0.045 + 0.026, 0.22, 0.15, 0.23, 0, Math.PI / 4);
      }
      batch(leg);
      legs.push(leg);
      g.add(leg);
    }
  }
}

const GENERAL_MOUNTS = {
  baiqi: { coat: 0x522725, armor: 0x252229, barding: 0x9a652c, cape: 0x9f242d, banner: 0x16141a, glyph: '秦' },
  sunbin: { coat: 0xffedcf, armor: 0x126f70, barding: 0x275e9a, cape: 0xe5a832, banner: 0x9d222b, glyph: '齊' },
  limu: { coat: 0xf4f7f8, armor: 0x64788d, barding: 0x3075ad, cape: 0x175eaa, banner: 0x126661, glyph: '趙' }
} satisfies Record<GeneralId, { coat: number; armor: number; barding: number; cape: number; banner: number; glyph: string }>;

const sculptedForm = new THREE.SphereGeometry(0.5, 16, 12);
const swordPoint = new THREE.ConeGeometry(0.5, 1, 4);
const horseBarrel = new THREE.CapsuleGeometry(0.5, 0.75, 8, 16);
const armorMetals = new Map<number, THREE.MeshStandardMaterial>();

function polishedArmor(color: number) {
  let material = armorMetals.get(color);
  if (!material) {
    material = new THREE.MeshStandardMaterial({ color, metalness: 0.62, roughness: 0.30 });
    armorMetals.set(color, material);
    shared.add(material);
  }
  return material;
}

// Cross-sections follow the spine in the YZ plane. Their radii taper independently.
function sculptedCurve(sections: [number, number, number, number][]) {
  const path = new THREE.CatmullRomCurve3(sections.map(([y, z]) => new THREE.Vector3(0, y, z)));
  const radii = new THREE.CatmullRomCurve3(sections.map(([, , x, r]) => new THREE.Vector3(x, r, 0)));
  const geometry = new THREE.PlaneGeometry(1, 1, 16, 20);
  const points = geometry.attributes.position;
  for (let row = 0; row <= 20; row++) {
    const t = row / 20;
    const center = path.getPoint(t);
    const tangent = path.getTangent(t);
    const radius = radii.getPoint(t);
    for (let col = 0; col <= 16; col++) {
      const angle = -col / 16 * Math.PI * 2;
      const offset = Math.sin(angle) * radius.y;
      points.setXYZ(row * 17 + col, Math.cos(angle) * radius.x,
        center.y + offset * tangent.z, center.z - offset * tangent.y);
    }
  }
  geometry.computeVertexNormals();
  const normals = geometry.attributes.normal;
  for (let row = 0; row <= 20; row++) {
    const first = row * 17;
    const last = first + 16;
    const normal = new THREE.Vector3().fromBufferAttribute(normals, first)
      .add(new THREE.Vector3().fromBufferAttribute(normals, last)).normalize();
    normals.setXYZ(first, normal.x, normal.y, normal.z);
    normals.setXYZ(last, normal.x, normal.y, normal.z);
  }
  return geometry;
}

const archedNeck = sculptedCurve([
  [1.12, 0.48, 0.34, 0.41], [1.49, 0.66, 0.29, 0.32],
  [1.79, 0.83, 0.22, 0.24], [2.03, 0.91, 0.16, 0.15], [2.15, 1.02, 0.04, 0.05]
]);
const flowingTail = sculptedCurve([
  [1.37, -0.85, 0.105, 0.10], [1.28, -1.10, 0.14, 0.12],
  [0.98, -1.38, 0.115, 0.105], [0.78, -1.66, 0.078, 0.065], [0.76, -1.88, 0.004, 0.004]
]);
const horseLimb = new THREE.CylinderGeometry(0.34, 0.5, 1, 12);

function buildSculptedMount(mount: THREE.Group, palette: typeof GENERAL_MOUNTS[GeneralId], trim: number) {
  const coat = palette.coat;
  const chamfron = polishedArmor(0xbb8548);
  const edging = polishedArmor(trim);
  const scales = polishedArmor(palette.barding);
  const hair = coat === GENERAL_MOUNTS.baiqi.coat ? 0x2b1c1b : 0xabb3ae;
  part(mount, horseBarrel, coat, 0, 1.17, -0.12, 0.90, 1.06, 0.77, Math.PI / 2);
  part(mount, sculptedForm, coat, 0, 1.13, 0.51, 0.79, 0.88, 0.79);
  part(mount, archedNeck, coat, 0, 0, 0, 1, 1, 1);
  part(mount, archedNeck, hair, 0, 0.015, -0.12, 0.47, 1.035, 1);
  part(mount, sculptedForm, coat, 0, 1.96, 1.12, 0.43, 0.55, 0.66, 0.66);
  part(mount, sculptedForm, coat, 0, 1.78, 1.40, 0.31, 0.29, 0.49, 0.66);
  part(mount, sculptedForm, 0x493432, 0, 1.70, 1.55, 0.30, 0.22, 0.25, 0.48);
  part(mount, sculptedForm, chamfron, 0, 1.99, 1.35, 0.31, 0.13, 0.64, 0.67);
  part(mount, sculptedForm, edging, 0, 2.038, 1.38, 0.052, 0.058, 0.49, 0.67);
  part(mount, flowingTail, hair, 0, 0, 0, 1, 1, 1);
  part(mount, sculptedForm, wood, 0, 1.60, -0.16, 0.78, 0.24, 0.75);

  const legPivots: { hip: THREE.Group; knee: THREE.Group }[] = [];
  for (const side of [-1, 1]) {
    part(mount, sculptedForm, wood, side * 0.35, 1.22, -0.68, 0.32, 0.24, 0.38);
    part(mount, sculptedForm, coat, side * 0.13, 2.19, 0.98, 0.13, 0.30, 0.14, -0.26, 0, -side * 0.28);
    part(mount, sculptedForm, 0x211a19, side * 0.194, 1.99, 1.20, 0.049, 0.053, 0.066);
    part(mount, sculptedForm, 0x2c1f20, side * 0.115, 1.75, 1.62, 0.047, 0.037, 0.054);
    beam(mount, wood, [side * 0.18, 2.06, 1.06], [side * 0.145, 1.74, 1.51], 0.032, true);
    part(mount, sculptedForm, edging, side * 0.17, 1.82, 1.38, 0.085, 0.085, 0.085);
    for (let row = 0; row < 3; row++) {
      for (let col = -2; col <= 2; col++) {
        part(mount, sculptedForm, row === 2 && col % 2 === 0 ? edging : scales,
          side * ([0.436, 0.447, 0.403][row] - Math.abs(col) * 0.009),
          1.32 - row * 0.161 - Math.abs(col) * 0.019, -0.20 + col * 0.211,
          0.072, 0.253, 0.254, 0, -side * col * 0.13, side * (row === 0 ? -0.23 : 0.32));
      }
    }
    for (const end of [-1, 1]) {
      const hip = new THREE.Group();
      const knee = new THREE.Group();
      hip.position.set(side * 0.255, 0.96, end === 1 ? 0.51 : -0.68);
      const bend = end === 1 ? 0.02 : -0.18;
      knee.position.set(0, -0.48, bend);
      part(hip, sculptedForm, coat, 0, -0.12, bend * 0.22, end === 1 ? 0.28 : 0.36, 0.70, 0.37, -bend * 2);
      part(knee, sculptedForm, coat, 0, 0, 0, 0.19, 0.20, 0.20);
      part(knee, horseLimb, coat, 0, -0.19, -bend * 0.31, 0.15, 0.40, 0.15, bend * 1.6, 0, Math.PI);
      part(knee, horseLimb, 0x322523, 0, -0.41, -bend * 0.65 + 0.055, 0.22, 0.14, 0.26, -0.08);
      batch(hip);
      batch(knee);
      hip.add(knee);
      mount.add(hip);
      legPivots.push({ hip, knee });
    }
  }
  part(mount, sculptedForm, polishedArmor(0xd4a745), 0, 1.53, 1.35, 0.14, 0.13, 0.12);
  for (const x of [-0.05, 0, 0.05]) {
    part(mount, sculptedForm, 0xa71f30, x, 1.37, 1.37, 0.074, 0.31, 0.084, 0.20, 0, x * 4);
    part(mount, sculptedForm, edging, x * 1.34, 1.23, 1.34, 0.065, 0.062, 0.072);
  }
  return legPivots;
}

export function buildMountedWarringGeneral(generalId: GeneralId): {
  root: THREE.Group;
  weaponSlot: THREE.Group;
  legPivots: ReturnType<typeof buildSculptedMount>;
  cape: THREE.Object3D;
  flag: THREE.Object3D;
  auraRing: THREE.Mesh;
  swingPivot: THREE.Group;
} {
  const palette = GENERAL_MOUNTS[generalId];
  const root = new THREE.Group();
  root.name = `mounted-${generalId}`;
  const mount = new THREE.Group();
  const trim = generalId === 'limu' ? 0xc4d3df : 0xd1a34a;
  const legPivots = buildSculptedMount(mount, palette, trim);
  root.userData.legPivots = legPivots;
  batch(mount);
  root.add(mount);

  const body = new THREE.Group();
  root.add(body);
  const scholar = generalId === 'sunbin';
  const qin = generalId === 'baiqi';
  const armor = polishedArmor(palette.armor);
  const fittings = polishedArmor(trim);
  const jade = polishedArmor(0x42a782);
  for (const side of [-1, 1]) {
    part(body, sculptedForm, armor, side * 0.333, 1.68, 0.04, 0.27, 0.28, 0.62, -0.64, 0, side * 0.42);
    part(body, sculptedForm, fittings, side * 0.438, 1.52, 0.25, 0.21, 0.23, 0.25);
    part(body, sculptedForm, 0x372627, side * 0.44, 1.32, 0.19, 0.17, 0.43, 0.21, 0.34);
    beam(body, wood, [side * 0.29, 2.15, 0.26], [side * 0.17, 1.82, 1.38], 0.028, true);
  }
  part(body, sculptedForm, armor, 0, 2.08, -0.11, scholar ? 0.65 : 0.77, 0.76, 0.53);
  const rows = scholar ? 2 : 4;
  for (let row = 0; row < rows; row++) {
    for (let col = -2; col <= 2; col++) {
      part(body, sculptedForm, row === 0 ? fittings : armor, col * 0.125, 1.91 + row * 0.105,
        0.147 - Math.abs(col) * 0.029, 0.16, 0.15, 0.085);
    }
  }
  part(body, sculptedForm, 0xcd9973, 0, 2.61, -0.04, 0.39, 0.47, 0.37);
  part(body, sculptedForm, 0x30201e, 0, 2.49, 0.103, 0.23, scholar ? 0.26 : 0.15, 0.11);
  part(body, sculptedForm, scholar ? jade : armor, 0, 2.80, -0.078, 0.47, scholar ? 0.33 : 0.40, 0.45);
  part(body, sculptedForm, fittings, 0, 2.737, 0.094, 0.44, 0.072, 0.24, -0.10);
  part(body, sculptedForm, scholar ? jade : fittings, 0, 2.66, 0.153, 0.071, 0.17, 0.083);
  for (const side of [-1, 1]) {
    part(body, sculptedForm, 0x392626, side * 0.087, 2.673, 0.131, 0.078, 0.029, 0.039);
    part(body, sculptedForm, fittings, side * 0.392, 2.30, -0.105, 0.36, 0.22, 0.45, 0, 0, -side * 0.38);
    if (!scholar) part(body, sculptedForm, fittings, side * 0.177, 2.63, 0.021, 0.104, 0.29, 0.27, 0.14, 0, -side * 0.17);
    if (qin) {
      for (let feather = 0; feather < 3; feather++) {
        part(body, sculptedForm, fittings, side * (0.25 + feather * 0.056), 2.88 + feather * 0.053,
          -0.13 - feather * 0.02, 0.12, 0.26, 0.09, -0.30, 0, -side * 0.62);
      }
    } else if (scholar) {
      part(body, sculptedForm, fittings, side * 0.23, 2.91, -0.08, 0.42, 0.095, 0.19, 0, 0, side * 0.36);
    } else {
      part(body, sculptedForm, fittings, side * 0.135, 2.97, -0.091, 0.10, 0.25, 0.13, -0.23, 0, -side * 0.25);
    }
  }
  if (scholar) {
    part(body, sculptedForm, jade, 0, 2.92, 0.10, 0.13, 0.25, 0.11, -0.26);
  } else {
    for (let i = 0; i < 5; i++) {
      part(body, sculptedForm, qin ? (i % 2 ? 0xa81933 : 0xd6313f) : (i % 2 ? 0x8d9dac : 0xd5e1ec),
        0, 3.00 + Math.sin(i * 0.72) * 0.15, -0.10 - i * 0.112, 0.15 - i * 0.019, 0.32, 0.22, -0.75 - i * 0.30);
    }
  }
  beam(body, armor, [-0.38, 2.30, -0.1], [-0.34, 2.03, 0.32], 0.19, true);
  batch(body);

  const swingPivot = new THREE.Group();
  swingPivot.position.set(0.36, 2.33, -0.11);
  root.add(swingPivot);
  beam(swingPivot, armor, [0, 0, 0], [0.24, -0.28, 0.21], 0.21, true);
  beam(swingPivot, fittings, [0.24, -0.28, 0.21], [0.32, -0.22, 0.5], 0.15, true);
  batch(swingPivot);
  const weaponSlot = new THREE.Group();
  weaponSlot.position.set(0.32, -0.22, 0.5);
  swingPivot.add(weaponSlot);

  const capeGeometry = new THREE.PlaneGeometry(1, 1, 8, 9);
  const points = capeGeometry.attributes.position;
  const colors: number[] = [];
  for (let i = 0; i < points.count; i++) {
    const width = points.getX(i);
    const length = 0.5 - points.getY(i);
    points.setXYZ(i, width * (0.58 + length * 0.71), -length * 0.82, -length * 1.18);
    const edge = Math.abs(width) >= 0.49 || length > 0.91;
    const color = new THREE.Color(edge ? trim : scholar && length > 0.63 ? 0x284c8f : palette.cape);
    color.multiplyScalar(0.86 + Math.cos(width * 24) * 0.12);
    colors.push(color.r, color.g, color.b);
  }
  capeGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  capeGeometry.computeVertexNormals();
  const cape = new THREE.Mesh(capeGeometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, side: THREE.DoubleSide }));
  cape.position.set(0, 2.36, -0.37);
  cape.castShadow = true;
  root.add(cape);

  const flags: THREE.Object3D[] = [];
  const standard = new THREE.Group();
  standard.rotation.y = -0.38;
  root.add(standard);
  flag(standard, flags, palette.banner, -0.67, 1.57, -0.79, 1.76, palette.glyph);

  const auraRing = new THREE.Mesh(new THREE.RingGeometry(9.43, 9.5, 96),
    new THREE.MeshBasicMaterial({ color: 0x61d7ff, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.06;
  auraRing.visible = false;
  root.add(auraRing);
  return { root, weaponSlot, legPivots, cape, flag: flags[0], auraRing, swingPivot };
}

export function buildStageTrapBeacon(sluice: boolean): THREE.Group {
  const g = new THREE.Group();
  g.name = sluice ? 'gudu-sluice-beacon' : 'hangu-boulder-chute';
  masonry(g, stone, 0, 0, 0, 2.3, 0.28, 1.85);
  for (const side of [-1, 1]) {
    beam(g, timber, [side * 0.87, 0.22, -0.68], [side * 0.87, 1.95, -0.68], 0.21, true);
    beam(g, wood, [side * 0.87, 1.42, -0.67], [side * 0.87, 0.45, 0.82], 0.17, true);
  }
  beam(g, timber, [-1.05, 1.82, -0.68], [1.05, 1.82, -0.68], 0.22, true);
  for (let i = -2; i <= 2; i++) {
    const x = i * 0.29;
    if (sluice) beam(g, wood, [x, 0.27, -0.68], [x, 1.55, -0.68], 0.145, true);
    else beam(g, wood, [x, 1.22, -0.61], [x, 0.34, 0.68], 0.145, true);
  }
  if (!sluice) for (const x of [-0.54, 0, 0.54]) part(g, rockGeo, stone, x, 1.35, -0.49, 0.63, 0.62, 0.62);
  const insignia = new THREE.Mesh(new THREE.OctahedronGeometry(0.33),
    new THREE.MeshStandardMaterial({ color: sluice ? 0x65e2ec : 0xffb657, emissive: sluice ? 0x27adcb : 0xf79724, emissiveIntensity: 0.8 }));
  insignia.position.set(0, 2.12, -0.68);
  g.add(insignia);
  batch(g, matte, undefined, true);
  return g;
}

export function buildTaxCaravan3D(glyph = '钱', bannerColor = 0x986015) {
  const root = new THREE.Group();
  root.name = 'tax-caravan';
  const horseLegs: THREE.Group[] = [];
  horse(root, horseLegs, 0, 0.96, 0x8c5438, true);
  batch(root);
  const bed = new THREE.Group();
  root.add(bed);
  for (let i = 0; i < 5; i++) box(bed, i % 2 ? timber : wood, i * 0.26 - 0.52, 0.56, -0.81, 0.25, 0.16, 1.48);
  for (const side of [-1, 1]) {
    box(bed, timber, side * 0.66, 0.79, -0.81, 0.1, 0.36, 1.53);
    for (const end of [-1, 1]) box(bed, bronze, side * 0.67, 0.78, -0.81 + end * 0.64, 0.14, 0.42, 0.12);
    beam(bed, wood, [side * 0.56, 0.61, -0.33], [side * 0.24, 0.86, 1.15], 0.07);
  }
  box(bed, timber, 0, 0.78, -1.53, 1.28, 0.32, 0.10);
  batch(bed);
  const ingot = new THREE.MeshStandardMaterial({ color: 0xffc64e, emissive: 0x83500a, emissiveIntensity: 0.28, metalness: 0.68, roughness: 0.48 });
  const bars = new THREE.InstancedMesh(taperGeo, ingot, 14);
  const transform = new THREE.Object3D();
  transform.rotation.y = Math.PI / 4;
  transform.scale.set(0.45, 0.15, 0.47);
  let index = 0;
  for (let layer = 0; layer < 3; layer++) {
    for (let row = 0; row < 3 - layer; row++) {
      for (let column = 0; column < 3 - layer; column++) {
        transform.position.set((column - (2 - layer) / 2) * 0.36, 0.72 + layer * 0.16, -0.88 + (row - (2 - layer) / 2) * 0.40);
        transform.updateMatrix();
        bars.setMatrixAt(index++, transform.matrix);
      }
    }
  }
  shared.add(taperGeo);
  bars.castShadow = true;
  bars.receiveShadow = true;
  bed.add(bars);
  const wheels = [-1, 1].flatMap(side => [-1.23, -0.45].map(z => {
    const axle = new THREE.Group();
    axle.position.set(side * 0.70, 0.40, z);
    axle.rotation.y = Math.PI / 2;
    root.add(axle);
    return wheel(axle, 0, 0, 0, 0.86, bronze);
  }));
  const pennants: THREE.Object3D[] = [];
  flag(root, pennants, bannerColor, -0.58, 0.85, -1.25, 0.86, glyph);
  return { root, wheels, horseLegs, pennant: pennants[0] };
}

export function buildFireOx(color: number): UnitRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const legs: THREE.Group[] = [];
  root.add(body, contactShadow(1.85, 2.62));
  horse(body, legs, 0, 0, color);
  part(body, rockGeo, color, 0, 1.14, 0.63, 0.62, 0.46, 0.57);
  part(body, rockGeo, 0x69402c, 0, 1.02, 0.92, 0.48, 0.27, 0.35);
  for (const side of [-1, 1]) {
    beam(body, 0xe9c592, [side * 0.22, 1.33, 0.65], [side * 0.55, 1.44, 0.72], 0.11);
    beam(body, 0xf7ddad, [side * 0.55, 1.44, 0.72], [side * 0.65, 1.65, 0.78], 0.072);
  }
  beam(body, 0xd99a56, [0, 0.94, -0.54], [0, 0.94, -0.96], 0.21);
  batch(body);
  return { root, body, legs, wheels: [], flags: [] };
}

export function buildWarringUnit(kind: UnitModel, color: number, faction: string, decorations = true): UnitRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const flags: THREE.Object3D[] = [];
  const wheels: THREE.Group[] = [];
  const legs: THREE.Group[] = [];
  if (kind === 'siege_ram') return buildWarringUnit('ram', color, faction);
  if (kind === 'siege_tower') {
    root.add(body, contactShadow(2.8, 2.6));
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        const axle = new THREE.Group();
        axle.rotation.y = Math.PI / 2;
        axle.position.set(side * 0.92, 0.4, end * 0.78);
        wheels.push(wheel(axle, 0, 0, 0, 0.92, timber));
        body.add(axle);
        beam(body, timber, [side * 0.81, 0.5, end * 0.83], [side * 0.64, 3.55, end * 0.65], 0.16);
      }
      beam(body, wood, [side * 0.81, 0.55, -0.83], [side * 0.64, 3.42, 0.65], 0.13);
      beam(body, wood, [side * 0.81, 0.55, 0.83], [side * 0.64, 3.42, -0.65], 0.13);
      beam(body, timber, [side * 0.3, 0.4, -1.05], [side * 0.3, 3.63, -0.83], 0.085);
      box(body, wood, side * 0.67, 3.47, 0, 0.085, 0.46, 1.55);
    }
    for (let i = 0; i < 10; i++) box(body, timber, 0, 0.56 + i * 0.31, -1.04 + i * 0.02, 0.67, 0.07, 0.09);
    for (let i = 0; i < 6; i++) {
      box(body, wood, 0, 0.58, (i - 2.5) * 0.27, 1.68, 0.16, 0.26);
      box(body, timber, 0, 3.17, (i - 2.5) * 0.25, 1.61, 0.14, 0.24);
    }
    for (const x of [-0.56, 0, 0.56]) box(body, color, x, 3.48, 0.72, 0.37, 0.48, 0.12);
    flag(body, flags, color, 0.53, 3.6, -0.58, 1.06, factionGlyph(faction));
    batch(body);
    const guard = buildWarringUnit('archer', color, faction);
    guard.root.position.set(0, 3.24, 0.23);
    guard.root.scale.setScalar(0.67);
    body.add(guard.root);
    return { root, body, flags, wheels, legs };
  }
  const mounted = kind === 'cavalry' || kind === 'boss';
  root.add(body);
  if (decorations) root.add(contactShadow(kind === 'chariot' || kind === 'ram' ? 2.7 : mounted ? 1.9 : 1.25,
    kind === 'chariot' ? 3.45 : mounted ? 2.3 : 1.34));
  if (kind === 'chariot' || kind === 'ram') {
    for (const sign of [-1, 1]) {
      const axle = new THREE.Group();
      axle.rotation.y = Math.PI / 2;
      axle.position.set(sign * 0.69, 0.48, -0.39);
      wheels.push(wheel(axle, 0, 0, 0, 1.01, gild));
      body.add(axle);
      box(body, timber, sign * 0.53, 0.83, -0.44, 0.14, 0.59, 1.32);
    }
    box(body, wood, 0, 0.51, -0.42, 1.14, 0.17, 1.52);
    if (kind === 'ram') {
      for (const sign of [-1, 1]) {
        beam(body, timber, [sign * 0.49, 0.52, -0.98], [sign * 0.49, 1.49, -0.98], 0.15);
        beam(body, timber, [sign * 0.49, 0.52, 0.25], [sign * 0.49, 1.49, 0.25], 0.15);
        beam(body, wood, [sign * 0.49, 0.57, 0.26], [sign * 0.49, 1.44, -0.94], 0.11);
      }
      const roofGroup = new THREE.Group();
      roofGroup.position.z = -0.39;
      roof(roofGroup, 0x594a39, timber, 1.43, 1.43, 1.76, 0.44);
      batch(roofGroup);
      body.add(roofGroup);
      beam(body, wood, [0, 0.87, -1.13], [0, 0.87, 0.86], 0.32, true);
      part(body, rockGeo, gild, 0, 0.87, 0.93, 0.38, 0.42, 0.48);
    } else {
      for (const sign of [-1, 1]) {
        horse(body, legs, sign * 0.42, 0.86, sign < 0 ? 0x624531 : 0x45362f);
        beam(body, wood, [sign * 0.47, 0.55, 0.1], [sign * 0.42, 0.76, 1.2], 0.10);
      }
      box(body, bronze, 0, 0.80, -0.93, 1.07, 0.47, 0.14);
      box(body, gild, 0, 1.02, -0.93, 1.09, 0.075, 0.16);
      const driver = new THREE.Group();
      driver.scale.setScalar(0.72);
      driver.position.set(0, 0.53, -0.53);
      infantry(driver, 'infantry', color, true);
      batch(driver);
      body.add(driver);
      flag(body, flags, color, -0.43, 0.76, -0.83, 1.31, faction);
    }
  } else {
    const soldier = new THREE.Group();
    if (mounted) {
      horse(body, legs, 0, 0.11, kind === 'boss' ? 0x342b27 : 0x694f3d);
      soldier.position.y = 0.82;
      if (kind === 'boss') root.scale.setScalar(1.22);
    } else {
      for (const side of [-1, 1]) {
        const leg = new THREE.Group();
        leg.position.set(side * 0.14, 0.53, 0);
        beam(leg, wood, [0, 0, 0], [0, -0.46, 0], 0.17);
        box(leg, 0x332c27, 0, -0.46, 0.07, 0.20, 0.13, 0.25);
        batch(leg);
        legs.push(leg);
        body.add(leg);
      }
    }
    infantry(soldier, kind, color, mounted);
    batch(soldier);
    body.add(soldier);
    if (decorations && (kind === 'bannerman' || mounted)) {
      flag(body, flags, color, 0.42, mounted ? 0.9 : 0.37, -0.2, kind === 'cavalry' ? 1.1 : 2.15, faction);
      if (kind === 'boss') flag(body, flags, 0x534026, -0.73, 0.9, -0.36, 2.0, faction);
      if (kind === 'bannerman') drum(body, -0.49, 0.31, -0.22, 0.54);
    }
  }
  batch(body);
  return { root, body, flags, wheels, legs };
}

function towerBow(g: THREE.Group, y: number, z: number, span: number, length: number, railY: number) {
  const railWood = texturedStone(0x855432, 'rammedEarthTex', 0.9);
  box(g, railWood, 0, railY - 0.07, 0, 0.25, 0.13, length);
  for (const sign of [-1, 1]) {
    box(g, railWood, sign * 0.095, railY, 0, 0.06, 0.075, length);
    const arm = (t: number): XYZ => [sign * span * t, y + 0.05 * t * t, z + span * (0.38 * t - 0.76 * t ** 3)];
    for (let i = 0; i < 7; i++) {
      beam(g, bronzeMaterial(), arm(i / 7), arm((i + 1) / 7), span * (0.15 - i * 0.012), true);
    }
    beam(g, 0xbbaa83, arm(1), [0, y + 0.05, -length * 0.44], 0.018);
  }
}

export function buildGlbTowerTurret(kind: 'ballista' | 'flamethrower' | 'crossbow', level: number): THREE.Group {
  const turretHead = new THREE.Group();
  turretHead.name = `glb-turret-${kind}`;
  const scale = 0.88 + Math.min(2, Math.max(0, level - 1)) * 0.08;
  // Rotating bronze swivel pedestal
  part(turretHead, postGeo, bronzeMaterial(), 0, 0.08, 0, 0.72, 0.16, 0.72);
  part(turretHead, postGeo, gild, 0, 0.17, 0, 0.56, 0.06, 0.56);
  if (kind === 'ballista') {
    // Heavy double-bow bronze siege ballista with glowing bolt tip
    for (const sign of [-1, 1]) {
      box(turretHead, wood, sign * 0.34, 0.24, -0.05, 0.16, 0.14, 1.38);
      beam(turretHead, timber, [sign * 0.34, 0.28, -0.52], [0, 0.68, 0.16], 0.13);
    }
    towerBow(turretHead, 0.66, 0.30, 1.12, 1.74, 0.65);
    towerBow(turretHead, 0.80, 0.14, 0.92, 1.46, 0.78);
    beam(turretHead, bronzeMaterial(), [0, 0.76, -0.68], [0, 0.76, 1.05], 0.068, true);
    part(turretHead, spikeGeo, glow, 0, 0.76, 1.04, 0.19, 0.42, 0.19, Math.PI / 2);
  } else if (kind === 'flamethrower') {
    // Pressurized Warring States bronze oil cauldron + bellows + flaming dragon nozzle
    part(turretHead, postGeo, bronzeMaterial(), 0, 0.44, -0.22, 1.02, 0.64, 0.90);
    for (const band of [0.24, 0.60, 0.75]) {
      part(turretHead, postGeo, gild, 0, band, -0.22, 1.06, 0.07, 0.94);
    }
    for (let i = 0; i < 4; i++) {
      box(turretHead, i % 2 ? timber : wood, 0, 0.48 + i * 0.07, -0.66, 0.66, 0.055, 0.38);
    }
    beam(turretHead, bronzeMaterial(), [0, 0.56, 0.14], [0, 0.76, 1.04], 0.24, true);
    part(turretHead, postGeo, gild, 0, 0.74, 1.00, 0.34, 0.16, 0.34, Math.PI / 2);
    part(turretHead, rockGeo, glow, 0, 0.76, 1.12, 0.18, 0.18, 0.22);
    const halo = fireGlowHalo(0.95);
    halo.position.set(0, 0.76, 1.14);
    turretHead.add(halo);
  } else {
    // Rotating repeating crossbow (连弩) twin-prod turret
    box(turretHead, bronzeMaterial(), 0, 0.30, 0, 0.24, 0.26, 0.36);
    towerBow(turretHead, 0.46, 0.28, 0.78, 1.24, 0.44);
    beam(turretHead, bronzeMaterial(), [0, 0.52, -0.34], [0, 0.52, 0.74], 0.048, true);
  }
  turretHead.scale.setScalar(scale);
  batch(turretHead);
  return turretHead;
}

export function buildWarringPadStructure(kind: PadBuildingKind, level: number, a: VisualArchetype) {
  const root = new THREE.Group();
  const s = styles[a];
  const items: AnimatedSceneProp[] = [];
  let turretHead: THREE.Group | null = null;
  let crystalSpin: THREE.Group | null = null;
  const gilded = level >= 3;
  if (kind === 'crossbow') {
    masonry(root, s.base, 0, 0, 0, 2.08, 0.32, 2.08);
    part(root, postGeo, texturedStone(s.base, 'stoneBrickTex', 0.9), 0, 0.36, 0, 1.97, 0.12, 1.97);
    const deck = 0.41 + 0.64 + level * 0.23;
    watchtower(root, a, 0.41, deck - 0.41, 1.26, gilded, false);
    if (level >= 2) parapet(root, timber, 0, deck + 0.13, 0, 1.38, 1.38);
    if (gilded) pavilion(root, a, deck + 0.98, 0.91, 0.91, 0.31, true, false);
    turretHead = new THREE.Group();
    turretHead.position.set(0, deck + 0.27, 0);
    box(turretHead, bronze, 0, 0, 0, 0.17, 0.27, 0.25);
    towerBow(turretHead, 0.18, 0.31, 0.71, 1.18, 0.15);
    beam(turretHead, bronzeMaterial(), [0, 0.24, -0.3], [0, 0.24, 0.68], 0.041, true);
  } else if (kind === 'ballista' || kind === 'flamethrower') {
    const deck = 0.28 + level * 0.13;
    masonry(root, s.base, 0, 0, 0, 2.16, deck, 2.08);
    turretHead = new THREE.Group();
    turretHead.position.y = deck;
    for (const sign of [-1, 1]) {
      box(turretHead, wood, sign * 0.49, 0.08, -0.05, 0.23, 0.16, 1.54);
      beam(turretHead, timber, [sign * 0.49, 0.12, -0.63], [0, 0.72, 0.16], 0.18);
    }
    if (kind === 'ballista') {
      towerBow(turretHead, 0.81, 0.34, 1.05, 1.83, 0.8);
      beam(turretHead, bronzeMaterial(), [0, 0.89, -0.65], [0, 0.89, 0.94], 0.058, true);
      part(turretHead, spikeGeo, glow, 0, 0.89, 0.92, 0.16, 0.35, 0.16, Math.PI / 2);
    } else {
      part(turretHead, postGeo, bronze, 0, 0.45, -0.26, 1.15, 0.72, 0.98);
      for (const band of [0.25, 0.68, 0.82]) part(turretHead, postGeo, gild, 0, band, -0.26, 1.16, 0.07, 0.99);
      for (let i = 0; i < 5; i++) box(turretHead, i % 2 ? timber : wood, 0, 0.56 + i * 0.065, -0.71, 0.74, 0.055, 0.43);
      beam(turretHead, bronze, [0, 0.59, 0.17], [0, 0.83, 0.95], 0.26, true);
      part(turretHead, postGeo, gild, 0, 0.81, 0.92, 0.34, 0.15, 0.34, Math.PI / 2);
      const halo = glowHalo(0.68);
      halo.position.set(0, 0.82, 0.99);
      turretHead.add(halo);
    }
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
      items.push({ kind: 'wheel', object: crystalSpin, phase: 0 });
    }
  }
  // Small inlaid rank chevrons on two faces of the foundation.
  for (const side of [-1, 1]) {
    const z = side * 1.12;
    box(root, s.base, 0, 0.13, z, 0.25 + 0.23 * level, 0.26, 0.16);
    for (let i = 0; i < level; i++) {
      const x = (i - (level - 1) / 2) * 0.23;
      beam(root, bronzeMaterial(), [x - 0.09, 0.12, z + side * 0.083], [x, 0.20, z + side * 0.083], 0.046);
      beam(root, bronzeMaterial(), [x, 0.20, z + side * 0.083], [x + 0.09, 0.12, z + side * 0.083], 0.046);
    }
  }
  if (turretHead) {
    batch(turretHead);
    root.add(turretHead);
  }
  batch(root, matte, undefined, true);
  return { root, turretHead, crystalSpin, items };
}

function buildOccupationStandard(flags: THREE.Object3D[], general: GeneralId, items?: AnimatedSceneProp[]): THREE.Group {
  const group = new THREE.Group();
  group.name = 'occupation';
  const style = PLAYER_FACTION_STYLES[general];
  const key = `occupation-${general}`;
  let textile = texturedMaterials.get(key);
  if (!textile) {
    textile = applyVertexWind(new THREE.MeshStandardMaterial({
      map: bannerTex(style.char, style.bg, style.border, style.text),
      roughness: 0.88, side: THREE.DoubleSide
    }), 'cloth');
    texturedMaterials.set(key, textile);
    shared.add(textile);
  }
  for (const x of [-2.75, 0, 2.75]) {
    const central = x === 0;
    const z = central ? 2.4 : 2.37;
    const base = central ? 2.81 : 2.57;
    const top = central ? 6.4 : 4.4;
    const width = central ? 1.65 : 1.05;
    const height = central ? 1.25 : 0.85;
    part(group, postGeo, bronze, x, base + 0.09, z, 0.23, 0.19, 0.23);
    beam(group, wood, [x, base, z], [x, top, z], central ? 0.1 : 0.07, true);
    part(group, rockGeo, gild, x, top, z, 0.19, 0.24, 0.19);

    const cloth = new THREE.Group();
    const targetY = top - 0.19;
    cloth.position.set(x, targetY - 2.2, z);
    cloth.userData.targetY = targetY;
    box(cloth, gild, width * 0.5, 0, 0, width + 0.15, 0.055, 0.06);
    const fabric = part(cloth, flagGeometry, textile, width * 0.5, -height * 0.5, 0, width / 0.48, height / 0.49, 1);
    fabric.customDepthMaterial = flagDepth;
    flags.push(cloth);
    group.add(cloth);
  }
  for (const side of [-1, 1]) brazier(group, side * 1.38, 0.06, 3.35, 0.9, items);
  for (const [radius, color, opacity] of [[3.82, 0x50df9c, 0.32], [3.94, 0xffcf61, 0.63]]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(radius - 0.075, radius, 64),
      new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.12;
    group.add(ring);
  }
  group.visible = false;
  return group;
}

export function buildWarringEnemyCamp(
  color: number, a: VisualArchetype, flags: THREE.Object3D[], faction = '秦',
  playerGeneralId: GeneralId = 'baiqi', items?: AnimatedSceneProp[]
) {
  const g = new THREE.Group();
  const defenders = new THREE.Group();
  defenders.name = 'enemy-defenders';
  g.add(defenders);
  watchtower(g, a, 0.12, 2.17, 1.43, false);
  flag(g, flags, color, 0.73, 2.37, 0.62, 1.72, factionGlyph(faction));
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
  for (const side of [-1, 1]) {
    box(g, 0x786953, side * 2.02, 1.25, 2.34, 2.18, 2.45, 0.79);
    box(g, 0x8d795e, side * 2.02, 2.52, 2.34, 2.26, 0.16, 0.99);
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 5; col++) {
        const x = 1.14 + col * 0.42 + (row % 2) * 0.09;
        box(g, [0x9b8565, 0x86745a, 0xa28c70][(row + col) % 3], side * x, 0.28 + row * 0.445, 2.745, 0.393, 0.414, 0.13);
      }
    }
    for (let i = 0; i < 4; i++) box(g, 0xa38a65, side * (1.12 + 0.58 * i), 2.78, 2.66, 0.29, 0.42, 0.38);
    box(g, 0x665740, side * 0.98, 1.39, 2.45, 0.33, 2.7, 0.9);
    const guard = buildWarringUnit('archer', color, faction);
    guard.root.position.set(side * 1.83, 2.6, 2.43);
    defenders.add(guard.root);
  }
  box(g, 0x8b7555, 0, 2.61, 2.4, 2.1, 0.42, 0.94);
  const gate = new THREE.Group();
  gate.name = 'fortress-gate';
  for (let i = 0; i < 12; i++) box(gate, i % 2 ? timber : wood, (i - 5.5) * 0.143, 1.16, 2.35, 0.137, 2.27, 0.22);
  for (const y of [0.54, 1.64]) {
    box(gate, bronze, 0, y, 2.5, 1.75, 0.13, 0.09);
    for (const x of [-0.67, -0.21, 0.21, 0.67]) part(gate, rockGeo, gild, x, y, 2.56, 0.08, 0.08, 0.06);
  }
  batch(gate, matte, undefined, true);
  g.add(gate);
  const gateDamaged = new THREE.Group();
  gateDamaged.name = 'gate-damaged';
  gateDamaged.visible = false;
  for (let i = 0; i < 9; i++) {
    const height = 0.32 + (i % 4) * 0.19;
    box(gateDamaged, i % 2 ? 0x281d1b : 0x493027, (i - 4) * 0.188, height * 0.5, 2.47, 0.16, height, 0.20);
  }
  const fracture: XYZ[] = [[-0.76, 1.75, 2.563], [-0.46, 1.42, 2.563], [-0.08, 1.48, 2.563],
    [-0.19, 1.1, 2.563], [0.25, 0.87, 2.563], [0.38, 0.42, 2.563]];
  for (let i = 1; i < fracture.length; i++) beam(gateDamaged, 0x241716, fracture[i - 1], fracture[i], 0.06);
  beam(gateDamaged, 0x261817, fracture[3], [-0.66, 0.82, 2.563], 0.044);
  batch(gateDamaged, matte, undefined, true);
  g.add(gateDamaged);
  brazier(g, -0.65, 0.14, 1.72, 0.68, items);
  drum(g, 0.98, 0.15, 1.64, 0.75);
  batch(g, matte, undefined, true);
  const occupationFlags: THREE.Object3D[] = [];
  const occupation = buildOccupationStandard(occupationFlags, playerGeneralId, items);
  g.add(occupation);
  return { root: g, occupation, occupationFlags };
}

export function updateAnimatedSceneProps(items: AnimatedSceneProp[], t: number) {
  for (const { object, kind, phase } of items) {
    if (kind === 'wheel') object.rotation.z = -t * 1.4;
    else {
      object.scale.set(1 + Math.sin(t * 11 + phase) * 0.09, 1 + Math.sin(t * 16 + phase) * 0.22, 1);
      object.rotation.z = Math.sin(t * 7 + phase) * 0.08;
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

const canopyMaterials = new Map<number, THREE.MeshStandardMaterial>();
const canopyDepth = applyVertexWind(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), 'canopy');
const canopyGeometry = new THREE.IcosahedronGeometry(0.5, 1);
{
  const positions = canopyGeometry.attributes.position;
  const colors = new Float32Array(positions.count * 3);
  const color = new THREE.Color();
  const shade = new THREE.Color(0.36, 0.51, 0.61);
  const sun = new THREE.Color(1.12, 1.04, 0.85);
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    const z = positions.getZ(i);
    const lobes = Math.sin(x * 13 + y * 4) * Math.sin(z * 15 - y * 6);
    const radius = 0.97 + lobes * 0.12 + Math.cos(x * 7 - z * 9 + y * 7) * 0.085;
    positions.setXYZ(i, x * radius, y * radius, z * radius);
    const exposure = THREE.MathUtils.smoothstep(y + x * 0.18 - z * 0.2, -0.43, 0.37);
    color.copy(shade).lerp(sun, exposure).multiplyScalar(0.94 + lobes * 0.06).toArray(colors, i * 3);
  }
  canopyGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function canopyMaterial(color: number) {
  let material = canopyMaterials.get(color);
  if (!material) {
    const snow = color === 0xe4edf1;
    const { albedo, normalMap } = createReliefTextures(snow ? 'snow' : 'leafCluster');
    material = applyVertexWind(new THREE.MeshStandardMaterial({
      color, vertexColors: true, map: albedo, normalMap, roughness: 0.95,
      normalScale: new THREE.Vector2(0.65, 0.65)
    }), 'canopy');
    canopyMaterials.set(color, material);
    shared.add(material);
  }
  return material;
}

function tree(g: THREE.Group, grove: THREE.Group, kind: 'pine' | 'maple' | 'plum' | 'snow' | 'scholar' | 'storm', x: number, z: number, s: number, turn: number, addShadow = true) {
  if (addShadow) {
    const shadow = contactShadow(s * 2.4);
    shadow.position.set(x, 0.034, z);
    grove.add(shadow);
  }
  const pine = kind === 'pine' || kind === 'snow' || kind === 'storm';
  const colors = kind === 'plum' ? [0xd98e9c, 0xe9aab4, 0xb56883]
    : kind === 'maple' ? [0xb9482d, 0xc8772e, 0xd99a33]
    : kind === 'scholar' ? [0xc29938, 0xd7a53e, 0xa4803c]
    : kind === 'storm' ? [0x153a31, 0x235144, 0x376050]
    : [0x334e37, 0x4b6443, 0x59704b];
  const end: XYZ = [x + Math.cos(turn) * s * 0.22, s * 1.25, z + Math.sin(turn) * s * 0.22];
  const bark = texturedStone(0x9a8267, 'timberWoodTex', 0.90);
  beam(grove, bark, [x, 0, z], [x - s * 0.17, s * 0.58, z], s * 0.24, true);
  beam(grove, bark, [x - s * 0.17, s * 0.54, z], end, s * 0.20, true);
  for (let i = 0; i < 5; i++) {
    const angle = turn + i * 2.4;
    const reach = (pine ? 0.65 - i * 0.09 : 0.67) * s;
    const bx = end[0] + Math.cos(angle) * reach;
    const bz = end[2] + Math.sin(angle) * reach;
    const y = s * (0.86 + i * (pine ? 0.16 : 0.10));
    beam(grove, bark, [x - s * 0.12, y - s * 0.39, z], [bx, y, bz], s * 0.09, true);
    for (let j = 0; j < 3; j++) {
      const px = bx + Math.cos(angle + j * 2.1) * s * 0.19;
      const pz = bz + Math.sin(angle + j * 2.1) * s * 0.19;
      const size = s * (pine ? 1.08 - i * 0.12 : 0.76);
      part(grove, canopyGeometry, canopyMaterial(colors[(i + j) % colors.length]), px, y, pz,
        size, size * (pine ? 0.53 : 0.76), size, 0, angle + j, pine ? -0.12 : 0.06);
      if (kind === 'snow') {
        const cushion = canopyMaterial(0xe4edf1);
        part(grove, canopyGeometry, cushion, px, y + size * 0.17, pz, size * 0.89, size * 0.28, size * 0.85, 0, angle + j);
        if (j === 0) part(grove, canopyGeometry, cushion, px - size * 0.13, y + size * 0.28, pz,
          size * 0.55, size * 0.18, size * 0.62, 0, angle);
      }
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

let cliffRockShape: THREE.BufferGeometry | undefined;
function makeCliffRockShape(detail = 4) {
  const source = new THREE.IcosahedronGeometry(0.5, detail);
  source.deleteAttribute('normal');
  source.deleteAttribute('uv');
  const rockShape = mergeVertices(source);
  source.dispose();
  const vertices = rockShape.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i);
    const y = vertices.getY(i);
    const z = vertices.getZ(i);
    const height = THREE.MathUtils.clamp(y + 0.5, 0, 1);
    // Terraced limestone strata steps + crisp chiseled shoulder planes (Warring States gorge aesthetic, no round blobs!)
    const strata = Math.sin(height * Math.PI * 3.0) * 0.045;
    const radialScale = 1.24 - Math.pow(height, 1.32) * 0.48 + strata;
    // Compress the shoulders against tilted chiseled cliff faces.
    const shoulder = Math.max(x * 0.85 + z * 0.54, -x * 0.78 + z * 0.64, -z + x * 0.16, x * 0.42 - z * 0.88);
    const bevel = Math.max(0, shoulder - (0.27 + 0.13 * y));
    const faceScale = radialScale * (1 - bevel * 2.15);
    const peak = 0.34 + 0.22 * x - 0.14 * z;
    const cappedY = y > peak ? peak + (y - peak) * 0.16 : y;
    const groundedY = cappedY < -0.44 ? -0.44 + (cappedY + 0.44) * 0.22 : cappedY;
    const crestShift = 0.09 * height * height;
    vertices.setXYZ(i, x * faceScale + crestShift, groundedY, z * faceScale - crestShift * 0.4);
  }
  const nonIndexed = rockShape.toNonIndexed();
  rockShape.dispose();
  return toCreasedNormals(nonIndexed, Math.PI * 0.14);
}

let hillsideRockShape: THREE.BufferGeometry | undefined;
function hillsideRock() {
  if (hillsideRockShape) return hillsideRockShape;
  const geo = makeCliffRockShape(3);
  const positions = geo.attributes.position;
  const uv = new Float32Array(positions.count * 2);
  for (let i = 0; i < positions.count; i++) {
    uv[i * 2] = positions.getX(i) + positions.getZ(i) * 0.35;
    uv[i * 2 + 1] = positions.getY(i) + positions.getZ(i) * 0.48;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  hillsideRockShape = geo;
  return geo;
}

function cliffs(g: THREE.Group, a: VisualArchetype, ctx: TerrainBuildContext) {
  const snow = !ctx.storm && (ctx.snow || a === 'snow_pass');
  const [base, seam, rock, ledgeCap] = (ctx.storm ? [0x202d38, 0x384a58, 0x4b6070, 0x627785]
    : snow ? [0x3d4450, 0x5c6878, 0x7b8899, 0xe2eef7]
    : a === 'coast' ? [0x544b40, 0x7c6f5e, 0xa89478, 0x6c875e]
    : a === 'maling' ? [0x544639, 0x7e6a54, 0xa58d6d, 0x648054]
    : [0x595245, 0x86755e, 0xb39c7b, 0x6a8655]).map(color => new THREE.Color(color));
  cliffRockShape ??= makeCliffRockShape();
  const rockShape = cliffRockShape;
  const ray = new THREE.Raycaster();
  const color = new THREE.Color();
  const normalMat = new THREE.Matrix3();
  const worldNormal = new THREE.Vector3();
  const cliffFoliage = new THREE.Group();
  cliffFoliage.name = 'outer-cliff-foliage';
  // Build the rock faces in sectors for ray-cast decoration placement.
  for (let sector = 0; sector < 6; sector++) {
    const rocks = new THREE.Group();
    rocks.name = 'outer-cliff-sector';
    const faces = new Set<THREE.BufferGeometry>();
    for (let i = 0; i < 7; i++) {
      const angle = (sector + i / 7) * Math.PI / 3;
      if (a === 'coast' && Math.cos(angle) < 0.18) continue;
      // Keep southern foreground ridges lower & slightly further out so portrait mobile camera sees a clean river & valley edge
      const southForeground = Math.sin(angle) > 0.32;
      const radius = (a === 'hangu' ? 26 : 27.5) + (southForeground ? 3.8 : 0) + ctx.rand() * 5;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const width = (southForeground ? 4.4 : 5) + ctx.rand() * (southForeground ? 2.6 : 4);
      if (!landmark(ctx, x, z, width * 0.56)) continue;
      const height = southForeground
        ? 2.8 + ctx.rand() * 2.1
        : (a === 'coast' ? 3.4 : 7) + ctx.rand() * 6;
      const shadow = contactShadow(width * 1.65, width * 1.4);
      shadow.position.set(x, 0.034, z);
      rocks.add(shadow);
      const radialX = Math.cos(angle);
      const radialZ = Math.sin(angle);
      const cliffMeshes = [
        part(rocks, rockShape.clone(), 0xffffff, x - radialX * 1.75, height * 0.14, z - radialZ * 1.75,
          width * 1.18, height * 0.66, width * 0.94, 0.14, -angle - 0.42),
        part(rocks, rockShape.clone(), 0xffffff, x, height * 0.30, z, width * 1.34, height * 1.24, width * 1.04, 0.10, -angle),
        part(rocks, rockShape.clone(), 0xffffff, x - radialX * 0.56, height * 0.50, z - radialZ * 0.56,
          width * 0.96, height * 1.02, width * 0.82, -0.06, -angle + 0.48),
        // Jagged base talus rock shoulder to break up the cliff-to-meadow seam
        part(rocks, rockShape.clone(), 0xffffff, x - radialX * (width * 0.48) - radialZ * 1.1, height * 0.08,
          z - radialZ * (width * 0.48) + radialX * 1.1, width * 0.52, height * 0.34, width * 0.46, 0.18, -angle + 1.1)
      ];
      for (const mesh of cliffMeshes) {
        const geometry = mesh.geometry;
        faces.add(geometry);
        const points = geometry.attributes.position;
        const normals = geometry.attributes.normal;
        const colors = new Float32Array(points.count * 3);
        const uv = new Float32Array(points.count * 2);
        const point = new THREE.Vector3();
        normalMat.getNormalMatrix(mesh.matrix);
        for (let v = 0; v < points.count; v++) {
          point.fromBufferAttribute(points, v).applyMatrix4(mesh.matrix);
          worldNormal.fromBufferAttribute(normals, v).applyMatrix3(normalMat).normalize();
          const h = THREE.MathUtils.clamp(point.y / height, 0, 1.25);
          // Sheer rock faces stay weathered granite/sandstone; upward ledges catch alpine moss or snow!
          const upward = THREE.MathUtils.smoothstep(worldNormal.y, snow ? 0.32 : 0.40, snow ? 0.76 : 0.85);
          const capWeight = upward * THREE.MathUtils.smoothstep(h, snow ? 0.18 : 0.26, snow ? 0.46 : 0.60);
          color.copy(base)
            .lerp(seam, THREE.MathUtils.smoothstep(h, 0.08, 0.26))
            .lerp(rock, THREE.MathUtils.smoothstep(h, 0.26, 0.56))
            .lerp(ledgeCap, capWeight);
          // Grounded footing AO
          const footingAO = THREE.MathUtils.lerp(0.74, 1.0, THREE.MathUtils.smoothstep(h, 0.0, 0.22));
          const gullyShade = 0.92 + 0.08 * Math.max(0, worldNormal.y);
          color.multiplyScalar(footingAO * gullyShade);
          color.toArray(colors, v * 3);
          const along = point.x * -radialZ + point.z * radialX;
          const depth = point.x * radialX + point.z * radialZ;
          uv[v * 2] = along * 0.19 + depth * 0.06;
          uv[v * 2 + 1] = point.y * 0.20 + depth * 0.12;
        }
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      }
      // Place unified Tripo PBR sculpted pines on background cliff ledges (never tiny dark procedural blobs in foreground!)
      if (!southForeground && i % 2 === 0 && height > 4.2 && ctx.treePlacements) {
        cliffMeshes.forEach(mesh => mesh.updateMatrixWorld(true));
        for (let p = 0; p < 2; p++) {
          const offsetSide = (p === 0 ? -1 : 1) * width * (0.22 + ctx.rand() * 0.16);
          const px = x - radialX * (width * (0.18 + p * 0.16)) - radialZ * offsetSide;
          const pz = z - radialZ * (width * (0.18 + p * 0.16)) + radialX * offsetSide;
          ray.set(new THREE.Vector3(px, height * 1.6, pz), new THREE.Vector3(0, -1, 0));
          const hit = ray.intersectObjects(cliffMeshes)[0];
          if (!hit || hit.point.y < 1.3) continue;
          ctx.treePlacements.push({
            x: px,
            y: hit.point.y - 0.16,
            z: pz,
            scale: 0.48 + ctx.rand() * 0.28,
            yaw: angle + p * 2.1,
            variant: p % 2 === 0 ? 'pine' : 'cypress'
          });
        }
      }
      if (a === 'hangu' && i % 3 === 0) {
        const deckY = height * 0.38;
        cliffMeshes.forEach(mesh => mesh.updateMatrixWorld(true));
        ray.set(new THREE.Vector3(x - radialX * width, deckY, z - radialZ * width),
          new THREE.Vector3(radialX, 0, radialZ));
        const face = ray.intersectObjects(cliffMeshes)[0];
        const setback = face ? width - face.distance + 0.36 : width * 0.55;
        const walkway = new THREE.Group();
        walkway.name = 'cliff-plank-walkway';
        walkway.position.set(x - radialX * setback, deckY, z - radialZ * setback);
        walkway.rotation.y = -angle;
        for (let j = -6; j <= 6; j++) {
          const along = j * 0.25;
          box(walkway, j % 2 ? timber : 0x956847, 0, 0, along, 1, 0.11, 0.24);
          if (j % 3 !== 0) continue;
          const bottom = -deckY - 0.16;
          box(walkway, wood, -0.36, (bottom + 0.53) * 0.5, along, 0.18, 0.53 - bottom, 0.19);
          beam(walkway, wood, [-0.39, -0.16, along], [1.08, -1.10, along], 0.16);
        }
        box(walkway, timber, -0.47, 0.51, 0, 0.08, 0.07, 3.3);
        box(walkway, wood, -0.36, -0.12, 0, 0.19, 0.20, 3.22);
        batch(walkway);
        freeze(walkway);
        rocks.add(walkway);
      }
    }
    batch(rocks, cliffMaterial(ctx.storm), faces);
    freeze(rocks);
    g.add(rocks);
  }
  if (cliffFoliage.children.length) {
    batch(cliffFoliage);
    g.add(cliffFoliage);
  }
}

// A shallow strip tessellated in world space. Waves, rapids and shore foam
// are geometry, and bridges sit above the water at each crossing.
const waterMaterials = new Map<string, THREE.MeshStandardMaterial>();
function waterMaterial(color: number, ice: boolean, bed: 'open' | 'moat' | 'brook' | 'river') {
  const key = `${color}:${ice}:${bed}`;
  const cached = waterMaterials.get(key);
  if (cached) return cached;
  const material = new THREE.MeshStandardMaterial({
    color, map: ice || color === 0xbda46e ? undefined : surfaceTexture('waterWaveTex'), roughness: ice ? 0.32 : 0.22, metalness: ice ? 0.06 : 0.14,
    bumpMap: ice || color === 0xbda46e ? undefined : surfaceTexture('waterWaveTex'), bumpScale: 0.045,
    transparent: ice, opacity: ice ? 0.82 : 1
  });
  const bankDistance = bed === 'moat' ? 'abs(max(abs(waterPoint.x), abs(waterPoint.y)) - 13.6) / 1.4'
    : bed === 'brook' ? 'abs(-waterPoint.y + 15.6 - sin((waterPoint.x + 30.0) * 0.0987) * 1.25) / 0.815'
      : bed === 'river' ? 'abs(-waterPoint.y - 13.8 - sin((waterPoint.x + 30.0) * 0.0987) * 1.1) / 1.29'
        : '0.35';
  material.customProgramCacheKey = () => key;
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 waterPoint;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nwaterPoint = position.xy;'
    );
    shader.uniforms.waterFlowTime = waterFlowTime;
    shader.fragmentShader = 'varying vec2 waterPoint;\nuniform float waterFlowTime;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
       float flow = ${ice ? '0.0' : 'waterFlowTime'};
       float ripples = sin(waterPoint.x * 3.6 + sin(waterPoint.y * 0.9 + flow) * 2.0 + waterPoint.y * 1.55 - flow * 3.0);
       float crossing = sin(waterPoint.x * 1.36 - waterPoint.y * 2.63 + flow * 2.0);
       float sheen = smoothstep(0.69, 1.0, ripples) * smoothstep(0.05, 1.0, crossing);
       float shallows = smoothstep(0.12, 0.96, ${bankDistance});
       diffuseColor.rgb *= mix(vec3(0.30, 0.53, 0.66), vec3(0.88, 1.19, 1.10), shallows);
       diffuseColor.rgb += sheen * vec3(0.055, 0.10, 0.093);`
    );
  };
  waterMaterials.set(key, material);
  shared.add(material);
  return material;
}

function water(g: THREE.Group, color: number, outline: readonly Point[], y: number, ice: boolean, shore: boolean, bed: Parameters<typeof waterMaterial>[2]) {
  const shape = new THREE.Shape(outline.map(p => new THREE.Vector2(p.x, -p.z)));
  const geometry = new THREE.ShapeGeometry(shape);
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.25, uv.getY(i) * 0.25);
  const material = waterMaterial(color, ice, bed);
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

function bridge(g: THREE.Group, { x, z, yaw, length, width, kind }: BridgeDeck) {
  const deck = new THREE.Group();
  deck.position.set(x, 0, z);
  deck.rotation.y = yaw;
  if (kind === 'pier') {
    const count = Math.ceil(length / 0.27);
    const step = length / count;
    for (let i = 0; i < count; i++) {
      const lz = length / 2 - (i + 0.5) * step;
      box(deck, texturedStone(i % 2 ? timber : wood, 'timberWoodTex'), 0, 0.35, lz, width, 0.12, step * 0.99);
      if (i % 4 === 0) {
        for (const side of [-1, 1]) part(deck, postGeo, wood, side * (width / 2 + 0.02), 0.32, lz, 0.17, 0.68, 0.17);
      }
    }
    batch(deck, matte, undefined, true);
    freeze(deck);
    g.add(deck);
    return;
  }
  const imperial = kind === 'stone';
  const surface = imperial ? texturedStone(plaster, 'marbleTileTex') : 0x927559;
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
  batch(deck, matte, undefined, true);
  freeze(deck);
  g.add(deck);
}

function streamBanks(g: THREE.Group, ctx: TerrainBuildContext, { axis, width, ice }: NonNullable<WaterNav['stream']>) {
  if (!ice) {
    const wall = texturedStone(0xa18b71, 'cobbleRoadTex');
    const coping = texturedStone(0xd0b48e, 'marbleTileTex');
    for (let i = 1; i < axis.length; i++) {
      const start = axis[i - 1];
      const end = axis[i];
      const count = Math.ceil(Math.hypot(end.x - start.x, end.z - start.z) / 0.71);
      for (let n = 0; n < count; n++) {
        const t = (n + 0.5) / count;
        const x = THREE.MathUtils.lerp(start.x, end.x, t);
        const center = THREE.MathUtils.lerp(start.z, end.z, t);
        for (const side of [-1, 1]) {
          const z = center + side * (width * 0.5 + 0.08);
          if (ctx.waterNav.bridges.some(deck => Math.abs(deck.x - x) < deck.width / 2 + 0.25)) continue;
          const length = Math.hypot(end.x - start.x, end.z - start.z) / count;
          const yaw = -Math.atan2(end.z - start.z, end.x - start.x);
          part(g, boxGeo, wall, x, 0.015, z, length - 0.018, 0.22, 0.24, 0, yaw);
          part(g, boxGeo, coping, x, 0.138, z, length - 0.024, 0.066, 0.34, 0, yaw);
        }
      }
    }
  }
  for (let i = 0; i < 150; i++) {
    const k = Math.floor(ctx.rand() * (axis.length - 1));
    const t = ctx.rand();
    const x = THREE.MathUtils.lerp(axis[k].x, axis[k + 1].x, t);
    const side = ctx.rand() < 0.5 ? -1 : 1;
    const z = THREE.MathUtils.lerp(axis[k].z, axis[k + 1].z, t) + side * (width * 0.49 + ctx.rand() * 0.74);
    if (!landmark(ctx, x, z, 0.25)) continue;
    const scale = 0.16 + ctx.rand() * 0.42;
    part(g, rockGeo, ice ? 0xd3e1e8 : i % 2 ? 0x8f8b7a : 0x646f6e, x, 0.04, z, scale, scale * 0.52, scale * 0.91, 0, t * 7).castShadow = false;
    // Organic riverbank reed & sedge clusters break up the straight canal edge in non-winter scenes
    if (!ice && i % 3 === 0) {
      const reedH = 0.42 + ctx.rand() * 0.38;
      for (let b = 0; b < 5; b++) {
        const ox = (ctx.rand() - 0.5) * 0.36;
        const oz = (ctx.rand() - 0.5) * 0.30;
        const bladeH = reedH * (0.68 + ctx.rand() * 0.42);
        part(g, taperGeo, b % 2 ? 0x4a763f : 0x678f4f, x + ox, bladeH * 0.45, z + oz,
          0.075, bladeH, 0.075, (ctx.rand() - 0.5) * 0.30, t * 5 + b, (ctx.rand() - 0.5) * 0.30).castShadow = false;
      }
    }
  }
}

function imperialGround(g: THREE.Group, grove: THREE.Group, ctx: TerrainBuildContext, moat: NonNullable<WaterNav['moat']>) {
  const bridges = ctx.waterNav.bridges;
  const moatRim = texturedStone(0xd5c8b3, 'marbleTileTex');
  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4;
    const hit = bridges[i];
    for (const [edge, isInner] of [[moat.inner, true], [moat.outer, false]] as const) {
      const radius = Math.abs(edge[0].x);
      for (let n = 0; n < 40; n++) {
        const t = (n + 0.5) / 40;
        const x = THREE.MathUtils.lerp(edge[i].x, edge[next].x, t);
        const z = THREE.MathUtils.lerp(edge[i].z, edge[next].z, t);
        if (Math.hypot(x - hit.x, z - hit.z) > 2.4 &&
            (isInner ? ctx.roads.every(road => road.slice(1).every((b, j) => {
              const aa = road[j];
              return !(x >= Math.min(aa.x, b.x) - 1.62 && x <= Math.max(aa.x, b.x) + 1.62 &&
                z >= Math.min(aa.z, b.z) - 1.62 && z <= Math.max(aa.z, b.z) + 1.62);
            })) : landmark(ctx, x, z, 0.28))) {
          box(g, moatRim, x, 0.10, z, i % 2 ? 0.27 : radius / 20 - 0.018, 0.19, i % 2 ? radius / 20 - 0.018 : 0.27);
          const cap = i % 2 ? [0.35, radius / 20 - 0.016] : [radius / 20 - 0.016, 0.35];
          box(g, n % 2 ? 0xc2b49b : 0xb3a68e, x, 0.21, z, cap[0], 0.06, cap[1]);
          if (n % 9 === 1) lantern(g, x, 0.33, z, 0.15);
        }
      }
    }
  }
  for (const hit of bridges) {
    const side = Math.abs(hit.x) > Math.abs(hit.z);
    for (const sign of [-1, 1]) {
      const x = side ? Math.sign(hit.x) * 17.4 : hit.x + sign * 4.3;
      const z = side ? hit.z + sign * 4.3 : Math.sign(hit.z) * 17.4;
      if (landmark(ctx, x, z, 1.1)) tree(g, grove, sign === -1 ? 'plum' : 'pine', x, z, 1.45, sign);
    }
  }
}

function coastGround(g: THREE.Group, ctx: TerrainBuildContext) {
  for (let i = 0; i < 13; i++) {
    const z = -29 + i * 4.4;
    const x = -31 - ctx.rand() * 5;
    part(g, hillsideRock(), texturedStone(i % 2 ? 0x535f60 : 0x677270, 'cliffGrainTex'), x, 0.24, z, 1.45 + ctx.rand() * 2, 1.2 + ctx.rand() * 0.9, 1.7, 0, i);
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

export function buildWarringSceneTerrain(a: VisualArchetype, ctx: TerrainBuildContext) {
  const g = new THREE.Group();
  const fallbackGrove = new THREE.Group();
  const seasonalGrove = new THREE.Group();
  if (a !== 'xianyang') cliffs(g, a, ctx);
  const { surfaces, bridges, stream, moat } = ctx.waterNav;
  for (const { color, outline, y, ice, shore } of surfaces) {
    const bed = moat ? 'moat' : stream ? a === 'maling' ? 'brook' : 'river' : 'open';
    water(g, ctx.storm ? 0x344b5d : color, outline, y, !!ice && !ctx.storm, !!shore, bed);
  }
  for (const deck of bridges) bridge(g, deck);
  if (stream) streamBanks(g, ctx, ctx.storm ? { ...stream, ice: false } : stream);
  if (a === 'coast') coastGround(g, ctx);
  if (moat) imperialGround(g, seasonalGrove, ctx, moat);

  const start = ctx.rand() * Math.PI * 2;
  const paving = texturedStone(ctx.storm ? 0x536575 : a === 'xianyang' ? 0xe3d9c5 : 0xb2a28a,
    a === 'xianyang' ? 'marbleTileTex' : 'cobbleRoadTex', ctx.storm ? 0.58 : 0.86);
  let decorated = 0;
  for (let i = 0; i < 44; i++) {
    const angle = i * Math.PI * 2 / 44;
    const x = Math.cos(angle) * 10.4;
    const z = Math.sin(angle) * 10.4;
    if (!ctx.isClearOfKeySpots(x, z, 2.65, true)) continue;
    part(g, boxGeo, paving, x, 0.027, z, 1.35, 0.027, 0.91, 0, -angle + Math.PI / 2);
    if (decorated >= 4 || i % 4 !== 0) continue;
    if (decorated % 2 === 0) {
      brazier(g, x, 0.04, z, ctx.storm ? 0.8 : 0.54, ctx.animatedSceneProps);
    } else {
      barricade(g, x, z, 0.73);
      part(g, postGeo, timber, x + 0.45, 0.29, z, 0.35, 0.48, 0.35);
      for (const y of [0.12, 0.45]) part(g, postGeo, bronze, x + 0.45, y, z, 0.36, 0.045, 0.36);
    }
    decorated++;
  }
  const treeKind = ctx.storm ? 'storm' : ctx.snow ? 'snow' : a === 'maling' ? 'maple' : 'pine';
  const useSculptedPines = treeKind === 'pine' && !!ctx.treePlacements;
  const pineCount = useSculptedPines ? 46 : 65;
  for (let i = 0; i < pineCount; i++) {
    const angle = start + i * 2.39996;
    const radius = (a === 'xianyang' ? 18.3 : 14.4) + ctx.rand() * (a === 'xianyang' ? 5 : 11.5);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (!landmark(ctx, x, z, useSculptedPines ? 1.55 : 1.2) || (a === 'coast' && x < -20)) continue;
    if (a === 'xianyang' && Math.max(Math.abs(x), Math.abs(z)) < 16.9) continue;
    if (a === 'maling' && i % 3 !== 0) {
      bamboo(seasonalGrove, x, z, ctx.rand);
    } else if (useSculptedPines && !(a === 'xianyang' && i % 3 === 0)) {
      // Multi-scale organic clusters (small / medium / hero tall) with single soft grounded contact shadow
      const tier = i % 3 === 0 ? 1.32 : i % 3 === 1 ? 1.04 : 0.78;
      const scale = tier * (0.94 + ctx.rand() * 0.14);
      const variant: 'pine' | 'cypress' = i % 5 < 3 ? 'pine' : 'cypress';
      ctx.treePlacements!.push({ x, z, scale, yaw: angle + ctx.rand() * 1.4, variant });
      const shadow = contactShadow(scale * 2.45, scale * 2.15);
      shadow.position.set(x, 0.032, z);
      g.add(shadow);
      // Fallback procedural tree lives strictly inside sculpted-pine-fallback (hidden automatically once GLB pines load, zero overlap!)
      tree(fallbackGrove, fallbackGrove, treeKind, x, z, 1.02 * scale, angle, false);
    } else {
      // Seasonal ground flora (Ch2 maples, Ch3 snow pines, Ch4 storm pines, Ch5 Xianyang plum trees) stay in seasonal-grove permanently!
      tree(g, seasonalGrove, a === 'xianyang' && i % 3 === 0 ? 'plum' : treeKind, x, z, 1.1 + ctx.rand() * 0.57, angle);
    }
  }

  if (a === 'hangu') {
    for (const side of [-1, 1]) {
      const candidates = [[14, -11], [16, -1], [14, 11], [22, -9], [23, 2], [23, 10]];
      const location = candidates.find(([x, z]) => landmark(ctx, x * side, z, 1.35));
      if (!location) continue;
      const tower = new THREE.Group();
      tower.position.set(location[0] * side, 0, location[1]);
      beacon(tower, a, 3.25, ctx.animatedSceneProps, 1.08);
      batch(tower, matte, undefined, true);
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
        if (details === 0) tree(g, seasonalGrove, 'scholar', x, z, 2.1, angle);
        else barricade(g, x, z, 1.55);
      } else if (a === 'changping') {
        for (let j = 0; j < 4; j++) {
          const s = 0.63 - j * 0.115;
          part(g, hillsideRock(), texturedStone(j % 2 ? 0x88908e : 0x677378, 'cliffGrainTex'), x, 0.15 + j * 0.15, z, s, 0.26, s * 0.8, 0, j);
        }
        if (details % 2) {
          const broken = wheel(g, x + 0.83, 0.24, z + 0.19, 0.87);
          broken.rotation.set(0.5, 0.3, angle);
          freeze(broken);
          beam(g, timber, [x - 0.72, 0, z], [x - 0.5, 0.76, z + 0.16], 0.04);
          beam(g, wood, [x - 0.58, 0, z + 0.41], [x - 0.87, 0.60, z + 0.45], 0.04);
        } else {
          brazier(g, x + 0.76, 0, z, 0.43, ctx.animatedSceneProps);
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
  if (fallbackGrove.children.length) {
    fallbackGrove.name = 'sculpted-pine-fallback';
    instanceStatic(fallbackGrove);
    freeze(fallbackGrove);
    g.add(fallbackGrove);
  }
  if (seasonalGrove.children.length) {
    seasonalGrove.name = 'seasonal-grove';
    instanceStatic(seasonalGrove);
    freeze(seasonalGrove);
    g.add(seasonalGrove);
  }
  batch(g);
  freeze(g);
  ctx.terrainGroup.add(g);
}
