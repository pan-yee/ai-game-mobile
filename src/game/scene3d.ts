import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { computeElevationAdvantage } from '@wardspire/core';
import {
  CELL_WORLD,
  GRID_SIZE,
  gridToWorld,
  PAD_CONFIGS,
  VICTORY_HOLD_SECONDS,
  DEATH_TOPPLE_SECONDS,
  ENEMY_CORPSE_CAPACITY,
  type AllyUnitClass,
  type EnemyArchetype,
  type BuildPad,
  type PadBuildingKind,
  type GeneralId,
  type ShoutEvent,
  type EnemyUnit,
  War3DEngine
} from './war3dEngine.ts';
import { SoldierBatcher, isRegularSoldier } from './soldierBatch3d';
import { getBridgeSurfaceHeight, isPointInWater, resolveWaterStep } from './waterNav.ts';
import type { GraphicsQuality } from './storage.ts';
import { hasGoldenRankInsignia } from './ranks20';
import {
  buildFireOx, buildGlbTowerTurret, buildHeroWeapon, buildMountedWarringGeneral, buildTaxCaravan3D, buildHillBastion, buildWarringUnit, factionGlyph,
  buildCourtyardTerrace, buildEnemyCampPlinth, buildTreasureChest, buildWarringEnemyCamp, buildWarringPadStructure, buildWarringRoyalKeep, buildStageTrapBeacon,
  buildWarringSceneTerrain, buildOilBarrel3D, clearScenePropGroup, texturedStone, updateAnimatedSceneProps,
  disposeOwnedPropGeometry, type AnimatedSceneProp, type SculptedTreePlacement, type UnitRig, type VisualArchetype
} from './zhanguoProps3d.ts';

import {
  animateWaterTexture, contactShadow, createContactAOTexture, createFireBloomTexture, createReliefTextures,
  fireGlowHalo, glowHalo, preloadProceduralTextures, setContactShadowTint, weatherTexture, type WeatherMode
} from './textures3d';
import { applyVertexWind, uWindTime } from './wind3d';
import { SiegeVfxSystem } from './siegeVfx3d.ts';
import { RigidMeshBatches } from './rigidMeshBatches3d';
import { MountAnimation, mountClip } from './mountAnimation3d';
import { getKeepSkin, type KeepSkinId } from './weeklyTrial';
import { mergeStaticSceneByMaterial } from './staticSceneBatch3d';
import { DecorativeInstances, createHaloBatchMaterial } from './decorativeInstances3d';
import type { HeroWeaponId } from './weapons';

export interface Scene3DHandlers {
  onSelectPad: (padId: string | null) => void;
  onGroundTap: (worldX: number, worldZ: number) => void;
  onSelectCamp: (campId: string) => void;
  onCoinCombo: (count: number) => void;
  onTaxTick?: (amount: number) => void;
}

type SculptedModel =
  | `hero-${GeneralId}`
  | 'boss-general'
  | 'keep-qin'
  | 'tower-archer'
  | 'tower-catapult'
  | 'tower-barracks'
  | 'tower-beacon'
  | 'enemy-camp'
  | 'soldier-qin'
  | 'weapon-halberd'
  | 'tree-pine'
  | 'tree-cypress';

const PAD_TOWER_MODEL: Partial<Record<PadBuildingKind, SculptedModel>> = {
  crossbow: 'tower-archer',
  ballista: 'tower-archer',
  catapult: 'tower-catapult',
  barracks: 'tower-barracks',
  beacon: 'tower-beacon',
  flamethrower: 'tower-beacon'
};
type LoadedModel = {
  scene: THREE.Group;
  idle?: THREE.AnimationClip;
  gallop?: THREE.AnimationClip;
  attack?: THREE.AnimationClip;
  skinned: boolean;
  cloneFn?: (src: THREE.Object3D) => THREE.Object3D;
};
const modelCache = new Map<SculptedModel, Promise<LoadedModel>>();

async function cloneModel(id: SculptedModel): Promise<LoadedModel> {
  let pending = modelCache.get(id);
  if (!pending) {
    pending = Promise.all([
      import('three/addons/loaders/GLTFLoader.js'),
      import('three/addons/libs/meshopt_decoder.module.js'),
      import('three/addons/utils/SkeletonUtils.js')
    ])
      .then(async ([{ GLTFLoader }, { MeshoptDecoder }, SkeletonUtils]) => {
        await MeshoptDecoder.ready;
        const loader = new GLTFLoader();
        loader.setMeshoptDecoder(MeshoptDecoder);
        const { scene, animations } = await loader.loadAsync(`./assets/models/${id}.glb?v=6.0.0`);
        let skinned = false;
        scene.traverse(node => {
          if (!(node instanceof THREE.Mesh)) return;
          if ((node as THREE.SkinnedMesh).isSkinnedMesh) {
            skinned = true;
            node.frustumCulled = false;
          }
          node.castShadow = node.receiveShadow = true;
          node.userData.sharedResources = true;
          for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
            if (material instanceof THREE.MeshStandardMaterial) {
              material.envMapIntensity = skinned ? 1.32 : 1.12;
              if (skinned) {
                material.roughness = Math.min(material.roughness, 0.72);
              }
            }
            for (const [slot, value] of Object.entries(material)) {
              if (!(value instanceof THREE.Texture)) continue;
              value.anisotropy = 4;
              if (['map', 'emissiveMap', 'sheenColorMap', 'specularColorMap'].includes(slot)) {
                value.colorSpace = THREE.SRGBColorSpace;
              }
              value.needsUpdate = true;
            }
          }
        });
        if (!animations.length && !skinned) mergeStaticSceneByMaterial(scene);
        scene.traverse(node => {
          if (node instanceof THREE.Mesh) node.userData.sharedResources = true;
        });
        return {
          scene,
          idle: mountClip(animations, 'Idle', ['idle', 'wait', 'standing_relax']),
          gallop: mountClip(animations, 'Gallop', ['run', 'walk']),
          attack: mountClip(animations, 'Attack', ['slash', 'chop', 'cast_a_spell', 'shoot']),
          skinned,
          cloneFn: SkeletonUtils.clone
        };
      })
      .catch(error => {
        modelCache.delete(id);
        throw error;
      });
    modelCache.set(id, pending);
  }
  const asset = await pending;
  const clone = (asset.skinned && asset.cloneFn ? asset.cloneFn(asset.scene) : asset.scene.clone()) as THREE.Group;
  clone.name = `${id}-glb`;
  return { ...asset, scene: clone };
}

interface BoundModelRig {
  skinned: boolean;
  rightHand?: THREE.Object3D;
  weaponAnchor?: THREE.Group;
  legs: THREE.Object3D[];
  cloak?: THREE.Object3D;
  arm?: THREE.Object3D;
  horse?: THREE.Object3D;
  animation?: MountAnimation;
  lastAttack: number;
  batches?: RigidMeshBatches;
}

function bindMount(model: THREE.Group, animation?: MountAnimation, skinned = false): BoundModelRig | undefined {
  if (skinned) {
    const rightHand = model.getObjectByName('R_Hand') ?? undefined;
    let weaponAnchor: THREE.Group | undefined;
    if (rightHand) {
      weaponAnchor = new THREE.Group();
      weaponAnchor.name = 'tripo-weapon-anchor';
      // Align vertical weapon shaft cleanly along the skeletal hand grip
      weaponAnchor.position.set(0.015, 0.04, 0.01);
      weaponAnchor.rotation.set(Math.PI * 0.45, 0, -Math.PI * 0.12);
      rightHand.add(weaponAnchor);
    }
    return { skinned: true, rightHand, weaponAnchor, legs: [], animation, lastAttack: 0 };
  }
  const legs = ['LegFL', 'LegFR', 'LegBL', 'LegBR'].map(name => model.getObjectByName(name));
  const cloak = model.getObjectByName('HeroCloak');
  const arm = model.getObjectByName('WeaponArm');
  const horse = model.getObjectByName('HorseBody');
  if (!cloak || !arm || !horse || !legs.every((leg): leg is THREE.Object3D => leg !== undefined)) return;
  if (animation) {
    const meshes: THREE.Mesh[] = [];
    model.traverse(node => { if (node instanceof THREE.Mesh) meshes.push(node); });
    return { skinned: false, legs, cloak, arm, horse, animation, lastAttack: 0, batches: new RigidMeshBatches(model, meshes) };
  }
  const pivot = new THREE.Group();
  const bounds = new THREE.Box3().setFromObject(cloak, true);
  pivot.position.copy(cloak.parent!.worldToLocal(new THREE.Vector3(
    (bounds.min.x + bounds.max.x) / 2, bounds.max.y, bounds.max.z
  )));
  cloak.parent!.add(pivot);
  pivot.attach(cloak);
  return { skinned: false, legs, cloak: pivot, arm, horse, animation, lastAttack: 0, batches: undefined };
}

const CAM_OFFSET = new THREE.Vector3(16, 19, 16);
const CAM_DISTANCE = Math.hypot(CAM_OFFSET.x, CAM_OFFSET.z);
const HOME_CAM_YAW = Math.atan2(CAM_OFFSET.x, CAM_OFFSET.z);
const MOBILE = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
const PERSPECTIVE_OFFSET = new THREE.Vector3(13, 13.5, 14.5);

const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

// DOM write cache so CSS2D labels never trigger redundant layout work
const domTextCache = new WeakMap<HTMLElement, string>();
const domClassCache = new WeakMap<HTMLElement, string>();
function setDomText(el: HTMLElement, v: string): void {
  if (domTextCache.get(el) !== v) {
    domTextCache.set(el, v);
    el.textContent = v;
  }
}
function setDomClass(el: HTMLElement, v: string): void {
  if (domClassCache.get(el) !== v) {
    domClassCache.set(el, v);
    el.className = v;
  }
}
function freezeStatic(obj: THREE.Object3D): void {
  obj.updateMatrix();
  obj.matrixAutoUpdate = false;
}

export function getWorldPadLabel(pad: BuildPad, engine: Pick<War3DEngine, 'gold' | 'hero' | 'getPadCost'>) {
  if (!pad.kind) {
    const cheapestKind = pad.allowedKinds.reduce((best, kind) =>
      PAD_CONFIGS[kind].costs[0] < PAD_CONFIGS[best].costs[0] ? kind : best,
      pad.allowedKinds[0]
    );
    if (!cheapestKind) return { text: pad.name, className: 'world-pad-tag' };
    const minPadCost = engine.getPadCost(pad, cheapestKind);
    const affordable = minPadCost !== null && engine.gold >= minPadCost;
    const distToHero = Math.hypot(pad.x - engine.hero.x, pad.z - engine.hero.z);
    const elevTag = pad.elevation >= 3 ? '⛰️高地 ' : '';
    return {
      text: `${elevTag}${PAD_CONFIGS[cheapestKind].icon} ${minPadCost ?? ''}🪙`,
      className: `world-pad-tag${affordable ? ' afford' : distToHero > 5.5 ? ' dim-idle' : ''}`
    };
  }

  const nextCost = engine.getPadCost(pad);
  const name = `${'★'.repeat(Math.min(3, pad.level))} ${PAD_CONFIGS[pad.kind].shortName}`;
  return {
    text: nextCost !== null ? `${name} · 升${nextCost}🪙` : name,
    className: `world-pad-tag built${nextCost !== null && engine.gold >= nextCost ? ' afford' : ''}`
  };
}

interface PadVisual {
  group: THREE.Group;
  frame: THREE.Mesh;
  progressFill: THREE.Mesh;
  upgradeBeacon: THREE.Mesh;
  auraRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  structure: THREE.Group;
  turretHead: THREE.Object3D | null;
  beaconLight?: THREE.PointLight;
  animatedProps: AnimatedSceneProp[];
  labelObj: CSS2DObject;
  labelEl: HTMLDivElement;
  builtKey: string;
  popTimer: number;
  hillH: number;
}

interface CampVisual {
  group: THREE.Group;
  intactGroup: THREE.Group;
  gate: THREE.Object3D;
  gateDamaged: THREE.Object3D;
  hasGlb: boolean;
  breachMarker?: THREE.Group;
  gateSmokeCooldown: number;
  flags: THREE.Object3D[];
  occupation: THREE.Group;
  occupationFlags: THREE.Object3D[];
  hoistTimer: number;
  defendersGroup: THREE.Object3D | null;
  labelObj: CSS2DObject;
  hpBarEl: HTMLSpanElement;
  lastHpPct: number;
}

type RingVfx = THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
type CombatVfx = RingVfx | THREE.Sprite;

const bossDarkCrimson = new THREE.Color(0x9b1138);
const bossViolet = new THREE.Color(0x9f3dff);
const _tmpEnemyHsl = { h: 0, s: 0, l: 0 };
const _tmpEnemyColor = new THREE.Color();

function clampEnemyHostileColor(hex: number): number {
  _tmpEnemyColor.setHex(hex).getHSL(_tmpEnemyHsl);
  // Keep enemy hues strictly in hostile cool/cobalt/teal/indigo/violet spectrum (never Qin red/gold/orange!)
  if (_tmpEnemyHsl.h < 0.42 || _tmpEnemyHsl.h > 0.86) {
    const mappedH = _tmpEnemyHsl.h < 0.12 || _tmpEnemyHsl.h > 0.88 ? 0.60 : 0.74;
    _tmpEnemyColor.setHSL(mappedH, THREE.MathUtils.clamp(_tmpEnemyHsl.s, 0.46, 0.72), THREE.MathUtils.clamp(_tmpEnemyHsl.l, 0.34, 0.50));
    return _tmpEnemyColor.getHex();
  }
  return hex;
}

function isObjectVisible(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

function isElementVisible(el: Element): boolean {
  const htmlEl = el as HTMLElement & { checkVisibility?: (opts?: { visibilityProperty?: boolean }) => boolean };
  if (typeof htmlEl.checkVisibility === 'function') {
    return htmlEl.checkVisibility({ visibilityProperty: true });
  }
  if (typeof window === 'undefined') return true;
  const style = window.getComputedStyle(htmlEl);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
  if (htmlEl.offsetParent === null && style.position !== 'fixed') return false;
  return true;
}

interface EnemyVisual {
  model?: ReturnType<typeof bindMount>;
  rig: UnitRig;
  meter: THREE.Group;
  hpBar: THREE.Mesh;
  aura?: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  bossBodyMaterials?: Array<{ mat: THREE.MeshStandardMaterial; baseEmissive: number; baseIntensity: number }>;
  lastX: number;
  lastZ: number;
  stride: number;
  damageCount: number;
  flashUntil: number;
}

interface HitSpark {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  baseScale: number;
  endScale: number;
  baseOpacity: number;
  colorHex: number;
}

interface DyingLargeEnemy {
  vis: EnemyVisual;
  age: number;
  maxAge: number;
  groundY: number;
  startYaw: number;
}

interface MovingUnitVisual {
  rig: UnitRig;
  lastX: number;
  lastZ: number;
  stride: number;
}

interface AllyVisual extends MovingUnitVisual {
  feastGlow: THREE.Sprite;
  wind?: THREE.Mesh;
}

interface DustPuff {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface FloatPopup {
  obj: CSS2DObject;
  el: HTMLDivElement;
  x: number;
  y: number;
  z: number;
  life: number;
  maxLife: number;
}

const CHAPTER_LOOKS = [
  // Ch.1 Spring Valley (70/25/5 calm sunlit sage meadow + crisp translucent cool sky-jade shadows)
  // Ch1 Spring Valley: crisp high-contrast sunlit meadow + carved slate plaza + cool translucent shadows (zero milky washout!)
  { fog: '#cfe2f2', sun: '#fff4dc', key: 2.68, sky: '#8ec4f4', fill: 1.12, ground: '#4a6258', meadow: '#7da158', forest: '#5d7c46', plaza: '#c0b8a8', road: '#afa695', weather: 'motes', particle: '#ffe5a7', size: 0.16 },
  // Ch.2 Autumn Harvest (warm ochre meadow + soft plum-indigo shadows)
  { fog: '#e2d5c4', sun: '#fff0d8', key: 2.42, sky: '#a8c2e4', fill: 1.54, ground: '#6b6f84', meadow: '#b6a77c', forest: '#8c765d', plaza: '#e6cfb6', road: '#d8c2a8', weather: 'leaves', particle: '#ed9b42', size: 0.34 },
  // Ch.3 Winter Pass (clean crisp snow + translucent lavender-blue shadows)
  { fog: '#dcecf8', sun: '#f4f9ff', key: 2.38, sky: '#add4f8', fill: 1.74, ground: '#7894b4', meadow: '#e0ecf6', forest: '#bcd0e2', plaza: '#eef5fa', road: '#cadbe9', weather: 'snow', particle: '#f4fbff', size: 0.28 },
  // Ch.4 Night Storm (moonlit cool indigo + warm fire lanterns)
  { fog: '#485f7c', sun: '#d4e6ff', key: 1.95, sky: '#8fb4dc', fill: 1.24, ground: '#3b516a', meadow: '#506a62', forest: '#344e49', plaza: '#5c7182', road: '#627688', weather: 'rain', particle: '#c5dff5', size: 1.12 },
  // Ch.5 Xianyang Golden Dusk (imperial warm sandstone + deep twilight slate shadows)
  { fog: '#e6d3be', sun: '#ffe8c2', key: 2.55, sky: '#a6c4e6', fill: 1.52, ground: '#647284', meadow: '#b8a57e', forest: '#80765e', plaza: '#f0d8a8', road: '#e2c79d', weather: 'embers', particle: '#ff9a55', size: 0.22 }
] as const;

const INFANTRY_SHADOW = [1.38, 1.26] as const;
const UNIT_SHADOW_SIZES: Readonly<Record<string, readonly [number, number]>> = {
  heavy: [1.62, 1.49], cavalry: [1.71, 2.71], chariot: [2.48, 3.37],
  boss: [2.48, 2.87], ram: [2.58, 4.06], caravan: [2.25, 4.06]
};

const terrainMaterials = new Map<string, THREE.MeshStandardMaterial>();
const roadRimMaterial = new THREE.MeshStandardMaterial({ roughness: 1 });

interface ScreenRect { left: number; right: number; top: number; bottom: number }

const CHAPTER_SHADOW_TINTS = [
  0x365564, // Ch.1 Spring: cool jade-slate translucent shadow
  0x463d5c, // Ch.2 Autumn: soft plum-indigo shadow
  0x647da3, // Ch.3 Winter: soft lavender-blue snow shadow
  0x1c2b44, // Ch.4 Storm Night: deep twilight indigo shadow
  0x3e445e  // Ch.5 Golden Dusk: deep twilight slate shadow
] as const;

const WEATHER_ORTHO_PX: Readonly<Record<WeatherMode, number>> = {
  motes: 7,
  leaves: 14,
  snow: 10,
  rain: 18,
  embers: 9
};

function groundMaterial(layer: string, relief: number, soil = true, snow = false): THREE.MeshStandardMaterial {
  const key = snow ? layer + '-snow' : layer;
  const cached = terrainMaterials.get(key);
  if (cached) return cached;
  const hasSoil = soil && !snow;
  const pair = createReliefTextures(snow ? 'snow' : hasSoil ? 'meadow' : 'flagstone');
  const material = new THREE.MeshStandardMaterial({
    map: pair.albedo, normalMap: pair.normalMap, metalness: 0,
    roughness: snow ? 0.55 : 0.96
  });
  material.customProgramCacheKey = () => snow ? 'terrain-snow-v2' : hasSoil ? 'terrain-gravel-v2' : 'terrain-paving-v2';
  material.onBeforeCompile = shader => {
    shader.uniforms.terrainRelief = { value: relief };
    shader.vertexShader = 'varying vec2 terrainPoint;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nterrainPoint = (modelMatrix * vec4(position, 1.0)).xz;\nvMapUv = terrainPoint * 0.36;\n#ifdef USE_NORMALMAP\nvNormalMapUv = vMapUv;\n#endif'
    );
    shader.fragmentShader = `varying vec2 terrainPoint;
      uniform float terrainRelief;
      float grain(vec2 p) {
        vec2 i = floor(p);
        vec2 f = smoothstep(0.0, 1.0, fract(p));
        vec4 rnd = fract(sin(vec4(dot(i, vec2(127.1, 311.7))) + vec4(0.0, 127.1, 311.7, 438.8)) * 43758.5453);
        return mix(mix(rnd.x, rnd.y, f.x), mix(rnd.z, rnd.w, f.x), f.y);
      }
      ${hasSoil ? `float cracks(vec2 p) {
        vec2 cell = floor(p);
        vec2 local = fract(p);
        vec2 nearest = vec2(9.0);
        for (int x = 0; x <= 1; x++) {
          for (int y = 0; y <= 1; y++) {
            vec2 offset = vec2(float(x), float(y));
            float jitter = fract(sin(dot(cell + offset, vec2(52.29, 91.63))) * 43758.5453);
            vec2 delta = offset + (vec2(jitter, fract(jitter * 7.41)) - 0.5) * 0.42 - local;
            float d = dot(delta, delta);
            nearest = vec2(min(nearest.x, d), min(nearest.y, max(nearest.x, d)));
          }
        }
        return 1.0 - smoothstep(0.01, 0.10, nearest.y - nearest.x);
      }` : ''}
    ` + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec2 rotated = mat2(0.8, -0.6, 0.6, 0.8) * terrainPoint;
      float terrain = 0.58 * grain(terrainPoint * 0.34) + 0.30 * grain(rotated * 2.1) + 0.12 * grain(terrainPoint * 9.0);
      ${hasSoil ? `vec3 gravel = diffuseColor.rgb * vec3(1.08, 1.03, 0.94);
      gravel *= 1.0 - 0.048 * cracks(rotated * 1.6);
      vec3 grass = diffuseColor.rgb * vec3(0.95, 1.03, 0.93);
      diffuseColor.rgb = mix(gravel, grass, smoothstep(0.32, 0.72, terrain));` : ''}
      diffuseColor.rgb *= 1.0 + terrainRelief * (terrain * 2.0 - 1.0);
      `
    );
  };
  terrainMaterials.set(key, material);
  return material;
}

function makePadBorderTexture(strokeHex: string, fillRgba: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = fillRgba;
  ctx.beginPath();
  ctx.roundRect(18, 18, 220, 220, 23);
  ctx.fill();
  ctx.strokeStyle = strokeHex;
  ctx.lineWidth = 6;
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class War3DScene {
  private container: HTMLElement;
  private engine: War3DEngine;
  private handlers: Scene3DHandlers;

  private renderer: THREE.WebGLRenderer;
  private labelRenderer: CSS2DRenderer;
  private readonly labelObstacles: Element[];
  private viewport = { width: 0, height: 0, pixelRatio: 0 };
  private drawerPosition = new THREE.Vector3();
  private labelBounds = { left: 0, top: 0, width: 0, height: 0, nextMeasure: 0, obstacles: [] as ScreenRect[] };
  private labelSizes = new WeakMap<HTMLElement, { width: number; height: number; text: string; className: string }>();
  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;
  private perspectiveCamera = new THREE.PerspectiveCamera(42, 1, 0.5, 220);
  cameraMode: 'ortho' | 'perspective' = 'ortho';

  get activeCamera(): THREE.OrthographicCamera | THREE.PerspectiveCamera {
    return this.cameraMode === 'ortho' ? this.camera : this.perspectiveCamera;
  }

  toggleCameraMode(): 'ortho' | 'perspective' {
    this.cameraMode = this.cameraMode === 'ortho' ? 'perspective' : 'ortho';
    this.applyChapterFog();
    this.updateCameraFrustum();
    this.updateWeatherPointSize();
    return this.cameraMode;
  }

  private applyChapterFog(): void {
    const look = CHAPTER_LOOKS[this.chapter - 1];
    const isNight = this.engine.stageMechanic === 'night_fog' || this.chapter === 4;
    if (isNight) {
      // Unified atmospheric moonlit indigo fog across Ch4 storm-night & night_fog stages (readable silhouettes!)
      const fogHex = this.engine.stageMechanic === 'night_fog' ? '#253352' : '#314460';
      this.scene.fog = this.cameraMode === 'perspective'
        ? new THREE.Fog(fogHex, 46, 132)
        : new THREE.Fog(fogHex, 52, 128);
    } else {
      // Keep daytime orthographic battle crystal clear; use far-horizon linear fog only in Perspective 3D.
      this.scene.fog = this.cameraMode === 'perspective' ? new THREE.Fog(look.fog, 78, 175) : null;
    }
  }
  private siegeVfx: SiegeVfxSystem;
  private unitBlobShadows: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private unitFactionRings: THREE.InstancedMesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly factionRingColor = new THREE.Color();
  private keepPopTimer = 0;
  private keepHitTimer = 0;
  private lastKeepHp = -1;
  private readonly hearthPosition = new THREE.Vector3();
  private hemi!: THREE.HemisphereLight;
  private sun!: THREE.DirectionalLight;
  private terrainGroup = new THREE.Group();
  private readonly terrainCache = new Map<number, { group: THREE.Group; props: AnimatedSceneProp[] }>();
  private readonly keepCache = new Map<string, { group: THREE.Group; props: AnimatedSceneProp[]; glbMaterials: THREE.MeshStandardMaterial[] }>();
  private manualRallyMarker = new THREE.Group();
  private manualCampRing = new THREE.Group();
  private manualPulse: War3DEngine['manualOrderPulse'] = null;
  private manualPulseStart = 0;
  private manualChevrons!: THREE.InstancedMesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>;
  private manualChevronOutlines!: THREE.InstancedMesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>;
  private manualRipple!: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly manualArrowPose = new THREE.Object3D();
  private rankCrest?: THREE.Group;
  private rank: { tier: number; name: string } = { tier: 0, name: '' };
  private bloodlust = new THREE.Group();
  private chainRunes = new THREE.Group();
  private flashMaterial = new THREE.MeshStandardMaterial({ color: 0xfff4dd, emissive: 0xffe1b3, emissiveIntensity: 1.3 });
  private flashedMeshes = new Map<THREE.Mesh, THREE.Material>();

  // Performance: throttle shadow map recompute on mobile (2x faster GPU frame time!)
  private shadowEvery = 2;
  private frameNo = 0;

  private raycaster = new THREE.Raycaster();
  private readonly barrelVisuals = new Map<string, ReturnType<typeof buildOilBarrel3D>>();
  private pointer = new THREE.Vector2();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  private userZoom = 1;
  private targetUserZoom = 1;
  private siegeZoomMult = 1.0;
  private camYaw = HOME_CAM_YAW;
  private readonly panOffset = new THREE.Vector2();
  private readonly reducedMotion = typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)') : undefined;
  private cinematicZoomTimer = 0;
  private cinematicBlend = 0;
  private readonly cinematicFocus = new THREE.Vector2();
  private introSweepTimer = 0;
  private readonly introSweepStart = new THREE.Vector2(0, -14);
  private hitstopTimer = 0;
  private activeKeepSkin: KeepSkinId = 'qin_imperial';
  private keepGlbMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly dyingLargeEnemies = new Map<number, DyingLargeEnemy>();
  private readonly corpseTimes = new Float64Array(ENEMY_CORPSE_CAPACITY).fill(-Infinity);
  private readonly corpseAges = new Float32Array(ENEMY_CORPSE_CAPACITY);
  private readonly troopShadow = new THREE.Object3D();
  private readonly soldiers: SoldierBatcher;
  private readonly soldierMotion = new Map<number, {
    x: number; z: number; yaw: number;
    walkPhase: number; moveIntensity: number;
    lastAttackCd: number; attackTimer: number; lastFrame: number;
  }>();
  private lastRenderRealDt = 1 / 60;
  private lastRenderAnimDt = 1 / 60;
  private camLookTarget = new THREE.Vector3(0, 0, 1.5);
  private lastRenderTime = performance.now();

  // Dynamic entities
  private keepGroup = new THREE.Group();
  private animatedSceneProps: AnimatedSceneProp[] = [];
  private stageTrapBeacon?: THREE.Group;
  private stageTrapKillRing?: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly invasionChevrons: Array<{ campId: string; mesh: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>; phase: number }> = [];
  private readonly ascensionBeams: Array<{ mesh: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>; life: number; maxLife: number }> = [];
  private scorchTexture?: THREE.CanvasTexture;
  private readonly scorchGeo = new THREE.PlaneGeometry(1, 1);
  private readonly scorchPool: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly scorchMarks: Array<{ mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; life: number; maxLife: number }> = [];
  private heroModel?: ReturnType<typeof bindMount>;
  private mountedHero?: ReturnType<typeof buildMountedWarringGeneral>;
  private renderedGeneral?: GeneralId;
  private slashArcMesh!: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private caravanVisuals = new Map<number, ReturnType<typeof buildTaxCaravan3D>>();
  private shoutBubbles: { label: CSS2DObject; event: ShoutEvent; bornAt: number }[] = [];
  private heroShieldMesh!: THREE.Mesh;
  private heroStackMesh!: THREE.InstancedMesh;
  private heroLastX = 0;
  private heroLastZ = 5;
  private heroVisX = 0;
  private heroVisZ = 5;
  private heroVisYaw = 0;
  private heroVisReady = false;
  private lastCoinsCollected = 0;
  private lastCoinPickups = 0;
  private dustCooldown = 0;

  // Tactical Wardspire high-ground range indicator ring & Autonomous Route Trail
  private rangeRing!: THREE.Mesh;
  private routeDotsMesh!: THREE.InstancedMesh;
  private routeTargetRing!: THREE.Mesh;

  private padVisuals = new Map<string, PadVisual>();
  private campVisuals = new Map<string, CampVisual>();
  private readonly plinths = new THREE.Group();
  private enemyVisuals = new Map<number, EnemyVisual>();
  private allyVisuals = new Map<number, AllyVisual>();
  private projMeshes = new Map<number, THREE.Object3D>();
  private oxMeshes = new Map<number, MovingUnitVisual>();
  private vfxMeshes = new Map<number, CombatVfx>();
  private readonly ringVfxPool: RingVfx[] = [];
  private readonly bloomVfxPool: THREE.Sprite[] = [];
  private readonly ringVfxGeometry = new THREE.RingGeometry(0.90, 1.0, 48);
  private readonly projectileMaterials = new Map<number, THREE.MeshBasicMaterial>();
  private readonly projectileTrailMaterials = new Map<string, THREE.MeshBasicMaterial>();
  private readonly arrowBodyGeo: THREE.BufferGeometry;
  private readonly arrowTrailGeo: THREE.BufferGeometry;
  private readonly siegeBoltBodyGeo: THREE.BufferGeometry;
  private readonly siegeBoltTrailGeo: THREE.BufferGeometry;
  private readonly boulderGeo = new THREE.IcosahedronGeometry(0.32, 1);
  private readonly slashArcGeo = new THREE.TorusGeometry(0.44, 0.095, 4, 15, Math.PI * 1.1);
  private chestMeshes = new Map<number, THREE.Group>();

  // Pooled dust, instanced hit sparks & floating text popups (zero GC churn!)
  private dustGeo = new THREE.IcosahedronGeometry(0.18, 0);
  private dustPuffs: DustPuff[] = [];
  private readonly dustPool: THREE.Mesh[] = [];
  private readonly hitSparks: HitSpark[] = [];
  private readonly sparkMesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly sparkColor = new THREE.Color();
  private readonly sparkUp = new THREE.Vector3(0, 1, 0);
  private readonly sparkDir = new THREE.Vector3();
  private popups: FloatPopup[] = [];

  // Single InstancedMesh for gleaming CoinKeep gold coins
  private coinsMesh!: THREE.InstancedMesh;
  private tmpMat = new THREE.Matrix4();
  private tmpPos = new THREE.Vector3();
  private tmpQuat = new THREE.Quaternion();
  private tmpEuler = new THREE.Euler();
  private tmpScale = new THREE.Vector3(1, 1, 1);

  private padTexGold: THREE.CanvasTexture;
  private padTexGreen: THREE.CanvasTexture;
  private padTexActive: THREE.CanvasTexture;

  private gridOverlayGroup = new THREE.Group();
  showElevationGrid = false;

  // Dynamic per-biome 3D weather particles (1 single GPU draw call!)
  private weatherPoints: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial> | null = null;
  private weatherMode: WeatherMode = 'motes';
  private graphicsQuality: GraphicsQuality = 'high';
  private readonly commandRing = new THREE.Group();
  private readonly heroContact = contactShadow(1.65, 2.85);
  private readonly scenery = new THREE.Group();
  private contactBatch?: DecorativeInstances;
  private haloBatches: DecorativeInstances[] = [];
  private campBatch?: RigidMeshBatches;
  private flameBatches: DecorativeInstances[] = [];
  private readonly brazierLights = [
    new THREE.PointLight('#ffaa51', 0, 9, 2),
    new THREE.PointLight('#ff973f', 0, 9, 2)
  ];
  private gateFires: THREE.Object3D[] = [];
  private keepFires: THREE.Object3D[] = [];
  private activeGateFire?: THREE.Object3D;
  private pendingGateFire?: THREE.Object3D;
  private gateLightFade = 0;

  private get chapter() {
    return this.engine.stage.chapter;
  }

  private get visualArchetype(): VisualArchetype {
    const { sceneArchetype } = this.engine.stage;
    return this.chapter === 4 && sceneArchetype === 'snow_pass' ? 'storm_pass' : sceneArchetype;
  }

  private weaponModel?: THREE.Group;
  private renderedWeapon?: HeroWeaponId;
  private weaponLoadSeq = 0;

  constructor(container: HTMLElement, engine: War3DEngine, handlers: Scene3DHandlers) {
    preloadProceduralTextures();
    this.container = container;
    this.labelObstacles = Array.from(container.parentElement?.querySelectorAll(
      '.battle-hud-top, .hud-sub-strip, .battle-dock, #manual-command-bar, #minimap-wrap, #guide-bar, #battle-toast, #joystick-zone'
    ) ?? []);
    this.engine = engine;
    this.handlers = handlers;

    this.scene = new THREE.Scene();
    this.soldiers = new SoldierBatcher(this.scene);
    this.scene.background = new THREE.Color('#346a2e');

    this.siegeVfx = new SiegeVfxSystem(this.scene);
    // Build shared projectile geometries once (zero per-shot allocation or leak!)
    const makeBoltBody = (siege: boolean) => {
      const shaft = new THREE.CylinderGeometry(siege ? 0.087 : 0.038, siege ? 0.068 : 0.028, siege ? 1.32 : 0.78, 5);
      shaft.rotateX(Math.PI / 2);
      const head = new THREE.ConeGeometry(siege ? 0.16 : 0.085, 0.30, 5);
      head.rotateX(Math.PI / 2);
      head.translate(0, 0, siege ? 0.68 : 0.44);
      const merged = mergeGeometries([shaft, head])!;
      shaft.dispose();
      head.dispose();
      return merged;
    };
    const makeBoltTrail = (siege: boolean) => {
      const w = siege ? 0.28 : 0.12;
      const len = siege ? 1.95 : 1.18;
      const tz = siege ? -0.92 : -0.58;
      const h = new THREE.PlaneGeometry(w, len);
      h.rotateX(Math.PI / 2);
      h.translate(0, 0, tz);
      const v = new THREE.PlaneGeometry(w, len);
      v.rotateX(Math.PI / 2);
      v.rotateZ(Math.PI / 2);
      v.translate(0, 0, tz);
      const merged = mergeGeometries([h, v])!;
      h.dispose();
      v.dispose();
      return merged;
    };
    this.arrowBodyGeo = makeBoltBody(false);
    this.arrowTrailGeo = makeBoltTrail(false);
    this.siegeBoltBodyGeo = makeBoltBody(true);
    this.siegeBoltTrailGeo = makeBoltTrail(true);

    // Single Additive InstancedMesh for crisp elongated combat hit sparks (1 DrawCall, shrink-and-fall physics!)
    const sparkGeo = new THREE.OctahedronGeometry(0.09, 0);
    sparkGeo.scale(0.52, 2.35, 0.52);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.94,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, 96);
    this.sparkMesh.count = 0;
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.renderOrder = 4;
    this.sparkMesh.setColorAt(0, this.sparkColor.setHex(0xffe066));
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparkMesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.sparkMesh);

    const shadowGeometry = new THREE.PlaneGeometry().rotateX(-Math.PI / 2);
    const shadowMaterial = new THREE.MeshBasicMaterial({
      color: CHAPTER_SHADOW_TINTS[0], map: createContactAOTexture(), transparent: true, depthWrite: false, opacity: 0.40
    });
    this.unitBlobShadows = new THREE.InstancedMesh(shadowGeometry, shadowMaterial, 320);
    this.unitBlobShadows.count = 0;
    this.unitBlobShadows.frustumCulled = false;
    this.unitBlobShadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.unitBlobShadows);
    // Crisp zero-flicker per-unit faction foot rings (warm gold allies vs cobalt-indigo enemies)
    const ringGeo = new THREE.RingGeometry(0.45, 0.61, 20).rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.48, depthWrite: false
    });
    this.unitFactionRings = new THREE.InstancedMesh(ringGeo, ringMat, 320);
    this.unitFactionRings.count = 0;
    this.unitFactionRings.frustumCulled = false;
    this.unitFactionRings.renderOrder = 1;
    this.unitFactionRings.setColorAt(0, this.factionRingColor.setHex(0xffcf5c));
    this.unitFactionRings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.unitFactionRings.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.unitFactionRings);
    this.camera = new THREE.OrthographicCamera(-18, 18, 12, -12, 0.5, 160);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance'
    });
    // Render at crisp Retina resolution (up to 2x DPR on both mobile and desktop) for sharp edges & textures.
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.shadowMap.type = MOBILE ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    container.appendChild(this.renderer.domElement);
    if (typeof window !== 'undefined') {
      void this.loadSculptedSoldierPrototype().catch(() => {});
    }

    this.labelRenderer = new CSS2DRenderer();
    this.labelRenderer.domElement.className = 'world-labels-layer';
    container.appendChild(this.labelRenderer.domElement);

    this.padTexGold = makePadBorderTexture('#dfaa58', 'rgba(202, 146, 68, 0.04)');
    this.padTexGreen = makePadBorderTexture('#80c5a1', 'rgba(96, 175, 138, 0.06)');
    this.padTexActive = makePadBorderTexture('#ffffff', 'rgba(255, 232, 130, 0.38)');

    this.scene.add(this.terrainGroup);
    this.setupLights();
    this.buildCommandRing();
    this.buildCoinPool();
    this.buildRangeRing();
    this.buildAutoRouteVisuals();
    this.buildManualMarkers();
    this.rebuildWorldHooks();
    this.bindInput();
    this.resize();
  }

  // ==================== 1. BRIGHT SUNLIT COINKEEP LIGHTING ====================
  private setupLights(): void {
    this.hemi = new THREE.HemisphereLight('#b6d6ff', '#455047', 0.95);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight('#ffe0b2', 2.8);
    this.sun.position.set(-23, 20, 17);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(MOBILE ? 1024 : 2048, MOBILE ? 1024 : 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -24;
    sc.right = 24;
    sc.top = 24;
    sc.bottom = -24;
    sc.near = 2;
    sc.far = 84;
    this.sun.shadow.bias = -0.00035;
    this.sun.shadow.normalBias = 0.025;
    this.sun.shadow.radius = MOBILE ? 1.8 : 2.4;
    this.scene.add(this.sun, this.sun.target, ...this.brazierLights);
  }

  // ==================== 2. LUSH MEADOW, EXACT WARDSPIRE ROADS & INSTANCED FOREST ====================
  private buildMeadowAndNature(): void {
    const { theme } = this.engine.stage;
    const sceneArchetype = this.visualArchetype;
    const look = CHAPTER_LOOKS[this.chapter - 1];
    this.applyChapterFog();
    (this.scene.background as THREE.Color).set(look.fog);
    this.hemi.color.set(look.sky);
    this.hemi.groundColor.set(look.ground);
    this.hemi.intensity = look.fill;
    this.sun.color.set(look.sun);
    this.sun.intensity = look.key;

    const snow = this.chapter === 3 || sceneArchetype === 'snow_pass' || this.engine.stageMechanic === 'frost_chill';
    const isNightFog = this.engine.stageMechanic === 'night_fog';
    const shadowTint = isNightFog ? 0x1e2c48 : snow ? CHAPTER_SHADOW_TINTS[2] : CHAPTER_SHADOW_TINTS[this.chapter - 1];
    setContactShadowTint(shadowTint, snow ? 0.36 : 0.40);
    this.unitBlobShadows.material.color.setHex(shadowTint);
    this.unitBlobShadows.material.opacity = snow ? 0.38 : 0.42;

    if (isNightFog) {
      // Unified moonlit twilight lighting (readable silhouettes + glowing beacons, matching Ch4 night craft)
      (this.scene.background as THREE.Color).set('#253352');
      this.hemi.color.set('#89a8e4');
      this.hemi.groundColor.set('#283450');
      this.hemi.intensity = 1.05;
      this.sun.color.set('#c4d6ff');
      this.sun.intensity = 1.25;
    }
    const meadow = groundMaterial('meadow', 0.042, true, snow);
    const forest = groundMaterial('forest', 0.038, true, snow);
    const courtRim = groundMaterial('court-rim', 0.042, true, snow);
    const plaza = groundMaterial('plaza', 0.045, false);
    const roadMat = groundMaterial('road', 0.045, false);
    const roadRimMat = roadRimMaterial;
    meadow.color.set(snow ? CHAPTER_LOOKS[2].meadow : look.meadow);
    forest.color.set(snow ? CHAPTER_LOOKS[2].forest : look.forest);
    courtRim.color.set(this.chapter === 4 ? '#42545a' : snow ? '#d6e4ef' : theme.courtRimColor);
    plaza.color.set(look.plaza);
    plaza.roughness = this.chapter === 4 ? 0.58 : 0.91;
    roadMat.color.set(look.road);
    roadRimMat.color.set(this.chapter === 4 ? '#435761' : theme.roadRimColor);

    const level = this.engine.levelId;
    const cached = this.terrainCache.get(level);
    this.terrainGroup.removeFromParent();
    if (cached) {
      this.terrainCache.delete(level);
      this.terrainCache.set(level, cached);
      this.terrainGroup = cached.group;
      this.scene.add(this.terrainGroup);
      this.animatedSceneProps.push(...cached.props);
      return;
    }
    this.terrainGroup = new THREE.Group();
    this.scene.add(this.terrainGroup);
    const props: AnimatedSceneProp[] = [];
    this.terrainCache.set(level, { group: this.terrainGroup, props });
    // Keep one recent five-chapter circuit resident and bound GPU memory on longer runs.
    if (this.terrainCache.size > 5) {
      const oldest = this.terrainCache.entries().next().value;
      if (oldest) {
        this.terrainCache.delete(oldest[0]);
        clearScenePropGroup(oldest[1].group);
      }
    }

    const blobPts = (radius: number, jitter: number, seed: number, n = 32) => {
      const pts: THREE.Vector2[] = [];
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const r =
          radius + Math.sin(a * 3 + seed) * jitter + Math.sin(a * 7 + seed * 2) * jitter * 0.45;
        pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
      }
      return pts;
    };

    const flatLayer = (geo: THREE.BufferGeometry, material: THREE.Material, y: number) => {
      const m = new THREE.Mesh(geo, material);
      m.userData.sharedMaterial = true;
      m.rotation.x = -Math.PI / 2;
      m.position.y = y;
      m.receiveShadow = true;
      freezeStatic(m);
      this.terrainGroup.add(m);
    };

    // Main sunlit stage terrain
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(110, 110),
      meadow
    );
    ground.userData.sharedMaterial = true;
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    freezeStatic(ground);
    this.terrainGroup.add(ground);

    // Darker outer forest floor border
    const half = 55;
    const forestFloor = new THREE.Shape([
      new THREE.Vector2(-half, -half),
      new THREE.Vector2(half, -half),
      new THREE.Vector2(half, half),
      new THREE.Vector2(-half, half)
    ]);
    forestFloor.holes.push(new THREE.Path(blobPts(22.5, 0.85, 2.4 + this.engine.levelId * 0.7, 36)));
    flatLayer(new THREE.ShapeGeometry(forestFloor), forest, 0.004);

    // Warm sunlit royal courtyard + soft feathered earth/gravel transition apron + stone curb rim
    const cSeed = 1.7 + this.engine.levelId * 0.5;
    const apronKey = `apron-${this.chapter}-${snow ? 'snow' : 'dry'}`;
    let apronMat = terrainMaterials.get(apronKey);
    if (!apronMat) {
      apronMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(snow ? CHAPTER_LOOKS[2].meadow : look.meadow).lerp(new THREE.Color(look.road), 0.45),
        roughness: snow ? 0.62 : 0.98
      });
      terrainMaterials.set(apronKey, apronMat);
    }
    flatLayer(new THREE.ShapeGeometry(new THREE.Shape(blobPts(12.25, 0.52, cSeed, 40))), apronMat, 0.006);
    flatLayer(new THREE.ShapeGeometry(new THREE.Shape(blobPts(11.65, 0.42, cSeed, 40))), courtRim, 0.011);
    flatLayer(new THREE.ShapeGeometry(new THREE.Shape(blobPts(11.1, 0.42, cSeed, 40))), plaza, 0.016);

    // Crisp roads traced EXACTLY along @wardspire/core Path waypoints!
    const discRimGeo = new THREE.CylinderGeometry(1.55, 1.55, 0.02, 14);
    const discRoadGeo = new THREE.CylinderGeometry(1.28, 1.28, 0.02, 14);
    const roadRims: THREE.BufferGeometry[] = [];
    const roadSurfaces: THREE.BufferGeometry[] = [];
    const roadMatrix = new THREE.Matrix4();
    const roadPart = (parts: THREE.BufferGeometry[], geometry: THREE.BufferGeometry, x: number, y: number, z: number, yaw = 0) => {
      roadMatrix.makeRotationY(yaw).setPosition(x, y, z);
      parts.push(geometry.applyMatrix4(roadMatrix));
    };

    for (const p of this.engine.pathsById.values()) {
      for (let i = 0; i < p.waypoints.length; i++) {
        const cur = gridToWorld(p.waypoints[i].x, p.waypoints[i].y);
        roadPart(roadRims, discRimGeo.clone(), cur.x, 0.008, cur.z);
        roadPart(roadSurfaces, discRoadGeo.clone(), cur.x, 0.010, cur.z);

        if (i + 1 < p.waypoints.length) {
          const nxt = gridToWorld(p.waypoints[i + 1].x, p.waypoints[i + 1].y);
          const dx = nxt.x - cur.x;
          const dz = nxt.z - cur.z;
          const segLen = Math.hypot(dx, dz);
          if (segLen < 0.05) continue;
          const yaw = Math.atan2(dx, dz);

          const x = (cur.x + nxt.x) * 0.5;
          const z = (cur.z + nxt.z) * 0.5;
          roadPart(roadRims, new THREE.BoxGeometry(3.1, 0.02, segLen), x, 0.008, z, yaw);
          roadPart(roadSurfaces, new THREE.BoxGeometry(2.55, 0.02, segLen), x, 0.010, z, yaw);
        }
      }
    }
    discRimGeo.dispose();
    discRoadGeo.dispose();
    const roadLayers = [[roadRims, roadRimMat], [roadSurfaces, roadMat]] as const;
    for (const [parts, material] of roadLayers) {
      if (!parts.length) continue;
      const mesh = new THREE.Mesh(mergeGeometries(parts), material);
      mesh.userData.sharedMaterial = true;
      parts.forEach(part => part.dispose());
      mesh.receiveShadow = true;
      freezeStatic(mesh);
      this.terrainGroup.add(mesh);
    }

    // Seeded PRNG per stage for unique flora placement
    let seed = 7731 + this.engine.levelId * 997;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const isClearOfKeySpots = (x: number, z: number, minPadDist = 3.1, allowCourtyard = false): boolean => {
      if (!allowCourtyard && Math.hypot(x, z) < 11.8) return false;
      if (isPointInWater(this.engine.waterNav, x, z, minPadDist * 0.2)) return false;
      for (const c of this.engine.camps) {
        if (Math.hypot(x - c.x, z - c.z) < 5.0) return false;
      }
      for (const p of this.engine.pathsById.values()) {
        for (let i = 0; i < p.waypoints.length - 1; i++) {
          const a = gridToWorld(p.waypoints[i].x, p.waypoints[i].y);
          const b = gridToWorld(p.waypoints[i + 1].x, p.waypoints[i + 1].y);
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const len2 = dx * dx + dz * dz || 1;
          const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / len2));
          if (Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)) < 2.6) return false;
        }
      }
      for (const p of this.engine.pads) {
        if (Math.hypot(x - p.x, z - p.z) < minPadDist) return false;
      }
      return true;
    };

    // Instanced 3D Grass / Snow / Autumn Blades colored by stage biome!
    const bladeGeo = new THREE.ConeGeometry(0.06, 0.3, 3);
    bladeGeo.translate(0, 0.15, 0);
    const grassTint = new THREE.Color(look.meadow);
    const grassColors = (this.chapter === 4 ? [0x203e36, 0x345347, 0x28483e] : theme.grassColors)
      .map(c => new THREE.Color(c).lerp(grassTint, 0.88));
    const tufts = MOBILE ? 180 : 260;
    const perTuft = 3;
    const blades = new THREE.InstancedMesh(
      bladeGeo,
      new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }),
      tufts * perTuft
    );
    let bi = 0;
    for (let i = 0; i < tufts * 2 && bi < tufts * perTuft; i++) {
      const a = rand() * Math.PI * 2;
      const r = 12.6 + Math.sqrt(rand()) * 14.0;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (!isClearOfKeySpots(x, z, 2.4)) continue;
      const col = grassColors[Math.floor(rand() * grassColors.length)];
      for (let k = 0; k < perTuft; k++) {
        this.tmpPos.set(x + (rand() - 0.5) * 0.22, 0.01, z + (rand() - 0.5) * 0.22);
        this.tmpQuat.setFromEuler(
          this.tmpEuler.set((rand() - 0.5) * 0.42, rand() * Math.PI, (rand() - 0.5) * 0.42)
        );
        const s = 0.52 + rand() * 0.38;
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale.setScalar(s));
        blades.setMatrixAt(bi, this.tmpMat);
        blades.setColorAt(bi, col);
        bi++;
      }
    }
    blades.count = bi;
    blades.receiveShadow = true;
    freezeStatic(blades);
    this.terrainGroup.add(blades);

    const treePlacements: SculptedTreePlacement[] = [];
    buildWarringSceneTerrain(sceneArchetype, {
      waterNav: this.engine.waterNav,
      terrainGroup: this.terrainGroup, isClearOfKeySpots, rand,
      roads: Array.from(this.engine.pathsById.values(), path => path.waypoints.map(p => gridToWorld(p.x, p.y))),
      pads: this.engine.pads, camps: this.engine.camps, animatedSceneProps: props,
      treePlacements,
      storm: this.chapter === 4, snow
    });
    const fallbackGrove = this.terrainGroup.getObjectByName('sculpted-pine-fallback');
    const seasonalGrove = this.terrainGroup.getObjectByName('seasonal-grove');
    const keepUnmerged = new Set(props.map(prop => prop.object));
    if (fallbackGrove) {
      fallbackGrove.traverse(node => keepUnmerged.add(node));
    }
    if (seasonalGrove) {
      seasonalGrove.traverse(node => keepUnmerged.add(node));
    }
    mergeStaticSceneByMaterial(this.terrainGroup, keepUnmerged, disposeOwnedPropGeometry);
    if (treePlacements.length > 0 && typeof window !== 'undefined') {
      void this.upgradeTerrainTrees(this.terrainGroup, fallbackGrove ?? null, treePlacements, this.chapter, snow, this.chapter === 4).catch(() => {});
    }
    this.animatedSceneProps.push(...props);
  }

  private async upgradeTerrainTrees(
    terrainGroup: THREE.Group,
    fallbackGrove: THREE.Object3D | null,
    placements: readonly SculptedTreePlacement[],
    chapter: number,
    snow: boolean,
    storm: boolean
  ): Promise<void> {
    const byVariant: Record<'pine' | 'cypress', SculptedTreePlacement[]> = { pine: [], cypress: [] };
    for (const p of placements) byVariant[p.variant].push(p);

    const loads = await Promise.all([
      byVariant.pine.length ? cloneModel('tree-pine') : Promise.resolve(null),
      byVariant.cypress.length ? cloneModel('tree-cypress') : Promise.resolve(null)
    ]);
    const specs: Array<{ loaded: LoadedModel | null; list: SculptedTreePlacement[]; targetH: number }> = [
      { loaded: loads[0], list: byVariant.pine, targetH: 3.85 },
      { loaded: loads[1], list: byVariant.cypress, targetH: 4.35 }
    ];
    // Subtle authentic chapter tint for GLB pines so cliffs & forests blend cohesively into each season
    const chapterTint = storm ? 0x8eaab4 : snow ? 0xd8e8f6 : chapter === 2 ? 0xe8c494 : chapter === 5 ? 0xf2dfc2 : 0xffffff;
    let addedAny = false;
    const pose = new THREE.Object3D();
    for (const { loaded, list, targetH } of specs) {
      if (!loaded || list.length === 0) continue;
      let mesh: THREE.Mesh | undefined;
      loaded.scene.traverse(n => {
        if (!mesh && n instanceof THREE.Mesh && n.material instanceof THREE.MeshStandardMaterial) mesh = n;
      });
      if (!mesh) continue;
      const geo = mesh.geometry.clone();
      geo.computeBoundingBox();
      const box = geo.boundingBox!;
      const h = Math.max(0.1, box.max.y - box.min.y);
      const cx = (box.min.x + box.max.x) * 0.5;
      const cz = (box.min.z + box.max.z) * 0.5;
      const baseScale = targetH / h;
      geo.translate(-cx, -box.min.y - 0.04, -cz);
      geo.scale(baseScale, baseScale, baseScale);

      const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
      mat.color.multiply(new THREE.Color(chapterTint));
      mat.envMapIntensity = 1.18;
      mat.roughness = Math.max(0.72, mat.roughness ?? 0.85);
      mat.metalness = 0.04;

      const inst = new THREE.InstancedMesh(geo, mat, list.length);
      inst.castShadow = true;
      inst.receiveShadow = true;
      list.forEach((p, idx) => {
        pose.position.set(p.x, p.y ?? 0, p.z);
        pose.rotation.set(0, p.yaw, 0);
        pose.scale.setScalar(p.scale);
        pose.updateMatrix();
        inst.setMatrixAt(idx, pose.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      freezeStatic(inst);
      terrainGroup.add(inst);
      addedAny = true;
    }
    if (addedAny && fallbackGrove) {
      fallbackGrove.visible = false;
    }
  }

  private buildElevationGridOverlay(): void {
    clearScenePropGroup(this.gridOverlayGroup);
    this.gridOverlayGroup.visible = this.showElevationGrid;
    const elevColors = [0x2a97bd, 0x5ca447, 0xd8a842, 0xe85a2e];
    const cells: { x: number; z: number }[][] = [[], [], [], []];
    for (let gy = 0; gy < GRID_SIZE; gy++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        const cell = this.engine.grid.cellAt({ x: gx, y: gy });
        if (cell) cells[Math.min(3, cell.z)].push(gridToWorld(gx, gy));
      }
    }
    cells.forEach((positions, elevation) => {
      if (!positions.length) return;
      const tiles = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(CELL_WORLD * 0.88, CELL_WORLD * 0.88),
        new THREE.MeshBasicMaterial({
          color: elevColors[elevation], transparent: true,
          opacity: elevation === 3 ? 0.55 : 0.25, side: THREE.DoubleSide
        }),
        positions.length
      );
      this.tmpMat.makeRotationX(-Math.PI / 2);
      positions.forEach(({ x, z }, i) => tiles.setMatrixAt(i, this.tmpMat.setPosition(x, 0.06, z)));
      freezeStatic(tiles);
      this.gridOverlayGroup.add(tiles);
    });
    if (!this.gridOverlayGroup.parent) {
      this.scene.add(this.gridOverlayGroup);
    }
  }

  // ==================== 4. RIGGED HERO + ICONIC COINKEEP BACK GOLD STACK ====================
  private buildHero(): void {
    if (this.mountedHero) {
      this.mountedHero.root.removeFromParent();
      clearScenePropGroup(this.mountedHero.root);
    }
    this.heroModel?.animation?.dispose();
    this.heroModel?.batches?.dispose();
    this.heroModel = undefined;
    this.heroContact.scale.set(1.65, 2.85, 1);
    const hero = buildMountedWarringGeneral(this.engine.generalId);
    const fallback = hero.root.children.filter(child => child !== hero.flag.parent && child !== hero.auraRing);
    if (typeof window !== 'undefined') {
      void this.loadHeroModel(this.engine.generalId, hero, fallback).catch(() => {});
    }
    this.mountedHero = hero;
    this.rankCrest = undefined;
    this.setRank(this.rank);
    this.buildPassiveEffects(hero.root);
    this.renderedGeneral = this.engine.generalId;
    this.weaponModel = undefined;
    this.renderedWeapon = undefined;
    this.syncHeroWeapon();

    this.slashArcMesh = new THREE.Mesh(new THREE.RingGeometry(1.10, 3.35, 44, 4, 0, Math.PI * 0.94),
      new THREE.MeshBasicMaterial({
        vertexColors: true, toneMapped: false, transparent: true, depthWrite: false,
        side: THREE.DoubleSide, blending: THREE.AdditiveBlending
      }));
    const vertices = this.slashArcMesh.geometry.attributes.position;
    const colors: number[] = [];
    for (let i = 0; i < vertices.count; i++) {
      const angle = Math.atan2(vertices.getY(i), vertices.getX(i));
      const sweep = angle / (Math.PI * 0.94);
      const fade = Math.sin(Math.PI * sweep);
      const radius = Math.hypot(vertices.getX(i), vertices.getY(i));
      const taper = THREE.MathUtils.clamp(1 - (3.35 - radius) / 2.25, 0, 1);
      const arcRadius = 3.35 - (3.35 - radius) * Math.max(0.08, fade);
      vertices.setXYZ(i, Math.cos(angle) * arcRadius, Math.sin(angle) * arcRadius, sweep * 0.62);
      // Blazing white-gold inner cutting edge + vivid crimson-ember outer Musou sweep
      const hotCore = Math.pow(taper, 3.2);
      colors.push(
        fade * (0.95 * taper + 0.35 * hotCore),
        fade * (0.42 * taper * taper + 0.58 * hotCore),
        fade * (0.14 * taper ** 3 + 0.48 * hotCore)
      );
    }
    this.slashArcMesh.geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    this.slashArcMesh.rotation.order = 'YXZ';
    this.slashArcMesh.visible = false;
    hero.root.add(this.slashArcMesh);

    this.heroShieldMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.35, 16, 12),
      new THREE.MeshStandardMaterial({
        color: 0xffe484,
        emissive: 0xffb300,
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.34,
        wireframe: true
      })
    );
    this.heroShieldMesh.position.y = 1.75;
    this.heroShieldMesh.visible = false;
    hero.root.add(this.heroShieldMesh);

    // Saddle-mounted coin stacks leave the rider's cape and crest visible.
    const stackGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.021, 12);
    const stackMat = new THREE.MeshStandardMaterial({
      color: '#ffd84d',
      emissive: '#8f5900',
      emissiveIntensity: 0.35,
      metalness: 0.75,
      roughness: 0.22
    });
    this.heroStackMesh = new THREE.InstancedMesh(stackGeo, stackMat, 45);
    this.heroStackMesh.castShadow = true;
    this.heroStackMesh.count = 0;
    hero.root.add(this.heroStackMesh);

    this.scene.add(hero.root);
  }

  private async loadHeroModel(general: GeneralId, hero: NonNullable<War3DScene['mountedHero']>, fallback: THREE.Object3D[]): Promise<void> {
    const { scene: model, idle, gallop, attack, skinned } = await cloneModel(`hero-${general}`);
    if (this.mountedHero !== hero) return;
    const animation = idle || gallop || attack ? new MountAnimation(model, gallop, attack, idle) : undefined;
    const rig = bindMount(model, animation, skinned);
    if (!rig) animation?.dispose();
    if (!rig) return;
    if (rig.skinned) {
      // Tripo Studio bipeds face +X in rest pose; rotate -90 deg so character faces +Z forward
      model.rotation.y = -Math.PI / 2;
      model.scale.setScalar(2.62);
      model.position.y = 0;
      // Lift dark armor PBR albedo/fill slightly so our Hero never reads as a black silhouette on mobile
      model.traverse(node => {
        if (node instanceof THREE.Mesh && node.material instanceof THREE.MeshStandardMaterial) {
          node.material = node.material.clone();
          node.material.envMapIntensity = 1.65;
          node.material.metalness = Math.min(node.material.metalness ?? 0.35, 0.36);
          node.material.emissive.setHex(0x2a2016);
          node.material.emissiveIntensity = 0.26;
          node.material.needsUpdate = true;
        }
      });
      // Match bipedal footprint & tuck hero back banner snugly behind bipedal shoulders
      this.heroContact.scale.set(1.5, 1.5, 1);
      if (hero.flag.parent) {
        hero.flag.parent.position.set(0.32, -0.48, 0.42);
      }
    } else if (rig.horse) {
      const fallbackBounds = new THREE.Box3().setFromObject(fallback[0], true);
      const horseBounds = new THREE.Box3().setFromObject(rig.horse, true);
      model.scale.setScalar((fallbackBounds.max.y - fallbackBounds.min.y) / horseBounds.max.y);
      model.position.y = -new THREE.Box3().setFromObject(model, true).min.y;
    }
    for (const object of fallback) object.visible = false;
    hero.root.add(model);
    this.heroModel = rig;
    if (rig.skinned && rig.weaponAnchor) {
      hero.swingPivot.visible = false;
      this.renderedWeapon = undefined;
      this.syncHeroWeapon();
    }
  }

  private async loadBossModel(id: number, visual: EnemyVisual): Promise<void> {
    const { scene: model, idle, gallop, attack, skinned } = await cloneModel('boss-general');
    if (this.enemyVisuals.get(id) !== visual) return;
    const animation = idle || gallop || attack ? new MountAnimation(model, gallop, attack, idle) : undefined;
    const rig = bindMount(model, animation, skinned);
    if (!rig) animation?.dispose();
    if (!rig) return;
    if (rig.skinned) {
      model.rotation.y = -Math.PI / 2;
      model.scale.setScalar(3.35);
      model.position.y = 0;
      const bodyMats: NonNullable<EnemyVisual['bossBodyMaterials']> = [];
      model.traverse(node => {
        if (node instanceof THREE.Mesh && node.material instanceof THREE.MeshStandardMaterial) {
          const cloned = node.material.clone();
          cloned.envMapIntensity = 1.55;
          cloned.metalness = Math.min(cloned.metalness ?? 0.35, 0.38);
          cloned.emissive.setHex(0x2e1222);
          cloned.emissiveIntensity = 0.28;
          cloned.needsUpdate = true;
          node.material = cloned;
          bodyMats.push({ mat: cloned, baseEmissive: 0x2e1222, baseIntensity: 0.28 });
        }
      });
      visual.bossBodyMaterials = bodyMats;
      visual.meter.position.y = 4.25;
      if (rig.weaponAnchor) {
        const glaive = buildHeroWeapon('bronze_ge');
        glaive.scale.setScalar(0.36);
        rig.weaponAnchor.add(glaive);
        void this.attachHalberdToAnchor(rig.weaponAnchor, 0.92).catch(() => {});
      }
    } else {
      const bounds = new THREE.Box3().setFromObject(model, true);
      model.scale.setScalar(2.95 / (bounds.max.y - bounds.min.y));
      model.position.y = -bounds.min.y * model.scale.y;
    }
    for (const child of visual.rig.root.children) {
      if (child !== visual.aura && child !== visual.meter && !child.userData.bossStandard) child.visible = false;
    }
    visual.rig.root.add(model);
    visual.model = rig;
  }

  private async loadSculptedSoldierPrototype(): Promise<void> {
    const { scene } = await cloneModel('soldier-qin');
    let protoMesh: THREE.Mesh | undefined;
    scene.traverse(node => {
      if (!protoMesh && node instanceof THREE.Mesh && node.material instanceof THREE.MeshStandardMaterial) {
        protoMesh = node;
      }
    });
    if (protoMesh) {
      this.soldiers.setSculptedPrototype(protoMesh.geometry, protoMesh.material as THREE.MeshStandardMaterial);
    }
  }

  private async loadKeepModel(
    keepEntry: { group: THREE.Group; props: AnimatedSceneProp[]; glbMaterials: THREE.MeshStandardMaterial[] }
  ): Promise<void> {
    const keep = keepEntry.group;
    const { scene: model } = await cloneModel('keep-qin');
    const bounds = new THREE.Box3().setFromObject(model, true);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const scale = Math.min(5.65 / Math.max(0.1, size.x), 5.65 / Math.max(0.1, size.z));
    model.scale.setScalar(scale);
    model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale - 0.15);
    const fallback = keep.getObjectByName('procedural-keep');
    if (!fallback) return;
    fallback.visible = false;
    keepEntry.glbMaterials.length = 0;
    model.traverse(node => {
      if (node instanceof THREE.Mesh && node.material instanceof THREE.MeshStandardMaterial) {
        const cloned = node.material.clone();
        node.material = cloned;
        keepEntry.glbMaterials.push(cloned);
      }
    });
    keep.add(model);
    if (this.keepGroup === keep) {
      this.keepGlbMaterials = keepEntry.glbMaterials;
      this.applyKeepSkin(this.activeKeepSkin || this.engine.meta.keepSkin || 'qin_imperial');
    }
  }

  applyKeepSkin(skinId: KeepSkinId): void {
    this.activeKeepSkin = skinId;
    const def = getKeepSkin(skinId);
    for (const mat of this.keepGlbMaterials) {
      mat.color.setHex(def.tintHex);
      mat.emissive.setHex(def.emissiveHex);
      mat.emissiveIntensity = def.emissiveIntensity;
      mat.metalness = THREE.MathUtils.clamp(0.15 + def.metalnessBoost, 0, 0.72);
      mat.needsUpdate = true;
    }
  }

  triggerHitstop(seconds = 0.085): void {
    if (!this.engine.meta.settings.screenShake || this.reducedMotion?.matches) return;
    this.hitstopTimer = Math.max(this.hitstopTimer, seconds);
  }

  startIntroSweep(): void {
    if (this.reducedMotion?.matches || this.engine.camps.length === 0) return;
    const leadCamp = this.engine.camps[0];
    this.introSweepStart.set(leadCamp.x * 0.78, leadCamp.z * 0.78);
    this.introSweepTimer = 2.6;
  }

  cancelIntroSweep(): void {
    this.introSweepTimer = 0;
  }

  projectWorldToScreen(x: number, y: number, z: number): { x: number; y: number; visible: boolean } {
    const v = new THREE.Vector3(x, y, z).project(this.activeCamera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
      visible: v.z >= -1 && v.z <= 1
    };
  }

  private async attachHalberdToAnchor(anchor: THREE.Group, scale = 1.15, expectedHeroSeq?: number): Promise<void> {
    const { scene: halberd } = await cloneModel('weapon-halberd');
    if (!anchor.parent) return;
    if (expectedHeroSeq !== undefined && expectedHeroSeq !== this.weaponLoadSeq) return;
    halberd.scale.setScalar(scale);
    halberd.position.set(0, -0.35 * scale, 0);
    anchor.clear();
    anchor.add(halberd);
  }

  focusCinematic(x: number, z: number, duration = 1.15): void {
    if (this.reducedMotion?.matches) return;
    this.cinematicFocus.set(x, z);
    this.cinematicZoomTimer = Math.max(this.cinematicZoomTimer, duration);
  }

  setRank(rank: { tier: number; name: string }): void {
    this.rank = rank;
    const flag = this.mountedHero?.flag;
    if (!flag) return;
    if (!this.rankCrest) {
      const crest = new THREE.Group();
      const gold = new THREE.MeshStandardMaterial({
        color: 0xffcf66, metalness: 0.65, roughness: 0.28, emissive: 0xa35f12, emissiveIntensity: 0.6
      });
      const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.16), gold);
      diamond.scale.set(1, 1.3, 0.45);
      crest.add(diamond);
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.OctahedronGeometry(0.11), gold);
        wing.position.set(side * 0.16, -0.045, 0);
        wing.scale.set(1.6, 0.48, 0.35);
        wing.rotation.z = side * 0.42;
        crest.add(wing);
      }
      crest.position.set(0.24, 0.13, 0);
      flag.add(crest);
      this.rankCrest = crest;
    }
    this.rankCrest.name = rank.name;
    this.rankCrest.visible = hasGoldenRankInsignia(rank.tier);
  }

  private buildPassiveEffects(root: THREE.Group): void {
    this.bloodlust = new THREE.Group();
    const emberMaterial = new THREE.MeshBasicMaterial({
      color: 0xff3838, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending
    });
    const ember = new THREE.OctahedronGeometry(0.085);
    for (let i = 0; i < 18; i++) this.bloodlust.add(new THREE.Mesh(ember, emberMaterial));
    const glow = glowHalo(1.8, 0xff263b);
    glow.position.y = 1.25;
    this.bloodlust.add(glow);

    this.chainRunes = new THREE.Group();
    const band = new THREE.Mesh(new THREE.RingGeometry(1.24, 1.31, 48),
      new THREE.MeshBasicMaterial({ color: 0x54ffd3, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide }));
    band.rotation.x = -Math.PI / 2;
    this.chainRunes.add(band);
    const runeMaterial = new THREE.MeshBasicMaterial({ color: 0xffdf81, toneMapped: false });
    const stroke = new THREE.BoxGeometry(0.16, 0.018, 0.04);
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4;
      const rune = new THREE.Group();
      rune.position.set(Math.cos(angle) * 1.45, 0, Math.sin(angle) * 1.45);
      rune.rotation.y = -angle;
      for (const offset of [-0.058, 0.058]) {
        const mark = new THREE.Mesh(stroke, runeMaterial);
        mark.position.z = offset;
        mark.rotation.y = Math.sign(offset) * Math.PI / 4;
        rune.add(mark);
      }
      this.chainRunes.add(rune);
    }
    this.chainRunes.position.y = 0.11;
    root.add(this.bloodlust, this.chainRunes);
  }

  private syncPassiveEffects(t: number): void {
    const stacks = this.engine.baiqiBloodlustStacks;
    this.bloodlust.visible = this.engine.generalId === 'baiqi' && stacks >= 6;
    if (this.bloodlust.visible) {
      const strength = (stacks - 6) / 18;
      const glow = this.bloodlust.children[18] as THREE.Sprite;
      glow.material.opacity = 0.24 + strength * 0.5;
      for (let i = 0; i < 18; i++) {
        const ember = this.bloodlust.children[i];
        ember.visible = i < 6 + strength * 12;
        const angle = i * 2.4 + t * 1.9;
        const rise = (t * 0.83 + i * 0.31) % 1;
        ember.position.set(Math.cos(angle) * 1.23, 0.2 + rise * 2.9, Math.sin(angle) * 1.23);
        ember.scale.set(1, 2, 1).multiplyScalar((1 - rise) * (0.9 + strength));
      }
    }
    this.chainRunes.visible = this.engine.generalId === 'sunbin' && this.engine.sunbinCastCount % 2 === 1;
    if (this.chainRunes.visible) {
      this.chainRunes.rotation.y = t * 1.45;
      this.chainRunes.scale.setScalar(1 + Math.sin(t * 7) * 0.085);
    }
  }

  private syncHeroWeapon() {
    const id = this.engine.heroWeaponId;
    if (id === this.renderedWeapon) return;
    const seq = ++this.weaponLoadSeq;
    if (this.weaponModel) {
      this.weaponModel.removeFromParent();
      clearScenePropGroup(this.weaponModel);
    }
    this.heroModel?.weaponAnchor?.clear();
    this.weaponModel = buildHeroWeapon(id);
    if (this.heroModel?.skinned && this.heroModel.weaponAnchor) {
      this.weaponModel.scale.setScalar(0.32);
      this.heroModel.weaponAnchor.add(this.weaponModel);
      if (id === 'bronze_ge') {
        void this.attachHalberdToAnchor(this.heroModel.weaponAnchor, 0.85, seq).catch(() => {});
      }
    } else {
      this.weaponModel.scale.setScalar(0.8);
      this.mountedHero!.weaponSlot.add(this.weaponModel);
    }
    this.renderedWeapon = id;
  }

  private buildCoinPool(): void {
    // Sculpted antique Warring States Qin Banliang coin (round disc with iconic square center cutout!)
    const coinShape = new THREE.Shape();
    coinShape.absarc(0, 0, 0.30, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    const hs = 0.095;
    hole.moveTo(-hs, -hs);
    hole.lineTo(hs, -hs);
    hole.lineTo(hs, hs);
    hole.lineTo(-hs, hs);
    hole.closePath();
    coinShape.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(coinShape, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.014, bevelSegments: 1, curveSegments: 12 });
    geo.rotateX(Math.PI / 2);
    geo.center();
    const mat = new THREE.MeshStandardMaterial({
      color: '#ffd954',
      emissive: '#9c6208',
      emissiveIntensity: 0.38,
      metalness: 0.78,
      roughness: 0.22
    });
    this.coinsMesh = new THREE.InstancedMesh(geo, mat, 500);
    this.coinsMesh.castShadow = !MOBILE;
    this.coinsMesh.frustumCulled = false;
    this.coinsMesh.count = 0;
    this.scene.add(this.coinsMesh);
  }

  private buildRangeRing(): void {
    this.rangeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.0, 48),
      new THREE.MeshBasicMaterial({
        color: '#ffe57f',
        transparent: true,
        opacity: 0.52,
        side: THREE.DoubleSide,
        depthWrite: false,
        depthTest: false
      })
    );
    this.rangeRing.rotation.x = -Math.PI / 2;
    this.rangeRing.renderOrder = 3;
    this.rangeRing.visible = false;
    this.scene.add(this.rangeRing);
  }

  private buildCommandRing(): void {
    const gold = new THREE.MeshStandardMaterial({
      color: '#e2a749', metalness: 0.58, roughness: 0.37,
      emissive: '#d88926', emissiveIntensity: 0.48
    });
    const bronze = new THREE.MeshStandardMaterial({
      color: '#bd793a', metalness: 0.55, roughness: 0.40,
      emissive: '#8d461c', emissiveIntensity: 0.32
    });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.023, 8, 96), gold);
    rim.rotation.x = -Math.PI / 2;
    const marker = new THREE.Shape();
    marker.moveTo(-0.22, 0);
    marker.lineTo(0, 0.28);
    marker.lineTo(0.22, 0);
    marker.lineTo(0, 0.12);
    marker.closePath();
    const engraving = new THREE.Shape();
    engraving.moveTo(-0.154, 0.045);
    engraving.lineTo(0, 0.241);
    engraving.lineTo(0.154, 0.045);
    engraving.lineTo(0, 0.199);
    engraving.closePath();
    const chevrons: THREE.BufferGeometry[] = [];
    const inlays: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) {
      chevrons.push(new THREE.ShapeGeometry(marker).translate(0, 1.46, 0.024)
        .rotateX(-Math.PI / 2).rotateY(i * Math.PI / 2));
      inlays.push(new THREE.ShapeGeometry(engraving).translate(0, 1.46, 0.027)
        .rotateX(-Math.PI / 2).rotateY(i * Math.PI / 2));
    }
    const engravedGold = new THREE.MeshStandardMaterial({ color: '#f1bf6c', emissive: '#d88926', emissiveIntensity: 0.55 });
    this.commandRing.add(rim, new THREE.Mesh(mergeGeometries(chevrons), bronze),
      new THREE.Mesh(mergeGeometries(inlays), engravedGold));
    [...chevrons, ...inlays].forEach(geometry => geometry.dispose());
    this.scene.add(this.commandRing, this.heroContact);
  }

  private buildStructureContact(): void {
    const ao = this.heroContact;
    // Keep, elevation>=2 terraces/bastions, and enemy camp plinths already ship their own single contactShadow;
    // only flat elevation=1 pads need a manual contact shadow here (eliminating double-stacked muddy shadow blobs!).
    const footprints = this.engine.pads
      .filter(pad => pad.elevation < 2)
      .map(pad => ({ x: pad.x, z: pad.z, sizeX: 4.3, sizeZ: 4.3 }));
    this.contactBatch?.dispose();
    this.haloBatches.forEach(batch => batch.dispose());
    this.flameBatches.forEach(batch => batch.dispose());
    const shadows: THREE.Object3D[] = [];
    const halos = new Map<THREE.SpriteMaterial, THREE.Sprite[]>();
    const flames = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]>();
    for (const { x, z, sizeX, sizeZ } of footprints) {
      const shadow = contactShadow(sizeX, sizeZ);
      shadow.position.set(x, 0.03, z);
      shadows.push(shadow);
    }
    for (const root of [this.terrainGroup, this.keepGroup, this.scenery, this.plinths,
      ...Array.from(this.campVisuals.values(), visual => visual.group)]) {
      root.traverse(object => {
        if (object instanceof THREE.Mesh && object.material === ao.material) shadows.push(object);
        if (object instanceof THREE.Sprite && object.userData.sceneryHalo) {
          const sprites = halos.get(object.material) ?? [];
          sprites.push(object);
          halos.set(object.material, sprites);
        }
        if (object instanceof THREE.Mesh && !Array.isArray(object.material) && object.userData.sceneryFlame) {
          const key = [object.geometry.id, object.material.id, object.castShadow, object.receiveShadow].join('/');
          const sources = flames.get(key) ?? [];
          sources.push(object);
          flames.set(key, sources);
        }
      });
    }
    if (shadows.length) {
      this.contactBatch = new DecorativeInstances(this.scene, shadows, ao.geometry, ao.material);
    }
    this.haloBatches = [...halos].map(([material, sprites]) =>
      new DecorativeInstances(this.scene, sprites, new THREE.PlaneGeometry(), createHaloBatchMaterial(material), true));
    this.flameBatches = [...flames.values()].map(sources =>
      new DecorativeInstances(this.scene, sources, sources[0].geometry, sources[0].material, false, 'scenery-flame-batch'));
  }

  private updateBrazierLights(x: number, z: number, t: number, dt: number): void {
    const baseIntensity = this.chapter === 4 || this.engine.stageMechanic === 'night_fog' ? 15.5 : 7.8;
    // 0: Keep brazier light symmetrically centered between the Keep's twin entrance braziers
    const keepLight = this.brazierLights[0];
    if (this.keepFires.length > 0) {
      let sx = 0, sy = 0, sz = 0;
      for (const fire of this.keepFires) {
        fire.getWorldPosition(this.tmpPos);
        sx += this.tmpPos.x;
        sy += this.tmpPos.y;
        sz += this.tmpPos.z;
      }
      const n = this.keepFires.length;
      keepLight.position.set(sx / n, sy / n + 0.55, sz / n);
      const flicker0 = 1 + 0.11 * Math.sin(t * 12) + 0.06 * Math.sin(t * 19);
      keepLight.intensity = flicker0 * baseIntensity;
    } else {
      keepLight.intensity = 0;
    }

    // 1: Nearest active camp gate brazier light with smooth 0.4s fade-out/in transition on target switch
    let nearestFire: THREE.Object3D | undefined;
    let nearestDistance = Infinity;
    for (const fire of this.gateFires) {
      if (!fire.parent?.visible) continue;
      fire.getWorldPosition(this.tmpPos);
      const distance = (this.tmpPos.x - x) ** 2 + (this.tmpPos.z - z) ** 2;
      if (distance >= nearestDistance) continue;
      nearestDistance = distance;
      nearestFire = fire;
    }
    const campLight = this.brazierLights[1];
    if (nearestFire !== this.activeGateFire) {
      this.pendingGateFire = nearestFire;
      if (!this.activeGateFire) {
        this.activeGateFire = nearestFire;
        this.pendingGateFire = undefined;
      }
    }
    const fadeRate = 5.0; // 0.2s fade-out + 0.2s fade-in = 0.4s total
    if (this.pendingGateFire !== undefined && this.pendingGateFire !== this.activeGateFire) {
      this.gateLightFade = Math.max(0, this.gateLightFade - dt * fadeRate);
      if (this.gateLightFade <= 0.001) {
        this.activeGateFire = this.pendingGateFire;
        this.pendingGateFire = undefined;
      }
    } else if (this.activeGateFire && this.activeGateFire.parent?.visible) {
      this.gateLightFade = Math.min(1, this.gateLightFade + dt * fadeRate);
    } else {
      this.gateLightFade = Math.max(0, this.gateLightFade - dt * fadeRate);
      if (this.gateLightFade <= 0.001) this.activeGateFire = undefined;
    }
    if (this.activeGateFire && this.gateLightFade > 0.001) {
      this.activeGateFire.getWorldPosition(campLight.position);
      campLight.position.y += 0.48;
      const flicker1 = 1 + 0.12 * Math.sin(t * 12 + 1) + 0.07 * Math.sin(t * 19 + 0.7);
      campLight.intensity = flicker1 * baseIntensity * this.gateLightFade;
    } else {
      campLight.intensity = 0;
    }
  }

  private buildAutoRouteVisuals(): void {
    const dotGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.05, 8);
    const dotMat = new THREE.MeshBasicMaterial({
      color: '#7ef5b4',
      transparent: true,
      opacity: 0.85
    });
    this.routeDotsMesh = new THREE.InstancedMesh(dotGeo, dotMat, 36);
    this.routeDotsMesh.frustumCulled = false;
    this.routeDotsMesh.count = 0;
    this.scene.add(this.routeDotsMesh);

    this.routeTargetRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.82, 24),
      new THREE.MeshBasicMaterial({
        color: '#7ef5b4',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    this.routeTargetRing.rotation.x = -Math.PI / 2;
    this.routeTargetRing.visible = false;
    this.scene.add(this.routeTargetRing);
  }

  private syncAutoRoute(t: number): void {
    const wps = this.engine.autoPlanWaypoints;
    if (!wps || wps.length === 0) {
      this.routeDotsMesh.count = 0;
      this.routeTargetRing.visible = false;
      return;
    }

    const pts = [{ x: this.engine.hero.x, z: this.engine.hero.z }, ...wps];
    const spacing = 1.25;
    const phase = (t * 3.2) % spacing;
    let idx = 0;

    for (let s = 0; s < pts.length - 1 && idx < 36; s++) {
      const a = pts[s];
      const b = pts[s + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 0.4) continue;
      for (let d = phase; d < segLen && idx < 36; d += spacing) {
        const k = d / segLen;
        this.tmpPos.set(a.x + dx * k, 0.14, a.z + dz * k);
        this.tmpQuat.identity();
        const pulse = 0.78 + Math.sin(t * 6 - idx * 0.4) * 0.22;
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale.setScalar(pulse));
        this.routeDotsMesh.setMatrixAt(idx++, this.tmpMat);
      }
    }
    this.routeDotsMesh.count = idx;
    if (idx > 0) this.routeDotsMesh.instanceMatrix.needsUpdate = true;

    const end = pts[pts.length - 1];
    this.routeTargetRing.visible = true;
    this.routeTargetRing.position.set(end.x, 0.15, end.z);
    this.routeTargetRing.scale.setScalar(0.9 + Math.sin(t * 5.5) * 0.18);
  }

  // ==================== 5. FLOATING POPUPS, WEATHER & DUST JUICE ====================
  spawnDamagePopup(x: number, z: number, amount: number, isCrit: boolean): void {
    const isHeavyExec = isCrit && amount >= 65;
    if (isCrit) {
      this.spawnHitSparks(x, 1.15, z, isHeavyExec ? 0xff4e38 : 0xffd25a, isHeavyExec ? 6 : 4);
      if (isHeavyExec) this.spawnHitSparks(x, 1.35, z, 0xffe26a, 3);
    }
    if (!this.engine.meta.settings.showDamageNumbers) return;
    this.spawnPopup(
      x + (Math.random() - 0.5) * 0.6,
      isCrit ? 2.55 : 2.1,
      z + (Math.random() - 0.5) * 0.6,
      isHeavyExec ? `⚔️ 斩杀 -${amount}` : isCrit ? `💥 -${amount}` : `-${amount}`,
      isCrit ? 'crit' : 'dmg'
    );
  }

  spawnOilBlastPopup(x: number, z: number): void {
    this.spawnPopup(x, 2, z, '💥 火油连环爆燃！', 'crit');
  }

  setGraphicsQuality(mode: GraphicsQuality): void {
    this.graphicsQuality = mode;
    const pr = mode === 'eco' ? Math.min(window.devicePixelRatio || 1, 1.25) : Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(pr);
    this.shadowEvery = mode === 'eco' ? 4 : 2;
    this.setWeatherDrawRange();
    this.resize();
  }

  private setWeatherDrawRange(): void {
    const rain = this.weatherMode === 'rain';
    const count = this.graphicsQuality === 'eco' ? (rain ? 112 : 56) : rain
      ? (MOBILE ? 288 : 420) : (MOBILE ? 128 : 168);
    this.weatherPoints?.geometry.setDrawRange(0, count);
  }

  private buildWeatherParticles(): void {
    const chapterLook = CHAPTER_LOOKS[this.chapter - 1];
    const look = this.engine.stageMechanic === 'frost_chill' ? CHAPTER_LOOKS[2] : chapterLook;
    this.weatherMode = look.weather;
    const capacity = MOBILE ? 288 : 420;
    if (!this.weatherPoints) {
      const geometry = new THREE.BufferGeometry();
      for (const name of ['position', 'color']) {
        geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(capacity * 3), 3)
          .setUsage(THREE.DynamicDrawUsage));
      }
      const material = new THREE.PointsMaterial({
        vertexColors: true, transparent: true, alphaTest: 0.02, depthWrite: false
      });
      this.weatherPoints = new THREE.Points(geometry, material);
      this.weatherPoints.frustumCulled = false;
      this.scene.add(this.weatherPoints);
    }
    const { geometry, material } = this.weatherPoints;
    const positions = geometry.getAttribute('position') as THREE.BufferAttribute;
    const colors = geometry.getAttribute('color') as THREE.BufferAttribute;
    const tint = new THREE.Color(look.particle);
    const color = new THREE.Color();
    for (let i = 0; i < capacity; i++) {
      positions.setXYZ(i, (Math.random() - 0.5) * 52, 0.5 + Math.random() * 14, (Math.random() - 0.5) * 52);
      color.copy(tint).multiplyScalar(0.64 + Math.random() * 0.36);
      if (look.weather === 'embers' && i % 4 === 0) color.set('#ad9e8f');
      colors.setXYZ(i, color.r, color.g, color.b);
    }
    positions.needsUpdate = colors.needsUpdate = true;
    this.setWeatherDrawRange();
    material.map = weatherTexture(look.weather);
    material.opacity = look.weather === 'rain' ? 0.86 : look.weather === 'snow' ? 0.90 : 0.76;
    this.updateWeatherPointSize();
  }

  private updateWeatherPointSize(): void {
    if (!this.weatherPoints) return;
    const chapterLook = CHAPTER_LOOKS[this.chapter - 1];
    const look = this.engine.stageMechanic === 'frost_chill' ? CHAPTER_LOOKS[2] : chapterLook;
    // Orthographic PointsMaterial interprets `size` directly in CSS pixels; scale all 5 weather modes into [5..22px]
    this.weatherPoints.material.size = this.cameraMode === 'ortho'
      ? THREE.MathUtils.clamp(WEATHER_ORTHO_PX[this.weatherMode] * Math.min(1.25, Math.max(0.85, this.userZoom)), 5, 22)
      : look.size;
  }

  private updateWeather(dt: number, t: number): void {
    if (!this.weatherPoints) return;
    this.updateWeatherPointSize();
    const attr = this.weatherPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const count = Math.min(attr.count, this.weatherPoints.geometry.drawRange.count);
    for (let i = 0; i < count; i++) {
      const ix = i * 3;
      if (this.weatherMode === 'rain') {
        arr[ix] += dt * 4.4;
        arr[ix + 1] -= dt * (15 + i % 5);
        arr[ix + 2] += dt * 1.9;
        if (arr[ix + 1] < 0.2) arr[ix + 1] = 14.5;
      } else if (this.weatherMode === 'snow') {
        arr[ix] += Math.sin(t + i) * dt * 0.9;
        arr[ix + 1] -= dt * 2.6;
        if (arr[ix + 1] < 0.2) arr[ix + 1] = 14.5;
      } else if (this.weatherMode === 'embers') {
        arr[ix] += Math.sin(t * 2 + i) * dt * 1.1;
        arr[ix + 1] += dt * (i % 4 === 0 ? 0.72 : 2.2);
        if (arr[ix + 1] > 14.5) arr[ix + 1] = 0.4;
      } else if (this.weatherMode === 'leaves') {
        arr[ix] += (1.1 + Math.sin(t + i) * 0.7) * dt;
        arr[ix + 1] -= dt * 1.4;
        if (arr[ix + 1] < 0.2) {
          arr[ix + 1] = 14.0;
          arr[ix] = (Math.random() - 0.5) * 52;
        }
      } else {
        arr[ix] += Math.sin(t * 0.8 + i) * dt * 0.45;
        arr[ix + 1] += Math.cos(t * 0.9 + i * 0.7) * dt * 0.3;
      }
      if (arr[ix] > 26) arr[ix] -= 52;
      if (arr[ix] < -26) arr[ix] += 52;
      if (arr[ix + 2] > 26) arr[ix + 2] -= 52;
      if (arr[ix + 2] < -26) arr[ix + 2] += 52;
    }
    attr.needsUpdate = true;
  }

  spawnCombatFeedback(x: number, z: number, text: string): void {
    this.spawnPopup(x, 1.9, z, text, text === '盾抗' ? 'gold' : 'crit');
  }

  private activeCoinPopup?: { obj: CSS2DObject; el: HTMLElement; amount: number; life: number };

  private spawnHeroCoinPopup(x: number, z: number, delta: number): void {
    // Coalesce rapid coin pickups within 0.45s into one crisp rolling total instead of 6 overlapping labels
    if (this.activeCoinPopup && this.activeCoinPopup.life < 0.45 && this.activeCoinPopup.obj.parent) {
      this.activeCoinPopup.amount += delta;
      this.activeCoinPopup.el.textContent = `+${this.activeCoinPopup.amount}🪙`;
      this.activeCoinPopup.obj.position.set(x, 2.5, z);
      const entry = this.popups.find(p => p.obj === this.activeCoinPopup!.obj);
      if (entry) {
        entry.x = x;
        entry.z = z;
        entry.life = Math.min(entry.life, 0.12);
      }
      this.activeCoinPopup.life = 0;
      return;
    }
    this.spawnPopup(x, 2.45, z, `+${delta}🪙`, 'gold');
    const latest = this.popups[this.popups.length - 1];
    if (latest) {
      this.activeCoinPopup = { obj: latest.obj, el: latest.el, amount: delta, life: 0 };
    }
  }

  private spawnPopup(x: number, y: number, z: number, text: string, cls = 'gold'): void {
    if (this.popups.length > 22) return;
    const el = document.createElement('div');
    el.className = `world-float-pop ${cls}`;
    el.textContent = text;
    const obj = new CSS2DObject(el);
    obj.position.set(x, y, z);
    this.scene.add(obj);
    this.popups.push({ obj, el, x, y, z, life: 0, maxLife: 0.95 });
  }

  private spawnDust(x: number, z: number): void {
    if (this.dustPuffs.length > 24) return;
    const m = this.dustPool.pop() ?? new THREE.Mesh(
      this.dustGeo,
      new THREE.MeshBasicMaterial({
        color: '#e5d4a6',
        transparent: true,
        opacity: 0.65
      })
    );
    const mat = m.material as THREE.MeshBasicMaterial;
    mat.color.set('#e5d4a6');
    mat.opacity = 0.65;
    m.scale.setScalar(1);
    m.position.set(x + (Math.random() - 0.5) * 0.35, 0.16, z + (Math.random() - 0.5) * 0.35);
    this.scene.add(m);
    this.dustPuffs.push({
      mesh: m,
      vx: (Math.random() - 0.5) * 0.6,
      vy: 0.65 + Math.random() * 0.4,
      vz: (Math.random() - 0.5) * 0.6,
      life: 0,
      maxLife: 0.42
    });
  }

  private spawnHitSparks(x: number, y: number, z: number, hexColor: number, count: number): void {
    for (let i = 0; i < count; i++) {
      if (this.hitSparks.length >= 96) this.hitSparks.shift();
      const ang = (Math.PI * 2 * i) / Math.max(1, count) + (Math.random() - 0.5) * 0.9;
      const spd = 2.8 + Math.random() * 2.8;
      this.hitSparks.push({
        x, y, z,
        vx: Math.cos(ang) * spd,
        vy: 2.2 + Math.random() * 2.4,
        vz: Math.sin(ang) * spd,
        life: 0,
        maxLife: 0.22 + Math.random() * 0.14,
        baseScale: 0.85 + Math.random() * 0.45,
        endScale: 0.12,
        baseOpacity: 0.95,
        colorHex: hexColor
      });
    }
  }

  // ==================== 6. BUILD PADS & ENEMY CAMPS ====================
  getRenderStats() {
    const { geometries, textures } = this.renderer.info.memory;
    return {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      unitShadows: this.unitBlobShadows.count,
      geometries,
      textures,
      programs: this.renderer.info.programs?.length ?? 0,
      labels: this.labelRenderer.domElement.querySelectorAll('*').length,
      chapter: this.engine.stage.chapter,
      weather: this.weatherMode,
      baiqiGlbLoaded: this.renderedGeneral === 'baiqi' && !!this.heroModel,
      heroGlbLoaded: this.heroModel ? this.renderedGeneral : null,
      bossGlbLoaded: [...this.enemyVisuals.values()].some(visual => !!visual.model),
      keepGlbLoaded: !!this.keepGroup.getObjectByName('keep-qin-glb'),
      instancedSoldiers: this.soldiers.count
    };
  }

  clearOilBarrelVisuals(): void {
    for (const { root } of this.barrelVisuals.values()) {
      root.removeFromParent();
      clearScenePropGroup(root);
    }
    this.barrelVisuals.clear();
  }

  rebuildWorldHooks(): void {
    if (this.stageTrapBeacon) {
      this.stageTrapBeacon.removeFromParent();
      clearScenePropGroup(this.stageTrapBeacon);
      this.stageTrapBeacon = undefined;
    }
    if (this.stageTrapKillRing) {
      this.stageTrapKillRing.removeFromParent();
      this.stageTrapKillRing.geometry.dispose();
      this.stageTrapKillRing.material.dispose();
      this.stageTrapKillRing = undefined;
    }
    const trap = this.engine.stageTrap;
    const position = this.engine.stageTrapPosition;
    if (trap && position) {
      this.stageTrapBeacon = buildStageTrapBeacon(trap.id === 'gudu_sluice');
      this.stageTrapBeacon.position.set(position.x, 0, position.z);
      this.scene.add(this.stageTrapBeacon);
      // Pulsing golden-crimson ambush kill-zone reticle aligned to the actual 8.5u trigger zone on road!
      const isCaltrops = trap.id === 'road_caltrops';
      const trapRadius = isCaltrops ? 4.8 : 8.5;
      const killRing = new THREE.Mesh(
        new THREE.RingGeometry(trapRadius - 0.55, trapRadius, 48),
        new THREE.MeshBasicMaterial({
          color: 0xff9d3b, transparent: true, opacity: 0.48,
          depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending
        })
      );
      killRing.rotation.x = -Math.PI / 2;
      killRing.position.set(position.x * 0.72, 0.14, position.z * 0.72);
      killRing.visible = false;
      this.scene.add(killRing);
      this.stageTrapKillRing = killRing;
    }
    for (const item of this.invasionChevrons) {
      item.mesh.removeFromParent();
      item.mesh.geometry.dispose();
      item.mesh.material.dispose();
    }
    this.invasionChevrons.length = 0;
    for (const beam of this.ascensionBeams) {
      beam.mesh.removeFromParent();
      beam.mesh.geometry.dispose();
      beam.mesh.material.dispose();
    }
    this.ascensionBeams.length = 0;
    for (const mark of this.scorchMarks) {
      mark.mesh.removeFromParent();
      this.scorchPool.push(mark.mesh);
    }
    this.scorchMarks.length = 0;
    // Build 3D directional crimson runway chevrons on every active enemy camp road entrance for wave-prep telegraphing!
    const chevronShape = new THREE.Shape([
      new THREE.Vector2(0, 0.58),
      new THREE.Vector2(0.54, -0.18),
      new THREE.Vector2(0.32, -0.34),
      new THREE.Vector2(0, 0.14),
      new THREE.Vector2(-0.32, -0.34),
      new THREE.Vector2(-0.54, -0.18)
    ]);
    for (const camp of this.engine.camps) {
      const path = this.engine.pathsById.get(camp.roadId);
      if (!path || path.waypoints.length < 2) continue;
      const p0 = gridToWorld(path.waypoints[0].x, path.waypoints[0].y);
      const p1 = gridToWorld(path.waypoints[1].x, path.waypoints[1].y);
      const dx = p1.x - p0.x;
      const dz = p1.z - p0.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = dx / len;
      const nz = dz / len;
      const yaw = Math.atan2(nx, nz);
      for (let k = 0; k < 3; k++) {
        const dist = 2.6 + k * 1.85;
        const cx = p0.x + nx * dist;
        const cz = p0.z + nz * dist;
        const geo = new THREE.ShapeGeometry(chevronShape);
        geo.rotateX(-Math.PI / 2);
        const mat = new THREE.MeshBasicMaterial({
          color: 0xff5a36, transparent: true, opacity: 0.72,
          depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(cx, 0.095, cz);
        mesh.rotation.y = yaw;
        mesh.visible = false;
        this.scene.add(mesh);
        this.invasionChevrons.push({ campId: camp.id, mesh, phase: k * 0.9 });
      }
    }
    this.siegeVfx.reset();
    this.unitBlobShadows.count = 0;
    this.unitFactionRings.count = 0;
    this.keepPopTimer = 0;
    this.keepHitTimer = 0;
    this.lastKeepHp = this.engine.keepHp;
    this.soldierMotion.clear();
    this.heroVisReady = false;
    this.clearOilBarrelVisuals();
    for (const barrel of this.engine.oilBarrels) {
      if (barrel.detonated) continue;
      const visual = buildOilBarrel3D();
      visual.root.position.set(barrel.x, getBridgeSurfaceHeight(this.engine.waterNav, barrel.x, barrel.z), barrel.z);
      this.scene.add(visual.root);
      this.barrelVisuals.set(barrel.id, visual);
    }
    this.manualPulse = null;
    this.manualChevronOutlines.count = this.manualChevrons.count = 0;
    this.manualRipple.visible = false;
    if (this.renderedGeneral !== this.engine.generalId) this.buildHero();
    for (const visual of this.enemyVisuals.values()) {
      visual.model?.animation?.dispose();
      visual.model?.batches?.dispose();
    }
    for (const dying of this.dyingLargeEnemies.values()) {
      dying.vis.model?.animation?.dispose();
      dying.vis.model?.batches?.dispose();
      dying.vis.rig.root.removeFromParent();
      clearScenePropGroup(dying.vis.rig.root);
    }
    this.dyingLargeEnemies.clear();
    for (const visuals of [this.enemyVisuals, this.allyVisuals, this.oxMeshes]) {
      for (const { rig } of visuals.values()) {
        rig.root.removeFromParent();
        clearScenePropGroup(rig.root);
      }
      visuals.clear();
    }
    for (const rig of this.caravanVisuals.values()) {
      rig.root.removeFromParent();
      clearScenePropGroup(rig.root);
    }
    for (const mesh of this.projMeshes.values()) {
      mesh.removeFromParent();
      clearScenePropGroup(mesh);
    }
    for (const mesh of this.chestMeshes.values()) {
      mesh.removeFromParent();
      clearScenePropGroup(mesh);
    }
    for (const mesh of this.vfxMeshes.values()) this.releaseVfxMesh(mesh);
    for (const { mesh } of this.dustPuffs) {
      mesh.removeFromParent();
      this.dustPool.push(mesh);
    }
    for (const { el, obj } of this.popups) {
      el.remove();
      obj.removeFromParent();
    }
    this.caravanVisuals.clear();
    this.projMeshes.clear();
    this.chestMeshes.clear();
    this.vfxMeshes.clear();
    this.popups.length = this.dustPuffs.length = this.hitSparks.length = 0;
    this.sparkMesh.count = 0;
    this.coinsMesh.count = this.heroStackMesh.count = 0;
    this.dustCooldown = 0;
    this.panOffset.set(0, 0);
    this.heroLastX = this.engine.hero.x;
    this.heroLastZ = this.engine.hero.z;
    for (const bubble of this.shoutBubbles) bubble.label.removeFromParent();
    this.shoutBubbles.length = 0;
    this.camLookTarget.set(0, 0, 1.5);
    this.camYaw = HOME_CAM_YAW;
    this.siegeZoomMult = 1;
    this.cinematicZoomTimer = this.cinematicBlend = 0;
    this.corpseTimes.fill(-Infinity);
    this.keepGroup.removeFromParent();
    this.animatedSceneProps.length = 0;
    const { theme } = this.engine.stage;
    const sceneArchetype = this.visualArchetype;
    const winter = this.chapter === 3;
    const rankTier = Math.min(3, Math.floor(this.rank.tier / 5));
    const keepKey = `${sceneArchetype}-${winter}-${rankTier}`;
    let keep = this.keepCache.get(keepKey);
    if (!keep) {
      const props: AnimatedSceneProp[] = [];
      keep = { group: buildWarringRoyalKeep(sceneArchetype, [], props, winter, rankTier), props, glbMaterials: [] };
      this.keepCache.set(keepKey, keep);
      const keepParts = new Set<THREE.Object3D>(props.map(prop => prop.object));
      const fallback = keep.group.getObjectByName('procedural-keep');
      if (fallback) keepParts.add(fallback);
      mergeStaticSceneByMaterial(keep.group, keepParts, disposeOwnedPropGeometry);
      if (typeof window !== 'undefined') void this.loadKeepModel(keep).catch(() => {});
    }
    this.keepGroup = keep.group;
    this.keepGlbMaterials = keep.glbMaterials;
    this.applyKeepSkin(this.activeKeepSkin || this.engine.meta.keepSkin || 'qin_imperial');
    for (const { hearth } of keep.props) if (hearth) hearth.nextPuff = 0;
    this.animatedSceneProps.push(...keep.props);
    this.keepGroup.scale.setScalar(1.54);
    this.scene.add(this.keepGroup);
    this.keepFires.length = 0;
    this.keepGroup.traverse(obj => {
      if (obj.name === 'brazier-fire') this.keepFires.push(obj);
    });
    this.gateFires.length = 0;
    this.activeGateFire = undefined;
    this.pendingGateFire = undefined;
    this.gateLightFade = 0;
    this.buildMeadowAndNature();
    clearScenePropGroup(this.gridOverlayGroup);
    if (this.showElevationGrid) this.buildElevationGridOverlay();
    this.buildWeatherParticles();

    for (const v of this.padVisuals.values()) {
      v.labelObj.element.remove();
      this.scene.remove(v.group);
      clearScenePropGroup(v.group);
    }
    this.padVisuals.clear();

    this.campBatch?.dispose();
    for (const v of this.campVisuals.values()) {
      v.labelObj.element.remove();
      this.scene.remove(v.group);
      clearScenePropGroup(v.group);
    }
    this.campVisuals.clear();
    clearScenePropGroup(this.scenery);
    this.scene.add(this.scenery);
    clearScenePropGroup(this.plinths);
    this.scene.add(this.plinths);
    const plinthArchetype = winter ? 'snow_pass' : sceneArchetype;
    const courtyardHeight = 0.38;
    const courtyardPads = this.engine.pads.filter(pad => pad.elevation === 2);
    if (courtyardPads.length) {
      this.instancePlinth(buildCourtyardTerrace(plinthArchetype, courtyardHeight), courtyardPads);
    }
    if (this.engine.camps.length) {
      this.instancePlinth(buildEnemyCampPlinth(plinthArchetype), this.engine.camps);
    }

    this.lastCoinsCollected = this.engine.stats.coinsCollected;
    this.lastCoinPickups = this.engine.coinPickups;
    this.renderer.shadowMap.needsUpdate = true;

    for (const pad of this.engine.pads) {
      const group = new THREE.Group();
      const hillH = pad.elevation >= 3 ? 1.45 : pad.elevation === 2 ? courtyardHeight : 0.02;

      if (pad.elevation >= 3) {
        const bastion = buildHillBastion(sceneArchetype, hillH);
        bastion.position.x = pad.x;
        bastion.position.z = pad.z;
        this.scenery.add(bastion);
      }

      const frame = new THREE.Mesh(
        new THREE.PlaneGeometry(2.85, 2.85),
        new THREE.MeshBasicMaterial({
          map: pad.elevation >= 3 ? this.padTexGreen : this.padTexGold,
          transparent: true,
          depthWrite: false
        })
      );
      frame.rotation.x = -Math.PI / 2;
      frame.rotation.z = Math.PI / 4;
      frame.position.y = hillH + 0.16;
      group.add(frame);

      const progressFill = new THREE.Mesh(
        new THREE.PlaneGeometry(2.45, 2.45),
        new THREE.MeshBasicMaterial({
          color: '#ffe26a',
          transparent: true,
          opacity: 0.72,
          depthWrite: false
        })
      );
      progressFill.rotation.x = -Math.PI / 2;
      progressFill.rotation.z = Math.PI / 4;
      progressFill.position.y = hillH + 0.19;
      progressFill.scale.setScalar(0.01);
      progressFill.visible = false;
      group.add(progressFill);

      const structure = new THREE.Group();
      structure.position.y = hillH + 0.12;
      group.add(structure);

      // Sleek golden upgrade beacon diamond hovering gently beside upgradeable towers
      const upgradeBeacon = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.24, 0),
        new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.92 })
      );
      upgradeBeacon.scale.set(0.75, 1.35, 0.75);
      upgradeBeacon.position.set(0, hillH + 3.45, 0);
      upgradeBeacon.visible = false;
      group.add(upgradeBeacon);

      const auraRing = new THREE.Mesh(
        new THREE.RingGeometry(0.90, 1.0, 32),
        new THREE.MeshBasicMaterial({
          color: 0xffa63d, transparent: true, opacity: 0.22,
          depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending
        })
      );
      auraRing.rotation.x = -Math.PI / 2;
      auraRing.position.y = 0.06;
      auraRing.visible = false;
      group.add(auraRing);

      // Clickable world-space pad tag!
      const labelEl = document.createElement('div');
      labelEl.className = 'world-pad-tag';
      labelEl.dataset.idle = '';
      labelEl.dataset.padId = pad.id;
      this.labelRenderer.domElement.appendChild(labelEl);
      labelEl.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.handlers.onSelectPad(pad.id);
      });
      const labelObj = new CSS2DObject(labelEl);
      labelObj.position.set(0, hillH + 0.45, 0);
      labelObj.visible = false;
      group.add(labelObj);

      group.position.set(pad.x, 0, pad.z);
      this.scene.add(group);
      this.padVisuals.set(pad.id, {
        group,
        frame,
        progressFill,
        upgradeBeacon,
        auraRing,
        structure,
        turretHead: null,
        animatedProps: [],
        labelObj,
        labelEl,
        builtKey: '',
        popTimer: 0,
        hillH
      });
    }

    const campMeshes: THREE.Mesh[] = [];
    // 3 Detailed Fortified Enemy Camps
    for (const camp of this.engine.camps) {
      const group = new THREE.Group();
      const flags: THREE.Object3D[] = [];
      const { root: intactGroup, occupation, occupationFlags } = buildWarringEnemyCamp(
        camp.color, sceneArchetype, flags, camp.factionShort, this.engine.generalId, this.animatedSceneProps
      );
      const gateFire = intactGroup.getObjectByName('brazier-fire');
      if (gateFire) this.gateFires.push(gateFire);
      const path = this.engine.pathsById.get(camp.roadId);
      const exit = path?.waypoints[1];
      if (exit) {
        const point = gridToWorld(exit.x, exit.y);
        intactGroup.rotation.y = Math.atan2(point.x - camp.x, point.z - camp.z);
      }

      const campEl = document.createElement('button');
      campEl.type = 'button';
      campEl.className = 'world-camp-tag';
      campEl.addEventListener('click', () => {
        if (!camp.destroyed) this.handlers.onSelectCamp(camp.id);
      });
      campEl.setAttribute('aria-label', camp.name);
      const barTrack = document.createElement('span');
      barTrack.className = 'wct-track';
      const hpBarEl = document.createElement('span');
      hpBarEl.className = 'wct-fill';
      hpBarEl.style.background = `#${camp.color.toString(16).padStart(6, '0')}`;
      barTrack.appendChild(hpBarEl);
      campEl.appendChild(barTrack);

      const labelObj = new CSS2DObject(campEl);
      labelObj.position.set(0, 4.35, 0);
      intactGroup.add(labelObj);

      const animated = new Set(this.animatedSceneProps.map(prop => prop.object));
      for (const flag of [...flags, ...occupationFlags]) animated.add(flag);
      const visit = (node: THREE.Object3D) => {
        if (animated.has(node) || node === occupation) return;
        if (node instanceof THREE.Mesh) campMeshes.push(node);
        node.children.forEach(visit);
      };
      visit(intactGroup);
      group.add(intactGroup);
      group.position.set(camp.x, 0, camp.z);
      this.scene.add(group);
      const campVisual: CampVisual = {
        group, intactGroup, gate: intactGroup.getObjectByName('fortress-gate')!, flags,
        gateDamaged: intactGroup.getObjectByName('gate-damaged')!,
        hasGlb: false,
        gateSmokeCooldown: 0,
        occupation, occupationFlags, hoistTimer: -1,
        defendersGroup: intactGroup.getObjectByName('enemy-defenders') ?? null,
        labelObj, hpBarEl, lastHpPct: 100
      };
      this.campVisuals.set(camp.id, campVisual);
      if (typeof window !== 'undefined') {
        void this.loadCampModel(campVisual).catch(() => {});
      }
    }
    this.campBatch = new RigidMeshBatches(this.scene, campMeshes);
    mergeStaticSceneByMaterial(this.scenery, undefined, disposeOwnedPropGeometry);
    this.buildStructureContact();
  }

  private instancePlinth(template: THREE.Group, sites: ReadonlyArray<{ x: number; z: number }>): void {
    const matrix = new THREE.Matrix4();
    for (const part of template.children) {
      if (!(part instanceof THREE.Mesh)) continue;
      part.updateMatrix();
      if (part.material === this.heroContact.material) {
        for (const site of sites) {
          const shadow = part.clone();
          shadow.position.x += site.x;
          shadow.position.z += site.z;
          shadow.updateMatrix();
          this.plinths.add(shadow);
        }
        continue;
      }
      const instances = new THREE.InstancedMesh(part.geometry, part.material, sites.length);
      instances.castShadow = part.castShadow;
      instances.receiveShadow = part.receiveShadow;
      instances.userData.sharedResources = part.userData.sharedResources;
      sites.forEach(({ x, z }, index) => {
        matrix.makeTranslation(x, 0, z).multiply(part.matrix);
        instances.setMatrixAt(index, matrix);
      });
      instances.instanceMatrix.needsUpdate = true;
      this.plinths.add(instances);
    }
  }

  private buildManualMarkers(): void {
    const gold = new THREE.MeshBasicMaterial({ color: '#ffd866', toneMapped: false, side: THREE.DoubleSide });
    const crimson = new THREE.MeshBasicMaterial({ color: '#e92f50', toneMapped: false, side: THREE.DoubleSide });
    const ring = (inner: number, outer: number, material: THREE.MeshBasicMaterial, y: number) => {
      const mesh = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 64), material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = y;
      return mesh;
    };
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 2.7, 8), gold);
    pole.position.y = 1.35;
    const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.14), gold);
    finial.position.y = 2.74;
    const pennant = new THREE.PlaneGeometry(1, 1, 10, 1);
    const { position, uv } = pennant.attributes;
    for (let i = 0; i < position.count; i++) {
      const x = uv.getX(i);
      position.setXYZ(i, x * 1.35, THREE.MathUtils.lerp(uv.getY(i) * 0.7, 0.28, x), 0);
    }
    const flag = new THREE.Mesh(pennant, applyVertexWind(gold.clone(), 'rally'));
    flag.position.set(0, 1.89, 0);
    this.manualRallyMarker.add(ring(1.26, 1.43, gold, 0.16), pole, finial, flag);
    this.manualCampRing.add(ring(4.1, 4.42, crimson, 0.17), ring(4.42, 4.53, gold, 0.17));
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group();
      arm.rotation.y = i * Math.PI / 2;
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.025, 1.1), gold);
      tick.position.set(0, 0.18, 4.65);
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.025, 0.17), crimson);
      bracket.position.set(0, 0.18, 5.15);
      arm.add(tick, bracket);
      this.manualCampRing.add(arm);
    }
    this.manualRallyMarker.visible = this.manualCampRing.visible = false;
    const chevron = new THREE.Shape();
    chevron.moveTo(-0.475, -0.39);
    chevron.lineTo(0, -0.04);
    chevron.lineTo(0.475, -0.39);
    chevron.lineTo(0.475, 0.02);
    chevron.lineTo(0, 0.44);
    chevron.lineTo(-0.475, 0.02);
    chevron.closePath();
    const geometry = new THREE.ShapeGeometry(chevron);
    geometry.rotateX(-Math.PI / 2);
    this.manualChevrons = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial({
      color: 0xffe26a, toneMapped: false, side: THREE.DoubleSide, depthWrite: false
    }), 64);
    this.manualChevronOutlines = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial({
      color: 0x532d14, toneMapped: false, side: THREE.DoubleSide, depthWrite: false
    }), 64);
    this.manualChevronOutlines.renderOrder = 4;
    this.manualChevrons.renderOrder = 5;
    for (const mesh of [this.manualChevronOutlines, this.manualChevrons]) {
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
    }
    this.manualRipple = ring(0.78, 1, new THREE.MeshBasicMaterial({
      color: 0xffdf64, toneMapped: false, side: THREE.DoubleSide, transparent: true, depthWrite: false
    }), 0.22);
    this.manualRipple.visible = false;
    this.scene.add(this.manualRallyMarker, this.manualCampRing, this.manualChevronOutlines, this.manualChevrons, this.manualRipple);
  }

  private placeManualChevron(index: number, x: number, y: number, z: number, yaw: number, size: number): void {
    const pose = this.manualArrowPose;
    pose.rotation.y = yaw;
    pose.position.set(x, y - 0.014, z);
    pose.scale.setScalar(size * 1.19);
    pose.updateMatrix();
    this.manualChevronOutlines.setMatrixAt(index, pose.matrix);
    pose.position.y = y;
    pose.scale.setScalar(size);
    pose.updateMatrix();
    this.manualChevrons.setMatrixAt(index, pose.matrix);
  }

  private syncManualMarkers(t: number): void {
    const rally = this.engine.manualRallyPoint;
    const now = this.lastRenderTime / 1000;
    const nav = this.engine.waterNav;
    if (this.engine.manualOrderPulse !== this.manualPulse) {
      this.manualPulse = this.engine.manualOrderPulse;
      this.manualPulseStart = now;
    }
    const pulse = this.manualPulse;
    const age = (now - this.manualPulseStart) / 0.75;
    this.manualRipple.visible = !this.engine.autoBattle && pulse !== null && age < 1;
    if (pulse && this.manualRipple.visible) {
      this.manualRipple.position.set(pulse.x, getBridgeSurfaceHeight(nav, pulse.x, pulse.z) + 0.2, pulse.z);
      this.manualRipple.scale.setScalar(0.48 + age * 2.24);
      this.manualRipple.material.opacity = (1 - age) * 0.92;
    }

    this.manualRallyMarker.visible = !this.engine.autoBattle && rally !== null;
    if (rally && this.manualRallyMarker.visible) {
      this.manualRallyMarker.position.set(rally.x, getBridgeSurfaceHeight(nav, rally.x, rally.z), rally.z);
      this.manualRallyMarker.rotation.y = this.activeCamera.rotation.y;
      this.manualRallyMarker.children[0].scale.setScalar(1 + Math.sin(t * 5) * 0.12);
    }

    const path = this.engine.getManualGuidancePath();
    const start = path[0];
    const end = path[path.length - 1];
    let count = 0;
    if (start && end && Math.hypot(end.x - start.x, end.z - start.z) > 1.6) {
      const next = path[1];
      const yaw = Math.atan2(next.x - start.x, next.z - start.z);
      const orbit = yaw + Math.sin(now * 4) * 0.13;
      const pointerX = start.x + Math.sin(orbit) * 1.96;
      const pointerZ = start.z + Math.cos(orbit) * 1.96;
      const pointerY = Math.max(this.commandRing.position.y, getBridgeSurfaceHeight(nav, pointerX, pointerZ)) + 0.3;
      this.placeManualChevron(count++, pointerX, pointerY, pointerZ, yaw, 1.36 + Math.sin(now * 6) * 0.1);

      const spacing = 1.85;
      let travel = 1.0 + (now * 2.8) % spacing;
      for (let i = 1; i < path.length && count < 64; i++) {
        const a = path[i - 1];
        const b = path[i];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const length = Math.hypot(dx, dz);
        while (travel < length && count < 64) {
          const x = a.x + dx * travel / length;
          const z = a.z + dz * travel / length;
          this.placeManualChevron(count++, x, getBridgeSurfaceHeight(nav, x, z) + 0.23, z, Math.atan2(dx, dz), 1);
          travel += spacing;
        }
        travel -= length;
      }
    }
    this.manualChevronOutlines.count = this.manualChevrons.count = count;
    this.manualChevronOutlines.instanceMatrix.needsUpdate = true;
    this.manualChevrons.instanceMatrix.needsUpdate = true;

    const target = this.engine.autoBattle ? undefined :
      this.engine.camps.find(c => c.id === this.engine.manualTargetCampId && !c.destroyed);
    this.manualCampRing.visible = target !== undefined;
    if (target) {
      this.manualCampRing.position.set(target.x, 0, target.z);
      const pulse = 1 + Math.sin(t * 6) * 0.06;
      this.manualCampRing.scale.set(pulse, 1, pulse);
      this.manualCampRing.rotation.y = now * 0.9;
    }
  }

  private rebuildPadStructure(pad: BuildPad, vis: PadVisual): void {
    clearScenePropGroup(vis.structure);
    vis.turretHead = null;
    vis.beaconLight = undefined;
    vis.animatedProps = [];
    if (!pad.kind) return;

    const level = Math.max(1, Math.min(3, pad.level));
    const { root, turretHead, items } = buildWarringPadStructure(pad.kind, level, this.visualArchetype);
    root.name = 'procedural-tower';
    vis.structure.add(root);
    vis.turretHead = turretHead;
    vis.animatedProps = items;
    const sculptedId = PAD_TOWER_MODEL[pad.kind];
    if (sculptedId && typeof window !== 'undefined') {
      const expectedKey = `${pad.kind}_${pad.level}`;
      void this.loadPadTowerModel(sculptedId, vis, expectedKey, level, pad.kind).catch(() => {});
    }
    if (pad.kind === 'beacon' && (this.engine.stageMechanic === 'night_fog' || this.engine.stageMechanic === 'frost_chill')) {
      const radius = War3DEngine.beaconRadius;
      const lamp = new THREE.PointLight('#ffae52', 28, radius * 1.35, 2);
      lamp.position.set(0, 2.8, 0);
      vis.structure.add(lamp);
      vis.beaconLight = lamp;
      const bloom = fireGlowHalo(2.2);
      bloom.position.copy(lamp.position);
      vis.structure.add(bloom);
    }
  }

  private async loadPadTowerModel(
    modelId: SculptedModel,
    vis: PadVisual,
    expectedKey: string,
    level: number,
    kind: PadBuildingKind
  ): Promise<void> {
    const { scene: model } = await cloneModel(modelId);
    if (vis.builtKey !== expectedKey) return;
    const bounds = new THREE.Box3().setFromObject(model, true);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const targetSpan = kind === 'barracks' ? 3.05 : kind === 'catapult' ? 2.85 : kind === 'beacon' ? 2.35 : 2.55;
    const levelMult = 1 + (level - 1) * 0.09;
    const scale = Math.min(targetSpan / Math.max(0.1, size.x), targetSpan / Math.max(0.1, size.z)) * levelMult;
    model.scale.setScalar(scale);
    model.position.set(-center.x * scale, -bounds.min.y * scale - 0.04, -center.z * scale);
    const topY = size.y * scale - 0.04;
    const fallback = vis.structure.getObjectByName('procedural-tower');
    if (kind === 'beacon' && fallback) {
      // Hoist brazier-fire to top level of vis.structure atop tower-beacon.glb so beacons stay lit & emit hearth smoke!
      const brazierFire = fallback.getObjectByName('brazier-fire');
      if (brazierFire) {
        brazierFire.position.set(0, topY + 0.04, 0);
        vis.structure.add(brazierFire);
      }
    }
    if (fallback) fallback.visible = false;
    // Mount distinct rotating rooftop weapon turrets for ballista, flamethrower & crossbow so GLB towers visibly track targets!
    if (kind === 'ballista' || kind === 'flamethrower' || kind === 'crossbow') {
      const roofTurret = buildGlbTowerTurret(kind, level);
      roofTurret.position.set(0, topY - 0.10, 0);
      vis.structure.add(roofTurret);
      vis.turretHead = roofTurret;
    }
    if (level >= 2) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.18, 1.34, 32),
        new THREE.MeshBasicMaterial({
          color: level >= 3 ? 0xffd56a : 0x9de6ff,
          transparent: true,
          opacity: level >= 3 ? 0.65 : 0.45,
          side: THREE.DoubleSide,
          depthWrite: false
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.05;
      vis.structure.add(ring);
    }
    vis.structure.add(model);
  }

  private async loadCampModel(campVisual: CampVisual): Promise<void> {
    const { scene: model } = await cloneModel('enemy-camp');
    if (!campVisual.intactGroup.parent) return;
    const bounds = new THREE.Box3().setFromObject(model, true);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const scale = Math.min(6.4 / Math.max(0.1, size.x), 6.4 / Math.max(0.1, size.z));
    model.scale.setScalar(scale);
    model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
    campVisual.hasGlb = true;
    // Hide bulky procedural camp walls & procedural wooden gates (no Z-fighting!), keeping banners, fire, defenders, HP bar & occupation flag
    for (const child of campVisual.intactGroup.children) {
      if (child === campVisual.labelObj || child === campVisual.occupation || child === campVisual.defendersGroup) continue;
      if (campVisual.flags.includes(child) || campVisual.occupationFlags.includes(child)) continue;
      if (child.name === 'brazier-fire') continue;
      child.visible = false;
    }
    campVisual.gate.visible = false;
    campVisual.gateDamaged.visible = false;
    // Position defenders cleanly on the GLB fortress battlements
    if (campVisual.defendersGroup) {
      campVisual.defendersGroup.visible = true;
      campVisual.defendersGroup.children.forEach((guard, idx) => {
        const side = idx % 2 === 0 ? -1 : 1;
        guard.position.set(side * 1.68, 2.75, 1.95);
      });
    }
    // Add a charred gate-breach visual marker at the GLB gate doorway (shown once gate is breached/smoldering)
    const breachMarker = new THREE.Group();
    breachMarker.name = 'glb-gate-breach';
    breachMarker.position.set(0, 0.06, 2.48);
    const scorchDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1.18, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x1a0e0a, transparent: true, opacity: 0.78, depthWrite: false })
    );
    const emberRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.96, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xff5e1f, transparent: true, opacity: 0.62, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    emberRing.position.y = 0.02;
    const rubbleMat = new THREE.MeshStandardMaterial({ color: 0x3b2c24, roughness: 0.95 });
    for (let i = 0; i < 5; i++) {
      const chunk = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.24), rubbleMat);
      chunk.position.set((i - 2) * 0.34, 0.08, (i % 2 ? 0.18 : -0.14));
      chunk.rotation.set(0.2 * i, i * 0.9, 0.15);
      breachMarker.add(chunk);
    }
    breachMarker.add(scorchDisc, emberRing);
    breachMarker.visible = false;
    campVisual.breachMarker = breachMarker;
    campVisual.intactGroup.add(breachMarker);
    campVisual.intactGroup.add(model);
  }

  private bindInput(): void {
    const dom = this.renderer.domElement;
    dom.style.touchAction = 'none';
    const contacts = new Map<number, THREE.Vector2>();
    let pinchDistance = 0;
    let pinching = false;
    let draggingPan = false;
    let tapStart: THREE.Vector2 | undefined;
    let lastDrag: THREE.Vector2 | undefined;
    const spread = () => {
      const [a, b] = contacts.values();
      return a && b ? a.distanceTo(b) : 0;
    };
    const firstVisibleHit = (obj: THREE.Object3D): THREE.Intersection | undefined => {
      if (!isObjectVisible(obj)) return undefined;
      const hits = this.raycaster.intersectObject(obj, true);
      return hits.find(h => isObjectVisible(h.object));
    };
    dom.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      this.cancelIntroSweep();
      const point = new THREE.Vector2(e.clientX, e.clientY);
      contacts.set(e.pointerId, point);
      if (contacts.size === 1) {
        tapStart = point.clone();
        lastDrag = point.clone();
        draggingPan = false;
      }
      if (contacts.size >= 2) {
        pinching = true;
        draggingPan = false;
        pinchDistance = spread();
      }
      dom.setPointerCapture(e.pointerId);
    });
    dom.addEventListener('pointermove', e => {
      const contact = contacts.get(e.pointerId);
      if (!contact) return;
      contact.set(e.clientX, e.clientY);
      if (contacts.size >= 2) {
        const distance = spread();
        if (distance > 0 && pinchDistance > 0) this.setUserZoom(this.targetUserZoom * distance / pinchDistance);
        pinchDistance = distance;
        return;
      }
      // Single-finger / mouse drag camera pan when zoomed in (userZoom > 1.05)
      if (!pinching && this.userZoom > 1.05 && tapStart && lastDrag) {
        if (!draggingPan && contact.distanceTo(tapStart) >= 10) {
          draggingPan = true;
        }
        if (draggingPan) {
          const dx = contact.x - lastDrag.x;
          const dy = contact.y - lastDrag.y;
          const worldPerPx = 28 / (Math.max(320, this.container.clientHeight) * this.userZoom);
          const rightX = Math.cos(this.camYaw);
          const rightZ = -Math.sin(this.camYaw);
          const fwdX = -Math.sin(this.camYaw);
          const fwdZ = -Math.cos(this.camYaw);
          this.panOffset.x = THREE.MathUtils.clamp(
            this.panOffset.x + (-dx * rightX + dy * fwdX) * worldPerPx,
            -14, 14
          );
          this.panOffset.y = THREE.MathUtils.clamp(
            this.panOffset.y + (-dx * rightZ + dy * fwdZ) * worldPerPx,
            -14, 14
          );
        }
        lastDrag.copy(contact);
      }
    });
    const release = (e: PointerEvent) => {
      if (!contacts.delete(e.pointerId)) return false;
      const isTap = !pinching && !draggingPan && !!tapStart && tapStart.distanceTo(new THREE.Vector2(e.clientX, e.clientY)) < 14;
      pinchDistance = spread();
      if (contacts.size === 0) {
        pinching = false;
        draggingPan = false;
      }
      return isTap;
    };
    dom.addEventListener('pointercancel', release);
    dom.addEventListener('lostpointercapture', release);
    dom.addEventListener('pointerup', e => {
      if (!release(e)) return;
      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.pointer, this.activeCamera);
      const hitPt = new THREE.Vector3();
      if (!this.raycaster.ray.intersectPlane(this.groundPlane, hitPt)) return;

      // 1. ALWAYS prioritize visible 3D Build Pads (both built structures & empty pad frames) BEFORE ground rally movement!
      let tappedPad: BuildPad | null = null;
      let closestHit = Infinity;
      for (const pad of this.engine.pads) {
        const visual = this.padVisuals.get(pad.id);
        if (!visual) continue;
        if (pad.kind) {
          const hit = firstVisibleHit(visual.structure);
          if (hit && hit.distance < closestHit) {
            closestHit = hit.distance;
            tappedPad = pad;
          }
        }
        if (visual.frame.visible) {
          const frameHit = firstVisibleHit(visual.frame);
          if (frameHit && frameHit.distance < closestHit) {
            closestHit = frameHit.distance;
            tappedPad = pad;
          }
        }
      }

      let tappedBarrel: string | undefined;
      for (const [id, visual] of this.barrelVisuals) {
        const hit = firstVisibleHit(visual.body);
        if (hit && hit.distance < closestHit) {
          closestHit = hit.distance;
          tappedBarrel = id;
        }
      }
      const trapHit = this.stageTrapBeacon ? firstVisibleHit(this.stageTrapBeacon) : undefined;
      if (trapHit && trapHit.distance < closestHit) {
        this.engine.triggerStageTrap();
        return;
      }
      if (tappedBarrel) {
        this.engine.detonateOilBarrel(tappedBarrel);
        return;
      }

      // Elevated/empty pad plane fallback (checked strictly before camp or ground rally)
      if (!tappedPad) {
        const ray = this.raycaster.ray;
        let bestDistance = 2.85;
        for (const pad of this.engine.pads) {
          const height = this.padVisuals.get(pad.id)?.hillH ?? 0;
          const offset = Math.abs(ray.direction.y) > 1e-4 ? height / ray.direction.y : 0;
          const distance = Math.hypot(
            pad.x - (hitPt.x + ray.direction.x * offset),
            pad.z - (hitPt.z + ray.direction.z * offset)
          );
          if (distance < bestDistance) {
            bestDistance = distance;
            tappedPad = pad;
          }
        }
      }

      if (tappedPad) {
        this.handlers.onSelectPad(tappedPad.id);
        return;
      }

      // 2. Raycast visible 3D Enemy Camps so tapping a 3D fortress targets/focus-fires it cleanly!
      let tappedCampId: string | null = null;
      let campClosest = Infinity;
      for (const camp of this.engine.camps) {
        if (camp.destroyed || camp.captured) continue;
        const vis = this.campVisuals.get(camp.id);
        if (!vis) continue;
        const hit = firstVisibleHit(vis.intactGroup);
        if (hit && hit.distance < campClosest) {
          campClosest = hit.distance;
          tappedCampId = camp.id;
        }
      }
      if (!tappedCampId) {
        let bestCampDist = 3.6;
        for (const camp of this.engine.camps) {
          if (camp.destroyed || camp.captured) continue;
          const d = Math.hypot(camp.x - hitPt.x, camp.z - hitPt.z);
          if (d < bestCampDist) {
            bestCampDist = d;
            tappedCampId = camp.id;
          }
        }
      }
      if (tappedCampId) {
        this.handlers.onSelectCamp(tappedCampId);
        return;
      }

      if (this.engine.selectedPadId) {
        // First click on empty ground closes open radial wheel / upgrade card cleanly without issuing a rally order
        this.handlers.onSelectPad(null);
      } else {
        this.handlers.onGroundTap(hitPt.x, hitPt.z);
      }
    });

    dom.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this.engine.selectedPadId) {
        this.handlers.onSelectPad(null);
      }
    });

    dom.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const wheelPixels = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? dom.clientHeight : 1);
        this.setUserZoom(this.targetUserZoom * Math.exp(-wheelPixels * 0.0012));
      },
      { passive: false }
    );
  }

  toggleElevationGrid(): boolean {
    this.showElevationGrid = !this.showElevationGrid;
    if (this.showElevationGrid && !this.gridOverlayGroup.children.length) this.buildElevationGridOverlay();
    this.gridOverlayGroup.visible = this.showElevationGrid;
    return this.showElevationGrid;
  }

  private setUserZoom(zoom: number): void {
    this.targetUserZoom = THREE.MathUtils.clamp(zoom, 0.72, 1.65);
  }

  private updateCameraFrustum(): void {
    const w = Math.max(300, this.container.clientWidth);
    const h = Math.max(300, this.container.clientHeight);
    const aspect = w / h;
    // Keep portrait mobile camera closer (~35% larger & sharper units/towers!) instead of zooming far out
    const halfH = aspect < 0.8 ? 18.2 : 14.8;
    const halfW = halfH * aspect;
    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    // Widen perspective FOV in portrait mode so multi-lane battlefields stay readable instead of tunnel-cropped
    this.perspectiveCamera.fov = aspect < 0.85 ? 58 : 42;
    this.perspectiveCamera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.perspectiveCamera.updateProjectionMatrix();
  }

  resize(): void {
    const width = Math.max(300, this.container.clientWidth);
    const height = Math.max(300, this.container.clientHeight);
    const maxDpr = this.graphicsQuality === 'eco' ? 1.25 : 2;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, maxDpr);
    const previous = this.viewport;
    if (pixelRatio !== previous.pixelRatio) this.renderer.setPixelRatio(pixelRatio);
    if (width !== previous.width || height !== previous.height) {
      this.renderer.setSize(width, height);
      this.labelRenderer.setSize(width, height);
    }
    this.viewport = { width, height, pixelRatio };
    this.labelBounds.nextMeasure = 0;
    this.updateCameraFrustum();
  }

  getCameraView(): { camX: number; camZ: number; zoom: number } {
    return { camX: this.camLookTarget.x, camZ: this.camLookTarget.z, zoom: this.activeCamera.zoom };
  }

  // ==================== 7. 60FPS RENDER LOOP ====================
  render(padDrawer?: HTMLElement): void {
    const now = performance.now();
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastRenderTime) / 1000));
    this.lastRenderTime = now;
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
    }
    const hitstopped = this.hitstopTimer > 0 || this.engine.hitstopTimer > 0;
    const realDt = hitstopped ? rawDt * 0.14 : rawDt;
    const animDt = realDt * (this.engine.slowMoTimer > 0 ? 0.42 : 1);
    this.lastRenderRealDt = realDt;
    this.lastRenderAnimDt = animDt;
    const t = this.engine.time;
    this.frameNo++;
    if (this.engine.waterNav.surfaces.length) animateWaterTexture(now * 0.001);
    this.syncHeroWeapon();

    // Throttled shadow recompute on mobile (2x GPU win!)
    if (this.frameNo % this.shadowEvery === 0) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    uWindTime.value = t;
    this.unitBlobShadows.count = 0;
    this.unitFactionRings.count = 0;
    updateAnimatedSceneProps(this.animatedSceneProps, t);
    if (this.keepPopTimer > 0) this.keepPopTimer = Math.max(0, this.keepPopTimer - realDt);
    if (this.lastKeepHp >= 0 && this.engine.keepHp < this.lastKeepHp) {
      this.keepHitTimer = 0.24;
      this.spawnHitSparks(0, 2.75, 0.8, 0xff6230, 5);
    }
    this.lastKeepHp = this.engine.keepHp;
    if (this.keepHitTimer > 0) this.keepHitTimer = Math.max(0, this.keepHitTimer - realDt);
    const keepPop = this.keepPopTimer > 0 ? Math.sin((this.keepPopTimer / 0.28) * Math.PI) * 0.08 : 0;
    const keepRecoil = this.keepHitTimer > 0 ? Math.sin((this.keepHitTimer / 0.24) * Math.PI * 3) * 0.045 : 0;
    this.keepGroup.scale.set(
      1.54 + keepPop + keepRecoil,
      1.54 + keepPop - keepRecoil * 0.8,
      1.54 + keepPop + keepRecoil
    );
    // Celebratory golden-crimson skywork bursts over the Keep during the victory hold moment!
    if (this.engine.victory && this.frameNo % 18 === 0) {
      const ang = this.frameNo * 1.1;
      this.spawnHitSparks(Math.cos(ang) * 3.4, 5.2 + (this.frameNo % 3) * 0.7, Math.sin(ang) * 3.4, this.frameNo % 36 === 0 ? 0xff5a36 : 0xffe26a, 6);
    }

    // 2. Rigged Animated Hero + Dust Puffs + Back Gold Stack (smooth 60fps interpolation over 20Hz sim)
    const rawHx = this.engine.hero.x;
    const rawHz = this.engine.hero.z;
    const rawYaw = this.engine.hero.yaw;
    if (!this.heroVisReady || Math.hypot(rawHx - this.heroVisX, rawHz - this.heroVisZ) > 8) {
      this.heroVisX = rawHx;
      this.heroVisZ = rawHz;
      this.heroVisYaw = rawYaw;
      this.heroVisReady = true;
    } else {
      const heroFollow = 1 - Math.exp(-realDt * 18);
      this.heroVisX += (rawHx - this.heroVisX) * heroFollow;
      this.heroVisZ += (rawHz - this.heroVisZ) * heroFollow;
      const dHeroYaw = Math.atan2(Math.sin(rawYaw - this.heroVisYaw), Math.cos(rawYaw - this.heroVisYaw));
      this.heroVisYaw += dHeroYaw * heroFollow;
    }
    const hx = this.heroVisX;
    const hz = this.heroVisZ;
    const moved = Math.hypot(hx - this.heroLastX, hz - this.heroLastZ);
    this.heroLastX = hx;
    this.heroLastZ = hz;

    const hero = this.mountedHero!;
    const moving = moved / Math.max(0.004, realDt) > 0.35 || Math.hypot(this.engine.inputMoveX, this.engine.inputMoveZ) > 0.12;
    const ease = 1 - Math.exp(-realDt * 16);
    let footing = 0.024;
    for (const pad of this.engine.pads) {
      if (pad.elevation >= 2 && Math.hypot(pad.x - hx, pad.z - hz) < 1.85) {
        footing = pad.elevation >= 3 ? 1.45 : 0.38;
        break;
      }
    }
    footing = Math.max(footing, getBridgeSurfaceHeight(this.engine.waterNav, hx, hz));
    this.commandRing.position.set(hx, THREE.MathUtils.lerp(this.commandRing.position.y, footing + 0.07, ease), hz);
    hero.root.position.set(hx, this.commandRing.position.y - 0.07 + (moving ? 0.035 * (1 + Math.sin(t * 23)) : 0), hz);
    hero.root.rotation.y = this.heroVisYaw;
    this.commandRing.rotation.y = t * 0.62;
    this.heroContact.position.set(hx, footing + 0.009, hz);
    this.heroContact.rotation.z = this.heroVisYaw;
    this.updateBrazierLights(hx, hz, t, realDt);
    // Skip hidden horse-leg & procedural-cape CPU vertex/normal updates whenever GLB heroModel is active!
    if (!this.heroModel) {
      hero.legPivots.forEach(({ hip, knee }, i) => {
        const phase = t * 19 + (i % 2 === 0 ? 0 : 2.3) + (i < 2 ? 0 : 0.68);
        const stride = moving ? 0.58 * Math.sin(phase) : 0;
        const tuck = moving ? -0.78 * Math.max(0, Math.cos(phase)) : 0;
        hip.rotation.x = THREE.MathUtils.lerp(hip.rotation.x, stride, ease);
        knee.rotation.x = THREE.MathUtils.lerp(knee.rotation.x, tuck, ease);
      });
      const cape = hero.cape as THREE.Mesh<THREE.PlaneGeometry>;
      const cloth = cape.geometry.attributes.position;
      for (let i = 0; i < cloth.count; i++) {
        const length = -cloth.getZ(i) / 1.18;
        cloth.setY(i, -length * (moving ? 0.61 : 0.89) + Math.sin(t * 11 - length * 7 + cloth.getX(i) * 5) * length * 0.12);
      }
      cloth.needsUpdate = true;
      cape.geometry.computeVertexNormals();
    }
    if (moving && (this.dustCooldown -= animDt) <= 0) {
      this.dustCooldown = 0.14;
      this.spawnDust(hx, hz);
    }
    const swing = this.engine.hero.swingFlash;
    const sweep = 1 - swing;
    hero.swingPivot.rotation.set(-0.7 * Math.sin(Math.PI * sweep) * (swing > 0 ? 1 : 0),
      swing > 0 ? -1.4 + 2.8 * sweep : 0, 0.12);
    if (this.heroModel) {
      const { legs, cloak, arm, animation, skinned } = this.heroModel;
      if (animation) {
        animation.update(animDt, moved / (realDt * 9.2), swing > this.heroModel.lastAttack, skinned ? 0.42 : 0.25);
        this.heroModel.lastAttack = swing;
      } else if (!skinned && cloak && arm) {
        legs.forEach((leg, i) => {
          const phase = t * 19 + (i % 2 ? 2.3 : 0) + (i < 2 ? 0 : 0.68);
          leg.rotation.x = THREE.MathUtils.lerp(leg.rotation.x, moving ? Math.sin(phase) * 0.52 : 0, ease);
        });
        cloak.rotation.set(Math.sin(t * 11) * 0.045 + (moving ? 0.24 : 0), 0, Math.sin(t * 7) * 0.055);
        arm.rotation.copy(hero.swingPivot.rotation);
      }
      if (!skinned && arm) {
        arm.visible = !this.engine.meta.weaponCustomized || this.engine.heroWeaponId === 'bronze_ge';
        hero.swingPivot.visible = !arm.visible;
      } else if (skinned) {
        hero.swingPivot.visible = false;
      }
    }
    this.slashArcMesh.visible = swing > 0.15 && !['qin_crossbow', 'thunder_scroll', 'mohist_flame'].includes(this.engine.heroWeaponId);
    if (this.slashArcMesh.visible && swing > 0.82 && this.frameNo % 2 === 0 && this.dustPuffs.length < 36) {
      this.spawnHitSparks(hx + Math.sin(this.heroVisYaw) * 1.45, footing + 1.05, hz + Math.cos(this.heroVisYaw) * 1.45, 0xffe484, 2);
    }
    this.slashArcMesh.position.set(0, 1.75, 0.25);
    const comboScale = 1 + Math.min(0.38, this.engine.killCombo * 0.025);
    this.slashArcMesh.scale.setScalar(comboScale);
    this.slashArcMesh.rotation.set(-1.4, -2.05 + 3.1 * sweep, 0);
    this.slashArcMesh.material.opacity = Math.sin(Math.PI * sweep) * 0.96;
    if (this.stageTrapKillRing && this.engine.stageTrap && this.engine.stageTrapPosition) {
      const tp = this.engine.stageTrapPosition;
      const trapReady = this.engine.stageTrapCooldown <= 0 && this.engine.wave >= 1;
      const trapCheckRadius = this.engine.stageTrap.id === 'road_caltrops' ? 4.8 : 8.5;
      const inKillZone = trapReady && this.engine.enemies.some(e =>
        e.hp > 0 && e.charmTimer <= 0 && Math.hypot(e.x - tp.x * 0.72, e.z - tp.z * 0.72) <= trapCheckRadius
      );
      this.stageTrapKillRing.visible = inKillZone;
      if (inKillZone) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 7.5);
        this.stageTrapKillRing.scale.setScalar(0.96 + pulse * 0.06);
        this.stageTrapKillRing.material.opacity = 0.28 + pulse * 0.30;
      }
    }
    const musouReady = this.engine.heroRage >= 100 && !this.engine.ended;
    const feverOn = this.engine.feverTimer > 0 && !this.engine.ended;
    const limuShield = this.engine.generalId === 'limu' && (swing > 0.5 || this.engine.hero.shieldTimer > 0);
    hero.auraRing.visible = musouReady || feverOn || limuShield;
    if (hero.auraRing.visible) {
      const auraMat = hero.auraRing.material as THREE.MeshBasicMaterial;
      const pulse = 0.5 + 0.5 * Math.sin(t * (musouReady ? 6.4 : 4.2));
      auraMat.color.setHex(musouReady ? 0xffd95a : feverOn ? 0xff7638 : 0x7ef2c2);
      auraMat.opacity = (musouReady ? 0.42 : 0.30) + pulse * 0.24;
      hero.auraRing.scale.setScalar((musouReady ? 1.08 : 0.96) + pulse * 0.14);
      hero.auraRing.rotation.z = t * (musouReady ? 2.1 : 1.1);
      if (musouReady && this.frameNo % 16 === 0 && this.dustPuffs.length < 30) {
        this.spawnHitSparks(hx, footing + 0.45, hz, 0xffe478, 1);
      }
    }
    this.syncPassiveEffects(t);
    this.syncCaravans(t);

    this.heroShieldMesh.visible = this.engine.hero.shieldTimer > 0;
    this.heroShieldMesh.rotation.y = t * 2.2;

    // Gold pickup floating popup (coalesced into one clean rolling counter)
    if (this.activeCoinPopup) this.activeCoinPopup.life += realDt;
    const collected = this.engine.stats.coinsCollected;
    const diff = collected - this.lastCoinsCollected;
    if (diff > 0) this.spawnHeroCoinPopup(hx, hz, diff);
    this.lastCoinsCollected = collected;
    const pickups = this.engine.coinPickups - this.lastCoinPickups;
    if (pickups > 0) this.handlers.onCoinCombo(pickups);
    this.lastCoinPickups = this.engine.coinPickups;
    for (const tick of this.engine.consumeTaxTicks()) {
      if (tick.amount <= 0) continue;
      const caravan = tick.kind === 'caravan';
      const label = tick.kind === 'capture' ? '占城战利品' : tick.kind === 'tax' ? '赋税' : '城贡';
      if (caravan) this.siegeVfx.spawnCaravanBurst({ x: tick.x, z: tick.z, y: 0.25 });
      this.keepPopTimer = 0.28;
      this.spawnHitSparks(tick.x, 3.4, tick.z, 0xffe066, 5);
      this.handlers.onTaxTick?.(tick.amount);
      this.spawnPopup(tick.x, tick.kind === 'tax' ? 4.6 : 5.1, tick.z, `+${tick.amount}🪙 ${label}`, caravan ? 'gold caravan' : 'gold');
    }

    const stackCount = Math.min(40, Math.floor(this.engine.gold / 2));
    this.heroStackMesh.count = stackCount;
    const skinnedHero = !!this.heroModel?.skinned;
    for (let i = 0; i < stackCount; i++) {
      const tier = Math.floor(i / 2);
      const side = i % 2 === 0 ? -1 : 1;
      this.tmpPos.set(
        side * (skinnedHero ? 0.22 : 0.38) + Math.sin(t * 7 + tier * 0.18) * tier * 0.001,
        (skinnedHero ? 0.92 : 1.32) + tier * 0.021,
        skinnedHero ? -0.32 : -0.68
      );
      this.tmpQuat.identity();
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale.setScalar(1));
      this.heroStackMesh.setMatrixAt(i, this.tmpMat);
    }
    if (stackCount > 0) this.heroStackMesh.instanceMatrix.needsUpdate = true;

    // 3. Smooth dt-independent Orthographic/Perspective Camera + Sun follow
    const focusId = this.engine.siegeFocusCampId;
    const focusCamp = focusId ? this.engine.camps.find(camp => camp.id === focusId) : undefined;
    const heroFollow = this.cameraMode === 'perspective' ? 0.97 : THREE.MathUtils.lerp(0.48, 0.90, THREE.MathUtils.clamp((this.userZoom - 1) / 0.65, 0, 1));
    // Smoothly recenter manual zoom pan when zoomed back out, or when hero moves via joystick/keys, or during focus
    if (this.userZoom <= 1.05 || focusCamp || this.cinematicZoomTimer > 0 || Math.hypot(this.engine.inputMoveX, this.engine.inputMoveZ) > 0.15) {
      const panDecay = 1 - Math.exp(-realDt * 7.5);
      this.panOffset.multiplyScalar(1 - panDecay);
      if (this.panOffset.lengthSq() < 0.0004) this.panOffset.set(0, 0);
    }
    let targetX = hx * heroFollow + this.panOffset.x;
    let targetZ = hz * heroFollow + this.panOffset.y;
    let targetYaw = HOME_CAM_YAW;
    if (focusCamp) {
      const len = Math.hypot(focusCamp.x, focusCamp.z) || 1;
      targetX = focusCamp.x - focusCamp.x / len * 2.6;
      targetZ = focusCamp.z - focusCamp.z / len * 2.6;
      const gateYaw = this.campVisuals.get(focusCamp.id)?.intactGroup.rotation.y
        ?? Math.atan2(-focusCamp.x, -focusCamp.z);
      const side = Math.sign(Math.sin(HOME_CAM_YAW - gateYaw)) || 1;
      targetYaw = gateYaw + side * Math.PI / 7;
    }
    // Decouple functional quest/camp camera pan (focusCinematic) from screenShake setting!
    if (this.reducedMotion?.matches) {
      this.cinematicZoomTimer = this.cinematicBlend = 0;
    }
    this.cinematicBlend = THREE.MathUtils.lerp(this.cinematicBlend, this.cinematicZoomTimer > 0 ? 1 : 0,
      1 - Math.exp(-realDt * 12));
    this.cinematicZoomTimer = Math.max(0, this.cinematicZoomTimer - realDt);
    if (this.introSweepTimer > 0) {
      this.introSweepTimer = Math.max(0, this.introSweepTimer - realDt);
      const u = THREE.MathUtils.smoothstep(this.introSweepTimer / 2.6, 0, 1);
      targetX = THREE.MathUtils.lerp(targetX, this.introSweepStart.x, u);
      targetZ = THREE.MathUtils.lerp(targetZ, this.introSweepStart.y, u);
    }
    if (this.cinematicBlend < 0.001) this.cinematicBlend = 0;
    targetX = THREE.MathUtils.lerp(targetX, this.cinematicFocus.x, this.cinematicBlend * 0.95);
    targetZ = THREE.MathUtils.lerp(targetZ, this.cinematicFocus.y, this.cinematicBlend * 0.95);
    const cameraLerp = 1 - Math.exp(-realDt * (focusCamp ? 9.0 : 6.2));
    this.camLookTarget.x += (targetX - this.camLookTarget.x) * cameraLerp;
    this.camLookTarget.z += (targetZ - this.camLookTarget.z) * cameraLerp;
    const yawDelta = targetYaw - this.camYaw;
    this.camYaw += Math.atan2(Math.sin(yawDelta), Math.cos(yawDelta)) * cameraLerp;
    const targetZoom = focusCamp ? 1.28 : 1;
    const zoomDelta = targetZoom - this.siegeZoomMult;
    this.siegeZoomMult = Math.abs(zoomDelta) < 0.001 ? targetZoom : this.siegeZoomMult + zoomDelta * cameraLerp;
    this.userZoom = THREE.MathUtils.lerp(this.userZoom, this.targetUserZoom, 1 - Math.exp(-realDt * 12));
    const activeCamera = this.activeCamera;
    const cinematicZoomPunch = this.engine.meta.settings.screenShake ? 0.16 : 0;
    const rawZoom = this.siegeZoomMult * this.userZoom * (1 + this.cinematicBlend * cinematicZoomPunch);
    const zoom = this.cameraMode === 'perspective' ? Math.min(1.25, rawZoom) : rawZoom;
    if (activeCamera.zoom !== zoom) {
      activeCamera.zoom = zoom;
      activeCamera.updateProjectionMatrix();
    }

    for (const event of this.engine.consumeSiegeVfxEvents()) this.siegeVfx.dispatch(event);
    this.siegeVfx.update(animDt, activeCamera);
    const shake = this.engine.meta.settings.screenShake ? this.engine.shake : 0;
    const shakeX = shake > 0.02 ? (Math.random() - 0.5) * shake * 0.8 : 0;
    const shakeZ = shake > 0.02 ? (Math.random() - 0.5) * shake * 0.8 : 0;

    const portraitPersp = this.cameraMode === 'perspective' && this.perspectiveCamera.aspect < 0.85;
    const offset = this.cameraMode === 'perspective' ? PERSPECTIVE_OFFSET : CAM_OFFSET;
    const pullback = portraitPersp ? 1.32 : 1.0;
    const distance = (this.cameraMode === 'perspective' ? Math.hypot(offset.x, offset.z) : CAM_DISTANCE) * pullback;
    const yaw = this.camYaw + Math.atan2(offset.x, offset.z) - HOME_CAM_YAW;
    activeCamera.position.set(
      this.camLookTarget.x + Math.sin(yaw) * distance + shakeX + (this.engine.meta.settings.screenShake ? this.siegeVfx.shakeX : 0),
      offset.y * pullback,
      this.camLookTarget.z + Math.cos(yaw) * distance + shakeZ + (this.engine.meta.settings.screenShake ? this.siegeVfx.shakeZ : 0)
    );
    activeCamera.lookAt(this.camLookTarget.x, this.cameraMode === 'perspective' ? (focusCamp ? 0.85 : 1.25) : 0, this.camLookTarget.z);

    // Texel-snap directional shadow frustum to eliminate shimmering shadow edges while panning
    const shadowTexel = 48 / (MOBILE ? 1024 : 2048);
    const snapSunX = Math.round(this.camLookTarget.x / shadowTexel) * shadowTexel;
    const snapSunZ = Math.round(this.camLookTarget.z / shadowTexel) * shadowTexel;
    this.sun.position.set(snapSunX - 23, 20, snapSunZ + 17);
    this.sun.target.position.set(snapSunX, 0, snapSunZ);
    this.sun.target.updateMatrixWorld();

    if (this.engine.stageMechanic === 'night_fog') {
      this.sun.intensity = this.engine.flareTimer > 0 ? 1.95 : 1.25;
      this.sun.color.set(this.engine.flareTimer > 0 ? '#ffd08f' : '#c4d6ff');
    }

    // 4. Sync Build Pads, Elastic Pop-in, Range Ring & World Labels
    let selectedPadObj: BuildPad | null = null;
    for (const pad of this.engine.pads) {
      const vis = this.padVisuals.get(pad.id);
      if (!vis) continue;

      const key = `${pad.kind ?? 'empty'}_${pad.level}`;
      if (vis.builtKey !== key) {
        const hadPrev = vis.builtKey !== '';
        vis.builtKey = key;
        this.rebuildPadStructure(pad, vis);
        if (pad.kind) {
          vis.popTimer = 0.36;
          if (hadPrev) {
            const isMax = pad.level >= 3;
            this.spawnPopup(
              pad.x, vis.hillH + 3.85, pad.z,
              isMax ? `✦ 满级 · ${PAD_CONFIGS[pad.kind].shortName}` : `◆ ${PAD_CONFIGS[pad.kind].shortName} Lv.${pad.level}`,
              'build'
            );
            this.spawnHitSparks(pad.x, vis.hillH + 1.8, pad.z, isMax ? 0xffe46b : 0xffc660, isMax ? 10 : 4);
            if (isMax) {
              const beam = new THREE.Mesh(
                new THREE.CylinderGeometry(0.95, 1.48, 7.2, 16, 1, true),
                new THREE.MeshBasicMaterial({
                  color: 0xffe27a, transparent: true, opacity: 0.56,
                  depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending
                })
              );
              beam.position.set(pad.x, vis.hillH + 3.6, pad.z);
              this.scene.add(beam);
              this.ascensionBeams.push({ mesh: beam, life: 0, maxLife: 0.68 });
            }
          }
        }
      }

      if (vis.beaconLight) vis.beaconLight.intensity = 28 + Math.sin(this.engine.time * 7 + pad.gx) * 3.8;
      if (vis.popTimer > 0) {
        vis.popTimer = Math.max(0, vis.popTimer - animDt);
        const k = 1 - vis.popTimer / 0.36;
        const elastic = Math.max(0.08, easeOutBack(k));
        vis.structure.scale.set(0.86 + 0.14 * elastic, elastic, 0.86 + 0.14 * elastic);
      } else if (pad.fireFlash > 0.05 && pad.kind && pad.kind !== 'farm' && pad.kind !== 'barracks') {
        const kick = Math.sin(Math.min(1, pad.fireFlash) * Math.PI);
        vis.structure.scale.set(1 + kick * 0.055, 1 - kick * 0.055, 1 + kick * 0.055);
        if (pad.fireFlash > 0.86 && (this.frameNo + pad.gx) % 2 === 0 && this.dustPuffs.length < 34) {
          const sparkCol = pad.kind === 'beacon' || pad.kind === 'flamethrower' ? 0xff7632 : 0xffe07a;
          this.spawnHitSparks(pad.x, vis.hillH + 2.35, pad.z, sparkCol, 2);
        }
      } else {
        vis.structure.scale.setScalar(1);
      }

      const isSelected = this.engine.selectedPadId === pad.id;
      if (isSelected) selectedPadObj = pad;

      const frameMat = vis.frame.material as THREE.MeshBasicMaterial;
      frameMat.map = isSelected ? this.padTexActive : pad.elevation >= 3 ? this.padTexGreen : this.padTexGold;
      const affordable = !pad.kind && pad.allowedKinds.some(kind => {
        const cost = this.engine.getPadCost(pad, kind);
        return cost !== null && this.engine.gold >= cost;
      });
      const upgradeCost = pad.kind && pad.level < 3 ? this.engine.getPadCost(pad, pad.kind) : null;
      const canUpgrade = upgradeCost !== null && this.engine.gold >= upgradeCost;
      const breathe = 0.5 + 0.5 * Math.sin(t * 4.2 + pad.gx);
      frameMat.opacity = isSelected ? 0.92 : affordable ? 0.48 + breathe * 0.40 : 0.20;
      vis.frame.scale.setScalar(affordable && !isSelected ? 0.96 + breathe * 0.06 : 1);
      vis.frame.visible = !pad.kind || isSelected;
      vis.upgradeBeacon.visible = canUpgrade && !isSelected;
      if (vis.upgradeBeacon.visible) {
        const baseY = vis.hillH + (pad.kind === 'farm' ? 2.2 : 3.45 + pad.level * 0.35);
        vis.upgradeBeacon.position.y = baseY + Math.sin(t * 5.2 + pad.gy) * 0.22;
        vis.upgradeBeacon.rotation.y = t * 2.8;
      }
      // Subtle 3D support aura rings: build/upgrade radial shockwave, Beacon burn/slow field, Farm golden harvest pulse
      if (vis.popTimer > 0 && pad.kind) {
        vis.auraRing.visible = true;
        vis.auraRing.position.y = vis.hillH + 0.15;
        const u = 1 - vis.popTimer / 0.36;
        vis.auraRing.material.color.setHex(pad.level >= 3 ? 0xffe46b : 0xffd078);
        vis.auraRing.scale.setScalar(1.35 + u * (pad.level >= 3 ? 2.6 : 1.85));
        vis.auraRing.material.opacity = 0.56 * (1 - u);
      } else if (pad.kind === 'beacon' && !isSelected) {
        const beaconRadius = War3DEngine.beaconRadius;
        const beaconActive = this.engine.enemies.some(e => e.hp > 0 && Math.hypot(e.x - pad.x, e.z - pad.z) <= beaconRadius);
        vis.auraRing.visible = beaconActive;
        if (beaconActive) {
          vis.auraRing.position.y = 0.14;
          vis.auraRing.material.color.setHex(0xff7838);
          vis.auraRing.scale.setScalar(beaconRadius + Math.sin(t * 4.5 + pad.gx) * 0.16);
          vis.auraRing.material.opacity = 0.15 + 0.06 * (0.5 + 0.5 * Math.sin(t * 5.2));
        }
      } else if (pad.kind === 'farm' && this.keepPopTimer > 0 && !isSelected) {
        vis.auraRing.visible = true;
        vis.auraRing.position.y = vis.hillH + 0.15;
        const u = 1 - this.keepPopTimer / 0.28;
        vis.auraRing.material.color.setHex(0xffe066);
        vis.auraRing.scale.setScalar(1.6 + u * 1.4);
        vis.auraRing.material.opacity = 0.38 * (1 - u);
      } else {
        vis.auraRing.visible = false;
      }

      vis.progressFill.visible = pad.standProgress > 0.02;
      if (vis.progressFill.visible) {
        vis.progressFill.scale.setScalar(Math.max(0.05, pad.standProgress));
      }

      if (vis.turretHead && (pad.kind === 'ballista' || pad.kind === 'flamethrower')) {
        vis.turretHead.rotation.y = pad.aimYaw;
        vis.turretHead.scale.setScalar(pad.fireFlash > 0.2 ? 1.08 : 1);
      } else if (vis.turretHead && this.engine.enemies.length > 0) {
        let bestE: EnemyUnit | null = null;
        let bestD = 18;
        for (const e of this.engine.enemies) {
          const d = Math.hypot(e.x - pad.x, e.z - pad.z);
          if (d < bestD) {
            bestD = d;
            bestE = e;
          }
        }
        if (bestE) {
          vis.turretHead.rotation.y = Math.atan2(bestE.x - pad.x, bestE.z - pad.z);
        }
        vis.turretHead.scale.setScalar(pad.fireFlash > 0.2 ? 1.08 : 1.0);
      }
      updateAnimatedSceneProps(vis.animatedProps, t);
      this.emitHearths(vis.animatedProps, t);

      vis.labelEl.toggleAttribute('data-idle', !isSelected);
      vis.labelObj.visible = isSelected;
      if (!isSelected) continue;
      const label = getWorldPadLabel(pad, this.engine);
      vis.labelObj.position.y = vis.hillH + (pad.kind ? 2.6 + pad.level * 0.55 : 0.4);
      setDomText(vis.labelEl, label.text);
      setDomClass(vis.labelEl, label.className);
    }

    // Tactical Wardspire High-Ground Range Ring (unified beacon radius & crisp over hills/bridges!)
    if (selectedPadObj) {
      const k = selectedPadObj.kind ?? selectedPadObj.allowedKinds[0];
      const siegeRange = k === 'ballista' ? 15 : k === 'flamethrower' ? 7 : 0;
      const baseRange = k === 'catapult' ? 11.5 : k === 'crossbow' ? 9.5 : k === 'beacon' ? War3DEngine.beaconRadius : 6.0;
      const elev = computeElevationAdvantage(selectedPadObj.elevation, 1);
      const radius = (siegeRange ? siegeRange + 1.2 * Math.max(0, selectedPadObj.level - 1) : baseRange * elev.rangeMultiplier) * this.engine.getMods().towerRange;
      const padVis = this.padVisuals.get(selectedPadObj.id);
      this.rangeRing.visible = true;
      this.rangeRing.position.set(selectedPadObj.x, Math.max(0.22, (padVis?.hillH ?? 0) * 0.12 + 0.22), selectedPadObj.z);
      this.rangeRing.scale.setScalar(radius);
    } else {
      this.rangeRing.visible = false;
    }

    // 5. Enemy Camps
    for (const camp of this.engine.camps) {
      const vis = this.campVisuals.get(camp.id);
      if (!vis) continue;
      vis.intactGroup.visible = !camp.destroyed || camp.captured;
      const smoldering = !camp.destroyed && camp.hp <= camp.maxHp * 0.5;
      if (vis.hasGlb) {
        // GLB camp owns its fortress doorway: never force procedural wooden gate back visible (zero Z-fighting!)
        if (vis.breachMarker) {
          vis.breachMarker.visible = (camp.gateBreached || smoldering) && !camp.captured && !camp.destroyed;
        }
      } else {
        vis.gate.visible = !camp.gateBreached || camp.captured || smoldering;
        vis.gateDamaged.visible = smoldering;
        vis.gate.position.y = smoldering && camp.gateBreached ? -1.57 : 0;
      }
      if ((smoldering || camp.gateBreached) && !camp.destroyed && !camp.captured && (vis.gateSmokeCooldown -= animDt) <= 0) {
        vis.gateSmokeCooldown = 0.73;
        const yaw = vis.intactGroup.rotation.y;
        this.siegeVfx.spawnGateEmbers({ x: camp.x + Math.sin(yaw) * 2.55, z: camp.z + Math.cos(yaw) * 2.55 });
      }
      vis.labelObj.visible = !camp.destroyed;
      vis.intactGroup.scale.y = camp.captured ? 1 : 1 + camp.hitFlash * 0.018;
      if (!camp.destroyed && !camp.captured && camp.hitFlash > 0.78 && this.frameNo % 3 === 0) {
        this.spawnHitSparks(camp.x, 1.4, camp.z, 0xff9a38, 3);
      } else if (!camp.destroyed && !camp.captured && camp.hp / Math.max(1, camp.maxHp) < 0.45 && this.frameNo % 15 === 0 && this.dustPuffs.length < 34) {
        this.spawnHitSparks(camp.x + (Math.random() - 0.5) * 1.6, 2.1, camp.z + (Math.random() - 0.5) * 1.6, 0xff7028, 1);
      }
      if (vis.occupation.visible !== camp.captured) {
        vis.occupation.visible = camp.captured;
        vis.hoistTimer = camp.captured ? 0 : -1;
        for (const flag of vis.flags) flag.visible = !camp.captured;
        if (vis.defendersGroup) vis.defendersGroup.visible = !camp.captured;
        if (camp.captured) {
          this.spawnHitSparks(camp.x, 2.2, camp.z, 0xffe066, 8);
          this.spawnHitSparks(camp.x, 1.5, camp.z, 0xff7a30, 6);
          this.spawnScorchMark(camp.x, camp.z, 3.4);
          const conquestBeam = new THREE.Mesh(
            new THREE.CylinderGeometry(1.35, 2.25, 9.2, 18, 1, true),
            new THREE.MeshBasicMaterial({
              color: 0xffd966, transparent: true, opacity: 0.62,
              depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending
            })
          );
          conquestBeam.position.set(camp.x, 4.6, camp.z);
          this.scene.add(conquestBeam);
          this.ascensionBeams.push({ mesh: conquestBeam, life: 0, maxLife: 1.05 });
        }
      }
      if (!vis.hasGlb && camp.captured && this.engine.victory && camp.id === focusId) {
        vis.gate.position.y = -1.9 * Math.sin(Math.PI * Math.min(1, vis.hoistTimer / 0.48));
      }
      if (camp.captured) {
        const drop = 2.2 * (1 - easeOutBack(Math.min(1, vis.hoistTimer / 0.85)));
        for (const flag of vis.occupationFlags) flag.position.y = Number(flag.userData.targetY) - drop;
        vis.hoistTimer = Math.min(0.9, vis.hoistTimer + realDt);
      }
      if (!camp.destroyed) {
        const pct = Math.max(4, Math.round((camp.hp / camp.maxHp) * 100));
        if (vis.lastHpPct !== pct) {
          vis.lastHpPct = pct;
          vis.hpBarEl.style.width = `${pct}%`;
        }
      }
    }

    // 6. Dynamic Units, Coins, Projectiles, Fire Oxen, VFX, Dust, Weather & Popups
    this.soldiers.begin();
    this.syncEnemies(animDt, realDt);
    this.syncAllies();
    for (const [id, motion] of this.soldierMotion) {
      if (motion.lastFrame !== this.frameNo) this.soldierMotion.delete(id);
    }
    for (let i = 0; i < this.engine.enemyCorpses.length; i++) {
      const corpse = this.engine.enemyCorpses[i];
      if (!Number.isFinite(corpse.diedAt)) continue;
      if (this.corpseTimes[i] !== corpse.diedAt) {
        this.corpseTimes[i] = corpse.diedAt;
        this.corpseAges[i] = 0;
        if (corpse.archetype === 'boss') {
          this.spawnHitSparks(corpse.x, 1.8, corpse.z, 0xffe46b, 8);
          this.spawnHitSparks(corpse.x, 1.2, corpse.z, 0xff5a36, 6);
          const bossBeam = new THREE.Mesh(
            new THREE.CylinderGeometry(1.15, 1.9, 8.6, 18, 1, true),
            new THREE.MeshBasicMaterial({
              color: 0xffd25a, transparent: true, opacity: 0.64,
              depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending
            })
          );
          bossBeam.position.set(corpse.x, 4.3, corpse.z);
          this.scene.add(bossBeam);
          this.ascensionBeams.push({ mesh: bossBeam, life: 0, maxLife: 0.96 });
        } else if (this.dustPuffs.length < 36) {
          this.spawnHitSparks(corpse.x, 0.85, corpse.z, 0xffd67c, 2);
        }
      }
      const progress = this.corpseAges[i] / DEATH_TOPPLE_SECONDS;
      if (progress >= 1) continue;
      this.corpseAges[i] += realDt;
      // Never morph large units (boss/chariot/ram/siege_tower) into regular foot soldier corpses!
      if (!isRegularSoldier(corpse.archetype)) continue;
      const ground = getBridgeSurfaceHeight(this.engine.waterNav, corpse.x, corpse.z);
      this.soldiers.add(corpse.archetype, clampEnemyHostileColor(corpse.color), corpse.x, ground - 0.36 * progress ** 2, corpse.z,
        corpse.yaw, 0, 1 - progress ** 2, THREE.MathUtils.degToRad(-85) * (1 - (1 - progress) ** 2));
    }
    this.soldiers.finish();
    if (this.unitBlobShadows.count) {
      const matrices = this.unitBlobShadows.instanceMatrix;
      matrices.addUpdateRange(0, this.unitBlobShadows.count * 16);
      matrices.needsUpdate = true;
    }
    this.unitFactionRings.visible = this.unitFactionRings.count > 0;
    if (this.unitFactionRings.count) {
      const rMat = this.unitFactionRings.instanceMatrix;
      rMat.addUpdateRange(0, this.unitFactionRings.count * 16);
      rMat.needsUpdate = true;
      const rCol = this.unitFactionRings.instanceColor!;
      rCol.addUpdateRange(0, this.unitFactionRings.count * 3);
      rCol.needsUpdate = true;
    }
    this.emitHearths(this.animatedSceneProps, t);
    this.syncCoins(t);
    this.syncProjectiles();
    this.syncFireOxen();
    this.syncVfx();
    this.syncChests(t);
    for (const barrel of this.engine.oilBarrels) {
      const visual = this.barrelVisuals.get(barrel.id);
      if (!visual) continue;
      if (barrel.detonated) {
        visual.root.removeFromParent();
        clearScenePropGroup(visual.root);
        this.barrelVisuals.delete(barrel.id);
        continue;
      }
      const nearEnemy = this.engine.enemies.some(e => e.hp > 0 && Math.hypot(e.x - barrel.x, e.z - barrel.z) <= 5.5);
      const pulse = (1 + Math.sin(t * (barrel.fuseTimer !== null ? 21 : nearEnemy ? 11 : 5))) * 0.5;
      visual.ring.material.color.setHex(barrel.fuseTimer !== null ? 0xffcb6b : nearEnemy ? 0xff4c24 : 0xff773e);
      visual.ring.material.opacity = (nearEnemy ? 0.48 : 0.32) + pulse * 0.42;
      visual.root.scale.setScalar(nearEnemy || barrel.fuseTimer !== null ? 1 + pulse * 0.09 : 1);
      visual.spark.scale.setScalar(0.75 + pulse * 0.55);
      visual.fuseHalo.scale.setScalar(0.66 + pulse * (barrel.fuseTimer === null ? 0.28 : 0.68));
      visual.spark.rotation.y = t * 5;
      if (nearEnemy && this.frameNo % 18 === 0 && this.dustPuffs.length < 32) {
        this.spawnHitSparks(barrel.x, 1.25, barrel.z, 0xff8c32, 1);
      }
    }
    this.syncAutoRoute(t);
    this.syncManualMarkers(t);
    this.updateJuice(animDt);
    // Animate 3D wave-prep invasion chevrons & Lv.3 tower ascension light pillars
    const showInvasion = (!this.engine.waveActive && this.engine.hasUpcomingWave && !this.engine.preBattleBriefingHold)
      || this.engine.activeBoss !== null;
    for (const item of this.invasionChevrons) {
      const camp = this.engine.camps.find(c => c.id === item.campId);
      const active = showInvasion && !!camp && !camp.destroyed && !camp.captured;
      item.mesh.visible = active;
      if (active) {
        const wave = 0.5 + 0.5 * Math.sin(t * 7.2 - item.phase);
        item.mesh.material.opacity = 0.22 + wave * 0.62;
        item.mesh.scale.setScalar(0.88 + wave * 0.24);
      }
    }
    for (let i = this.ascensionBeams.length - 1; i >= 0; i--) {
      const beam = this.ascensionBeams[i];
      beam.life += realDt;
      if (beam.life >= beam.maxLife) {
        beam.mesh.removeFromParent();
        beam.mesh.geometry.dispose();
        beam.mesh.material.dispose();
        this.ascensionBeams.splice(i, 1);
        continue;
      }
      const u = beam.life / beam.maxLife;
      beam.mesh.scale.set(1 + u * 0.45, 1 + u * 0.25, 1 + u * 0.45);
      beam.mesh.material.opacity = 0.56 * (1 - u) * (1 - u);
    }
    for (let i = this.scorchMarks.length - 1; i >= 0; i--) {
      const mark = this.scorchMarks[i];
      mark.life += realDt;
      if (mark.life >= mark.maxLife) {
        mark.mesh.removeFromParent();
        this.scorchPool.push(mark.mesh);
        this.scorchMarks.splice(i, 1);
        continue;
      }
      const u = mark.life / mark.maxLife;
      mark.mesh.material.opacity = 0.58 * Math.min(1, (1 - u) * 2.2);
    }
    this.updateWeather(animDt, t);

    this.contactBatch?.update();
    this.haloBatches.forEach(batch => batch.update());
    this.flameBatches.forEach(batch => batch.update());
    this.campBatch?.update();
    this.heroModel?.batches?.update();
    try {
      this.renderer.render(this.scene, activeCamera);
    } finally {
      for (const [mesh, material] of this.flashedMeshes) mesh.material = material;
      this.flashedMeshes.clear();
    }
    this.syncShouts(now, activeCamera);
    // WebGL already updated the world matrices. Only new/moved shout anchors need an update.
    this.scene.matrixWorldAutoUpdate = false;
    try {
      this.labelRenderer.render(this.scene, activeCamera);
    } finally {
      this.scene.matrixWorldAutoUpdate = true;
    }
    if (padDrawer && selectedPadObj && !padDrawer.classList.contains('hidden')) {
      const visual = this.padVisuals.get(selectedPadObj.id);
      if (visual) {
        const ndc = this.drawerPosition.setFromMatrixPosition(visual.labelObj.matrixWorld).project(activeCamera);
        const { clientWidth: width, clientHeight: height } = this.container;
        const x = (ndc.x + 1) * width / 2;
        const y = (1 - ndc.y) * height / 2;
        const panelWidth = padDrawer.offsetWidth;
        const panelHeight = padDrawer.offsetHeight;
        const side = x + 70 + panelWidth < width - 8 ? x + 70 : x - 70 - panelWidth;
        const fitsBeside = side >= 8 && side + panelWidth <= width - 8;
        const left = THREE.MathUtils.clamp(fitsBeside ? side : x - panelWidth / 2, 8, width - panelWidth - 8);
        const top = THREE.MathUtils.clamp(
          fitsBeside ? y - panelHeight / 2 : y - panelHeight - 20,
          78, Math.max(78, height - panelHeight - 112)
        );
        padDrawer.style.setProperty('--drawer-left', left + 'px');
        padDrawer.style.setProperty('--drawer-top', top + 'px');
      }
    }
    this.clipWorldLabels(now, activeCamera);
  }

  private clipWorldLabels(now: number, camera: THREE.Camera): void {
    const bounds = this.labelBounds;
    const local = (rect: DOMRect): ScreenRect => ({
      left: rect.left - bounds.left, right: rect.right - bounds.left,
      top: rect.top - bounds.top, bottom: rect.bottom - bounds.top
    });
    const measure = now >= bounds.nextMeasure;
    if (measure) {
      const { left, top, width, height } = this.container.getBoundingClientRect();
      Object.assign(bounds, { left, top, width, height, nextMeasure: now + 100 });
      bounds.obstacles = this.labelObstacles.flatMap(element => {
        if (!isElementVisible(element)) return [];
        const box = local(element.getBoundingClientRect());
        return box.right > box.left && box.bottom > box.top ? [box] : [];
      });
    }

    const occupied = bounds.obstacles.slice();
    const decisions: { element: HTMLElement; hidden: boolean }[] = [];
    const overlaps = (box: ScreenRect) => occupied.some(other =>
      box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top);
    const viewW = Math.max(300, bounds.width);
    const viewH = Math.max(300, bounds.height);
    const place = (visual: { labelObj: CSS2DObject } | undefined) => {
      if (!visual) return;
      const { labelObj } = visual;
      const { element, center } = labelObj;
      if (!labelObj.visible || element.style.display === 'none') return;
      let size = this.labelSizes.get(element);
      const text = element.textContent ?? '';
      if (!size || size.text !== text || size.className !== element.className || measure) {
        size = { width: element.offsetWidth, height: element.offsetHeight, text, className: element.className };
        this.labelSizes.set(element, size);
      }
      const ndc = this.tmpPos.setFromMatrixPosition(labelObj.matrixWorld).project(camera);
      if (ndc.z < -1 || ndc.z > 1) {
        decisions.push({ element, hidden: true });
        return;
      }
      const left = (ndc.x + 1) * viewW / 2 - size.width * center.x - 2;
      const top = (1 - ndc.y) * viewH / 2 - size.height * center.y - 2;
      const box = { left, top, right: left + size.width + 4, bottom: top + size.height + 4 };
      const hidden = left < 0 || top < 0 || box.right > bounds.width || box.bottom > bounds.height ||
        overlaps(box);
      decisions.push({ element, hidden });
      if (!hidden) occupied.push(box);
    };
    for (const visual of this.campVisuals.values()) place(visual);
    for (let i = this.shoutBubbles.length - 1; i >= 0; i--) {
      const { label } = this.shoutBubbles[i];
      if (!label.visible || label.element.style.display === 'none') continue;
      const ndc = this.tmpPos.setFromMatrixPosition(label.matrixWorld).project(camera);
      if (ndc.z < -1 || ndc.z > 1) {
        decisions.push({ element: label.element, hidden: true });
        continue;
      }
      const box = local(label.element.getBoundingClientRect());
      const hidden = overlaps(box);
      decisions.push({ element: label.element, hidden });
      if (!hidden) occupied.push(box);
    }
    // Clip floating combat/coin popups against behind-camera frustum & top/bottom HUD safe bounds
    let safeTop = 48;
    let safeBottom = Math.max(120, viewH - 76);
    for (const obs of bounds.obstacles) {
      if (obs.top < viewH * 0.35 && obs.bottom > safeTop && obs.right - obs.left > viewW * 0.25) {
        safeTop = Math.min(viewH * 0.35, Math.max(safeTop, obs.bottom));
      }
      if (obs.bottom > viewH * 0.65 && obs.top < safeBottom && obs.right - obs.left > viewW * 0.25) {
        safeBottom = Math.max(viewH * 0.65, Math.min(safeBottom, obs.top));
      }
    }
    for (const popup of this.popups) {
      const ndc = this.tmpPos.setFromMatrixPosition(popup.obj.matrixWorld).project(camera);
      const sx = (ndc.x + 1) * viewW * 0.5;
      const sy = (1 - ndc.y) * viewH * 0.5;
      const clipped = ndc.z < -1 || ndc.z > 1 || sx < 8 || sx > viewW - 8 || sy < safeTop || sy > safeBottom;
      decisions.push({ element: popup.el, hidden: clipped });
    }
    for (const { element, hidden } of decisions) element.toggleAttribute('data-hud-clipped', hidden);
  }

  private emitHearths(items: AnimatedSceneProp[], t: number): void {
    for (const { object, hearth, phase } of items) {
      if (!hearth || t < hearth.nextPuff) continue;
      let visible = true;
      for (let parent: THREE.Object3D | null = object; parent; parent = parent.parent) {
        if (!parent.visible) {
          visible = false;
          break;
        }
      }
      if (!visible) continue;
      hearth.nextPuff = t + 0.84 + Math.sin(t * 0.6 + phase) * 0.22;
      const at = object.getWorldPosition(this.hearthPosition);
      this.siegeVfx.spawnHearth({ x: at.x, y: at.y + hearth.size * 0.46, z: at.z }, hearth.size);
    }
  }

  private addUnitBlob(root: THREE.Object3D, kind: string, ground = root.position.y): void {
    let mesh = this.unitBlobShadows;
    if (mesh.count === mesh.instanceMatrix.count) {
      const larger = new THREE.InstancedMesh(mesh.geometry, mesh.material, mesh.instanceMatrix.count * 2);
      (larger.instanceMatrix.array as Float32Array).set(mesh.instanceMatrix.array);
      larger.count = mesh.count;
      larger.frustumCulled = false;
      larger.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.removeFromParent();
      mesh.dispose();
      this.scene.add(larger);
      this.unitBlobShadows = mesh = larger;
    }
    const [width, depth] = UNIT_SHADOW_SIZES[kind] ?? INFANTRY_SHADOW;
    this.tmpPos.set(root.position.x, ground + 0.032, root.position.z);
    this.tmpQuat.setFromEuler(this.tmpEuler.set(0, root.rotation.y, 0));
    this.tmpScale.set(width, 1, depth);
    this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
    mesh.setMatrixAt(mesh.count++, this.tmpMat);
  }

  private addUnitFactionRing(x: number, ground: number, z: number, radius: number, hexColor: number): void {
    let mesh = this.unitFactionRings;
    if (mesh.count === mesh.instanceMatrix.count) {
      const larger = new THREE.InstancedMesh(mesh.geometry, mesh.material, mesh.instanceMatrix.count * 2);
      (larger.instanceMatrix.array as Float32Array).set(mesh.instanceMatrix.array);
      larger.setColorAt(0, this.factionRingColor);
      (larger.instanceColor!.array as Float32Array).set(mesh.instanceColor!.array);
      larger.count = mesh.count;
      larger.frustumCulled = false;
      larger.renderOrder = 1;
      larger.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      larger.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      mesh.removeFromParent();
      mesh.dispose();
      this.scene.add(larger);
      this.unitFactionRings = mesh = larger;
    }
    this.tmpPos.set(x, ground + 0.046, z);
    this.tmpQuat.identity();
    this.tmpScale.set(radius, 1, radius);
    this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
    const idx = mesh.count++;
    mesh.setMatrixAt(idx, this.tmpMat);
    mesh.setColorAt(idx, this.factionRingColor.setHex(hexColor));
  }

  private syncCaravans(t: number): void {
    const present = new Set<number>();
    for (const caravan of this.engine.taxCaravans) {
      present.add(caravan.id);
      let rig = this.caravanVisuals.get(caravan.id);
      if (!rig) {
        rig = buildTaxCaravan3D();
        this.caravanVisuals.set(caravan.id, rig);
        this.scene.add(rig.root);
      }
      rig.root.position.set(caravan.x, 0.14 + getBridgeSurfaceHeight(this.engine.waterNav, caravan.x, caravan.z), caravan.z);
      rig.root.rotation.y = caravan.yaw;
      this.addUnitBlob(rig.root, 'caravan', rig.root.position.y - 0.14);
      rig.pennant.rotation.set(0, Math.sin(t * 17 + caravan.id) * 0.42, Math.cos(t * 13 + caravan.id) * 0.09);
      for (const wheel of rig.wheels) wheel.rotation.z = caravan.progress * -95;
      rig.horseLegs.forEach((leg, i) => { leg.rotation.x = Math.sin(t * 15 + i * 1.8) * 0.43; });
      if ((this.frameNo + caravan.id) % 14 === 0 && this.dustPuffs.length < 34) {
        this.spawnHitSparks(caravan.x, 0.55, caravan.z, 0xffe078, 1);
      }
    }
    for (const [id, rig] of this.caravanVisuals) {
      if (present.has(id)) continue;
      rig.root.removeFromParent();
      clearScenePropGroup(rig.root);
      this.caravanVisuals.delete(id);
    }
  }

  private syncShouts(now: number, camera: THREE.Camera): void {
    for (const event of this.engine.consumeShoutEvents()) {
      while (this.shoutBubbles.length >= 2) this.shoutBubbles.shift()?.label.removeFromParent();
      const element = document.createElement('div');
      const isBossShout = event.bossId !== undefined;
      element.className = isBossShout ? 'world-shout-bubble boss-shout' : 'world-shout-bubble';
      if (isBossShout) {
        element.style.background = 'linear-gradient(135deg, rgba(64, 12, 24, 0.94), rgba(34, 8, 22, 0.96))';
        element.style.borderColor = 'rgba(229, 43, 63, 0.85)';
        element.style.color = '#ffd6dc';
      }
      element.textContent = event.text;
      const label = new CSS2DObject(element);
      label.center.set(0.5, 1);
      this.scene.add(label);
      this.shoutBubbles.push({ label, event, bornAt: now });
    }
    if (!this.shoutBubbles.length) return;
    // Reuse cached labelBounds instead of triggering two forced DOM reflows per frame!
    const width = Math.max(300, this.labelBounds.width || this.viewport.width || 390);
    const viewHeight = Math.max(300, this.labelBounds.height || this.viewport.height || 700);
    let padTop = 58;
    for (const obs of this.labelBounds.obstacles) {
      if (obs.top < viewHeight * 0.28 && obs.right - obs.left > width * 0.25) {
        padTop = Math.max(padTop, obs.bottom + 7);
      }
    }
    let newerBounds: { x: number; y: number; width: number; height: number } | undefined;
    for (let i = this.shoutBubbles.length - 1; i >= 0; i--) {
      const { label, event, bornAt } = this.shoutBubbles[i];
      const enemy = event.bossId === undefined ? undefined : this.engine.enemies.find(e => e.id === event.bossId && e.hp > 0);
      if (now - bornAt >= 2400 || (event.bossId !== undefined && !enemy)) {
        label.removeFromParent();
        this.shoutBubbles.splice(i, 1);
        continue;
      }
      const other = this.shoutBubbles[i - 1]?.event;
      const stacked = other && other.bossId === event.bossId;
      // Anchor hero shouts to smoothed 60fps heroVisX/heroVisZ and Boss shouts to smoothed visual position!
      let ax: number;
      let az: number;
      let height: number;
      if (enemy) {
        const enemyVis = this.enemyVisuals.get(enemy.id);
        ax = enemyVis ? enemyVis.lastX : enemy.x;
        az = enemyVis ? enemyVis.lastZ : enemy.z;
        height = enemyVis?.model?.skinned ? 4.85 : 4.0;
      } else {
        ax = this.heroVisX;
        az = this.heroVisZ;
        height = (this.mountedHero?.root.position.y ?? this.engine.hero.y) + 4.05;
      }
      label.position.set(ax, height + (stacked ? 1.15 : 0), az);
      label.updateMatrixWorld();
      const projected = this.tmpPos.copy(label.position).project(camera);
      label.visible = projected.z >= -1 && projected.z <= 1 && Math.abs(projected.x) < 1.15 && Math.abs(projected.y) < 1.15;
      if (!label.visible) continue;
      const rawX = (projected.x + 1) * 0.5 * width;
      const rawY = (1 - projected.y) * 0.5 * viewHeight;
      let cachedSize = this.labelSizes.get(label.element);
      if (!cachedSize || cachedSize.width <= 0) {
        cachedSize = {
          width: label.element.offsetWidth || Math.min(width * 0.58, 200),
          height: label.element.offsetHeight || 29,
          text: event.text,
          className: label.element.className
        };
        this.labelSizes.set(label.element, cachedSize);
      }
      const bubbleWidth = cachedSize.width;
      const bubbleHeight = cachedSize.height;
      const safeX = THREE.MathUtils.clamp(rawX, bubbleWidth / 2 + 4, width - bubbleWidth / 2 - 4);
      let safeY = THREE.MathUtils.clamp(rawY, padTop + bubbleHeight, viewHeight - 4);
      if (newerBounds && Math.abs(safeX - newerBounds.x) < (bubbleWidth + newerBounds.width) / 2 + 4 &&
        safeY > newerBounds.y - newerBounds.height - 5 && safeY - bubbleHeight < newerBounds.y + 5) {
        const above = newerBounds.y - newerBounds.height - 6;
        safeY = above - bubbleHeight >= padTop ? above : newerBounds.y + bubbleHeight + 6;
      }
      label.element.style.marginLeft = `${safeX - rawX}px`;
      label.element.style.marginTop = `${safeY - rawY}px`;
      newerBounds = { x: safeX, y: safeY, width: bubbleWidth, height: bubbleHeight };
      label.element.style.opacity = String(Math.min(1, (2400 - (now - bornAt)) / 480));
    }
  }

  private updateJuice(dt: number): void {
    // 1. Soft expanding ground dust puffs
    for (let i = this.dustPuffs.length - 1; i >= 0; i--) {
      const p = this.dustPuffs[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        this.dustPool.push(p.mesh);
        this.dustPuffs.splice(i, 1);
        continue;
      }
      const k = p.life / p.maxLife;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.scale.setScalar(0.85 + k * 1.15);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.56 * (1 - k);
    }

    // 2. Decoupled crisp ballistic hit sparks (shrink-and-fall with gravity = -12, single Additive InstancedMesh!)
    let sparkCount = 0;
    for (let i = this.hitSparks.length - 1; i >= 0; i--) {
      const s = this.hitSparks[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.hitSparks.splice(i, 1);
        continue;
      }
      s.vy -= 12 * dt;
      s.x += s.vx * dt;
      s.y = Math.max(0.05, s.y + s.vy * dt);
      s.z += s.vz * dt;
      const k = s.life / s.maxLife;
      const scale = THREE.MathUtils.lerp(s.baseScale, s.endScale, k);
      const brightness = s.baseOpacity * (1 - k * k);
      this.tmpPos.set(s.x, s.y, s.z);
      this.sparkDir.set(s.vx, s.vy, s.vz);
      const speedLen = this.sparkDir.length();
      if (speedLen > 0.01) {
        this.sparkDir.divideScalar(speedLen);
        this.tmpQuat.setFromUnitVectors(this.sparkUp, this.sparkDir);
      } else {
        this.tmpQuat.identity();
      }
      const stretch = 1 + Math.min(1.6, speedLen * 0.22);
      this.tmpScale.set(scale, scale * stretch, scale);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.sparkMesh.setMatrixAt(sparkCount, this.tmpMat);
      this.sparkMesh.setColorAt(sparkCount, this.sparkColor.setHex(s.colorHex).multiplyScalar(brightness));
      sparkCount++;
    }
    this.sparkMesh.count = sparkCount;
    this.sparkMesh.visible = sparkCount > 0;
    if (sparkCount > 0) {
      this.sparkMesh.instanceMatrix.needsUpdate = true;
      this.sparkMesh.instanceColor!.needsUpdate = true;
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.life += dt;
      const damageHidden = !this.engine.meta.settings.showDamageNumbers &&
        (p.el.classList.contains('dmg') || p.el.classList.contains('crit'));
      if (p.life >= p.maxLife || damageHidden) {
        p.el.remove();
        this.scene.remove(p.obj);
        this.popups.splice(i, 1);
        continue;
      }
      const k = p.life / p.maxLife;
      p.y += dt * 1.5;
      p.obj.position.set(p.x, p.y, p.z);
      p.el.style.opacity = String(Math.max(0, 1 - k * k));
    }
  }

  private animateUnit(vis: MovingUnitVisual, x: number, z: number, yaw: number) {
    const rawDist = Math.hypot(x - vis.lastX, z - vis.lastZ);
    const follow = rawDist > 6 ? 1 : 1 - Math.exp(-this.lastRenderRealDt * 14);
    const prevX = vis.lastX;
    const prevZ = vis.lastZ;
    vis.lastX += (x - vis.lastX) * follow;
    vis.lastZ += (z - vis.lastZ) * follow;
    const distance = Math.hypot(vis.lastX - prevX, vis.lastZ - prevZ);
    vis.stride += distance * 5.2;
    const { root, body, legs, wheels, flags } = vis.rig;
    root.position.set(vis.lastX, getBridgeSurfaceHeight(this.engine.waterNav, vis.lastX, vis.lastZ), vis.lastZ);
    const dYaw = Math.atan2(Math.sin(yaw - root.rotation.y), Math.cos(yaw - root.rotation.y));
    root.rotation.y += dYaw * follow;
    const speed = distance / Math.max(0.004, this.lastRenderRealDt);
    const moveBlend = THREE.MathUtils.clamp((speed - 0.12) / 1.4, 0, 1);
    body.position.y = wheels.length === 0 ? Math.abs(Math.sin(vis.stride)) * 0.06 * moveBlend : 0;
    for (let i = 0; i < legs.length; i++) {
      const phase = (i % 2 === Math.floor(i / 2) % 2) ? 1 : -1;
      legs[i].rotation.x = Math.sin(vis.stride) * phase * 0.52 * moveBlend;
    }
    for (const wheel of wheels) wheel.rotation.z -= distance * 2.05;
    for (let i = 0; i < flags.length; i++) flags[i].rotation.y = Math.sin(this.lastRenderTime * 0.006 + i) * 0.28;
    return distance;
  }

  private syncEnemies(animDt: number, realDt: number): void {
    const alive = new Set<number>();
    for (const e of this.engine.enemies) {
      if (e.hp <= 0) continue;
      const boss = e.archetype === 'boss' || e.isBoss === true;
      if (!boss && !e.supplyConvoy && isRegularSoldier(e.archetype)) {
        // Lock enemies into cool cobalt/teal/indigo/purple hostile spectrum so they never collide with friendly troops
        const enemyColor = e.charmTimer > 0 ? 0xa36bc3 : clampEnemyHostileColor(e.color);
        this.addRegularSoldier(e.archetype, enemyColor, e, e.charmTimer > 0 ? 0xc874ff : 0x4ca8ff);
        continue;
      }
      alive.add(e.id);
      let vis = this.enemyVisuals.get(e.id);
      if (!vis) {
        const convoy = e.supplyConvoy ? buildTaxCaravan3D('粮', 0xa25727) : undefined;
        const unitTint = boss ? 0x3e1759 : clampEnemyHostileColor(e.color);
        const rig = convoy
          ? { root: convoy.root, body: convoy.root, flags: [convoy.pennant], wheels: convoy.wheels, legs: convoy.horseLegs }
          : buildWarringUnit(boss ? 'boss' : e.archetype, unitTint, factionGlyph(e.factionShort));
        const meter = new THREE.Group();
        meter.position.y = boss ? 4.25 : e.archetype === 'chariot' || e.archetype === 'cavalry' ? 2.25 : 1.87;
        const width = boss ? 1.65 : 0.94;
        const background = new THREE.Mesh(new THREE.BoxGeometry(width + 0.06, 0.12, 0.06),
          new THREE.MeshBasicMaterial({ color: 0x160c14 }));
        const hpBar = new THREE.Mesh(new THREE.BoxGeometry(width, 0.075, 0.075),
          new THREE.MeshBasicMaterial({ color: boss ? 0xe52b3f : 0xf47858 }));
        meter.add(background, hpBar);
        rig.root.add(meter);
        let aura: EnemyVisual['aura'];
        if (boss) {
          const ring = new THREE.RingGeometry(1.12, 1.32, 48, 3);
          const positions = ring.attributes.position;
          const colors = new Float32Array(positions.count * 3);
          const color = new THREE.Color();
          for (let i = 0; i < positions.count; i++) {
            const radius = Math.hypot(positions.getX(i), positions.getY(i));
            const edge = THREE.MathUtils.smoothstep(radius, 1.24, 1.32);
            color.copy(bossDarkCrimson).lerp(bossViolet, edge).toArray(colors, i * 3);
          }
          ring.setAttribute('color', new THREE.BufferAttribute(colors, 3));
          aura = new THREE.Mesh(ring,
            new THREE.MeshBasicMaterial({
              vertexColors: true, transparent: true, blending: THREE.AdditiveBlending,
              depthWrite: false, toneMapped: false
            }));
          aura.name = 'boss-authority-ring';
          aura.rotation.x = -Math.PI / 2;
          aura.position.y = 0.045;
          rig.root.add(aura);
          // Hostile royal-purple & obsidian Enemy Boss War Standard (never Qin red-gold!)
          const pole = new THREE.Mesh(
            new THREE.CylinderGeometry(0.042, 0.052, 3.65, 6),
            new THREE.MeshStandardMaterial({ color: 0x4e485c, metalness: 0.62, roughness: 0.34 })
          );
          pole.position.set(-0.55, 2.05, -0.42);
          pole.userData.bossStandard = true;
          const pennant = new THREE.Mesh(
            new THREE.BoxGeometry(0.05, 1.15, 0.82),
            new THREE.MeshStandardMaterial({ color: 0x3e1759, emissive: 0x26093d, emissiveIntensity: 0.55, roughness: 0.52 })
          );
          pennant.position.set(-0.55, 3.15, -0.84);
          pennant.userData.bossStandard = true;
          const finial = new THREE.Mesh(
            new THREE.ConeGeometry(0.11, 0.30, 5),
            new THREE.MeshStandardMaterial({ color: 0xd6b8ff, emissive: 0x6b2c99, emissiveIntensity: 0.42, metalness: 0.68, roughness: 0.24 })
          );
          finial.position.set(-0.55, 3.98, -0.42);
          finial.userData.bossStandard = true;
          rig.root.add(pole, pennant, finial);
          rig.flags.push(pennant);
        }
        this.scene.add(rig.root);
        vis = { rig, meter, hpBar, aura, lastX: e.x, lastZ: e.z, stride: e.id, damageCount: 0, flashUntil: 0 };
        this.enemyVisuals.set(e.id, vis);
        if (boss && typeof window !== 'undefined') void this.loadBossModel(e.id, vis).catch(() => {});
      }
      const distance = this.animateCrowdedUnit(vis, e);
      if (vis.model?.animation) {
        const swing = e.attackCd > 0.8 && e.attackCd > vis.model.lastAttack + 0.05;
        vis.model.animation.update(animDt, distance / (realDt * 2), swing, vis.model.skinned ? 0.56 : 0.48);
        vis.model.lastAttack = e.attackCd;
      } else if (vis.model && !vis.model.skinned && vis.model.cloak && vis.model.arm) {
        const { legs, cloak, arm } = vis.model;
        legs.forEach((leg, i) => { leg.rotation.x = Math.sin(vis.stride) * (i % 3 ? -0.5 : 0.5); });
        cloak.rotation.x = 0.19 + Math.sin(this.engine.time * 11) * 0.09;
        arm.rotation.x = Math.sin(this.engine.time * 5 + e.id) * 0.35 - e.hitFlash * 0.5;
      }
      vis.model?.batches?.update();
      this.addUnitBlob(vis.rig.root, e.archetype);
      // Hostile ground faction rings for Boss, chariots, rams & siege units
      const ringRadius = boss ? 2.15 : e.archetype === 'ram' ? 2.05 : 1.85;
      const ringColor = e.charmTimer > 0 ? 0xc874ff : boss ? 0xd92654 : 0x4ca8ff;
      this.addUnitFactionRing(vis.rig.root.position.x, vis.rig.root.position.y, vis.rig.root.position.z, ringRadius, ringColor);

      const damageCount = e.damageCount ?? 0;
      if (damageCount !== vis.damageCount) {
        vis.damageCount = damageCount;
        vis.flashUntil = this.lastRenderTime + 85;
      }
      const flashing = this.lastRenderTime < vis.flashUntil;
      if (vis.bossBodyMaterials && vis.bossBodyMaterials.length > 0) {
        // Pulse Boss's own cloned body materials (zero shader recompile, skips war banner!)
        for (const entry of vis.bossBodyMaterials) {
          if (flashing) {
            entry.mat.emissive.setHex(0xffe0c2);
            entry.mat.emissiveIntensity = 1.45;
          } else {
            entry.mat.emissive.setHex(entry.baseEmissive);
            entry.mat.emissiveIntensity = entry.baseIntensity;
          }
        }
      } else if (flashing) {
        vis.rig.root.traverse(object => {
          if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.MeshStandardMaterial)) return;
          if (object.userData.bossStandard || object.name === 'flag-textile') return;
          this.flashedMeshes.set(object, object.material);
          object.material = this.flashMaterial;
        });
      }
      vis.meter.visible = (boss && e.hp < e.maxHp) || e.hitFlash > 0.03 || e.charmTimer > 0;
      if (vis.meter.visible) {
        vis.meter.lookAt(this.activeCamera.position);
      }
      vis.hpBar.scale.x = Math.max(0.04, e.hp / e.maxHp);
      (vis.hpBar.material as THREE.MeshBasicMaterial).color.setHex(e.charmTimer > 0 ? 0xc586ff : boss ? 0xe52b3f : 0xf47858);
      if (vis.aura) {
        const pulse = 0.5 + Math.sin(this.lastRenderTime * 0.004 + e.id) * 0.5;
        vis.aura.scale.setScalar(1 + pulse * 0.09);
        vis.aura.material.opacity = 0.58 + pulse * 0.30;
      }
    }

    for (const [id, vis] of this.enemyVisuals) {
      if (alive.has(id)) continue;
      // Keep large enemy visuals alive briefly for a proper topple/dissolve animation instead of popping into a tiny soldier!
      vis.meter.visible = false;
      if (vis.aura) vis.aura.visible = false;
      if (vis.bossBodyMaterials) {
        for (const entry of vis.bossBodyMaterials) {
          entry.mat.emissive.setHex(entry.baseEmissive);
          entry.mat.emissiveIntensity = entry.baseIntensity;
        }
      }
      this.dyingLargeEnemies.set(id, {
        vis,
        age: 0,
        maxAge: DEATH_TOPPLE_SECONDS,
        groundY: vis.rig.root.position.y,
        startYaw: vis.rig.root.rotation.y
      });
      this.enemyVisuals.delete(id);
    }

    for (const [id, dying] of this.dyingLargeEnemies) {
      dying.age += realDt;
      const u = Math.min(1, dying.age / dying.maxAge);
      if (u >= 1) {
        dying.vis.model?.animation?.dispose();
        dying.vis.model?.batches?.dispose();
        dying.vis.rig.root.removeFromParent();
        clearScenePropGroup(dying.vis.rig.root);
        this.dyingLargeEnemies.delete(id);
        continue;
      }
      const easeOut = 1 - (1 - u) * (1 - u);
      dying.vis.rig.root.rotation.set(THREE.MathUtils.degToRad(-72) * easeOut, dying.startYaw, 0, 'YXZ');
      dying.vis.rig.root.position.y = dying.groundY - 0.65 * u * u;
      dying.vis.rig.root.scale.setScalar(Math.max(0.05, 1 - u * u * 0.85));
    }
  }

  private syncAllies(): void {
    const alive = new Set<number>();
    const genId = this.engine.generalId;
    // Subtly reflect chosen general's faction while keeping warm friendly readability vs cool enemy palette
    const baseAllyColor = genId === 'sunbin' ? 0xd45b24 : genId === 'limu' ? 0x269984 : 0xb82222;
    const eliteAllyColor = genId === 'sunbin' ? 0xe67e22 : genId === 'limu' ? 0x2fb89a : 0xd92626;
    for (const a of this.engine.allies) {
      const aegis = this.engine.activeSynergies.has('imperial_aegis') && this.engine.isBarracksTroop(a);
      if (isRegularSoldier(a.unitClass)) {
        const feasting = this.engine.armyFeastTimer > 0;
        const liMuAura = genId === 'limu' && a.unitClass === 'cavalry' &&
          Math.hypot(a.x - this.engine.hero.x, a.z - this.engine.hero.z) <= 9.5;
        const bodyTint = aegis ? 0xd9a236 : (feasting || a.isElite ? eliteAllyColor : liMuAura ? 0x34c2a2 : baseAllyColor);
        const ringTint = aegis ? 0xffe978 : 0xffd05c;
        const ringScale = aegis ? 1.24 : 1.0;
        this.addRegularSoldier(a.unitClass, bodyTint, a, ringTint, ringScale);
        continue;
      }
      alive.add(a.id);
      let vis = this.allyVisuals.get(a.id);
      if (!vis) {
        const rig = buildWarringUnit(a.unitClass, aegis ? 0xd19a43 : a.isElite ? eliteAllyColor : baseAllyColor, genId === 'sunbin' ? '齊' : genId === 'limu' ? '趙' : '秦');
        this.scene.add(rig.root);
        const feastGlow = glowHalo(1.15);
        feastGlow.position.y = 0.38;
        rig.root.add(feastGlow);
        vis = { rig, feastGlow, lastX: a.x, lastZ: a.z, stride: a.id };
        this.allyVisuals.set(a.id, vis);
      }
      this.animateCrowdedUnit(vis, a);
      this.addUnitBlob(vis.rig.root, a.unitClass);
      this.addUnitFactionRing(
        vis.rig.root.position.x,
        vis.rig.root.position.y,
        vis.rig.root.position.z,
        a.unitClass === 'siege_tower' ? 2.1 : a.unitClass === 'siege_ram' ? 2.0 : 1.75,
        aegis ? 0xffe978 : 0xffd05c
      );
      const mountedAura = genId === 'limu' &&
        (a.unitClass === 'cavalry' || a.unitClass === 'chariot') &&
        Math.hypot(a.x - this.engine.hero.x, a.z - this.engine.hero.z) <= 9.5;
      if (mountedAura && !vis.wind) {
        vis.wind = new THREE.Mesh(new THREE.RingGeometry(0.96, 1.07, 28, 1, 0, Math.PI * 1.35),
          new THREE.MeshBasicMaterial({ color: 0x99ecff, opacity: 0.36, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
        vis.wind.position.y = 0.11;
        vis.rig.root.add(vis.wind);
      }
      if (vis.wind) {
        vis.wind.visible = mountedAura;
        vis.wind.rotation.set(-Math.PI / 2, 0, this.engine.time * 3 + a.id);
      }
      vis.feastGlow.visible = aegis || this.engine.armyFeastTimer > 0;
      vis.feastGlow.scale.setScalar(1.18 + Math.sin(this.engine.time * 8 + a.id) * 0.17);
    }
    for (const [id, vis] of this.allyVisuals) {
      if (alive.has(id)) continue;
      vis.rig.root.removeFromParent();
      clearScenePropGroup(vis.rig.root);
      this.allyVisuals.delete(id);
    }
  }

  private crowdedPosition(unit: { id?: number; x: number; z: number; yaw: number; crowdSlot?: number; recoil?: number }) {
    const slot = unit.crowdSlot ?? 0;
    // Use stable unit.id for radial angle so dynamic crowdSlot churn NEVER teleports soldiers 137.5° across the ground!
    const radius = slot <= 0 ? 0 : Math.min(1.85, 0.42 + Math.sqrt(slot) * 0.36);
    const stableId = unit.id ?? slot;
    const angle = (stableId * 2.3999632) % (Math.PI * 2);
    const recoil = unit.recoil ?? 0;
    let x = unit.x + Math.cos(angle) * radius - Math.sin(unit.yaw) * recoil;
    let z = unit.z + Math.sin(angle) * radius - Math.cos(unit.yaw) * recoil;
    // Keep visual troop positions strictly outside Keep masonry & built tower/barracks roofs (zero roof clipping!)
    const keepDist = Math.hypot(x, z);
    if (keepDist < 4.35 && keepDist > 0.01) {
      const push = 4.35 / keepDist;
      x *= push;
      z *= push;
    }
    for (const pad of this.engine.pads) {
      if (!pad.kind) continue;
      const dx = x - pad.x;
      const dz = z - pad.z;
      const d = Math.hypot(dx, dz);
      const minClear = pad.elevation >= 2 ? 2.65 : 2.25;
      if (d < minClear && d > 0.01) {
        const push = minClear / d;
        x = pad.x + dx * push;
        z = pad.z + dz * push;
      }
    }
    const nav = this.engine.waterNav;
    return nav.regions.length ? resolveWaterStep(nav, unit.x, unit.z, x, z) : { x, z };
  }

  private animateCrowdedUnit(
    visual: Parameters<War3DScene['animateUnit']>[0],
    unit: Parameters<War3DScene['crowdedPosition']>[0]
  ): number {
    const { x, z } = this.crowdedPosition(unit);
    return this.animateUnit(visual, x, z, unit.yaw);
  }

  private addRegularSoldier(
    kind: EnemyArchetype | AllyUnitClass, color: number,
    unit: Parameters<War3DScene['crowdedPosition']>[0] & { id: number; hitFlash: number; attackCd?: number },
    ringColor = 0xffd05c,
    ringScale = 1.0
  ): void {
    const { x: tx, z: tz } = this.crowdedPosition(unit);
    const atkCd = unit.attackCd ?? 0;
    const stepDt = this.lastRenderAnimDt;
    let motion = this.soldierMotion.get(unit.id);
    if (!motion) {
      motion = {
        x: tx, z: tz, yaw: unit.yaw,
        walkPhase: (unit.id * 1.73) % (Math.PI * 2),
        moveIntensity: 0,
        lastAttackCd: atkCd,
        attackTimer: 0,
        lastFrame: this.frameNo
      };
      this.soldierMotion.set(unit.id, motion);
    } else {
      const prevX = motion.x;
      const prevZ = motion.z;
      const dist = Math.hypot(tx - prevX, tz - prevZ);
      if (dist > 6.5) {
        motion.x = tx;
        motion.z = tz;
        motion.yaw = unit.yaw;
      } else {
        // Use animDt for position/yaw smoothing so slow-mo never makes soldiers ice-skate!
        const posFollow = 1 - Math.exp(-stepDt * 13);
        const yawFollow = 1 - Math.exp(-stepDt * 15);
        motion.x += (tx - motion.x) * posFollow;
        motion.z += (tz - motion.z) * posFollow;
        const dYaw = Math.atan2(Math.sin(unit.yaw - motion.yaw), Math.cos(unit.yaw - motion.yaw));
        motion.yaw += dYaw * yawFollow;
      }
      if (atkCd > motion.lastAttackCd + 0.14) {
        motion.attackTimer = 0.26;
        if (kind !== 'archer' && kind !== 'mohist_pyro' && this.dustPuffs.length < 36 && (this.frameNo + unit.id) % 2 === 0) {
          this.spawnDust(motion.x + Math.sin(motion.yaw) * 0.72, motion.z + Math.cos(motion.yaw) * 0.72);
        }
      }
      motion.lastAttackCd = atkCd;
      motion.attackTimer = Math.max(0, motion.attackTimer - stepDt);
      const speed = Math.hypot(motion.x - prevX, motion.z - prevZ) / Math.max(0.004, stepDt);
      const targetMove = THREE.MathUtils.clamp((speed - 0.12) / 1.35, 0, 1);
      const moveFollow = 1 - Math.exp(-stepDt * 10);
      motion.moveIntensity += (targetMove - motion.moveIntensity) * moveFollow;
      const cadence = THREE.MathUtils.lerp(1.9, 9.8 + Math.min(4.2, speed * 0.85), motion.moveIntensity);
      motion.walkPhase += stepDt * cadence;
      motion.lastFrame = this.frameNo;
    }
    const ground = getBridgeSurfaceHeight(this.engine.waterNav, motion.x, motion.z);
    const attackPulse = motion.attackTimer > 0 ? 1 - motion.attackTimer / 0.26 : 0;
    const attackType = kind === 'archer' || kind === 'mohist_pyro' ? 1 : 0;
    this.soldiers.add(
      kind, color, motion.x, ground, motion.z, motion.yaw,
      THREE.MathUtils.smoothstep(unit.hitFlash, 0.63, 0.9), 1, 0,
      motion.walkPhase, motion.moveIntensity, attackPulse, attackType
    );
    this.troopShadow.position.set(motion.x, ground, motion.z);
    this.troopShadow.rotation.y = motion.yaw;
    this.addUnitBlob(this.troopShadow, kind);
    this.addUnitFactionRing(motion.x, ground, motion.z, (kind === 'cavalry' ? 1.35 : 0.95) * ringScale, ringColor);
  }

  private syncCoins(t: number): void {
    const count = Math.min(500, this.engine.coins.length);
    this.coinsMesh.count = count;
    for (let i = 0; i < count; i++) {
      const c = this.engine.coins[i];
      this.tmpPos.set(c.x, Math.max(0.22, c.y), c.z);
      this.tmpQuat.setFromEuler(this.tmpEuler.set(Math.PI * 0.5, 0, t * 5.2 + c.id));
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale.setScalar(1.0));
      this.coinsMesh.setMatrixAt(i, this.tmpMat);
    }
    this.coinsMesh.instanceMatrix.needsUpdate = true;
  }

  private syncProjectiles(): void {
    const alive = new Set<number>();
    for (const p of this.engine.projectiles) {
      if (p.siegeVisual) continue;
      alive.add(p.id);
      let mesh = this.projMeshes.get(p.id);
      if (!mesh) {
        const effect = new THREE.Group();
        let color = this.projectileMaterials.get(p.color);
        if (!color) {
          color = new THREE.MeshBasicMaterial({ color: p.color, side: THREE.DoubleSide });
          this.projectileMaterials.set(p.color, color);
        }
        if (p.kind === 'boulder') {
          const meteor = p.synergy === 'meteor_apocalypse';
          const rock = new THREE.Mesh(this.boulderGeo,
            meteor ? color : texturedStone(0x746558, 'cliffGrainTex', 0.94));
          rock.userData.sharedResources = true;
          if (meteor) {
            rock.scale.setScalar(2.2);
            const coma = fireGlowHalo(4.8);
            const trail = fireGlowHalo(3.3);
            trail.position.z = -1.35;
            effect.add(rock, coma, trail);
          } else {
            effect.add(rock, fireGlowHalo(1.1));
          }
        } else if (p.kind === 'flame' || p.kind === 'beacon') {
          effect.add(fireGlowHalo(1.65));
        } else if (p.kind === 'slash' || p.kind === 'wave') {
          const edge = new THREE.Mesh(this.slashArcGeo, color);
          edge.userData.sharedResources = true;
          edge.rotation.set(0.45, 0.25, Math.PI);
          effect.add(edge);
        } else if (p.kind === 'lightning') {
          const length = Math.max(0.25, Math.hypot(p.targetX - p.startX, p.targetZ - p.startZ));
          const edges: THREE.Vector3[] = [];
          for (let i = 0; i <= 5; i++) edges.push(new THREE.Vector3(i % 2 ? 0.22 : -0.22, 0.05, length * i / 5));
          const bolt = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edges), 7, 0.045, 3, false), color);
          bolt.userData.sharedMaterial = true;
          effect.add(bolt);
        } else {
          const siege = p.kind === 'siege_bolt';
          const bodyMesh = new THREE.Mesh(siege ? this.siegeBoltBodyGeo : this.arrowBodyGeo, color);
          bodyMesh.userData.sharedResources = true;
          const trailKey = `${p.color}:${siege ? 1 : 0}`;
          let trailMat = this.projectileTrailMaterials.get(trailKey);
          if (!trailMat) {
            trailMat = new THREE.MeshBasicMaterial({
              color: p.color, transparent: true, opacity: siege ? 0.56 : 0.42,
              depthWrite: false, side: THREE.DoubleSide
            });
            this.projectileTrailMaterials.set(trailKey, trailMat);
          }
          const trailMesh = new THREE.Mesh(siege ? this.siegeBoltTrailGeo : this.arrowTrailGeo, trailMat);
          trailMesh.userData.sharedResources = true;
          effect.add(bodyMesh, trailMesh);
          if (siege) effect.add(glowHalo(1.08));
          if (p.synergy === 'fire_arrow_rain') {
            bodyMesh.scale.set(1.75, 1.75, 2.35);
            const flame = fireGlowHalo(2.3);
            flame.position.z = -0.64;
            effect.add(flame);
          }
        }
        mesh = effect;
        this.projMeshes.set(p.id, mesh);
        this.scene.add(mesh);
      }
      if (p.kind === 'lightning') mesh.position.set(p.startX, p.startY, p.startZ);
      else mesh.position.set(p.x, p.y, p.z);
      if (p.kind === 'boulder' && (this.frameNo + p.id) % 2 === 0 && this.dustPuffs.length < 44) {
        this.spawnDust(p.x, p.z);
      }
      mesh.lookAt(p.targetX, p.targetY, p.targetZ);
    }
    for (const [id, m] of this.projMeshes) {
      if (!alive.has(id)) {
        this.scene.remove(m);
        if (m instanceof THREE.Group) clearScenePropGroup(m);
        this.projMeshes.delete(id);
      }
    }
  }

  private syncFireOxen(): void {
    const alive = new Set<number>();
    for (const ox of this.engine.fireOxen) {
      alive.add(ox.id);
      let visual = this.oxMeshes.get(ox.id);
      if (!visual) {
        const rig = buildFireOx(ox.id % 2 ? 0x573b2d : 0x48352c);
        visual = { rig, lastX: ox.x, lastZ: ox.z, stride: ox.id };
        this.oxMeshes.set(ox.id, visual);
        this.scene.add(rig.root);
      }
      this.animateUnit(visual, ox.x, ox.z, ox.yaw);
      if ((this.frameNo + ox.id) % 5 === 0) this.siegeVfx.spawnOxTrail({
        x: ox.x - Math.sin(ox.yaw) * 0.7, z: ox.z - Math.cos(ox.yaw) * 0.7, y: 0.8
      });
    }
    for (const [id, visual] of this.oxMeshes) {
      if (alive.has(id)) continue;
      visual.rig.root.removeFromParent();
      clearScenePropGroup(visual.rig.root);
      this.oxMeshes.delete(id);
    }
  }

  private syncChests(t: number): void {
    const alive = new Set<number>();
    for (const ch of this.engine.treasureChests) {
      alive.add(ch.id);
      let g = this.chestMeshes.get(ch.id);
      if (!g) {
        g = buildTreasureChest();
        this.chestMeshes.set(ch.id, g);
        this.scene.add(g);
      }
      g.position.set(ch.x, Math.sin(t * 4.5 + ch.id) * 0.14, ch.z);
      g.rotation.y = t * 1.4;
      if ((this.frameNo + ch.id) % 22 === 0 && this.dustPuffs.length < 34) {
        this.spawnHitSparks(ch.x, 0.9, ch.z, 0xffe478, 1);
      }
    }
    for (const [id, m] of this.chestMeshes) {
      if (!alive.has(id)) {
        const cx = m.position.x;
        const cz = m.position.z;
        this.spawnHitSparks(cx, 1.1, cz, 0xffe46b, 10);
        const chestBeam = new THREE.Mesh(
          new THREE.CylinderGeometry(0.45, 0.95, 5.2, 14, 1, true),
          new THREE.MeshBasicMaterial({
            color: 0xffe478, transparent: true, opacity: 0.58,
            depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending
          })
        );
        chestBeam.position.set(cx, 2.6, cz);
        this.scene.add(chestBeam);
        this.ascensionBeams.push({ mesh: chestBeam, life: 0, maxLife: 0.62 });
        this.scene.remove(m);
        clearScenePropGroup(m);
        this.chestMeshes.delete(id);
      }
    }
  }

  private syncVfx(): void {
    const alive = new Set<number>();
    const victoryTime = this.engine.victory ? VICTORY_HOLD_SECONDS - this.engine.siegeCaptureHoldTimer : 0;
    for (const v of this.engine.vfx) {
      const prog = (v.life + victoryTime) / Math.max(0.01, v.maxLife);
      if (prog >= 1) continue;
      alive.add(v.id);
      let mesh = this.vfxMeshes.get(v.id);
      if (!mesh) {
        const additive = { transparent: true, blending: THREE.AdditiveBlending, toneMapped: false, depthWrite: false };
        if (v.kind === 'ring') {
          mesh = this.ringVfxPool.pop() ?? new THREE.Mesh(
            this.ringVfxGeometry, new THREE.MeshBasicMaterial(additive)
          );
          mesh.rotation.x = -Math.PI / 2;
        } else {
          mesh = this.bloomVfxPool.pop() ?? new THREE.Sprite(
            new THREE.SpriteMaterial({ ...additive, map: createFireBloomTexture('neutral') })
          );
        }
        mesh.material.color.setHex(v.color);
        this.vfxMeshes.set(v.id, mesh);
        this.scene.add(mesh);
        if (v.kind === 'explosion' && v.radius >= 2.2) {
          this.spawnScorchMark(v.x, v.z, Math.min(3.8, v.radius * 0.95));
          this.spawnHitSparks(v.x, 0.72, v.z, 0xff8a30, 6);
          this.spawnHitSparks(v.x, 0.92, v.z, 0xffe478, 4);
        }
      }
      const remaining = 1 - Math.max(0, prog);
      const expansion = 1 - remaining * remaining;
      const scale = 0.35 + expansion * v.radius;
      mesh.position.set(v.x, v.y, v.z);
      mesh.scale.setScalar(mesh instanceof THREE.Sprite ? scale * 2.7 : scale);
      mesh.material.opacity = remaining * remaining * (mesh instanceof THREE.Sprite ? 0.92 : 0.68);
    }
    for (const [id, m] of this.vfxMeshes) {
      if (!alive.has(id)) {
        this.releaseVfxMesh(m);
        this.vfxMeshes.delete(id);
      }
    }
  }

  private spawnScorchMark(x: number, z: number, radius: number): void {
    if (typeof document === 'undefined') return;
    if (!this.scorchTexture) {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d')!;
      const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
      g.addColorStop(0, 'rgba(26, 16, 12, 0.92)');
      g.addColorStop(0.32, 'rgba(64, 28, 14, 0.72)');
      g.addColorStop(0.56, 'rgba(186, 78, 22, 0.34)');
      g.addColorStop(1, 'rgba(20, 14, 10, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      this.scorchTexture = new THREE.CanvasTexture(c);
      this.scorchTexture.colorSpace = THREE.SRGBColorSpace;
    }
    if (this.scorchMarks.length >= 12) {
      const oldest = this.scorchMarks.shift();
      if (oldest) {
        oldest.mesh.removeFromParent();
        this.scorchPool.push(oldest.mesh);
      }
    }
    const mesh = this.scorchPool.pop() ?? new THREE.Mesh(
      this.scorchGeo,
      new THREE.MeshBasicMaterial({
        map: this.scorchTexture,
        transparent: true,
        depthWrite: false,
        opacity: 0.58
      })
    );
    mesh.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI * 2);
    const ground = getBridgeSurfaceHeight(this.engine.waterNav, x, z);
    mesh.position.set(x, ground + 0.044, z);
    mesh.scale.setScalar(radius * 1.45);
    mesh.material.opacity = 0.58;
    this.scene.add(mesh);
    this.scorchMarks.push({ mesh, life: 0, maxLife: 4.2 });
  }

  private releaseVfxMesh(mesh: CombatVfx): void {
    mesh.removeFromParent();
    if (mesh instanceof THREE.Sprite) {
      if (this.bloomVfxPool.length < 32) this.bloomVfxPool.push(mesh);
      else mesh.material.dispose();
    } else if (this.ringVfxPool.length < 32) {
      this.ringVfxPool.push(mesh);
    } else {
      mesh.material.dispose();
    }
  }
}
