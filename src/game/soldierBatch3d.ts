import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildWarringUnit, clearScenePropGroup } from './zhanguoProps3d';
import type { AllyUnitClass, EnemyArchetype } from './war3dEngine';

type UnitKind = AllyUnitClass | EnemyArchetype;
const FACTION_MARKER = 0xff00ff;
const marker = new THREE.Color(FACTION_MARKER);

export function isRegularSoldier(kind: UnitKind): boolean {
  return kind !== 'boss' && kind !== 'ram' && kind !== 'chariot' &&
    kind !== 'siege_ram' && kind !== 'siege_tower';
}

function createSoldierGeometry(kind: UnitKind): THREE.BufferGeometry {
  const { root } = buildWarringUnit(kind, FACTION_MARKER, '', false);
  root.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  root.traverse(part => {
    if (!(part instanceof THREE.Mesh) || !(part.material instanceof THREE.MeshStandardMaterial)) return;
    const source = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    source.applyMatrix4(part.matrixWorld);
    const positions = source.getAttribute('position');
    const sourceColors = part.material.vertexColors ? source.getAttribute('color') : undefined;
    const vertexColor = new THREE.Color();
    const colors = new Float32Array(positions.count * 3);
    const faction = new Float32Array(positions.count);
    for (let i = 0; i < positions.count; i++) {
      if (sourceColors) vertexColor.setRGB(sourceColors.getX(i), sourceColors.getY(i), sourceColors.getZ(i));
      else vertexColor.copy(part.material.color);
      if (vertexColor.equals(marker)) {
        faction[i] = 1;
        vertexColor.setRGB(1, 1, 1);
      }
      vertexColor.toArray(colors, i * 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', positions);
    geometry.setAttribute('normal', source.getAttribute('normal'));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('factionMask', new THREE.BufferAttribute(faction, 1));
    parts.push(geometry);
  });
  const merged = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  clearScenePropGroup(root);
  return merged;
}

function createMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.86, vertexColors: true });
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <color_pars_vertex>', `#include <color_pars_vertex>
        attribute float factionMask;
        attribute vec4 soldierEffect;
        attribute vec2 soldierAction;
        varying vec4 vSoldierEffect;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          float walkPhase = soldierEffect.z;
          float moveAmt = clamp(soldierEffect.w, 0.0, 1.0);
          float atk = sin(clamp(soldierAction.x, 0.0, 1.0) * 3.14159);
          float sideSign = smoothstep(-0.06, 0.06, position.x) * 2.0 - 1.0;
          float legDist = max(0.0, 0.64 - position.y);
          float stepWave = sin(walkPhase) * sideSign * moveAmt;
          transformed.z += stepWave * legDist * 0.50;
          transformed.y += max(0.0, stepWave) * legDist * 0.22;
          transformed.y += abs(sin(walkPhase)) * 0.06 * moveAmt;
          float upperMask = smoothstep(0.65, 1.25, position.y);
          transformed.z += upperMask * atk * 0.34;
        }`)
      .replace('#include <color_vertex>', `vColor = mix(color, instanceColor, factionMask);
        vSoldierEffect = soldierEffect;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <color_pars_fragment>', `#include <color_pars_fragment>
        varying vec4 vSoldierEffect;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float dither = fract(dot(floor(gl_FragCoord.xy), vec2(0.75487766, 0.56984029)));
        if (dither > vSoldierEffect.y) discard;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), vSoldierEffect.x);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(0.9) * vSoldierEffect.x;`);
  };
  return material;
}

function toFloat32Attr(attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, itemSize: number): THREE.BufferAttribute {
  const out = new Float32Array(attr.count * itemSize);
  for (let i = 0; i < attr.count; i++) {
    out[i * itemSize] = attr.getX(i);
    if (itemSize >= 2) out[i * itemSize + 1] = attr.getY(i);
    if (itemSize >= 3) out[i * itemSize + 2] = attr.getZ(i);
  }
  return new THREE.BufferAttribute(out, itemSize);
}

function normalizeForMerge(source: THREE.BufferGeometry, partTint: number): THREE.BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const pos = g.getAttribute('position');
  const norm = g.getAttribute('normal');
  const uv = g.getAttribute('uv');
  const clean = new THREE.BufferGeometry();
  clean.setAttribute('position', toFloat32Attr(pos, 3));
  clean.setAttribute('normal', toFloat32Attr(norm, 3));
  if (uv) {
    clean.setAttribute('uv', toFloat32Attr(uv, 2));
  } else {
    const fallbackUv = new Float32Array(pos.count * 2).fill(0.5);
    clean.setAttribute('uv', new THREE.BufferAttribute(fallbackUv, 2));
  }
  const tintArr = new Float32Array(pos.count).fill(partTint);
  clean.setAttribute('partTint', new THREE.BufferAttribute(tintArr, 1));
  g.dispose();
  return clean;
}

function makeAccessory(
  geo: THREE.BufferGeometry,
  partTint: number,
  px: number, py: number, pz: number,
  rx = 0, ry = 0, rz = 0
): THREE.BufferGeometry {
  const m = new THREE.Matrix4()
    .makeTranslation(px, py, pz)
    .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
  geo.applyMatrix4(m);
  const normalized = normalizeForMerge(geo, partTint);
  geo.dispose();
  return normalized;
}

/** Attach readable 3D class silhouette gear (shield / crossbow / war banner / oil keg) at 0 extra draw calls. */
function buildClassSculptedGeo(baseSculpted: THREE.BufferGeometry, kind: UnitKind): THREE.BufferGeometry {
  const extras: THREE.BufferGeometry[] = [];
  if (kind === 'heavy' || kind === 'halberdier') {
    // Burnished Qin bronze tower shield on left forearm + bronze helmet crest
    extras.push(makeAccessory(new THREE.BoxGeometry(0.11, 0.90, 0.56), 1, 0.36, 0.86, 0.28, 0, 0.34, 0));
    extras.push(makeAccessory(new THREE.BoxGeometry(0.13, 0.54, 0.40), 2, 0.37, 0.88, 0.30, 0, 0.34, 0));
    extras.push(makeAccessory(new THREE.BoxGeometry(0.08, 0.22, 0.36), 1, 0, 1.76, 0.02));
  } else if (kind === 'archer' || kind === 'mohist_pyro') {
    // Diagonal back quiver + horizontal drawn crossbow/bow prod in front
    extras.push(makeAccessory(new THREE.CylinderGeometry(0.09, 0.075, 0.62, 6), 1, -0.10, 1.12, -0.26, 0.22, 0, 0.35));
    extras.push(makeAccessory(new THREE.BoxGeometry(0.88, 0.065, 0.085), 1, 0.02, 1.08, 0.42, 0, 0, 0.06));
    extras.push(makeAccessory(new THREE.BoxGeometry(0.06, 0.06, 0.52), 2, 0.02, 1.09, 0.34));
  } else if (kind === 'bannerman') {
    // Tall fluttering 2.9u Warring States war banner rising high above the crowd
    extras.push(makeAccessory(new THREE.CylinderGeometry(0.032, 0.038, 2.75, 5), 1, -0.24, 1.50, -0.20));
    extras.push(makeAccessory(new THREE.BoxGeometry(0.045, 0.86, 0.62), 2, -0.24, 2.42, -0.52));
    extras.push(makeAccessory(new THREE.ConeGeometry(0.07, 0.20, 4), 1, -0.24, 2.94, -0.20));
  } else if (kind === 'sapper') {
    // Glowing fire-oil keg strapped to back
    extras.push(makeAccessory(new THREE.CylinderGeometry(0.17, 0.16, 0.46, 8), 1, 0, 1.04, -0.30, 0.15, 0, 0));
    extras.push(makeAccessory(new THREE.SphereGeometry(0.10, 6, 5), 2, 0, 1.32, -0.28));
  }
  if (!extras.length) return baseSculpted.clone();
  const parts = [baseSculpted.clone(), ...extras];
  const merged = mergeGeometries(parts) ?? baseSculpted.clone();
  for (const p of parts) p.dispose();
  return merged;
}

export class SoldierBatcher {
  private readonly batches = new Map<UnitKind, THREE.InstancedMesh>();
  private readonly material = createMaterial();
  private sculptedGeo?: THREE.BufferGeometry;
  private sculptedMat?: THREE.MeshStandardMaterial;
  private readonly tint = new THREE.Color();
  private readonly root = new THREE.Object3D();
  count = 0;

  constructor(private readonly scene: THREE.Scene) {}

  /** Upgrade regular foot soldiers to the Tripo Studio PBR mesh while staying 1 DrawCall per unit kind. */
  setSculptedPrototype(sourceGeo: THREE.BufferGeometry, sourceMat: THREE.MeshStandardMaterial): void {
    if (this.sculptedGeo) return;
    const rawGeo = sourceGeo.clone();
    // Rotate -90 deg FIRST so Tripo +X front faces +Z, then center X/Z and ground feet cleanly at Y=0
    rawGeo.rotateY(-Math.PI / 2);
    rawGeo.computeBoundingBox();
    const box = rawGeo.boundingBox!;
    const h = Math.max(0.1, box.max.y - box.min.y);
    const scale = 1.72 / h;
    const cx = (box.min.x + box.max.x) * 0.5;
    const cz = (box.min.z + box.max.z) * 0.5;
    const m = new THREE.Matrix4()
      .makeScale(scale, scale, scale)
      .multiply(new THREE.Matrix4().makeTranslation(-cx, -box.min.y, -cz));
    rawGeo.applyMatrix4(m);
    const geo = normalizeForMerge(rawGeo, 0);
    rawGeo.dispose();

    const mat = sourceMat.clone();
    mat.color.setHex(0xffffff);
    mat.envMapIntensity = 0;
    mat.metalness = Math.min(mat.metalness ?? 0.35, 0.24);
    mat.roughness = Math.min(mat.roughness ?? 0.75, 0.62);
    mat.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <color_pars_vertex>', `#include <color_pars_vertex>
          attribute float partTint;
          attribute vec4 soldierEffect;
          attribute vec2 soldierAction;
          varying vec4 vSoldierEffect;
          varying vec3 vFactionTint;
          varying float vArmorHeight;
          varying float vPartTint;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          {
            // Kinematic GPU walking gait + combat strike lunge + war banner wind flutter
            float walkPhase = soldierEffect.z;
            float moveAmt = clamp(soldierEffect.w, 0.0, 1.0);
            float atk = sin(clamp(soldierAction.x, 0.0, 1.0) * 3.14159);
            float sideSign = smoothstep(-0.07, 0.07, position.x) * 2.0 - 1.0;
            float legDist = max(0.0, 0.80 - position.y);
            float stepWave = sin(walkPhase) * sideSign * moveAmt;
            transformed.z += stepWave * legDist * 0.62;
            transformed.y += max(0.0, stepWave) * legDist * 0.26;
            // Opposite arm/weapon counter-swing
            float armMask = smoothstep(0.14, 0.26, abs(position.x))
              * smoothstep(0.58, 0.82, position.y)
              * (1.0 - smoothstep(1.26, 1.46, position.y));
            transformed.z -= stepWave * armMask * 0.36;
            transformed.y += abs(stepWave) * armMask * 0.06;
            // Rhythmic march bounce, forward charge lean & shoulder weight shift
            float upperMask = smoothstep(0.70, 1.45, position.y);
            transformed.y += abs(sin(walkPhase)) * 0.085 * moveAmt;
            transformed.z += upperMask * 0.15 * moveAmt;
            transformed.x += sin(walkPhase) * 0.05 * upperMask * moveAmt;
            // Combat attack thrust & upper-body lunge
            float rightArmMask = smoothstep(-0.08, -0.24, position.x) * smoothstep(0.58, 1.05, position.y);
            transformed.z += upperMask * atk * 0.34 + rightArmMask * atk * 0.44;
            transformed.y += rightArmMask * atk * 0.12 - upperMask * atk * 0.05;
            // Flutter tall war banners (y > 1.85) in the battlefield wind
            float bannerMask = smoothstep(1.85, 2.35, position.y);
            transformed.x += sin(walkPhase * 1.35 + position.z * 4.2) * 0.10 * bannerMask;
            // Calm subtle chest breathing when standing guard (feet planted solidly on ground)
            transformed.y += sin(walkPhase) * 0.018 * upperMask * (1.0 - moveAmt);
          }`)
        .replace('#include <color_vertex>', `
          vSoldierEffect = soldierEffect;
          vArmorHeight = clamp(position.y / 1.72, 0.0, 1.0);
          vPartTint = partTint;
          #ifdef USE_INSTANCING_COLOR
            vFactionTint = instanceColor;
          #else
            vFactionTint = vec3(1.0);
          #endif`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <color_pars_fragment>', `#include <color_pars_fragment>
          varying vec4 vSoldierEffect;
          varying vec3 vFactionTint;
          varying float vArmorHeight;
          varying float vPartTint;`)
        .replace('#include <color_fragment>', `
          if (vSoldierEffect.y < 0.99) {
            float dither = fract(dot(floor(gl_FragCoord.xy), vec2(0.75487766, 0.56984029)));
            if (dither > vSoldierEffect.y) discard;
          }
          if (vPartTint > 1.5) {
            // Vivid faction war banner cloth / shield emblem
            diffuseColor.rgb = vFactionTint * 1.15 + vec3(0.06);
          } else if (vPartTint > 0.5) {
            // Burnished Warring States bronze shield / crossbow / helmet crest
            diffuseColor.rgb = vec3(0.56, 0.45, 0.27);
          } else {
            // Preserve real sculpted dark-iron & bronze PBR armor on legs, weapon, helmet & face!
            vec3 baseArmor = pow(max(diffuseColor.rgb, vec3(0.005)), vec3(0.84)) * 1.42 + vec3(0.028);
            float luma = dot(baseArmor, vec3(0.299, 0.587, 0.114));
            // Tint ONLY the upper torso/shoulder surcoat & cloak band (0.42..0.82) + helmet plume tip (>0.92), never the whole figure!
            float cloakBand = smoothstep(0.40, 0.56, vArmorHeight) * (1.0 - smoothstep(0.74, 0.86, vArmorHeight));
            float plumeTip = smoothstep(0.90, 0.98, vArmorHeight);
            float factionMask = clamp(cloakBand * 0.62 + plumeTip * 0.55, 0.0, 0.68);
            vec3 tintedCloth = vFactionTint * (0.28 + luma * 1.55);
            diffuseColor.rgb = mix(baseArmor, tintedCloth, factionMask);
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), vSoldierEffect.x);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float cloakEmissive = smoothstep(0.42, 0.60, vArmorHeight) * (1.0 - smoothstep(0.76, 0.88, vArmorHeight));
          float bannerEmissive = vPartTint > 1.5 ? 0.14 : 0.0;
          totalEmissiveRadiance += vFactionTint * (0.04 * cloakEmissive + bannerEmissive) + vec3(0.014) + vec3(0.85) * vSoldierEffect.x;`);
    };
    mat.needsUpdate = true;

    this.sculptedGeo = geo;
    this.sculptedMat = mat;
    // Rebuild active regular humanoid batches on next frame cleanly
    for (const [kind, mesh] of [...this.batches.entries()]) {
      if (kind === 'cavalry') continue;
      mesh.removeFromParent();
      mesh.dispose();
      mesh.geometry.dispose();
      this.batches.delete(kind);
    }
  }

  begin(): void {
    this.count = 0;
    for (const mesh of this.batches.values()) mesh.count = 0;
  }

  add(
    kind: UnitKind, color: number, x: number, y: number, z: number, yaw: number,
    flash: number, fade = 1, topple = 0, walkPhase = 0, moveIntensity = 0, attackPulse = 0
  ): void {
    let mesh = this.batches.get(kind);
    if (!mesh || mesh.count === mesh.instanceMatrix.count) {
      const useSculpted = !!this.sculptedGeo && !!this.sculptedMat && kind !== 'cavalry';
      const geometry = mesh
        ? mesh.geometry.clone()
        : (useSculpted ? buildClassSculptedGeo(this.sculptedGeo!, kind) : createSoldierGeometry(kind));
      const material = useSculpted ? this.sculptedMat! : this.material;
      const capacity = mesh ? mesh.instanceMatrix.count * 2 : 32;
      const larger = new THREE.InstancedMesh(geometry, material, capacity);
      const effect = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
      const action = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2).setUsage(THREE.DynamicDrawUsage);
      larger.setColorAt(0, this.tint);
      larger.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      if (mesh) {
        (larger.instanceMatrix.array as Float32Array).set(mesh.instanceMatrix.array);
        (larger.instanceColor!.array as Float32Array).set(mesh.instanceColor!.array);
        (effect.array as Float32Array).set(mesh.geometry.getAttribute('soldierEffect').array);
        (action.array as Float32Array).set(mesh.geometry.getAttribute('soldierAction').array);
        mesh.removeFromParent();
        mesh.dispose();
        mesh.geometry.dispose();
      }
      geometry.setAttribute('soldierEffect', effect);
      geometry.setAttribute('soldierAction', action);
      larger.count = mesh?.count ?? 0;
      const isMobileGpu = typeof window !== 'undefined' && window.innerWidth <= 820;
      larger.frustumCulled = false;
      // On mobile GPUs, use crisp unitBlobShadows instead of per-soldier shadow map passes (2x smoother FPS!)
      larger.castShadow = !isMobileGpu;
      larger.receiveShadow = !isMobileGpu;
      larger.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(larger);
      this.batches.set(kind, larger);
      mesh = larger;
    }
    this.root.position.set(x, y, z);
    this.root.rotation.set(topple, yaw, 0, 'YXZ');
    const kindScale = kind === 'heavy' || kind === 'halberdier' ? 1.14 : kind === 'sapper' ? 0.96 : 1.0;
    this.root.scale.setScalar(this.sculptedGeo && kind !== 'cavalry' ? kindScale : 1);
    this.root.updateMatrix();
    const index = mesh.count++;
    mesh.setMatrixAt(index, this.root.matrix);
    mesh.setColorAt(index, this.tint.setHex(color));
    mesh.geometry.getAttribute('soldierEffect').setXYZW(index, flash, fade, walkPhase, moveIntensity);
    mesh.geometry.getAttribute('soldierAction').setXY(index, attackPulse, 0);
    this.count++;
  }

  finish(): void {
    for (const mesh of this.batches.values()) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
      mesh.geometry.getAttribute('soldierEffect').needsUpdate = true;
      mesh.geometry.getAttribute('soldierAction').needsUpdate = true;
    }
  }
}
