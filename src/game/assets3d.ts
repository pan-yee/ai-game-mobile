import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Remap Kenney Nature Kit pastel greens into crisp sunlit Thronefall/CoinKeep tones
const NATURE_COLORS: Record<string, string> = {
  grass: '#5aa843',
  leafsGreen: '#4c9e3f',
  leafsDark: '#2f7a36',
  stone: '#a3a3ad',
  dirt: '#8f7652',
  woodBark: '#7a5232',
  woodBarkDark: '#5e3e26',
  woodInner: '#d9b98c'
};

interface PackEntry {
  path: string;
  key: string;
  dir: string;
  isModel: boolean;
  mime: string;
  offset: number;
  length: number;
}

interface LoadedAsset {
  scene: THREE.Group;
  clips: THREE.AnimationClip[];
  skinned: boolean;
}

const assets = new Map<string, LoadedAsset>();
const sharedMats = new Map<string, THREE.Material>();
const bakedCache = new Map<string, THREE.Group>();

let loadPromise: Promise<void> | null = null;
let ready = false;
let progress = 0;
const progressListeners = new Set<(p: number) => void>();

function emitProgress(p: number): void {
  progress = Math.max(progress, Math.min(1, p));
  for (const cb of progressListeners) cb(progress);
}

export function isAssets3DReady(): boolean {
  return ready;
}

export function getAssets3DProgress(): number {
  return progress;
}

/**
 * Retints Kenney's European blue castle roof colormap into Imperial Warring States
 * Crimson-Vermilion & Gilded Bronze (#b82924 / #e0a63a) right in RAM — zero extra file size!
 */
async function retintCastleColormap(pngBytes: Uint8Array): Promise<Blob> {
  const srcBlob = new Blob([pngBytes.buffer.slice(pngBytes.byteOffset, pngBytes.byteOffset + pngBytes.byteLength) as ArrayBuffer], { type: 'image/png' });
  if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined') {
    return srcBlob;
  }
  try {
    const bmp = await createImageBitmap(srcBlob);
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(bmp, 0, 0);
    const img = ctx.getImageData(0, 0, c.width, c.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      // Detect blue roof/banner swatches (B clearly dominates R & G) -> Imperial Qin Crimson!
      if (b > r + 24 && b > g + 8) {
        const lum = (r * 0.25 + g * 0.45 + b * 0.8) / 255;
        d[i] = Math.min(255, Math.round(215 * lum + 24));
        d[i + 1] = Math.min(255, Math.round(54 * lum + 12));
        d[i + 2] = Math.min(255, Math.round(44 * lum + 10));
      }
    }
    ctx.putImageData(img, 0, 0);
    bmp.close();
    const out = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
    return out || srcBlob;
  } catch {
    return srcBlob;
  }
}

async function fetchAndDecompressPack(): Promise<Uint8Array> {
  const res = await fetch('./assets/zhanguo-pack.zgz?v=4.2.0');
  if (!res.ok) throw new Error(`Failed to fetch 3D pack: HTTP ${res.status}`);

  const total = Number(res.headers.get('content-length')) || 1_420_000;
  let compressed: Uint8Array;

  if (res.body) {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      emitProgress(0.05 + Math.min(0.62, (received / total) * 0.62));
    }
    compressed = new Uint8Array(received);
    let pos = 0;
    for (const ch of chunks) {
      compressed.set(ch, pos);
      pos += ch.byteLength;
    }
  } else {
    compressed = new Uint8Array(await res.arrayBuffer());
    emitProgress(0.67);
  }

  // Native C++ browser gzip decompression (< 20ms!)
  const ds = new DecompressionStream('gzip');
  const writer = ds.writable.getWriter();
  writer.write(compressed.buffer.slice(compressed.byteOffset, compressed.byteOffset + compressed.byteLength) as ArrayBuffer);
  writer.close();
  const rawBuf = await new Response(ds.readable).arrayBuffer();
  emitProgress(0.72);
  return new Uint8Array(rawBuf);
}

/** Loads ALL 73 3D models + 11 textures/buffers from ONE single compressed stream! */
export function preload3DAssets(onProgress?: (p: number) => void): Promise<void> {
  if (onProgress) {
    progressListeners.add(onProgress);
    onProgress(progress);
  }
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    const raw = await fetchAndDecompressPack();
    const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    const headerLen = view.getUint32(0, true);
    const headerStr = new TextDecoder().decode(raw.subarray(4, 4 + headerLen));
    const { entries } = JSON.parse(headerStr) as { entries: PackEntry[] };
    const dataStart = 4 + headerLen;

    // 1. Register in-memory Blob URLs for auxiliary textures & .bin buffers (ZERO extra HTTP calls!)
    const auxBlobUrls = new Map<string, string>();
    const toRevoke: string[] = [];

    for (const e of entries) {
      if (e.isModel) continue;
      const slice = raw.subarray(dataStart + e.offset, dataStart + e.offset + e.length);
      let blob: Blob;
      if (e.path === 'castle/Textures/colormap.png') {
        blob = await retintCastleColormap(slice);
      } else {
        blob = new Blob([slice.buffer.slice(slice.byteOffset, slice.byteOffset + slice.byteLength) as ArrayBuffer], { type: e.mime });
      }
      const url = URL.createObjectURL(blob);
      auxBlobUrls.set(e.path, url);
      toRevoke.push(url);
    }

    // 2. Parse all 73 models straight from RAM with LoadingManager URL remapping
    const modelEntries = entries.filter((e) => e.isModel);
    let parsedCount = 0;

    await Promise.all(
      modelEntries.map(async (e) => {
        const manager = new THREE.LoadingManager();
        manager.setURLModifier((reqUrl) => {
          // Resolve relative external URIs (e.g. Textures/colormap.png, dagger.bin) from in-memory pack!
          const cleaned = reqUrl.replace(/^(\.\/|\/)+/, '');
          if (auxBlobUrls.has(cleaned)) return auxBlobUrls.get(cleaned)!;
          const withDir = `${e.dir}/${cleaned}`;
          if (auxBlobUrls.has(withDir)) return auxBlobUrls.get(withDir)!;
          return reqUrl;
        });

        const loader = new GLTFLoader(manager);
        const slice = raw.subarray(dataStart + e.offset, dataStart + e.offset + e.length);
        const isGltfJson = e.path.endsWith('.gltf');
        const payload: string | ArrayBuffer = isGltfJson
          ? new TextDecoder().decode(slice)
          : (slice.buffer.slice(slice.byteOffset, slice.byteOffset + slice.byteLength) as ArrayBuffer);

        const gltf = await new Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>(
          (resolve, reject) => {
            loader.parse(payload, '', resolve, reject);
          }
        );

        let skinned = false;
        gltf.scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
            skinned = true;
            mesh.frustumCulled = false;
          }
          mesh.castShadow = true;
          mesh.receiveShadow = true;

          const orig = mesh.material as THREE.MeshStandardMaterial;
          if (orig && !Array.isArray(orig)) {
            const matKey = `${e.dir}:${orig.name || 'default'}`;
            let shared = sharedMats.get(matKey);
            if (!shared) {
              const cloned = orig.clone();
              if (e.dir === 'nature' && NATURE_COLORS[orig.name]) {
                cloned.color.set(NATURE_COLORS[orig.name]);
              }
              if (cloned.map) {
                cloned.map.colorSpace = THREE.SRGBColorSpace;
                cloned.map.anisotropy = 4;
              }
              cloned.roughness = Math.max(0.55, cloned.roughness ?? 0.85);
              cloned.metalness = Math.min(0.25, cloned.metalness ?? 0.05);
              sharedMats.set(matKey, cloned);
              shared = cloned;
            }
            mesh.material = shared;
          }
        });

        assets.set(e.key, {
          scene: gltf.scene,
          clips: gltf.animations || [],
          skinned
        });

        parsedCount++;
        emitProgress(0.72 + (parsedCount / modelEntries.length) * 0.28);
      })
    );

    // Release temporary Blob URLs after textures finish decoding
    setTimeout(() => {
      for (const u of toRevoke) URL.revokeObjectURL(u);
    }, 3000);

    ready = true;
    emitProgress(1);
    progressListeners.clear();
  })().catch((err) => {
    loadPromise = null;
    throw err;
  });

  return loadPromise;
}

export function getAsset(name: string): LoadedAsset {
  const a = assets.get(name);
  if (!a) throw new Error(`3D model not loaded: ${name}`);
  return a;
}

export function model(name: string): THREE.Group {
  return getAsset(name).scene.clone(true);
}

/** Merge all static meshes sharing a material inside a composed building for 1-draw-call rendering */
export function bakeBuilding(root: THREE.Group, cacheKey?: string): THREE.Group {
  if (cacheKey && bakedCache.has(cacheKey)) {
    return bakedCache.get(cacheKey)!.clone(true);
  }
  root.updateMatrixWorld(true);
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    const g = mesh.geometry.clone();
    g.applyMatrix4(mesh.matrixWorld);
    const nonIdx = g.index ? g.toNonIndexed() : g;
    const clean = new THREE.BufferGeometry();
    clean.setAttribute('position', nonIdx.getAttribute('position'));
    if (nonIdx.getAttribute('normal')) clean.setAttribute('normal', nonIdx.getAttribute('normal'));
    if (nonIdx.getAttribute('uv')) clean.setAttribute('uv', nonIdx.getAttribute('uv'));

    const arr = byMat.get(mesh.material) ?? [];
    arr.push(clean);
    byMat.set(mesh.material, arr);
  });

  const out = new THREE.Group();
  for (const [mat, geos] of byMat.entries()) {
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    const m = new THREE.Mesh(merged, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    out.add(m);
  }

  if (cacheKey) bakedCache.set(cacheKey, out);
  return out.clone(true);
}

/** Create GPU InstancedMeshes for scattering Nature props with frozen static matrices */
export function instancedModel(
  name: string,
  matrices: THREE.Matrix4[],
  castShadow = true
): THREE.InstancedMesh[] {
  if (matrices.length === 0) return [];
  const src = getAsset(name).scene;
  src.updateMatrixWorld(true);
  const out: THREE.InstancedMesh[] = [];
  const matLocal = new THREE.Matrix4();

  src.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const im = new THREE.InstancedMesh(mesh.geometry, mesh.material, matrices.length);
    im.castShadow = castShadow;
    im.receiveShadow = true;
    for (let i = 0; i < matrices.length; i++) {
      matLocal.multiplyMatrices(matrices[i], mesh.matrixWorld);
      im.setMatrixAt(i, matLocal);
    }
    im.instanceMatrix.needsUpdate = true;
    im.updateMatrix();
    im.matrixAutoUpdate = false;
    out.push(im);
  });

  return out;
}

/** Rigged skeletal character wrapper with smooth animation blending and hit flash */
export class Character3D {
  readonly root = new THREE.Group();
  readonly mixer: THREE.AnimationMixer;
  readonly actions = new Map<string, THREE.AnimationAction>();
  readonly mats: THREE.MeshStandardMaterial[] = [];
  private current: THREE.AnimationAction | null = null;
  private oneShot: THREE.AnimationAction | null = null;

  constructor(
    name: string,
    scale = 1,
    ownMaterials = false,
    clipsFrom: string[] = [],
    tintHex?: number
  ) {
    const a = getAsset(name);
    const obj = cloneSkinned(a.scene) as THREE.Group;
    obj.scale.setScalar(scale);

    obj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.receiveShadow = true;
      if (ownMaterials || tintHex !== undefined) {
        const cloned = (m.material as THREE.MeshStandardMaterial).clone();
        if (tintHex !== undefined) {
          cloned.color.lerp(new THREE.Color(tintHex), 0.35);
        }
        m.material = cloned;
        this.mats.push(cloned);
      }
    });

    this.root.add(obj);
    this.mixer = new THREE.AnimationMixer(obj);

    const allClips = [...a.clips, ...clipsFrom.flatMap((c) => getAsset(c).clips)];
    for (const clip of allClips) {
      if (!this.actions.has(clip.name)) {
        this.actions.set(clip.name, this.mixer.clipAction(clip));
      }
    }
  }

  bone(name: string): THREE.Object3D | undefined {
    return this.root.getObjectByName(name);
  }

  play(name: string, timeScale = 1, fade = 0.14): void {
    const act = this.actions.get(name);
    if (!act) return;
    act.timeScale = timeScale;
    if (act === this.current) return;
    act.reset().setLoop(THREE.LoopRepeat, Infinity).fadeIn(fade).play();
    this.current?.fadeOut(fade);
    this.current = act;
  }

  once(name: string, timeScale = 1.4): void {
    const act = this.actions.get(name);
    if (!act) return;
    if (this.oneShot && this.oneShot !== act) this.oneShot.stop();
    act.reset().setLoop(THREE.LoopOnce, 1);
    act.clampWhenFinished = false;
    act.timeScale = timeScale;
    act.play();
    this.oneShot = act;
  }

  setFlash(intensity: number, hex = 0xffffff): void {
    for (const m of this.mats) {
      if (intensity > 0.05) {
        m.emissive.setHex(hex);
        m.emissiveIntensity = intensity * 0.65;
      } else {
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0;
      }
    }
  }

  update(dt: number): void {
    this.mixer.update(dt);
  }
}
