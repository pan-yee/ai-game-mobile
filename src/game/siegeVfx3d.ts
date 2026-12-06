import * as THREE from 'three';
import { siegeRoadPoint } from './siegeRoutes.ts';
import type { SiegePoint, SiegeVfxEvent } from './siegeTactics.ts';
import { createFireBloomTexture, createReliefTextures } from './textures3d';

type Shape = 'arrow' | 'stone' | 'log' | 'wood' | 'ring' | 'fire' | 'smoke' | 'oil' | 'crater' | 'wave' | 'foam' | 'spike' | 'trail' | 'morale';
type Motion = 'arc' | 'debris' | 'drift' | 'road' | 'ground' | 'hearth';
interface Particle {
  motion: Motion;
  age: number;
  life: number;
  delay: number;
  from: SiegePoint;
  to: SiegePoint;
  size: number;
  arc: number;
  seed: number;
  trail: number;
  road?: readonly SiegePoint[];
}

interface Batch {
  mesh: THREE.InstancedMesh;
  pool: Particle[];
  active: number;
  opacity?: THREE.InstancedBufferAttribute;
}

export class SiegeVfxSystem {
  private readonly batches = new Map<Shape, Batch>();
  private readonly transform = new THREE.Object3D();
  private readonly velocity = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly textures: THREE.CanvasTexture[] = [];
  private trauma = 0;
  private clock = 0;
  private sequence = 0;
  shakeX = 0;
  shakeZ = 0;

  constructor(scene: THREE.Scene) {
    const fire = createFireBloomTexture();
    const smoke = this.glow(['#95857acf', '#75675c9e', '#53494037', '#3f373100']);
    const foam = this.glow(['#edffff', '#b4fcf8cb', '#84ead863', '#68b8df00']);
    const scorched = this.glow(['#180f0ded', '#30201acc', '#582a135c', '#331a0a00']);
    const oil = this.glow(['#e68b2daa', '#b4471ec4', '#3a160e99', '#49190a00']);
    this.makeBatch(scene, 'arrow', new THREE.CylinderGeometry(0.015, 0.032, 1.2, 5), 128, 0xffd187);
    this.makeBatch(scene, 'trail', new THREE.PlaneGeometry(1, 1), 160, 0xffbd52, fire, true);
    this.makeBatch(scene, 'morale', new THREE.RingGeometry(0.87, 1, 40), 24, 0xc38aff, undefined, true);
    this.makeBatch(scene, 'stone', new THREE.IcosahedronGeometry(0.53, 1), 48, 0x746558);
    this.makeBatch(scene, 'log', new THREE.CylinderGeometry(0.22, 0.26, 1.7, 8), 48, 0x6e3f22);
    this.makeBatch(scene, 'wood', new THREE.BoxGeometry(0.11, 0.85, 0.18), 112, 0xb58548);
    this.makeBatch(scene, 'spike', new THREE.ConeGeometry(0.12, 0.8, 4), 80, 0x8d7961);
    this.makeBatch(scene, 'ring', new THREE.RingGeometry(0.87, 1, 40), 32, 0xffc176, undefined, true);
    this.makeBatch(scene, 'fire', new THREE.PlaneGeometry(1, 1), 192, 0xffffff, fire, true);
    this.makeBatch(scene, 'smoke', new THREE.PlaneGeometry(1, 1), 128, 0xffffff, smoke);
    this.makeBatch(scene, 'foam', new THREE.PlaneGeometry(1, 1), 80, 0xffffff, foam);
    this.makeBatch(scene, 'oil', new THREE.PlaneGeometry(1, 1), 64, 0xffffff, oil);
    this.makeBatch(scene, 'crater', new THREE.PlaneGeometry(1, 1), 48, 0xffffff, scorched);
    this.makeBatch(scene, 'wave', new THREE.SphereGeometry(1, 14, 8), 20, 0x6de7d9, foam);
  }

  private glow(colors: string[]): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 31);
    colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    this.textures.push(map);
    return map;
  }

  private makeBatch(scene: THREE.Scene, shape: Shape, geometry: THREE.BufferGeometry, count: number, color: number,
    map?: THREE.Texture, additive = false): void {
    const translucent = Boolean(map) || additive;
    const rock = shape === 'stone' ? createReliefTextures('cliffRock') : null;
    const material = rock ? new THREE.MeshStandardMaterial({
      color, map: rock.albedo, normalMap: rock.normalMap, roughness: 0.94,
      emissive: 0x36190d, emissiveIntensity: 0.38, flatShading: true
    }) : new THREE.MeshBasicMaterial({
      color, map, transparent: translucent, opacity: shape === 'wave' ? 0.64 : 1,
      depthWrite: !translucent,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      toneMapped: !additive
    });
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.renderOrder = shape === 'oil' || shape === 'crater' ? 1 : shape === 'smoke' ? 4 : 3;
    scene.add(mesh);
    const pool = Array.from({ length: count }, (): Particle => ({
      motion: 'ground', age: 0, life: 0, delay: 0, from: { x: 0, z: 0 }, to: { x: 0, z: 0 }, size: 1, arc: 0, seed: 0, trail: 0
    }));
    const batch: Batch = { mesh, pool, active: 0 };
    if (
      shape === 'smoke' || shape === 'fire' || shape === 'ring' || shape === 'morale' ||
      shape === 'oil' || shape === 'crater' || shape === 'foam' || shape === 'trail' || shape === 'wave'
    ) {
      batch.opacity = new THREE.InstancedBufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('particleOpacity', batch.opacity);
      material.customProgramCacheKey = () => 'siege-vfx-opacity';
      material.onBeforeCompile = shader => {
        shader.vertexShader = 'attribute float particleOpacity; varying float vParticleOpacity;\n' +
          shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvParticleOpacity = particleOpacity;');
        shader.fragmentShader = 'varying float vParticleOpacity;\n' +
          shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vParticleOpacity;');
      };
    }
    this.batches.set(shape, batch);
  }

  private add(shape: Shape, motion: Motion, from: SiegePoint, to: SiegePoint, life: number,
    size: number, arc = 0, delay = 0, road?: readonly SiegePoint[]): void {
    const batch = this.batches.get(shape)!;
    let p: Particle;
    if (batch.active === batch.pool.length) {
      if (motion === 'hearth') return;
      // Ring-buffer eviction: evict oldest ambient hearth particle first, else oldest combat particle.
      let evictIdx = -1;
      let oldestHearthAge = -Infinity;
      let oldestAnyIdx = 0;
      let oldestAnyProgress = -Infinity;
      for (let i = 0; i < batch.active; i++) {
        const cand = batch.pool[i];
        const effAge = cand.age - cand.delay;
        const progress = effAge / Math.max(0.01, cand.life);
        if (cand.motion === 'hearth' && effAge > oldestHearthAge) {
          oldestHearthAge = effAge;
          evictIdx = i;
        }
        if (progress > oldestAnyProgress) {
          oldestAnyProgress = progress;
          oldestAnyIdx = i;
        }
      }
      p = batch.pool[evictIdx >= 0 ? evictIdx : oldestAnyIdx];
    } else {
      p = batch.pool[batch.active++];
    }
    p.motion = motion;
    p.age = 0;
    p.life = life;
    p.from = from;
    p.to = to;
    p.size = size;
    p.arc = arc;
    p.delay = delay;
    p.seed = (++this.sequence * 0.61803399) % 1;
    p.trail = 0;
    p.road = road;
  }

  addCameraShake(intensity: number): void {
    this.trauma = Math.min(1, Math.max(this.trauma, intensity));
  }

  spawnArrowVolley(from: SiegePoint, to: SiegePoint, count = 1): void {
    for (let i = 0; i < count; i++) {
      const angle = i * 2.4 + this.sequence;
      const spread = count > 1 ? Math.sqrt(i) * 0.47 : 0;
      const target = { x: to.x + Math.cos(angle) * spread, z: to.z + Math.sin(angle) * spread, y: to.y ?? 0.16 };
      const distance = Math.hypot(to.x - from.x, to.z - from.z);
      this.add('arrow', 'arc', from, target, 0.48 + Math.min(0.58, distance * 0.021), 1, 1.6 + distance * 0.17, i * 0.023);
    }
  }

  spawnTrebuchetBarrage(from: SiegePoint, to: SiegePoint, count = 1): void {
    for (let i = 0; i < count; i++) this.add('stone', 'arc', from, to, 1.35, 0.84, 8.5, i * 0.08);
  }

  spawnRollingLogs(road: readonly SiegePoint[], burningBoulders = false): void {
    for (let i = 0; i < 6; i++) {
      this.add(burningBoulders || i % 3 === 2 ? 'stone' : 'log', 'road', road[0], road[road.length - 1], 2.4, 1.1, i % 2 ? -0.8 : 0.8, i * 0.085, road);
      if (burningBoulders) this.add('fire', 'road', road[0], road[road.length - 1], 2.4, 1.35, i % 2 ? -0.8 : 0.8, i * 0.085, road);
    }
  }

  spawnOilFireCarpet(road: readonly SiegePoint[]): void {
    for (let i = 1; i <= 9; i++) {
      const point = siegeRoadPoint(road, i / 10);
      if (Math.hypot(point.x, point.z) < 3) continue;
      this.add('oil', 'ground', point, point, 7, 3.8);
      this.add('fire', 'drift', { ...point, y: 0.6 }, { ...point, y: 1.3 }, 7, 2.4, 1, i * 0.06);
      this.add('fire', 'drift', { x: point.x + 0.55, z: point.z, y: 0.5 }, { ...point, y: 1.25 }, 7, 1.8, 1, i * 0.06);
      this.add('smoke', 'drift', { ...point, y: 1 }, { x: point.x + 1.8, z: point.z + 1, y: 4.3 }, 7, 2.7);
    }
  }

  spawnGateBreachBurst(at: SiegePoint, count = 14, collapsed = false): void {
    this.scatter('wood', at, count, collapsed ? 5.5 : 3.3, 2.4);
    this.plume(at, collapsed ? 11 : 5, collapsed ? 8 : 3.3);
    this.add('ring', 'ground', at, at, 0.62, collapsed ? 7 : 3.3);
    this.add('fire', 'drift', { ...at, y: 1.3 }, { ...at, y: 1.7 }, 0.52, collapsed ? 6 : 3);
    this.addCameraShake(collapsed ? 0.95 : 0.55);
  }

  spawnCaravanBurst(at: SiegePoint): void {
    this.add('ring', 'ground', at, at, 0.52, 3.6);
    for (let i = 0; i < 16; i++) {
      const angle = i * Math.PI * (3 - Math.sqrt(5));
      const radius = 1.4 + i % 4 * 0.38;
      this.add('fire', 'drift', { ...at, y: 1.4 },
        { x: at.x + Math.cos(angle) * radius, z: at.z + Math.sin(angle) * radius, y: 3 + i % 3 * 0.45 },
        0.42 + i % 4 * 0.08, 0.26);
    }
  }

  spawnFloodWave(road: readonly SiegePoint[]): void {
    const end = road[road.length - 1];
    for (let i = 0; i < 4; i++) this.add('wave', 'road', road[0], end, 2.8, 1.5, (i - 1.5) * 1.1, i * 0.075, road);
  }

  spawnGateEmbers(at: SiegePoint): void {
    this.add('smoke', 'drift', { ...at, y: 0.95 }, { x: at.x + 0.66, z: at.z - 0.35, y: 3.85 }, 1.8, 2.15);
    for (let i = 0; i < 3; i++) {
      const x = at.x + (i - 1) * 0.34;
      this.add('fire', 'drift', { x, y: 0.56 + i * 0.17, z: at.z }, { x: x + 0.49, y: 2 + i * 0.31, z: at.z + 0.16 }, 0.65 + i * 0.17, 0.34 + i * 0.07);
    }
  }

  spawnHearth(at: SiegePoint, size: number): void {
    // Leave room in the shared batches for combat bursts.
    if (this.batches.get('smoke')!.active < 40) {
      this.add('smoke', 'hearth', at, { x: at.x + 0.84, z: at.z - 0.49, y: (at.y ?? 0) + 2.6 }, 2.65, size * 1.9);
    }
    if (this.batches.get('fire')!.active < 44) {
      this.add('fire', 'hearth', at, { x: at.x + 1.45, z: at.z - 0.82, y: (at.y ?? 0) + 1.8 }, 1.8, size * 0.31);
    }
  }

  spawnOxTrail(at: SiegePoint): void {
    this.add('fire', 'drift', at, { ...at, y: (at.y ?? 0) + 0.8 }, 0.65, 2);
    this.add('smoke', 'drift', at, { ...at, y: (at.y ?? 0) + 1.3 }, 0.9, 1.45);
  }

  spawnSmokeScreen(road: readonly SiegePoint[]): void {
    for (let i = 0; i < 8; i++) {
      const at = siegeRoadPoint(road, (i + 1) / 9);
      this.add('smoke', 'drift', { ...at, y: 0.9 }, { x: at.x + 3.2, z: at.z - 2, y: 4.6 }, 7, 5.2, 0, i * 0.11);
    }
  }

  private scatter(shape: Shape, at: SiegePoint, count: number, radius: number, height: number): void {
    for (let i = 0; i < count; i++) {
      const angle = i * 2.39996;
      const distance = radius * (0.33 + 0.67 * (i % 6) / 5);
      const point = { x: at.x + Math.cos(angle) * distance, z: at.z + Math.sin(angle) * distance, y: 0.13 };
      this.add(shape, 'debris', { ...at, y: at.y ?? 0.8 }, point, 0.65 + (i % 5) * 0.115, 0.55 + i % 3 * 0.16, height * (0.45 + (i % 6) * 0.09));
    }
  }

  private plume(at: SiegePoint, count: number, height: number): void {
    for (let i = 0; i < count; i++) {
      const y = height * (i + 1) / count;
      this.add('smoke', 'drift', { ...at, y: 0.8 }, { x: at.x + 0.27 * i, z: at.z + 0.16 * i, y },
        1.25 + i * 0.32, 2.1 + i * 0.43, 0, i * 0.11);
    }
  }

  private impact(at: SiegePoint): void {
    this.scatter('fire', at, 6, 2.7, 1.4);
    this.scatter('stone', at, 4, 3.1, 1.4);
    this.plume(at, 3, 4.3);
    this.add('ring', 'ground', at, at, 0.55, 4.4);
    this.add('crater', 'ground', at, at, 7, 3.7);
    this.addCameraShake(0.63);
  }

  dispatch(event: SiegeVfxEvent): void {
    const { kind, from, to = from, count, road = [from, to] } = event;
    switch (kind) {
      case 'arrow': this.spawnArrowVolley(from, to, count); break;
      case 'trebuchet': this.spawnTrebuchetBarrage(from, to, count); break;
      case 'logs': this.spawnRollingLogs(road, event.burningBoulders); break;
      case 'oil': this.spawnOilFireCarpet(road); break;
      case 'breach': this.spawnGateBreachBurst(from, count); break;
      case 'collapse':
        this.spawnGateBreachBurst(from, 30, true);
        for (const side of [-1, 1]) {
          const edge = { x: from.x + side * 1.85, z: from.z - side * 1.3, y: 1.2 };
          this.scatter('wood', edge, 9, 3.6, 2.6);
          this.plume(edge, 5, 6.5);
        }
        break;
      case 'flood': this.spawnFloodWave(road); break;
      case 'smoke': this.spawnSmokeScreen(road); break;
      case 'tunnel':
        this.impact(from);
        this.spawnGateBreachBurst(from, 24, true);
        this.add('crater', 'ground', from, from, 12, 7.5);
        break;
      case 'fire_field': {
        const radius = event.radius ?? 3;
        this.add('oil', 'ground', from, from, 0.65, radius * 2);
        for (let i = 0; i < 3; i++) {
          const angle = i * Math.PI * 2 / 3 + from.x;
          const base = { x: from.x + Math.cos(angle) * radius * 0.48, z: from.z + Math.sin(angle) * radius * 0.48, y: 0.4 };
          this.add('fire', 'drift', base, { ...base, y: 1.35 }, 0.64, 2.1);
        }
        break;
      }
      case 'caltrops':
      case 'traps':
        for (let i = 1; i <= 12; i++) {
          const point = siegeRoadPoint(road, i / 13);
          this.add('spike', 'ground', { ...point, y: 0.42 }, point, event.kind === 'caltrops' ? 8 : 7, 1.15);
          this.add('log', 'ground', { x: point.x + 0.48, z: point.z, y: 0.22 }, point, event.kind === 'caltrops' ? 8 : 7, 0.75);
        }
        break;
      case 'barrier':
        for (let i = 0; i < 18; i++) {
          const angle = i * Math.PI / 9;
          const p = { x: from.x + Math.cos(angle) * 4.4, z: from.z + Math.sin(angle) * 4.4, y: (from.y ?? 0) + 1.2 };
          this.add('fire', 'drift', p, p, 5, 3.5, 1);
        }
        this.add('ring', 'ground', from, from, 0.95, 9);
        break;
      case 'morale':
        for (let i = 0; i < 4; i++) this.add(i % 2 ? 'ring' : 'morale', 'ground', from, from, 1.55, 9.6, 0, i * 0.23);
        this.plume(from, 5, 4.2);
        break;
      case 'oxen':
        this.scatter('fire', from, 13, 5, 1.25);
        this.add('ring', 'ground', from, from, 0.82, 5);
        break;
      case 'horn':
        this.add('ring', 'ground', from, from, 0.95, 8.4);
        this.addCameraShake(0.32);
        break;
    }
  }

  update(dt: number, camera: THREE.Camera): void {
    this.clock += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.35);
    const shake = this.trauma ** 2 * 0.72;
    this.shakeX = Math.sin(this.clock * 63) * shake;
    this.shakeZ = Math.sin(this.clock * 81 + 1.6) * shake;
    const obj = this.transform;
    for (const [shape, batch] of this.batches) {
      let visible = 0;
      for (let i = batch.active - 1; i >= 0; i--) {
        const p = batch.pool[i];
        p.age += dt;
        const age = p.age - p.delay;
        if (age < 0) continue;
        const stuck = shape === 'arrow' && p.motion === 'arc' ? 0.7 : 0;
        if (age >= p.life + stuck) {
          const last = --batch.active;
          batch.pool[i] = batch.pool[last];
          batch.pool[last] = p;
          if (p.motion === 'arc' && shape === 'stone') this.impact(p.to);
          continue;
        }
        const t = Math.min(age / p.life, 1);
        const fromY = p.from.y ?? 0.06;
        const toY = p.to.y ?? 0.06;
        const dx = p.to.x - p.from.x;
        const dz = p.to.z - p.from.z;
        obj.position.set(p.from.x + dx * t, fromY + (toY - fromY) * t, p.from.z + dz * t);
        obj.rotation.set(0, 0, 0);
        let scale = p.size;
        if (p.motion === 'arc' || p.motion === 'debris') {
          obj.position.y += 4 * p.arc * t * (1 - t);
          if (shape === 'arrow') {
            this.velocity.set(dx, toY - fromY + 4 * p.arc * (1 - 2 * t), dz).normalize();
            obj.quaternion.setFromUnitVectors(this.up, this.velocity);
          } else obj.rotation.set(age * 13, p.seed * 6, age * 8);
          if (t < 1 && age >= p.trail && shape === 'arrow') {
            p.trail = age + 0.045;
            const point = { x: obj.position.x, y: obj.position.y, z: obj.position.z };
            this.add('trail', 'drift', point, point, 0.16, 0.46);
          }
          if (t < 1 && p.motion === 'arc' && age >= p.trail && shape === 'stone') {
            p.trail = age + 0.061;
            const point = { x: obj.position.x, y: obj.position.y, z: obj.position.z };
            this.add('fire', 'drift', point, { ...point, y: point.y + 0.63 }, 0.42, 1.65);
          }
          if (p.motion === 'debris') scale *= Math.min(1, (1 - t) * 4);
        } else if (p.motion === 'hearth') {
          obj.position.x += Math.sin(t * 5 + p.seed * 4) * t * 0.39;
          obj.position.z += Math.sin(t * 4 + p.seed * 8) * t * 0.28;
        } else if (p.motion === 'road') {
          const point = siegeRoadPoint(p.road!, t);
          const next = siegeRoadPoint(p.road!, Math.min(1, t + 0.012));
          const yaw = Math.atan2(next.x - point.x, next.z - point.z);
          obj.position.set(point.x + Math.cos(yaw) * p.arc, shape === 'wave' ? 0.69 : 0.39, point.z - Math.sin(yaw) * p.arc);
          obj.rotation.set(shape === 'wave' ? 0 : Math.PI / 2, yaw, shape === 'wave' ? 0 : age * 12);
          if (age >= p.trail) {
            p.trail = age + 0.11;
            const splash = { x: obj.position.x, z: obj.position.z, y: obj.position.y };
            const drift = { x: splash.x + Math.cos(yaw), z: splash.z - Math.sin(yaw), y: splash.y + 0.72 };
            this.add(shape === 'wave' ? 'foam' : shape === 'log' ? 'fire' : 'smoke', 'drift', splash, drift, 0.65, 1.9);
            if (shape === 'log') this.add('smoke', 'drift', { ...splash, y: 0.2 }, drift, 0.7, 1.7);
          }
        } else if (shape === 'oil' || shape === 'crater' || shape === 'ring' || shape === 'morale') {
          obj.rotation.x = -Math.PI / 2;
          obj.position.y = 0.08;
          if (shape === 'ring' || shape === 'morale') scale *= 1 - 0.88 * (1 - t) ** 2;
        } else if (shape === 'spike' || shape === 'log') {
          obj.rotation.set(0.35, p.seed * Math.PI, shape === 'log' ? Math.PI / 2 : 0.65);
        }

        if (shape === 'smoke' || shape === 'foam' || shape === 'fire' || shape === 'trail') {
          obj.quaternion.copy(camera.quaternion);
          obj.rotateZ(p.seed * 6 + t * 0.7);
          if (shape === 'smoke') {
            scale *= 0.65 + t * 0.78;
          } else {
            const fade = p.motion === 'hearth' ? 1 : Math.min(1, (1 - t) * 4.5);
            scale *= fade * (shape === 'fire' ? 0.82 + 0.18 * Math.sin(age * 19 + p.seed * 38) : 0.65 + t * 0.6);
          }
        }
        if (batch.opacity) {
          let opacity = 1;
          if (p.motion === 'hearth') {
            opacity = THREE.MathUtils.smoothstep(t, 0, 0.12) * Math.pow(1 - t, 1.25) * (shape === 'smoke' ? 0.45 : 0.95);
          } else if (shape === 'ring' || shape === 'morale') {
            opacity = 0.68 * (1 - t) ** 2;
          } else if (shape === 'smoke') {
            opacity = THREE.MathUtils.smoothstep(t, 0, 0.14) * Math.pow(1 - t, 1.4) * 0.85;
          } else if (shape === 'oil' || shape === 'crater') {
            const fadeIn = THREE.MathUtils.smoothstep(t, 0, 0.08);
            const fadeOut = t > 0.75 ? 1 - (t - 0.75) / 0.25 : 1;
            opacity = fadeIn * fadeOut;
          } else if (shape === 'wave') {
            const fadeIn = THREE.MathUtils.smoothstep(t, 0, 0.1);
            const fadeOut = t > 0.8 ? 1 - (t - 0.8) / 0.2 : 1;
            opacity = fadeIn * fadeOut;
          } else {
            opacity = THREE.MathUtils.smoothstep(t, 0, 0.1) * Math.pow(1 - t, 1.25);
          }
          batch.opacity.setX(visible, Math.max(0, Math.min(1, opacity)));
        }
        obj.scale.setScalar(scale);
        if (shape === 'wave') obj.scale.set(scale * 1.7, scale * (0.65 + 0.13 * Math.sin(age * 12)), scale * 0.51);
        obj.updateMatrix();
        batch.mesh.setMatrixAt(visible++, obj.matrix);
      }
      batch.mesh.count = visible;
      if (visible) {
        batch.mesh.instanceMatrix.needsUpdate = true;
        if (batch.opacity) batch.opacity.needsUpdate = true;
      }
    }
  }

  reset(): void {
    for (const { mesh } of this.batches.values()) mesh.count = 0;
    for (const batch of this.batches.values()) batch.active = 0;
    this.trauma = this.shakeX = this.shakeZ = this.sequence = this.clock = 0;
  }

  dispose(): void {
    for (const { mesh } of this.batches.values()) {
      mesh.removeFromParent();
      mesh.dispose();
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    for (const map of this.textures) map.dispose();
    this.batches.clear();
  }
}
