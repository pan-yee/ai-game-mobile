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
  const material = new THREE.MeshStandardMaterial({ roughness: 0.78, envMapIntensity: 0.72, vertexColors: true });
  material.customProgramCacheKey = () => 'soldier-fallback-v2';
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
          float isRanged = step(0.5, soldierAction.y);
          float sideSign = smoothstep(-0.06, 0.06, position.x) * 2.0 - 1.0;
          float legDist = max(0.0, 0.64 - position.y);
          float stepWave = sin(walkPhase) * sideSign * moveAmt;
          transformed.z += stepWave * legDist * 0.50;
          transformed.y += max(0.0, stepWave) * legDist * 0.22;
          transformed.y += abs(sin(walkPhase)) * 0.06 * moveAmt;
          float upperMask = smoothstep(0.65, 1.25, position.y);
          transformed.z += upperMask * atk * mix(0.34, -0.14, isRanged);
          transformed.y += upperMask * atk * mix(-0.03, 0.05, isRanged);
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
  rx = 0, ry = 0, rz = 0,
  sx = 1, sy = 1, sz = 1
): THREE.BufferGeometry {
  const m = new THREE.Matrix4()
    .makeTranslation(px, py, pz)
    .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)))
    .multiply(new THREE.Matrix4().makeScale(sx, sy, sz));
  geo.applyMatrix4(m);
  const normalized = normalizeForMerge(geo, partTint);
  geo.dispose();
  return normalized;
}

/**
 * partTint encoding in sculpted PBR soldier shader:
 * 0 = Tripo sculpted PBR armor/body (faction tint on cloak & plume)
 * 1 = Burnished Warring States bronze gear (shield rim, crossbow, halberd blade, barding)
 * 2 = Vivid faction cloth/emblem (shield emblem, caparison)
 * 3 = Banner pole / finial / long polearm shaft (bronze/wood, EXCLUDED from rightArmMask lunge)
 * 4 = Banner cloth (vivid faction color, EXCLUDED from rightArmMask lunge, wind fluttered)
 * 5 = Glowing ember/fire-oil nozzle or fuse tip
 * 6 = Stylized warhorse coat (rich chestnut/umber PBR)
 * 7 = Stylized warhorse mane/tail/hooves (dark espresso)
 */
function buildCavalrySculptedGeo(baseSculpted: THREE.BufferGeometry): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Seated sculpted PBR rider elevated cleanly into the saddle
  const rider = baseSculpted.clone();
  rider.scale(0.84, 0.84, 0.84);
  rider.translate(0, 0.78, -0.04);
  parts.push(rider);

  // Stylized sculpted warhorse body (capsule barrel + chest + arched neck + head)
  parts.push(makeAccessory(new THREE.CapsuleGeometry(0.32, 0.72, 6, 12), 6, 0, 0.94, -0.02, Math.PI / 2, 0, 0, 0.92, 1.0, 0.95));
  parts.push(makeAccessory(new THREE.SphereGeometry(0.34, 10, 8), 6, 0, 0.98, 0.42, 0, 0, 0, 0.88, 0.96, 1.05));
  parts.push(makeAccessory(new THREE.CapsuleGeometry(0.16, 0.46, 5, 10), 6, 0, 1.32, 0.62, 0.48, 0, 0));
  parts.push(makeAccessory(new THREE.CapsuleGeometry(0.12, 0.34, 5, 10), 6, 0, 1.50, 0.88, 1.15, 0, 0));
  // Ears
  for (const side of [-1, 1]) {
    parts.push(makeAccessory(new THREE.ConeGeometry(0.05, 0.16, 4), 6, side * 0.08, 1.66, 0.74, -0.15, 0, -side * 0.15));
  }
  // Mane & flowing tail
  parts.push(makeAccessory(new THREE.BoxGeometry(0.08, 0.48, 0.16), 7, 0, 1.38, 0.50, 0.48, 0, 0));
  parts.push(makeAccessory(new THREE.CapsuleGeometry(0.065, 0.42, 4, 8), 7, 0, 0.76, -0.68, -0.58, 0, 0));
  // Four legs positioned cleanly in y = 0..0.78 so vertex shader galloping gait drives them!
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const lx = side * 0.20;
      const lz = end > 0 ? 0.38 : -0.44;
      parts.push(makeAccessory(new THREE.CylinderGeometry(0.085, 0.06, 0.68, 7), 6, lx, 0.38, lz, end * 0.06, 0, 0));
      parts.push(makeAccessory(new THREE.CylinderGeometry(0.072, 0.082, 0.12, 7), 7, lx, 0.06, lz + end * 0.02));
    }
  }
  // Bronze chamfron armor + faction caparison cloth drape on flanks
  parts.push(makeAccessory(new THREE.BoxGeometry(0.18, 0.10, 0.36), 1, 0, 1.56, 0.88, 0.45, 0, 0));
  parts.push(makeAccessory(new THREE.BoxGeometry(0.68, 0.44, 0.78), 2, 0, 0.90, -0.02));
  parts.push(makeAccessory(new THREE.BoxGeometry(0.71, 0.10, 0.80), 1, 0, 0.70, -0.02));
  // Long cavalry war lance with fluttering faction pennant
  parts.push(makeAccessory(new THREE.CylinderGeometry(0.028, 0.034, 2.35, 5), 3, -0.34, 1.52, 0.58, 0.95, 0, 0));
  parts.push(makeAccessory(new THREE.ConeGeometry(0.065, 0.28, 4), 1, -0.34, 2.26, 1.55, 0.95, 0, 0));
  parts.push(makeAccessory(new THREE.BoxGeometry(0.04, 0.30, 0.52), 4, -0.34, 1.98, 1.18, 0.15, 0, 0));

  const merged = mergeGeometries(parts) ?? baseSculpted.clone();
  for (const p of parts) p.dispose();
  return merged;
}

/** Attach readable 3D class silhouette gear (shield / halberd / recurve bow / pyro tank / war banner / oil keg) at 0 extra draw calls. */
function buildClassSculptedGeo(baseSculpted: THREE.BufferGeometry, kind: UnitKind): THREE.BufferGeometry {
  if (kind === 'cavalry') return buildCavalrySculptedGeo(baseSculpted);
  const extras: THREE.BufferGeometry[] = [];
  if (kind === 'heavy') {
    // Broad burnished Qin bronze tower shield + faction emblem + twin helmet crest & heavy pauldrons
    extras.push(makeAccessory(new THREE.BoxGeometry(0.12, 0.98, 0.62), 1, 0.38, 0.88, 0.30, 0, 0.36, 0));
    extras.push(makeAccessory(new THREE.BoxGeometry(0.14, 0.58, 0.44), 2, 0.39, 0.90, 0.32, 0, 0.36, 0));
    extras.push(makeAccessory(new THREE.BoxGeometry(0.09, 0.26, 0.42), 1, 0, 1.78, 0.02));
    for (const side of [-1, 1]) {
      extras.push(makeAccessory(new THREE.SphereGeometry(0.18, 7, 6), 1, side * 0.32, 1.32, 0.0, 0, 0, 0, 1.1, 0.72, 1.1));
    }
  } else if (kind === 'halberdier') {
    // Tall 2.55u bronze Ge halberd rising cleanly above the helmet + forearm buckler
    extras.push(makeAccessory(new THREE.CylinderGeometry(0.032, 0.036, 2.45, 5), 1, -0.30, 1.30, 0.22, 0.14, 0, 0));
    extras.push(makeAccessory(new THREE.ConeGeometry(0.075, 0.34, 4), 1, -0.30, 2.58, 0.39, 0.14, 0, 0));
    extras.push(makeAccessory(new THREE.BoxGeometry(0.055, 0.14, 0.42), 1, -0.30, 2.24, 0.52, 0.22, 0, 0));
    extras.push(makeAccessory(new THREE.BoxGeometry(0.04, 0.24, 0.18), 2, -0.30, 2.10, 0.24));
    extras.push(makeAccessory(new THREE.BoxGeometry(0.09, 0.62, 0.40), 1, 0.34, 0.90, 0.24, 0, 0.30, 0));
  } else if (kind === 'archer') {
    // Tall curved recurve bow held upright in front + diagonal feathered quiver on back
    extras.push(makeAccessory(new THREE.CylinderGeometry(0.095, 0.075, 0.68, 6), 1, -0.10, 1.14, -0.27, 0.24, 0, 0.36));
    extras.push(makeAccessory(new THREE.BoxGeometry(0.14, 0.12, 0.08), 2, -0.22, 1.44, -0.32, 0.24, 0, 0.36));
    // Curved bow limbs + grip
    extras.push(makeAccessory(new THREE.TorusGeometry(0.46, 0.038, 5, 12, Math.PI * 0.92), 1, 0.16, 1.12, 0.38, 0, Math.PI / 2, -Math.PI * 0.46));
    extras.push(makeAccessory(new THREE.CylinderGeometry(0.014, 0.014, 0.84, 4), 2, 0.16, 1.12, 0.30));
  } else if (kind === 'mohist_pyro') {
    // Round pressurized bronze fire-oil backpack tank + glowing ember nozzle lance pointing forward
    extras.push(makeAccessory(new THREE.CylinderGeometry(0.21, 0.21, 0.62, 9), 1, 0, 1.06, -0.30, 0.10, 0, 0));
    extras.push(makeAccessory(new THREE.CylinderGeometry(0.23, 0.23, 0.08, 9), 2, 0, 1.24, -0.28, 0.10, 0, 0));
    extras.push(makeAccessory(new THREE.CylinderGeometry(0.065, 0.085, 0.92, 6), 1, -0.16, 1.04, 0.44, Math.PI / 2, 0, 0));
    extras.push(makeAccessory(new THREE.SphereGeometry(0.12, 6, 5), 5, -0.16, 1.04, 0.92));
  } else if (kind === 'bannerman') {
    // Tall 2.95u war banner mounted on back using partTint 3 (pole/finial) & 4 (cloth) — EXCLUDED from rightArmMask lunge!
    extras.push(makeAccessory(new THREE.CylinderGeometry(0.034, 0.040, 2.80, 5), 3, -0.22, 1.52, -0.24));
    extras.push(makeAccessory(new THREE.BoxGeometry(0.048, 0.92, 0.68), 4, -0.22, 2.46, -0.58));
    extras.push(makeAccessory(new THREE.ConeGeometry(0.075, 0.22, 4), 3, -0.22, 2.98, -0.24));
  } else if (kind === 'sapper') {
    // Banded explosive fire-oil keg strapped to back + glowing fuse spark
    extras.push(makeAccessory(new THREE.CylinderGeometry(0.19, 0.18, 0.50, 8), 1, 0, 1.04, -0.32, 0.15, 0, 0));
    extras.push(makeAccessory(new THREE.CylinderGeometry(0.205, 0.205, 0.07, 8), 2, 0, 1.16, -0.31, 0.15, 0, 0));
    extras.push(makeAccessory(new THREE.SphereGeometry(0.11, 6, 5), 5, 0, 1.36, -0.29));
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

  /** Upgrade regular foot soldiers & cavalry to the Tripo Studio PBR mesh while staying 1 DrawCall per unit kind. */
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
    mat.envMapIntensity = 0.72;
    mat.metalness = Math.min(mat.metalness ?? 0.35, 0.26);
    mat.roughness = Math.min(mat.roughness ?? 0.75, 0.62);
    mat.customProgramCacheKey = () => 'soldier-sculpted-v2';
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
            // Kinematic GPU walking gait + combat strike lunge/recoil + war banner wind flutter
            float walkPhase = soldierEffect.z;
            float moveAmt = clamp(soldierEffect.w, 0.0, 1.0);
            float atk = sin(clamp(soldierAction.x, 0.0, 1.0) * 3.14159);
            float isRanged = step(0.5, soldierAction.y);
            // Exclude back-mounted banner pole (partTint 3) & banner cloth (partTint 4) from arm/lunge tearing!
            float isBannerPart = step(2.5, partTint) * (1.0 - step(4.5, partTint));
            float isBannerCloth = step(3.5, partTint) * (1.0 - step(4.5, partTint));
            float sideSign = smoothstep(-0.07, 0.07, position.x) * 2.0 - 1.0;
            float legDist = max(0.0, 0.80 - position.y) * (1.0 - isBannerPart);
            float stepWave = sin(walkPhase) * sideSign * moveAmt;
            transformed.z += stepWave * legDist * 0.62;
            transformed.y += max(0.0, stepWave) * legDist * 0.26;
            // Opposite arm/weapon counter-swing (never banner poles)
            float armMask = smoothstep(0.14, 0.26, abs(position.x))
              * smoothstep(0.58, 0.82, position.y)
              * (1.0 - smoothstep(1.26, 1.46, position.y))
              * (1.0 - isBannerPart);
            transformed.z -= stepWave * armMask * 0.36;
            transformed.y += abs(stepWave) * armMask * 0.06;
            // Rhythmic march bounce, forward charge lean & shoulder weight shift
            float upperMask = smoothstep(0.70, 1.45, position.y) * (1.0 - isBannerPart);
            transformed.y += abs(sin(walkPhase)) * 0.085 * moveAmt;
            transformed.z += upperMask * 0.15 * moveAmt;
            transformed.x += sin(walkPhase) * 0.05 * upperMask * moveAmt;
            // Combat attack: melee forward thrust vs ranged recoil (never deforms banner flagpole!)
            float rightArmMask = smoothstep(-0.08, -0.24, position.x)
              * smoothstep(0.58, 1.05, position.y)
              * smoothstep(-0.14, 0.02, position.z)
              * (1.0 - isBannerPart);
            float meleeZ = upperMask * atk * 0.34 + rightArmMask * atk * 0.44;
            float meleeY = rightArmMask * atk * 0.12 - upperMask * atk * 0.05;
            float rangedZ = -upperMask * atk * 0.14;
            float rangedY = upperMask * atk * 0.05;
            transformed.z += mix(meleeZ, rangedZ, isRanged);
            transformed.y += mix(meleeY, rangedY, isRanged);
            // Flutter tall war banners in the battlefield wind
            float bannerMask = max(isBannerCloth, smoothstep(1.95, 2.40, position.y) * isBannerPart);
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
          if (vPartTint > 6.5) {
            // Warhorse mane / tail / hooves
            diffuseColor.rgb = vec3(0.14, 0.10, 0.09);
          } else if (vPartTint > 5.5) {
            // Warhorse warm chestnut coat
            diffuseColor.rgb = vec3(0.38, 0.24, 0.16);
          } else if (vPartTint > 4.5) {
            // Glowing ember / fire-oil tip
            diffuseColor.rgb = vec3(1.0, 0.56, 0.16);
          } else if (vPartTint > 3.5) {
            // Vivid faction war banner cloth
            diffuseColor.rgb = vFactionTint * 1.15 + vec3(0.06);
          } else if (vPartTint > 2.5) {
            // Banner pole / lance shaft (dark oiled timber & bronze)
            diffuseColor.rgb = vec3(0.42, 0.30, 0.18);
          } else if (vPartTint > 1.5) {
            // Vivid faction shield emblem / horse caparison
            diffuseColor.rgb = vFactionTint * 1.12 + vec3(0.05);
          } else if (vPartTint > 0.5) {
            // Burnished Warring States bronze shield / bow / halberd / barding
            diffuseColor.rgb = vec3(0.58, 0.47, 0.28);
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
          float isEmber = step(4.5, vPartTint) * (1.0 - step(5.5, vPartTint));
          float isCloth = (step(1.5, vPartTint) * (1.0 - step(2.5, vPartTint))) + (step(3.5, vPartTint) * (1.0 - step(4.5, vPartTint)));
          float bannerEmissive = isCloth * 0.14;
          totalEmissiveRadiance += vFactionTint * (0.04 * cloakEmissive + bannerEmissive)
            + vec3(1.1, 0.42, 0.08) * isEmber
            + vec3(0.014) + vec3(0.85) * vSoldierEffect.x;`);
    };
    mat.needsUpdate = true;

    this.sculptedGeo = geo;
    this.sculptedMat = mat;
    // Rebuild active regular humanoid & cavalry batches on next frame cleanly
    for (const [kind, mesh] of [...this.batches.entries()]) {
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
    flash: number, fade = 1, topple = 0, walkPhase = 0, moveIntensity = 0, attackPulse = 0, attackType = 0
  ): void {
    let mesh = this.batches.get(kind);
    if (!mesh || mesh.count === mesh.instanceMatrix.count) {
      const useSculpted = !!this.sculptedGeo && !!this.sculptedMat;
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
    this.root.scale.setScalar(this.sculptedGeo ? kindScale : 1);
    this.root.updateMatrix();
    const index = mesh.count++;
    mesh.setMatrixAt(index, this.root.matrix);
    mesh.setColorAt(index, this.tint.setHex(color));
    mesh.geometry.getAttribute('soldierEffect').setXYZW(index, flash, fade, walkPhase, moveIntensity);
    mesh.geometry.getAttribute('soldierAction').setXY(index, attackPulse, attackType);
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
