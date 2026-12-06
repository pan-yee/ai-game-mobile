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
        varying vec4 vSoldierEffect;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          float walkPhase = soldierEffect.z;
          float moveAmt = clamp(soldierEffect.w, 0.0, 1.0);
          float sideSign = smoothstep(-0.06, 0.06, position.x) * 2.0 - 1.0;
          float legDist = max(0.0, 0.64 - position.y);
          float stepWave = sin(walkPhase) * sideSign * moveAmt;
          transformed.z += stepWave * legDist * 0.50;
          transformed.y += max(0.0, stepWave) * legDist * 0.22;
          transformed.y += abs(sin(walkPhase)) * 0.06 * moveAmt;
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
    const geo = sourceGeo.clone();
    // Rotate -90 deg FIRST so Tripo +X front faces +Z, then center X/Z and ground feet cleanly at Y=0
    geo.rotateY(-Math.PI / 2);
    geo.computeBoundingBox();
    const box = geo.boundingBox!;
    const h = Math.max(0.1, box.max.y - box.min.y);
    const scale = 1.72 / h;
    const cx = (box.min.x + box.max.x) * 0.5;
    const cz = (box.min.z + box.max.z) * 0.5;
    const m = new THREE.Matrix4()
      .makeScale(scale, scale, scale)
      .multiply(new THREE.Matrix4().makeTranslation(-cx, -box.min.y, -cz));
    geo.applyMatrix4(m);

    const mat = sourceMat.clone();
    mat.color.setHex(0xffffff);
    mat.envMapIntensity = 0;
    mat.metalness = Math.min(mat.metalness ?? 0.35, 0.24);
    mat.roughness = Math.min(mat.roughness ?? 0.75, 0.62);
    mat.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <color_pars_vertex>', `#include <color_pars_vertex>
          attribute vec4 soldierEffect;
          varying vec4 vSoldierEffect;
          varying vec3 vFactionTint;
          varying float vArmorHeight;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          {
            // Kinematic GPU walking gait: left/right leg stride, foot lift, opposite arm swing, torso lean & calm idle breath
            float walkPhase = soldierEffect.z;
            float moveAmt = clamp(soldierEffect.w, 0.0, 1.0);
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
            // Calm subtle chest breathing when standing guard (feet planted solidly on ground)
            transformed.y += sin(walkPhase) * 0.018 * upperMask * (1.0 - moveAmt);
          }`)
        .replace('#include <color_vertex>', `
          vSoldierEffect = soldierEffect;
          vArmorHeight = clamp(position.y / 1.72, 0.0, 1.0);
          #ifdef USE_INSTANCING_COLOR
            vFactionTint = instanceColor;
          #else
            vFactionTint = vec3(1.0);
          #endif`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <color_pars_fragment>', `#include <color_pars_fragment>
          varying vec4 vSoldierEffect;
          varying vec3 vFactionTint;
          varying float vArmorHeight;`)
        .replace('#include <color_fragment>', `
          if (vSoldierEffect.y < 0.99) {
            float dither = fract(dot(floor(gl_FragCoord.xy), vec2(0.75487766, 0.56984029)));
            if (dither > vSoldierEffect.y) discard;
          }
          // Preserve real sculpted dark-iron & bronze PBR armor on legs, weapon, helmet & face!
          vec3 baseArmor = pow(max(diffuseColor.rgb, vec3(0.005)), vec3(0.84)) * 1.42 + vec3(0.028);
          float luma = dot(baseArmor, vec3(0.299, 0.587, 0.114));
          // Tint ONLY the upper torso/shoulder surcoat & cloak band (0.42..0.82) + helmet plume tip (>0.92), never the whole figure!
          float cloakBand = smoothstep(0.40, 0.56, vArmorHeight) * (1.0 - smoothstep(0.74, 0.86, vArmorHeight));
          float plumeTip = smoothstep(0.90, 0.98, vArmorHeight);
          float factionMask = clamp(cloakBand * 0.62 + plumeTip * 0.55, 0.0, 0.68);
          vec3 tintedCloth = vFactionTint * (0.28 + luma * 1.55);
          diffuseColor.rgb = mix(baseArmor, tintedCloth, factionMask);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), vSoldierEffect.x);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float cloakEmissive = smoothstep(0.42, 0.60, vArmorHeight) * (1.0 - smoothstep(0.76, 0.88, vArmorHeight));
          totalEmissiveRadiance += vFactionTint * (0.04 * cloakEmissive) + vec3(0.014) + vec3(0.85) * vSoldierEffect.x;`);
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
    flash: number, fade = 1, topple = 0, walkPhase = 0, moveIntensity = 0
  ): void {
    let mesh = this.batches.get(kind);
    if (!mesh || mesh.count === mesh.instanceMatrix.count) {
      const useSculpted = !!this.sculptedGeo && !!this.sculptedMat && kind !== 'cavalry';
      const geometry = mesh ? mesh.geometry.clone() : (useSculpted ? this.sculptedGeo!.clone() : createSoldierGeometry(kind));
      const material = useSculpted ? this.sculptedMat! : this.material;
      const capacity = mesh ? mesh.instanceMatrix.count * 2 : 32;
      const larger = new THREE.InstancedMesh(geometry, material, capacity);
      const effect = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
      larger.setColorAt(0, this.tint);
      larger.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      if (mesh) {
        (larger.instanceMatrix.array as Float32Array).set(mesh.instanceMatrix.array);
        (larger.instanceColor!.array as Float32Array).set(mesh.instanceColor!.array);
        (effect.array as Float32Array).set(mesh.geometry.getAttribute('soldierEffect').array);
        mesh.removeFromParent();
        mesh.dispose();
        mesh.geometry.dispose();
      }
      geometry.setAttribute('soldierEffect', effect);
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
    this.count++;
  }

  finish(): void {
    for (const mesh of this.batches.values()) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
      mesh.geometry.getAttribute('soldierEffect').needsUpdate = true;
    }
  }
}
