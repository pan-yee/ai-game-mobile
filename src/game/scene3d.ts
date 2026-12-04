import * as THREE from 'three';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { computeElevationAdvantage } from '@wardspire/core';
import {
  bakeBuilding,
  Character3D,
  instancedModel,
  model
} from './assets3d.ts';
import {
  CELL_WORLD,
  GENERAL_PROFILES,
  GRID_SIZE,
  gridToWorld,
  PAD_CONFIGS,
  type BuildPad,
  type EnemyUnit,
  type War3DEngine
} from './war3dEngine.ts';
import type { GraphicsQuality } from './storage.ts';

export interface Scene3DHandlers {
  onSelectPad: (padId: string | null) => void;
  onGroundTap: (worldX: number, worldZ: number) => void;
}

const CAM_OFFSET = new THREE.Vector3(16, 19, 16);
const MOBILE = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
const RIG_CLIPS = ['Rig_Medium_General', 'Rig_Medium_MovementBasic'];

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

interface PadVisual {
  group: THREE.Group;
  frame: THREE.Mesh;
  progressFill: THREE.Mesh;
  structure: THREE.Group;
  turretHead: THREE.Object3D | null;
  crystalSpin: THREE.Object3D | null;
  labelObj: CSS2DObject;
  labelEl: HTMLDivElement;
  builtKey: string;
  popTimer: number;
  hillH: number;
}

interface CampVisual {
  group: THREE.Group;
  intactGroup: THREE.Group;
  flags: THREE.Object3D[];
  labelObj: CSS2DObject;
  hpBarEl: HTMLDivElement;
  lastHpPct: number;
}

interface EnemyVisual {
  ch: Character3D;
  hpBar: THREE.Mesh;
  charmHalo: THREE.Mesh;
}

interface AllyVisual {
  ch: Character3D;
  lastX: number;
  lastZ: number;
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

function makeDashedPadTexture(strokeHex: string, fillRgba: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = fillRgba;
  ctx.fillRect(14, 14, 228, 228);
  ctx.strokeStyle = strokeHex;
  ctx.lineWidth = 10;
  ctx.setLineDash([22, 14]);
  ctx.strokeRect(18, 18, 220, 220);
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
  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;
  private hemi!: THREE.HemisphereLight;
  private sun!: THREE.DirectionalLight;
  private terrainGroup = new THREE.Group();

  // Performance: throttle shadow map recompute on mobile (2x faster GPU frame time!)
  private shadowEvery = MOBILE ? 2 : 1;
  private frameNo = 0;

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  private zoom = 1.0;
  private camLookTarget = new THREE.Vector3(0, 0, 1.5);
  private lastRenderTime = performance.now();

  // Dynamic entities
  private keepGroup = new THREE.Group();
  private keepFlags: THREE.Object3D[] = [];
  private heroChar!: Character3D;
  private heroRing!: THREE.Mesh;
  private heroShieldMesh!: THREE.Mesh;
  private heroStackMesh!: THREE.InstancedMesh;
  private heroLastX = 0;
  private heroLastZ = 5;
  private heroSwingPrev = 0;
  private lastGoldSeen = 0;
  private dustCooldown = 0;

  // Tactical Wardspire high-ground range indicator ring & Autonomous Route Trail
  private rangeRing!: THREE.Mesh;
  private routeDotsMesh!: THREE.InstancedMesh;
  private routeTargetRing!: THREE.Mesh;

  private padVisuals = new Map<string, PadVisual>();
  private campVisuals = new Map<string, CampVisual>();
  private enemyVisuals = new Map<number, EnemyVisual>();
  private allyVisuals = new Map<number, AllyVisual>();
  private projMeshes = new Map<number, THREE.Object3D>();
  private oxMeshes = new Map<number, THREE.Group>();
  private vfxMeshes = new Map<number, THREE.Mesh>();
  private chestMeshes = new Map<number, THREE.Group>();

  // Pooled dust & floating text popups (zero GC churn!)
  private dustGeo = new THREE.IcosahedronGeometry(0.18, 0);
  private dustPuffs: DustPuff[] = [];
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
  private weatherPoints: THREE.Points | null = null;
  private weatherMode: 'snow' | 'embers' | 'leaves' | 'motes' = 'motes';
  private graphicsQuality: GraphicsQuality = 'high';

  constructor(container: HTMLElement, engine: War3DEngine, handlers: Scene3DHandlers) {
    this.container = container;
    this.engine = engine;
    this.handlers = handlers;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#346a2e');

    this.camera = new THREE.OrthographicCamera(-18, 18, 12, -12, 0.5, 160);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance'
    });
    // Cap pixel ratio cleanly: saves ~45% fill-rate on high-DPI phones while staying razor sharp!
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MOBILE ? 1.35 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.shadowMap.type = MOBILE ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    container.appendChild(this.renderer.domElement);

    this.labelRenderer = new CSS2DRenderer();
    this.labelRenderer.domElement.className = 'world-labels-layer';
    container.appendChild(this.labelRenderer.domElement);

    this.padTexGold = makeDashedPadTexture('#fff2b2', 'rgba(255, 224, 118, 0.22)');
    this.padTexGreen = makeDashedPadTexture('#eef9e6', 'rgba(255, 255, 255, 0.14)');
    this.padTexActive = makeDashedPadTexture('#ffffff', 'rgba(255, 232, 130, 0.38)');

    this.scene.add(this.terrainGroup);
    this.setupLights();
    this.buildRoyalKeep();
    this.buildHero();
    this.buildCoinPool();
    this.buildRangeRing();
    this.buildAutoRouteVisuals();
    this.rebuildWorldHooks();
    this.bindInput();
    this.resize();
  }

  // ==================== 1. BRIGHT SUNLIT COINKEEP LIGHTING ====================
  private setupLights(): void {
    this.hemi = new THREE.HemisphereLight('#dff1ff', '#55703a', 1.45);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight('#fff1d6', 2.65);
    this.sun.position.set(18, 30, 14);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(MOBILE ? 1024 : 2048, MOBILE ? 1024 : 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -24;
    sc.right = 24;
    sc.top = 24;
    sc.bottom = -24;
    sc.near = 2;
    sc.far = 84;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);
  }

  // ==================== 2. LUSH MEADOW, EXACT WARDSPIRE ROADS & INSTANCED FOREST ====================
  private buildMeadowAndNature(): void {
    while (this.terrainGroup.children.length > 0) {
      this.terrainGroup.remove(this.terrainGroup.children[0]);
    }
    const theme = this.engine.stage.theme;

    // Apply stage-specific 3D sky & sunlight palette!
    this.scene.background = new THREE.Color(theme.skyBg);
    this.hemi.color.set(theme.hemiSky);
    this.hemi.groundColor.set(theme.hemiGround);
    this.hemi.intensity = theme.hemiIntensity;
    this.sun.color.set(theme.sunColor);
    this.sun.intensity = theme.sunIntensity;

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

    const flatLayer = (geo: THREE.BufferGeometry, color: string, y: number) => {
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 1 }));
      m.rotation.x = -Math.PI / 2;
      m.position.y = y;
      m.receiveShadow = true;
      freezeStatic(m);
      this.terrainGroup.add(m);
    };

    // Main sunlit stage terrain
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(110, 110),
      new THREE.MeshStandardMaterial({ color: theme.groundColor, roughness: 1 })
    );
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
    flatLayer(new THREE.ShapeGeometry(forestFloor), theme.forestColor, 0.004);

    // Warm sunlit royal courtyard + earth trim rim
    const cSeed = 1.7 + this.engine.levelId * 0.5;
    flatLayer(new THREE.ShapeGeometry(new THREE.Shape(blobPts(11.6, 0.42, cSeed))), theme.courtRimColor, 0.01);
    flatLayer(new THREE.ShapeGeometry(new THREE.Shape(blobPts(11.1, 0.42, cSeed))), theme.courtColor, 0.016);

    // Organic curved river (enabled on river stages; omitted on 4-front open plains)
    if (this.engine.stage.hasRiver) {
      const riverBank = new THREE.Shape();
      riverBank.moveTo(-28, -28);
      riverBank.lineTo(-4, -28);
      riverBank.quadraticCurveTo(-9, -19, -15, -15);
      riverBank.quadraticCurveTo(-21, -11, -28, -6);
      riverBank.closePath();
      flatLayer(new THREE.ShapeGeometry(riverBank, 24), theme.waterBankColor, 0.012);

      const waterShape = new THREE.Shape();
      waterShape.moveTo(-28, -28);
      waterShape.lineTo(-5.6, -28);
      waterShape.quadraticCurveTo(-10.4, -20.0, -16.0, -16.2);
      waterShape.quadraticCurveTo(-21.8, -12.4, -28, -7.8);
      waterShape.closePath();
      const waterMesh = new THREE.Mesh(
        new THREE.ShapeGeometry(waterShape, 24),
        new THREE.MeshStandardMaterial({ color: theme.waterColor, roughness: 0.22, metalness: 0.14 })
      );
      waterMesh.rotation.x = -Math.PI / 2;
      waterMesh.position.y = 0.02;
      waterMesh.receiveShadow = true;
      freezeStatic(waterMesh);
      this.terrainGroup.add(waterMesh);
    }

    // Crisp roads traced EXACTLY along @wardspire/core Path waypoints!
    const roadMat = new THREE.MeshStandardMaterial({ color: theme.roadColor, roughness: 0.96 });
    const roadRimMat = new THREE.MeshStandardMaterial({ color: theme.roadRimColor, roughness: 1 });
    const discRimGeo = new THREE.CylinderGeometry(1.55, 1.55, 0.02, 14);
    const discRoadGeo = new THREE.CylinderGeometry(1.28, 1.28, 0.02, 14);

    for (const p of this.engine.pathsById.values()) {
      for (let i = 0; i < p.waypoints.length; i++) {
        const cur = gridToWorld(p.waypoints[i].x, p.waypoints[i].y);
        const capRim = new THREE.Mesh(discRimGeo, roadRimMat);
        capRim.position.set(cur.x, 0.008, cur.z);
        capRim.receiveShadow = true;
        freezeStatic(capRim);
        this.terrainGroup.add(capRim);

        const capRoad = new THREE.Mesh(discRoadGeo, roadMat);
        capRoad.position.set(cur.x, 0.014, cur.z);
        capRoad.receiveShadow = true;
        freezeStatic(capRoad);
        this.terrainGroup.add(capRoad);

        if (i + 1 < p.waypoints.length) {
          const nxt = gridToWorld(p.waypoints[i + 1].x, p.waypoints[i + 1].y);
          const dx = nxt.x - cur.x;
          const dz = nxt.z - cur.z;
          const segLen = Math.hypot(dx, dz);
          if (segLen < 0.05) continue;
          const yaw = Math.atan2(dx, dz);

          const rimSeg = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.02, segLen), roadRimMat);
          rimSeg.position.set((cur.x + nxt.x) * 0.5, 0.008, (cur.z + nxt.z) * 0.5);
          rimSeg.rotation.y = yaw;
          rimSeg.receiveShadow = true;
          freezeStatic(rimSeg);
          this.terrainGroup.add(rimSeg);

          const roadSeg = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.02, segLen), roadMat);
          roadSeg.position.set((cur.x + nxt.x) * 0.5, 0.014, (cur.z + nxt.z) * 0.5);
          roadSeg.rotation.y = yaw;
          roadSeg.receiveShadow = true;
          freezeStatic(roadSeg);
          this.terrainGroup.add(roadSeg);
        }
      }
    }

    // Seeded PRNG per stage for unique flora placement
    let seed = 7731 + this.engine.levelId * 997;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const isClearOfKeySpots = (x: number, z: number, minPadDist = 3.1): boolean => {
      if (Math.hypot(x, z) < 11.8) return false;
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
      if (this.engine.stage.hasRiver && x < -6 && z > 10) return false;
      return true;
    };

    // Instanced 3D Grass / Snow / Autumn Blades colored by stage biome!
    const bladeGeo = new THREE.ConeGeometry(0.06, 0.3, 3);
    bladeGeo.translate(0, 0.15, 0);
    const grassColors = theme.grassColors.map((c) => new THREE.Color(c));
    const tufts = MOBILE ? 600 : 900;
    const perTuft = 3;
    const blades = new THREE.InstancedMesh(
      bladeGeo,
      new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }),
      tufts * perTuft
    );
    let bi = 0;
    for (let i = 0; i < tufts * 2 && bi < tufts * perTuft; i++) {
      const a = rand() * Math.PI * 2;
      const r = 11.8 + Math.sqrt(rand()) * 14.5;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (!isClearOfKeySpots(x, z, 2.2)) continue;
      const col = grassColors[Math.floor(rand() * grassColors.length)];
      for (let k = 0; k < perTuft; k++) {
        this.tmpPos.set(x + (rand() - 0.5) * 0.22, 0.01, z + (rand() - 0.5) * 0.22);
        this.tmpQuat.setFromEuler(
          this.tmpEuler.set((rand() - 0.5) * 0.55, rand() * Math.PI, (rand() - 0.5) * 0.55)
        );
        const s = 0.8 + rand() * 0.7;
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

    const makeMat4 = (x: number, z: number, scale: number, tilt = 0) => {
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler((rand() - 0.5) * tilt, rand() * Math.PI * 2, (rand() - 0.5) * tilt)
      );
      return new THREE.Matrix4().compose(
        new THREE.Vector3(x, 0, z),
        q,
        new THREE.Vector3(scale, scale, scale)
      );
    };

    const scatterModels = (names: string[], mats: THREE.Matrix4[], shadow: boolean) => {
      const buckets = names.map(() => [] as THREE.Matrix4[]);
      mats.forEach((m, i) => buckets[i % names.length].push(m));
      names.forEach((n, i) => {
        for (const im of instancedModel(n, buckets[i], shadow)) {
          this.terrainGroup.add(im);
        }
      });
    };

    // Wildflowers
    const flowerMats: THREE.Matrix4[] = [];
    for (let i = 0; i < 100; i++) {
      const a = rand() * Math.PI * 2;
      const r = 12 + rand() * 11;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (isClearOfKeySpots(x, z, 2.6)) flowerMats.push(makeMat4(x, z, 0.85 + rand() * 0.55));
    }
    scatterModels(['flower_redA', 'flower_yellowA', 'flower_purpleA'], flowerMats, false);

    // Rocks, bushes, logs & stumps
    const propMats: THREE.Matrix4[] = [];
    for (let i = 0; i < 48; i++) {
      const a = rand() * Math.PI * 2;
      const r = 13 + rand() * 11;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (isClearOfKeySpots(x, z, 3.2)) propMats.push(makeMat4(x, z, 0.9 + rand() * 0.65, 0.12));
    }
    scatterModels(
      ['rock_largeA', 'rock_smallA', 'plant_bush', 'plant_bushSmall', 'log', 'stump_round'],
      propMats,
      true
    );

    // Framing Pine & Oak Forest
    const treeMats: THREE.Matrix4[] = [];
    for (let i = 0; i < 155; i++) {
      const a = rand() * Math.PI * 2;
      const r = 21.8 + rand() * 12.5;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (isClearOfKeySpots(x, z, 3.6)) {
        treeMats.push(makeMat4(x, z, 1.35 + rand() * 0.9, 0.08));
      }
    }
    scatterModels(['tree_pineDefaultA', 'tree_pineTallA', 'tree_oak', 'tree_cone'], treeMats, true);

    this.buildElevationGridOverlay();
  }

  private buildElevationGridOverlay(): void {
    while (this.gridOverlayGroup.children.length > 0) {
      this.gridOverlayGroup.remove(this.gridOverlayGroup.children[0]);
    }
    this.gridOverlayGroup.visible = this.showElevationGrid;
    const elevColors = [0x2a97bd, 0x5ca447, 0xd8a842, 0xe85a2e];
    for (let gy = 0; gy < GRID_SIZE; gy++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        const cell = this.engine.grid.cellAt({ x: gx, y: gy });
        if (!cell) continue;
        const w = gridToWorld(gx, gy);
        const tile = new THREE.Mesh(
          new THREE.PlaneGeometry(CELL_WORLD * 0.88, CELL_WORLD * 0.88),
          new THREE.MeshBasicMaterial({
            color: elevColors[Math.min(3, cell.z)],
            transparent: true,
            opacity: cell.z >= 3 ? 0.55 : 0.25,
            side: THREE.DoubleSide
          })
        );
        tile.rotation.x = -Math.PI / 2;
        tile.position.set(w.x, 0.06, w.z);
        freezeStatic(tile);
        this.gridOverlayGroup.add(tile);
      }
    }
    if (!this.gridOverlayGroup.parent) {
      this.scene.add(this.gridOverlayGroup);
    }
  }

  // ==================== 3. IMPERIAL WARRING STATES ROYAL KEEP (CRIMSON-GOLD RETINTED!) ====================
  private buildRoyalKeep(): void {
    const raw = new THREE.Group();
    const put = (name: string, x: number, y: number, z: number, rotY = 0, scale = 1) => {
      const p = model(name);
      p.position.set(x, y, z);
      p.rotation.y = rotY;
      p.scale.setScalar(scale);
      raw.add(p);
      return p;
    };

    const R = 1.68;
    const corners: [number, number][] = [
      [-R, -R],
      [R, -R],
      [R, R],
      [-R, R]
    ];
    for (const [cx, cz] of corners) {
      put('tower-hexagon-base', cx, 0, cz, 0, 1.08);
      put('tower-hexagon-top', cx, 0.88, cz, 0, 1.08);
      put('tower-hexagon-roof', cx, 1.52, cz, 0, 1.08);
    }

    put('wall', -0.82, 0, -R, 0, 1.05);
    put('wall', 0.82, 0, -R, 0, 1.05);
    put('wall', 0, 0, -R, 0, 1.05);

    put('wall', -R, 0, -0.82, Math.PI / 2, 1.05);
    put('wall', -R, 0, 0.82, Math.PI / 2, 1.05);
    put('wall', -R, 0, 0, Math.PI / 2, 1.05);

    put('wall', R, 0, -0.82, Math.PI / 2, 1.05);
    put('wall', R, 0, 0.82, Math.PI / 2, 1.05);
    put('wall', R, 0, 0, Math.PI / 2, 1.05);

    put('wall', -0.9, 0, R, 0, 1.05);
    put('wall', 0.9, 0, R, 0, 1.05);
    put('gate', 0, 0, R, 0, 1.08);

    // Central Imperial Qin Citadel Spire
    put('tower-square-base', 0, 0, 0, 0, 1.35);
    put('tower-square-mid-windows', 0, 1.15, 0, 0, 1.35);
    put('tower-square-top', 0, 2.35, 0, 0, 1.35);
    put('tower-square-roof', 0, 3.25, 0, 0, 1.35);

    put('lantern', -1.25, 0, R + 0.65, 0, 0.9);
    put('lantern', 1.25, 0, R + 0.65, 0, 0.9);

    const baked = bakeBuilding(raw, 'royal-keep-qin');
    baked.scale.setScalar(1.38);
    freezeStatic(baked);
    this.keepGroup.add(baked);

    // Gilded bronze spire finial crown on top of Keep
    const finial = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 0),
      new THREE.MeshStandardMaterial({
        color: '#ffd859',
        emissive: '#a66c00',
        emissiveIntensity: 0.3,
        metalness: 0.78,
        roughness: 0.25
      })
    );
    finial.position.set(0, 5.75, 0);
    freezeStatic(finial);
    this.keepGroup.add(finial);

    // Animated waving imperial crimson war banners
    const mainFlag = model('flag-banner-long');
    mainFlag.position.set(0, 5.9, 0);
    mainFlag.scale.setScalar(1.55);
    this.keepGroup.add(mainFlag);
    this.keepFlags.push(mainFlag);

    for (const [fx, fz] of [
      [-R * 1.38, R * 1.38],
      [R * 1.38, R * 1.38]
    ]) {
      const p = model('flag-pennant');
      p.position.set(fx, 3.55, fz);
      p.scale.setScalar(1.2);
      this.keepGroup.add(p);
      this.keepFlags.push(p);
    }

    this.scene.add(this.keepGroup);
  }

  // ==================== 4. RIGGED HERO + ICONIC COINKEEP BACK GOLD STACK ====================
  private buildHero(): void {
    const profile = GENERAL_PROFILES[this.engine.generalId];
    this.heroChar = new Character3D('Rogue', 0.85, false, RIG_CLIPS);
    const sword = model('dagger');
    const bow = model('crossbow_1handed');
    this.heroChar.bone('handslotr')?.add(sword);
    this.heroChar.bone('handslotl')?.add(bow);
    this.heroChar.play('Idle_A');

    this.heroRing = new THREE.Mesh(
      new THREE.RingGeometry(0.68, 0.88, 24),
      new THREE.MeshBasicMaterial({
        color: profile.color,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide
      })
    );
    this.heroRing.rotation.x = -Math.PI / 2;
    this.heroRing.position.y = 0.05;
    this.heroChar.root.add(this.heroRing);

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
    this.heroShieldMesh.position.y = 1.1;
    this.heroShieldMesh.visible = false;
    this.heroChar.root.add(this.heroShieldMesh);

    // Iconic CoinKeep gold coin stack carried on the Hero's back!
    const stackGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.075, 10);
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
    this.heroChar.root.add(this.heroStackMesh);

    this.scene.add(this.heroChar.root);
  }

  private buildCoinPool(): void {
    const geo = new THREE.CylinderGeometry(0.28, 0.28, 0.09, 12);
    const mat = new THREE.MeshStandardMaterial({
      color: '#ffd84d',
      emissive: '#8f5900',
      emissiveIntensity: 0.35,
      metalness: 0.72,
      roughness: 0.25
    });
    this.coinsMesh = new THREE.InstancedMesh(geo, mat, 500);
    this.coinsMesh.castShadow = true;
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
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    this.rangeRing.rotation.x = -Math.PI / 2;
    this.rangeRing.visible = false;
    this.scene.add(this.rangeRing);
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
    this.spawnPopup(
      x + (Math.random() - 0.5) * 0.6,
      isCrit ? 2.5 : 2.1,
      z + (Math.random() - 0.5) * 0.6,
      isCrit ? `💥 -${amount}` : `-${amount}`,
      isCrit ? 'crit' : 'dmg'
    );
  }

  setGraphicsQuality(mode: GraphicsQuality): void {
    this.graphicsQuality = mode;
    const pr = mode === 'eco' ? 1.0 : Math.min(window.devicePixelRatio || 1, MOBILE ? 1.35 : 2);
    this.renderer.setPixelRatio(pr);
    this.shadowEvery = mode === 'eco' ? 4 : MOBILE ? 2 : 1;
    if (this.weatherPoints) {
      this.weatherPoints.visible = mode === 'high';
    }
    this.resize();
  }

  private buildWeatherParticles(): void {
    if (this.weatherPoints) {
      this.scene.remove(this.weatherPoints);
      this.weatherPoints.geometry.dispose();
      (this.weatherPoints.material as THREE.Material).dispose();
      this.weatherPoints = null;
    }

    const name = this.engine.stage.theme.name;
    let color = '#fff0a8';
    let size = 0.24;
    if (name.includes('雪')) {
      this.weatherMode = 'snow';
      color = '#ffffff';
      size = 0.34;
    } else if (name.includes('赤土') || name.includes('终战')) {
      this.weatherMode = 'embers';
      color = '#ff8c38';
      size = 0.28;
    } else if (name.includes('秋')) {
      this.weatherMode = 'leaves';
      color = '#f09c35';
      size = 0.32;
    } else {
      this.weatherMode = 'motes';
      color = '#fff4b8';
      size = 0.22;
    }

    const count = MOBILE ? 140 : 240;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 52;
      pos[i * 3 + 1] = 0.5 + Math.random() * 14;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 52;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color,
      size,
      transparent: true,
      opacity: this.weatherMode === 'snow' ? 0.9 : 0.72,
      depthWrite: false
    });
    this.weatherPoints = new THREE.Points(geo, mat);
    this.weatherPoints.visible = this.graphicsQuality === 'high';
    this.scene.add(this.weatherPoints);
  }

  private updateWeather(dt: number, t: number): void {
    if (!this.weatherPoints || !this.weatherPoints.visible) return;
    const attr = this.weatherPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const count = arr.length / 3;
    for (let i = 0; i < count; i++) {
      const ix = i * 3;
      if (this.weatherMode === 'snow') {
        arr[ix] += Math.sin(t + i) * dt * 0.9;
        arr[ix + 1] -= dt * 2.6;
        if (arr[ix + 1] < 0.2) arr[ix + 1] = 14.5;
      } else if (this.weatherMode === 'embers') {
        arr[ix] += Math.sin(t * 2 + i) * dt * 1.1;
        arr[ix + 1] += dt * 2.2;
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
    }
    attr.needsUpdate = true;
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
    const m = new THREE.Mesh(
      this.dustGeo,
      new THREE.MeshBasicMaterial({
        color: '#e5d4a6',
        transparent: true,
        opacity: 0.65
      })
    );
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

  // ==================== 6. BUILD PADS & ENEMY CAMPS ====================
  rebuildWorldHooks(): void {
    this.buildMeadowAndNature();
    this.buildWeatherParticles();
    const theme = this.engine.stage.theme;

    for (const v of this.padVisuals.values()) {
      v.labelObj.element.remove();
      this.scene.remove(v.group);
    }
    this.padVisuals.clear();

    for (const v of this.campVisuals.values()) {
      v.labelObj.element.remove();
      this.scene.remove(v.group);
    }
    this.campVisuals.clear();

    const profile = GENERAL_PROFILES[this.engine.generalId];
    (this.heroRing.material as THREE.MeshBasicMaterial).color.setHex(profile.color);
    this.lastGoldSeen = this.engine.gold;
    this.renderer.shadowMap.needsUpdate = true;

    for (const pad of this.engine.pads) {
      const group = new THREE.Group();
      const hillH = pad.elevation >= 3 ? 1.45 : pad.elevation === 2 ? 0.38 : 0.02;

      if (pad.elevation >= 3) {
        const rockBase = new THREE.Mesh(
          new THREE.CylinderGeometry(2.15, 2.75, hillH, 8),
          new THREE.MeshStandardMaterial({ color: theme.hillRockColor, roughness: 0.94, flatShading: true })
        );
        rockBase.position.y = hillH * 0.5;
        rockBase.castShadow = true;
        rockBase.receiveShadow = true;
        freezeStatic(rockBase);
        group.add(rockBase);

        const cap = new THREE.Mesh(
          new THREE.CylinderGeometry(2.05, 2.2, 0.2, 8),
          new THREE.MeshStandardMaterial({ color: theme.hillCapColor, roughness: 0.9 })
        );
        cap.position.y = hillH + 0.05;
        cap.receiveShadow = true;
        freezeStatic(cap);
        group.add(cap);
      } else if (pad.elevation === 2) {
        const terrace = new THREE.Mesh(
          new THREE.CylinderGeometry(2.05, 2.3, hillH, 8),
          new THREE.MeshStandardMaterial({ color: theme.hillCapColor, roughness: 0.92 })
        );
        terrace.position.y = hillH * 0.5;
        terrace.receiveShadow = true;
        freezeStatic(terrace);
        group.add(terrace);
      }

      const frame = new THREE.Mesh(
        new THREE.PlaneGeometry(2.85, 2.85),
        new THREE.MeshBasicMaterial({
          map: pad.elevation >= 3 ? this.padTexGold : this.padTexGreen,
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

      // Clickable world-space pad tag!
      const labelEl = document.createElement('div');
      labelEl.className = 'world-pad-tag';
      labelEl.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.handlers.onSelectPad(pad.id);
      });
      const labelObj = new CSS2DObject(labelEl);
      labelObj.position.set(0, hillH + 0.45, 0);
      group.add(labelObj);

      group.position.set(pad.x, 0, pad.z);
      this.scene.add(group);
      this.padVisuals.set(pad.id, {
        group,
        frame,
        progressFill,
        structure,
        turretHead: null,
        crystalSpin: null,
        labelObj,
        labelEl,
        builtKey: '',
        popTimer: 0,
        hillH
      });
    }

    // 3 Detailed Fortified Enemy Camps
    for (const camp of this.engine.camps) {
      const group = new THREE.Group();
      const intactGroup = new THREE.Group();
      const flags: THREE.Object3D[] = [];

      const dirt = new THREE.Mesh(
        new THREE.CylinderGeometry(3.8, 4.2, 0.14, 12),
        new THREE.MeshStandardMaterial({ color: '#8f7754', roughness: 0.96 })
      );
      dirt.position.y = 0.07;
      dirt.receiveShadow = true;
      freezeStatic(dirt);
      group.add(dirt);

      const rawCamp = new THREE.Group();
      const putC = (name: string, x: number, y: number, z: number, ry = 0, s = 1) => {
        const m = model(name);
        m.position.set(x, y, z);
        m.rotation.y = ry;
        m.scale.setScalar(s);
        rawCamp.add(m);
      };
      putC('tower-square-base', 0, 0, 0, 0, 1.35);
      putC('tower-square-mid-door', 0, 1.15, 0, Math.atan2(-camp.x, -camp.z), 1.35);
      putC('tower-square-top', 0, 2.3, 0, 0, 1.35);
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * 2 * i) / 6;
        putC('wall-narrow-wood-fence', Math.cos(a) * 2.8, 0, Math.sin(a) * 2.8, -a + Math.PI / 2, 1.15);
      }
      putC('stall-red', -1.8, 0, 1.2, 0.6, 1.0);
      putC('lantern', 1.6, 0, 1.4, 0, 0.95);
      const bakedCamp = bakeBuilding(rawCamp);
      freezeStatic(bakedCamp);
      intactGroup.add(bakedCamp);

      const factionMat = new THREE.MeshStandardMaterial({ color: camp.color, roughness: 0.65 });
      const tentRoof = new THREE.Mesh(new THREE.ConeGeometry(1.45, 1.4, 4), factionMat);
      tentRoof.position.y = 3.95;
      tentRoof.rotation.y = Math.PI / 4;
      tentRoof.castShadow = true;
      freezeStatic(tentRoof);
      intactGroup.add(tentRoof);

      const banner = model('flag-wide');
      banner.position.set(0, 4.5, 0);
      banner.scale.setScalar(1.45);
      banner.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.material = factionMat;
      });
      intactGroup.add(banner);
      flags.push(banner);

      const campEl = document.createElement('div');
      campEl.className = 'world-camp-tag';
      const hpTextEl = document.createElement('span');
      hpTextEl.textContent = `⛺ ${camp.name}`;
      const barTrack = document.createElement('div');
      barTrack.className = 'wct-track';
      const hpBarEl = document.createElement('div');
      hpBarEl.className = 'wct-fill';
      hpBarEl.style.background = `#${camp.color.toString(16).padStart(6, '0')}`;
      barTrack.appendChild(hpBarEl);
      campEl.appendChild(hpTextEl);
      campEl.appendChild(barTrack);

      const labelObj = new CSS2DObject(campEl);
      labelObj.position.set(0, 5.9, 0);
      intactGroup.add(labelObj);

      group.add(intactGroup);
      group.position.set(camp.x, 0, camp.z);
      this.scene.add(group);
      this.campVisuals.set(camp.id, { group, intactGroup, flags, labelObj, hpBarEl, lastHpPct: 100 });
    }
  }

  private rebuildPadStructure(pad: BuildPad, vis: PadVisual): void {
    while (vis.structure.children.length > 0) vis.structure.remove(vis.structure.children[0]);
    vis.turretHead = null;
    vis.crystalSpin = null;
    if (!pad.kind) return;

    const lv = Math.max(1, Math.min(3, pad.level));
    const v = lv === 3 ? 'c' : lv === 2 ? 'b' : 'a';

    if (pad.kind === 'crossbow') {
      const raw = new THREE.Group();
      let y = 0;
      const b = model(`tower-round-bottom-${v}`);
      b.position.y = y;
      raw.add(b);
      y += 0.6;
      if (lv >= 2) {
        const m = model(`tower-round-middle-${v}`);
        m.position.y = y;
        raw.add(m);
        y += 0.6;
      }
      if (lv >= 3) {
        const m2 = model('tower-round-middle-c');
        m2.position.y = y;
        raw.add(m2);
        y += 0.6;
      }
      const top = model(`tower-round-top-${v}`);
      top.position.y = y;
      raw.add(top);

      const baked = bakeBuilding(raw, `td-crossbow-${lv}`);
      baked.scale.setScalar(1.32);
      vis.structure.add(baked);

      const head = new THREE.Group();
      head.position.y = (y + 0.56) * 1.32;
      const ballista = model('weapon-ballista');
      ballista.scale.setScalar(1.42);
      head.add(ballista);
      vis.structure.add(head);
      vis.turretHead = head;
    } else if (pad.kind === 'catapult') {
      const raw = new THREE.Group();
      let y = 0;
      const b = model(`tower-square-bottom-${v}`);
      b.position.y = y;
      raw.add(b);
      y += 0.52;
      if (lv >= 2) {
        const m = model(`tower-square-middle-${v}`);
        m.position.y = y;
        raw.add(m);
        y += 0.52;
      }
      if (lv >= 3) {
        const m2 = model('tower-square-middle-c');
        m2.position.y = y;
        raw.add(m2);
        y += 0.52;
      }
      const top = model(`tower-square-top-${v}`);
      top.position.y = y;
      raw.add(top);

      const baked = bakeBuilding(raw, `td-catapult-${lv}`);
      baked.scale.setScalar(1.32);
      vis.structure.add(baked);

      const head = new THREE.Group();
      head.position.y = (y + 0.48) * 1.32;
      const cannon = model('weapon-cannon');
      cannon.scale.setScalar(1.45);
      head.add(cannon);
      vis.structure.add(head);
      vis.turretHead = head;
    } else if (pad.kind === 'beacon') {
      const raw = new THREE.Group();
      raw.add(model(`tower-round-bottom-${v}`));
      const top = model(`tower-round-top-${v}`);
      top.position.y = 0.6;
      raw.add(top);
      const baked = bakeBuilding(raw, `td-beacon-${lv}`);
      baked.scale.setScalar(1.3);
      vis.structure.add(baked);

      const crystalGroup = new THREE.Group();
      crystalGroup.position.y = 1.65;
      const ring = model('tower-round-crystals');
      ring.scale.setScalar(1.25);
      crystalGroup.add(ring);

      const core = model(lv >= 2 ? 'detail-crystal-large' : 'detail-crystal');
      core.position.y = 0.5;
      core.scale.setScalar(1.25 + lv * 0.15);
      core.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.material = new THREE.MeshStandardMaterial({
            color: '#ff9030',
            emissive: '#ff5200',
            emissiveIntensity: 0.95,
            roughness: 0.25
          });
        }
      });
      crystalGroup.add(core);
      vis.structure.add(crystalGroup);
      vis.crystalSpin = crystalGroup;
    } else if (pad.kind === 'barracks') {
      const raw = new THREE.Group();
      const put = (name: string, x: number, y: number, z: number, ry = 0, s = 1) => {
        const m = model(name);
        m.position.set(x, y, z);
        m.rotation.y = ry;
        m.scale.setScalar(s);
        raw.add(m);
      };
      put('wall-wood-door', 0, 0, 0.5, 0);
      put('wall-wood-window-shutters', 0, 0, -0.5, Math.PI);
      put('wall-wood', 0.5, 0, 0, Math.PI / 2);
      put('wall-wood', -0.5, 0, 0, -Math.PI / 2);
      put('roof-high-point', 0, 0.95, 0, 0, 1.05);
      put('banner-red', 0.45, 0.15, 0.6, 0, 0.95);
      if (lv >= 2) {
        put('fence', -0.95, 0, 0.55, 0, 0.85);
        put('lantern', 0.85, 0, 0.72, 0, 0.8);
      }
      if (lv >= 3) put('banner-red', -0.45, 0.15, 0.6, 0, 0.95);
      const baked = bakeBuilding(raw, `town-barracks-${lv}`);
      baked.scale.setScalar(1.38);
      vis.structure.add(baked);
    } else if (pad.kind === 'farm') {
      const raw = new THREE.Group();
      const put = (name: string, x: number, y: number, z: number, ry = 0, s = 1) => {
        const m = model(name);
        m.position.set(x, y, z);
        m.rotation.y = ry;
        m.scale.setScalar(s);
        raw.add(m);
      };
      put('stall-red', 0, 0, 0.15, 0.25, 1.15);
      put('fence', -0.9, 0, -0.55, 0, 0.9);
      put('fence', 0.9, 0, -0.55, Math.PI / 2, 0.9);
      if (lv >= 2) put('lantern', 0.78, 0, 0.7, 0, 0.85);
      if (lv >= 3) put('banner-green', -0.78, 0.1, 0.6, 0, 0.9);
      const baked = bakeBuilding(raw, `town-farm-${lv}`);
      baked.scale.setScalar(1.32);
      vis.structure.add(baked);

      const crop = new THREE.Mesh(
        new THREE.BoxGeometry(2.35, 0.16, 2.35),
        new THREE.MeshStandardMaterial({ color: '#e2b33b', roughness: 0.9 })
      );
      crop.position.y = 0.08;
      crop.receiveShadow = true;
      vis.structure.add(crop);
    }
  }

  private bindInput(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', (e) => {
      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hitPt = new THREE.Vector3();
      if (!this.raycaster.ray.intersectPlane(this.groundPlane, hitPt)) return;

      let tappedPad: BuildPad | null = null;
      let bestD = 2.75;
      for (const pad of this.engine.pads) {
        const d = Math.hypot(pad.x - hitPt.x, pad.z - hitPt.z);
        if (d < bestD) {
          bestD = d;
          tappedPad = pad;
        }
      }

      if (tappedPad) {
        this.handlers.onSelectPad(tappedPad.id);
      } else {
        this.handlers.onSelectPad(null);
        this.handlers.onGroundTap(hitPt.x, hitPt.z);
      }
    });

    dom.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoom = Math.max(0.68, Math.min(1.48, this.zoom + e.deltaY * 0.0008));
        this.updateCameraFrustum();
      },
      { passive: false }
    );
  }

  toggleElevationGrid(): boolean {
    this.showElevationGrid = !this.showElevationGrid;
    this.gridOverlayGroup.visible = this.showElevationGrid;
    return this.showElevationGrid;
  }

  private updateCameraFrustum(): void {
    const w = Math.max(300, this.container.clientWidth);
    const h = Math.max(300, this.container.clientHeight);
    const aspect = w / h;
    const baseHalfH = aspect < 0.8 ? 20.5 : 15.2;
    const halfH = baseHalfH * this.zoom;
    const halfW = halfH * aspect;
    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.updateProjectionMatrix();
  }

  resize(): void {
    const w = Math.max(300, this.container.clientWidth);
    const h = Math.max(300, this.container.clientHeight);
    this.renderer.setSize(w, h);
    this.labelRenderer.setSize(w, h);
    this.updateCameraFrustum();
  }

  // ==================== 7. 60FPS RENDER LOOP ====================
  render(): void {
    const now = performance.now();
    const animDt = Math.min(0.05, Math.max(0.001, (now - this.lastRenderTime) / 1000));
    this.lastRenderTime = now;
    const t = this.engine.time;
    this.frameNo++;

    // Throttled shadow recompute on mobile (2x GPU win!)
    if (this.frameNo % this.shadowEvery === 0) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    // 1. Royal Keep banners
    for (let i = 0; i < this.keepFlags.length; i++) {
      this.keepFlags[i].rotation.y = Math.sin(t * 4.8 + i) * 0.25;
    }
    this.keepGroup.scale.setScalar(this.engine.keepHitFlash > 0.1 ? 1.03 : 1);

    // 2. Rigged Animated Hero + Dust Puffs + Back Gold Stack
    const hx = this.engine.hero.x;
    const hz = this.engine.hero.z;
    const moved = Math.hypot(hx - this.heroLastX, hz - this.heroLastZ);
    this.heroLastX = hx;
    this.heroLastZ = hz;

    this.heroChar.root.position.set(hx, this.engine.hero.y, hz);
    this.heroChar.root.rotation.y = this.engine.hero.yaw;
    if (moved > 0.03) {
      this.heroChar.play('Running_A', 1.25);
      this.dustCooldown -= animDt;
      if (this.dustCooldown <= 0) {
        this.dustCooldown = 0.14;
        this.spawnDust(hx, hz);
      }
    } else {
      this.heroChar.play('Idle_A', 1.0);
    }
    if (this.engine.hero.swingFlash > 0.7 && this.heroSwingPrev <= 0.7) {
      this.heroChar.once('Throw', 1.8);
    }
    this.heroSwingPrev = this.engine.hero.swingFlash;
    this.heroChar.update(animDt);

    this.heroShieldMesh.visible = this.engine.hero.shieldTimer > 0;
    this.heroShieldMesh.rotation.y = t * 2.2;

    // Gold pickup floating popup
    if (this.engine.gold > this.lastGoldSeen) {
      const diff = this.engine.gold - this.lastGoldSeen;
      if (diff <= 15) {
        this.spawnPopup(hx, 2.3, hz, `+${diff}🪙`, 'gold');
      }
    }
    this.lastGoldSeen = this.engine.gold;

    // Update Hero's CoinKeep gold coin stack on back!
    const stackCount = Math.min(40, Math.floor(this.engine.gold / 2));
    this.heroStackMesh.count = stackCount;
    for (let i = 0; i < stackCount; i++) {
      const sway = Math.sin(t * 7 + i * 0.18) * (i * 0.004);
      this.tmpPos.set(sway, 0.72 + i * 0.082, -0.42);
      this.tmpQuat.identity();
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale.setScalar(1));
      this.heroStackMesh.setMatrixAt(i, this.tmpMat);
    }
    if (stackCount > 0) this.heroStackMesh.instanceMatrix.needsUpdate = true;

    // 3. Smooth Orthographic Isometric Camera + Sun follow
    const targetX = hx * 0.48;
    const targetZ = hz * 0.48;
    this.camLookTarget.x += (targetX - this.camLookTarget.x) * 0.1;
    this.camLookTarget.z += (targetZ - this.camLookTarget.z) * 0.1;

    const shakeX = this.engine.shake > 0.02 ? (Math.random() - 0.5) * this.engine.shake * 0.8 : 0;
    const shakeZ = this.engine.shake > 0.02 ? (Math.random() - 0.5) * this.engine.shake * 0.8 : 0;

    this.camera.position.set(
      this.camLookTarget.x + CAM_OFFSET.x + shakeX,
      CAM_OFFSET.y,
      this.camLookTarget.z + CAM_OFFSET.z + shakeZ
    );
    this.camera.lookAt(this.camLookTarget.x, 0, this.camLookTarget.z);

    this.sun.position.set(this.camLookTarget.x + 18, 30, this.camLookTarget.z + 14);
    this.sun.target.position.set(this.camLookTarget.x, 0, this.camLookTarget.z);
    this.sun.target.updateMatrixWorld();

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
            this.spawnPopup(pad.x, vis.hillH + 3.85, pad.z, `🏯 ${PAD_CONFIGS[pad.kind].shortName} Lv.${pad.level}`, 'build');
          }
        }
      }

      if (vis.popTimer > 0) {
        vis.popTimer = Math.max(0, vis.popTimer - animDt);
        const k = 1 - vis.popTimer / 0.36;
        vis.structure.scale.setScalar(Math.max(0.05, easeOutBack(k)));
      } else {
        vis.structure.scale.setScalar(1);
      }

      const isSelected = this.engine.selectedPadId === pad.id;
      if (isSelected) selectedPadObj = pad;

      const frameMat = vis.frame.material as THREE.MeshBasicMaterial;
      frameMat.map = isSelected
        ? this.padTexActive
        : pad.elevation >= 3
          ? this.padTexGold
          : this.padTexGreen;
      vis.frame.visible = !pad.kind || isSelected || pad.standProgress > 0.02;

      vis.progressFill.visible = pad.standProgress > 0.02;
      if (vis.progressFill.visible) {
        vis.progressFill.scale.setScalar(Math.max(0.05, pad.standProgress));
      }

      if (vis.turretHead && this.engine.enemies.length > 0) {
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
      if (vis.crystalSpin) {
        vis.crystalSpin.rotation.y = t * 1.4;
      }

      const nextCost = this.engine.getPadCost(pad, pad.kind ?? pad.allowedKinds[0]);
      if (!pad.kind) {
        const defCfg = PAD_CONFIGS[pad.allowedKinds[0]];
        const elevTag = pad.elevation >= 3 ? '⛰️高地 ' : '';
        vis.labelObj.position.y = vis.hillH + 0.4;
        setDomText(vis.labelEl, `${elevTag}${defCfg.icon} ${nextCost ?? ''}🪙`);
        setDomClass(
          vis.labelEl,
          `world-pad-tag${nextCost !== null && this.engine.gold >= nextCost ? ' afford' : ''}`
        );
      } else {
        const cfg = PAD_CONFIGS[pad.kind];
        const stars = '★'.repeat(pad.level);
        vis.labelObj.position.y = vis.hillH + 2.6 + pad.level * 0.55;
        setDomText(
          vis.labelEl,
          nextCost !== null ? `${stars} ${cfg.shortName} · 升${nextCost}🪙` : `${stars} ${cfg.shortName}`
        );
        setDomClass(
          vis.labelEl,
          `world-pad-tag built${nextCost !== null && this.engine.gold >= nextCost ? ' afford' : ''}`
        );
      }
    }

    // Tactical Wardspire High-Ground Range Ring!
    if (selectedPadObj) {
      const k = selectedPadObj.kind ?? selectedPadObj.allowedKinds[0];
      const baseRange = k === 'catapult' ? 11.5 : k === 'crossbow' ? 9.5 : k === 'beacon' ? 7.2 : 6.0;
      const elev = computeElevationAdvantage(selectedPadObj.elevation, 1);
      const radius = baseRange * elev.rangeMultiplier * this.engine.getMods().towerRange;
      this.rangeRing.visible = true;
      this.rangeRing.position.set(selectedPadObj.x, 0.12, selectedPadObj.z);
      this.rangeRing.scale.setScalar(radius);
    } else {
      this.rangeRing.visible = false;
    }

    // 5. Enemy Camps
    for (const camp of this.engine.camps) {
      const vis = this.campVisuals.get(camp.id);
      if (!vis) continue;
      vis.intactGroup.visible = !camp.destroyed;
      vis.labelObj.visible = !camp.destroyed;
      if (!camp.destroyed) {
        for (const f of vis.flags) f.rotation.y = Math.sin(t * 4.5 + camp.gx) * 0.25;
        const pct = Math.max(4, Math.round((camp.hp / camp.maxHp) * 100));
        if (vis.lastHpPct !== pct) {
          vis.lastHpPct = pct;
          vis.hpBarEl.style.width = `${pct}%`;
        }
      }
    }

    // 6. Dynamic Units, Coins, Projectiles, Fire Oxen, VFX, Dust, Weather & Popups
    this.syncEnemies(animDt);
    this.syncAllies(animDt);
    this.syncCoins(t);
    this.syncProjectiles();
    this.syncFireOxen(t);
    this.syncVfx();
    this.syncChests(t);
    this.syncAutoRoute(t);
    this.updateJuice(animDt);
    this.updateWeather(animDt, t);

    this.renderer.render(this.scene, this.camera);
    this.labelRenderer.render(this.scene, this.camera);
  }

  private updateJuice(dt: number): void {
    for (let i = this.dustPuffs.length - 1; i >= 0; i--) {
      const p = this.dustPuffs[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.dustPuffs.splice(i, 1);
        continue;
      }
      const k = p.life / p.maxLife;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.scale.setScalar(1 + k * 1.4);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.65 * (1 - k);
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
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

  private syncEnemies(animDt: number): void {
    const alive = new Set<number>();
    for (const e of this.engine.enemies) {
      alive.add(e.id);
      let vis = this.enemyVisuals.get(e.id);
      if (!vis) {
        let modelName = 'Skeleton_Warrior';
        let scale = 0.72;
        let walkClip = 'Walking_A';
        let rightW: string | null = 'Skeleton_Blade';
        let leftW: string | null = 'Skeleton_Shield_Small_A';

        if (e.archetype === 'cavalry') {
          modelName = 'Skeleton_Minion';
          scale = 0.68;
          walkClip = 'Running_A';
          rightW = 'Skeleton_Axe';
          leftW = null;
        } else if (e.archetype === 'chariot') {
          modelName = 'Skeleton_Mage';
          scale = 0.85;
          walkClip = 'Walking_B';
          rightW = 'Skeleton_Blade';
          leftW = null;
        } else if (e.archetype === 'heavy') {
          modelName = 'Skeleton_Warrior';
          scale = 0.88;
        } else if (e.archetype === 'boss') {
          modelName = 'Skeleton_Warrior';
          scale = 1.38;
        }

        const ch = new Character3D(modelName, scale, true, RIG_CLIPS, e.color);
        if (rightW) ch.bone('handslotr')?.add(model(rightW));
        if (leftW) ch.bone('handslotl')?.add(model(leftW));
        ch.play(walkClip, e.archetype === 'cavalry' ? 1.35 : 1.1);

        const hpY = e.archetype === 'boss' ? 3.65 : 2.2;
        const barW = e.archetype === 'boss' ? 2.4 : 1.18;
        const hpBg = new THREE.Mesh(
          new THREE.BoxGeometry(barW + 0.08, 0.2, 0.08),
          new THREE.MeshBasicMaterial({ color: '#171412' })
        );
        hpBg.position.set(0, hpY, 0);
        ch.root.add(hpBg);

        const hpBar = new THREE.Mesh(
          new THREE.BoxGeometry(barW, 0.14, 0.12),
          new THREE.MeshBasicMaterial({ color: e.archetype === 'boss' ? '#ffb733' : '#ff4938' })
        );
        hpBar.position.set(0, hpY, 0);
        ch.root.add(hpBar);

        if (e.archetype === 'boss') {
          const bossAura = new THREE.Mesh(
            new THREE.RingGeometry(1.15, 1.5, 24),
            new THREE.MeshBasicMaterial({
              color: '#ff422e',
              transparent: true,
              opacity: 0.8,
              side: THREE.DoubleSide
            })
          );
          bossAura.rotation.x = -Math.PI / 2;
          bossAura.position.y = 0.08;
          ch.root.add(bossAura);
        }

        const charmHalo = new THREE.Mesh(
          new THREE.TorusGeometry(0.65, 0.08, 6, 16),
          new THREE.MeshBasicMaterial({ color: '#d48cff' })
        );
        charmHalo.rotation.x = Math.PI / 2;
        charmHalo.position.y = hpY + 0.35;
        charmHalo.visible = false;
        ch.root.add(charmHalo);

        this.scene.add(ch.root);
        vis = { ch, hpBar, charmHalo };
        this.enemyVisuals.set(e.id, vis);
      }

      vis.ch.root.position.set(e.x, 0.02, e.z);
      vis.ch.root.rotation.y = e.yaw;
      vis.ch.setFlash(e.hitFlash, e.burnTimer > 0 ? 0xff621a : 0xffffff);
      vis.ch.update(animDt * (e.slowTimer > 0 ? 0.55 : 1));
      vis.hpBar.scale.x = Math.max(0.05, e.hp / Math.max(1, e.maxHp));
      vis.charmHalo.visible = e.charmTimer > 0;
    }

    for (const [id, vis] of this.enemyVisuals) {
      if (!alive.has(id)) {
        this.scene.remove(vis.ch.root);
        this.enemyVisuals.delete(id);
      }
    }
  }

  private syncAllies(animDt: number): void {
    const alive = new Set<number>();
    for (const a of this.engine.allies) {
      alive.add(a.id);
      let vis = this.allyVisuals.get(a.id);
      if (!vis) {
        const ch = new Character3D(
          'character-male-b',
          a.isElite ? 1.55 : 1.32,
          true,
          [],
          a.isElite ? 0xffd24d : 0x5bc0de
        );
        ch.play('walk', 1.2);

        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.45, 0.58, 16),
          new THREE.MeshBasicMaterial({
            color: a.isElite ? '#ffd859' : '#6ee7b7',
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.7
          })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.04;
        ch.root.add(ring);

        this.scene.add(ch.root);
        vis = { ch, lastX: a.x, lastZ: a.z };
        this.allyVisuals.set(a.id, vis);
      }

      const moved = Math.hypot(a.x - vis.lastX, a.z - vis.lastZ);
      vis.lastX = a.x;
      vis.lastZ = a.z;
      vis.ch.root.position.set(a.x, 0.02, a.z);
      vis.ch.root.rotation.y = a.yaw;
      vis.ch.play(moved > 0.02 ? 'sprint' : 'idle', 1.15);
      vis.ch.setFlash(a.hitFlash, 0xffffff);
      vis.ch.update(animDt);
    }

    for (const [id, vis] of this.allyVisuals) {
      if (!alive.has(id)) {
        this.scene.remove(vis.ch.root);
        this.allyVisuals.delete(id);
      }
    }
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
      alive.add(p.id);
      let mesh = this.projMeshes.get(p.id);
      if (!mesh) {
        if (p.kind === 'boulder') {
          mesh = model('weapon-ammo-cannonball');
          mesh.scale.setScalar(1.35);
        } else if (p.kind === 'bolt' || p.kind === 'hero_arrow') {
          mesh = model('weapon-ammo-arrow');
          mesh.scale.setScalar(1.1);
        } else {
          mesh = new THREE.Mesh(
            new THREE.BoxGeometry(0.18, 0.18, 1.1),
            new THREE.MeshBasicMaterial({ color: p.color })
          );
        }
        this.projMeshes.set(p.id, mesh);
        this.scene.add(mesh);
      }
      mesh.position.set(p.x, p.y, p.z);
      mesh.lookAt(p.targetX, p.targetY, p.targetZ);
    }
    for (const [id, m] of this.projMeshes) {
      if (!alive.has(id)) {
        this.scene.remove(m);
        this.projMeshes.delete(id);
      }
    }
  }

  private syncFireOxen(t: number): void {
    const alive = new Set<number>();
    for (const ox of this.engine.fireOxen) {
      alive.add(ox.id);
      let mesh = this.oxMeshes.get(ox.id);
      if (!mesh) {
        mesh = new THREE.Group();
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(0.9, 0.78, 1.5),
          new THREE.MeshStandardMaterial({
            color: '#c44b19',
            emissive: '#ff4800',
            emissiveIntensity: 0.75,
            roughness: 0.6
          })
        );
        body.position.y = 0.65;
        body.castShadow = true;
        mesh.add(body);

        const hornMat = new THREE.MeshStandardMaterial({ color: '#ffd866', metalness: 0.7 });
        for (const sx of [-0.36, 0.36]) {
          const horn = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.55, 5), hornMat);
          horn.position.set(sx, 1.0, 0.78);
          horn.rotation.x = Math.PI * 0.35;
          mesh.add(horn);
        }

        const flame = new THREE.Mesh(
          new THREE.ConeGeometry(0.7, 1.5, 6),
          new THREE.MeshBasicMaterial({ color: '#ffcf40' })
        );
        flame.position.set(0, 1.25, -0.45);
        flame.rotation.x = -0.5;
        mesh.add(flame);

        this.oxMeshes.set(ox.id, mesh);
        this.scene.add(mesh);
      }
      mesh.position.set(ox.x, 0.15 + Math.abs(Math.sin(t * 18 + ox.id)) * 0.28, ox.z);
      mesh.rotation.y = ox.yaw;
    }
    for (const [id, m] of this.oxMeshes) {
      if (!alive.has(id)) {
        this.scene.remove(m);
        this.oxMeshes.delete(id);
      }
    }
  }

  private syncChests(t: number): void {
    const alive = new Set<number>();
    for (const ch of this.engine.treasureChests) {
      alive.add(ch.id);
      let g = this.chestMeshes.get(ch.id);
      if (!g) {
        g = new THREE.Group();
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(1.1, 0.78, 0.82),
          new THREE.MeshStandardMaterial({ color: '#b82924', roughness: 0.45, metalness: 0.3 })
        );
        box.position.y = 0.48;
        box.castShadow = true;
        g.add(box);

        const goldBand = new THREE.Mesh(
          new THREE.BoxGeometry(1.16, 0.22, 0.88),
          new THREE.MeshStandardMaterial({
            color: '#ffd859',
            emissive: '#b57b00',
            emissiveIntensity: 0.45,
            metalness: 0.8,
            roughness: 0.2
          })
        );
        goldBand.position.y = 0.62;
        g.add(goldBand);

        // Tall vertical golden sky-beam so player spots treasure drops immediately!
        const beam = new THREE.Mesh(
          new THREE.CylinderGeometry(0.18, 0.55, 6.5, 10, 1, true),
          new THREE.MeshBasicMaterial({
            color: '#ffe478',
            transparent: true,
            opacity: 0.28,
            side: THREE.DoubleSide,
            depthWrite: false
          })
        );
        beam.position.y = 3.4;
        g.add(beam);

        this.chestMeshes.set(ch.id, g);
        this.scene.add(g);
      }
      g.position.set(ch.x, Math.sin(t * 4.5 + ch.id) * 0.14, ch.z);
      g.rotation.y = t * 1.4;
    }
    for (const [id, m] of this.chestMeshes) {
      if (!alive.has(id)) {
        this.scene.remove(m);
        this.chestMeshes.delete(id);
      }
    }
  }

  private syncVfx(): void {
    const alive = new Set<number>();
    for (const v of this.engine.vfx) {
      alive.add(v.id);
      let mesh = this.vfxMeshes.get(v.id);
      if (!mesh) {
        const geo =
          v.kind === 'ring'
            ? new THREE.RingGeometry(0.6, 1.0, 20)
            : new THREE.IcosahedronGeometry(0.75, 1);
        mesh = new THREE.Mesh(
          geo,
          new THREE.MeshBasicMaterial({
            color: v.color,
            transparent: true,
            opacity: 0.82,
            side: THREE.DoubleSide
          })
        );
        if (v.kind === 'ring') mesh.rotation.x = -Math.PI / 2;
        this.vfxMeshes.set(v.id, mesh);
        this.scene.add(mesh);
      }
      const prog = v.life / Math.max(0.01, v.maxLife);
      mesh.position.set(v.x, v.y, v.z);
      mesh.scale.setScalar(0.35 + prog * v.radius);
      (mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.82 * (1 - prog));
    }
    for (const [id, m] of this.vfxMeshes) {
      if (!alive.has(id)) {
        this.scene.remove(m);
        this.vfxMeshes.delete(id);
      }
    }
  }
}
