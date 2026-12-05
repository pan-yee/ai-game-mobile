import * as THREE from 'three';

type Surface = 'rammedEarthTex' | 'stoneBrickTex' | 'roofTileTex' | 'cobbleRoadTex'
  | 'marbleTileTex' | 'groundGrainTex' | 'cliffGrainTex' | 'waterWaveTex'
  | 'timberWoodTex' | 'bronzeMetalTex';
type SpriteMap = 'glowHaloTex' | 'shadowBlobTex';
const SIZE = 256;
const TAU = Math.PI * 2;
const cache = new Map<string, THREE.CanvasTexture>();
const surfaces: Surface[] = [
  'rammedEarthTex', 'stoneBrickTex', 'roofTileTex', 'cobbleRoadTex',
  'marbleTileTex', 'groundGrainTex', 'cliffGrainTex', 'waterWaveTex'
];

function makeTexture(key: string, draw: (ctx: CanvasRenderingContext2D) => void, repeat = false) {
  const cached = cache.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.anisotropy = 8;
  cache.set(key, texture);
  return texture;
}

function hash(x: number, y: number) {
  const n = Math.imul(x + 719, 374761393) + Math.imul(y + 173, 668265263);
  return ((Math.imul(n ^ (n >>> 13), 1274126177) ^ (n >>> 16)) >>> 0) / 0xffffffff;
}

function mod(x: number, n: number) {
  return ((x % n) + n) % n;
}

function tile(u: number, v: number, cols: number, rows: number, stagger: boolean, grain: number) {
  const row = Math.floor(v * rows);
  const x = u * cols + (stagger ? (row % 2) * 0.5 : 0);
  const sx = mod(x, 1);
  const sy = mod(v * rows, 1);
  const joint = Math.min(sx, 1 - sx, sy, 1 - sy) + grain * 0.022;
  if (joint < 0.027) return -55;
  return 18 * (hash(mod(Math.floor(x), cols), row) - 0.5) + (joint < 0.067 ? 12 : 0);
}

function periodicNoise(u: number, v: number, frequency: number) {
  const x = Math.floor(u * frequency);
  const y = Math.floor(v * frequency);
  const sx = THREE.MathUtils.smoothstep(u * frequency - x, 0, 1);
  const sy = THREE.MathUtils.smoothstep(v * frequency - y, 0, 1);
  const sample = (dx: number, dy: number) => hash(mod(x + dx, frequency), mod(y + dy, frequency));
  const mix = THREE.MathUtils.lerp;
  return mix(mix(sample(0, 0), sample(1, 0), sx), mix(sample(0, 1), sample(1, 1), sx), sy);
}

export type ReliefSurface = 'stoneBrick' | 'roofTile' | 'timberWood' | 'bronzeMetal' | 'flagstone' | 'snow' | 'cliffRock' | 'meadow' | 'leafCluster';
const reliefPairs = new Map<ReliefSurface, { albedo: THREE.DataTexture; normalMap: THREE.DataTexture }>();

function pixelTexture(data: Uint8Array, size: number, color: boolean, repeat: boolean) {
  const texture = new THREE.DataTexture(data, size, size);
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.wrapS = texture.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export function createReliefTextures(kind: ReliefSurface) {
  const cached = reliefPairs.get(kind);
  if (cached) return cached;
  const albedo = new Uint8Array(SIZE * SIZE * 4);
  const normal = new Uint8Array(albedo.length);
  const height = new Float32Array(SIZE * SIZE);
  const smooth = THREE.MathUtils.smoothstep;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE;
      // Keep procedural coordinates aligned with the existing canvas flagstone.
      const v = (SIZE - 1 - y) / SIZE;
      const fine = hash(x, SIZE - 1 - y) - 0.5;
      const wear = periodicNoise(u, v, 13);
      let relief = 0;
      let rgb: number[];
      switch (kind) {
        case 'stoneBrick':
        case 'flagstone': {
          const [cols, rows] = kind === 'stoneBrick' ? [4, 8] : [3, 4];
          const row = Math.floor(v * rows);
          const column = u * cols + (row % 2) * 0.5;
          const sx = mod(column, 1);
          const sy = mod(v * rows, 1);
          const joint = Math.min(sx, 1 - sx, sy, 1 - sy) + fine * 0.022;
          const face = smooth(joint, 0.027, 0.09);
          const grime = (1 - smooth(joint, 0.05, 0.25)) * wear;
          const value = 148 + face * 73 - grime * 24 + hash(mod(Math.floor(column), cols), row) * 18 + fine * 12;
          rgb = [value + 8, value + 2, value - 7];
          relief = face * 0.92 + wear * 0.12 + fine * 0.06;
          break;
        }
        case 'roofTile': {
          const rib = mod(u * 24, 1);
          const crest = Math.sin(Math.PI * rib) ** 1.4;
          const joint = smooth(mod(v * 8 + Math.floor(u * 24) % 2 * 0.18, 1), 0.02, 0.13);
          const value = 113 + 104 * crest + 18 * joint + 11 * wear + fine * 8;
          rgb = [value - 8, value, value + 10 * crest];
          relief = 0.78 * crest + 0.17 * joint * crest + fine * 0.025;
          break;
        }
        case 'timberWood': {
          const plank = mod(u * 8, 1);
          const face = smooth(Math.min(plank, 1 - plank), 0.02, 0.09);
          const grain = Math.sin(TAU * (u * 69 + wear * 0.38));
          const stud = 1 - smooth(Math.hypot((plank - 0.5) * 0.5, mod(v * 4, 1) - 0.16), 0.026, 0.061);
          const value = 115 + 93 * face + wear * 16 + grain * 10;
          rgb = [value + 13 - 74 * stud, value - 13 - 43 * stud, value - 33 - 17 * stud];
          relief = face * 0.56 + grain * 0.05 + stud * 0.47;
          break;
        }
        case 'bronzeMetal': {
          const brushed = Math.sin(TAU * (u * 83 + wear * 0.14));
          const line = Math.sin(TAU * (v * 6 + Math.cos(TAU * u * 6) * 0.22));
          const engraving = smooth(line, 0.86, 0.99);
          const patina = smooth(wear, 0.62, 0.86);
          rgb = [244 - 93 * patina - 62 * engraving + brushed * 6,
            201 - 13 * patina - 53 * engraving, 143 + 28 * patina - 44 * engraving];
          relief = 0.5 - engraving * 0.42 + brushed * 0.035;
          break;
        }
        case 'meadow': {
          const patches = periodicNoise(u, v, 4) * 0.7 + wear * 0.3;
          const blades = periodicNoise(u, v, 53);
          const grass = smooth(patches + (blades - 0.5) * 0.13, 0.29, 0.65);
          const grain = (blades - 0.5) * 27 + fine * 14;
          rgb = [132 - grass * 52 + grain, 118 + grass * 13 + grain, 81 - grass * 15 + grain];
          relief = grass * 0.22 + wear * 0.12 + blades * 0.24 + fine * 0.035;
          break;
        }
        case 'leafCluster': {
          const clusters = periodicNoise(u, v, 26);
          const speckle = periodicNoise(u, v, 61);
          const value = 218 + clusters * 27 + speckle * 10;
          rgb = [value, value, value];
          relief = clusters * 0.29 + speckle * 0.13;
          break;
        }
        case 'snow': {
          const glint = Math.max(0, fine) ** 3 * 95;
          rgb = [215 + wear * 18 + glint, 230 + wear * 14 + glint, 246 + glint];
          relief = wear * 0.14 + fine * 0.2;
          break;
        }
        case 'cliffRock': {
          const macro = periodicNoise(u, v, 6);
          const mid = periodicNoise(u, v, 19);
          const grit = periodicNoise(u, v, 43);
          const strataPhase = v * 9 + (macro - 0.5) * 1.15 + 0.18 * Math.sin(TAU * u * 3);
          const strataFrac = mod(strataPhase, 1);
          const shelf = smooth(strataFrac, 0.06, 0.24) * (1 - 0.22 * smooth(strataFrac, 0.78, 0.98));
          const crackH = 1 - smooth(Math.min(strataFrac, 1 - strataFrac), 0.015, 0.075);
          const fractureA = Math.abs(Math.sin(TAU * (u * 4 + v * 1.5 + macro * 0.42)));
          const fractureB = Math.abs(Math.sin(TAU * (u * 7 - v * 2.5 + mid * 0.35)));
          const crackV = (1 - smooth(fractureA, 0.0, 0.11)) * 0.78 + (1 - smooth(fractureB, 0.0, 0.085)) * 0.52;
          const fissure = Math.min(1, crackH * 0.62 + crackV * 0.72);
          const mineral = (macro - 0.5) * 30 + (mid - 0.5) * 22 + (grit - 0.5) * 18 + fine * 14;
          const value = 188 + shelf * 40 - fissure * 58 + mineral;
          const warmRock = (macro - 0.45) * 11;
          rgb = [value + warmRock, value + warmRock * 0.35, value - warmRock * 0.65];
          relief = 0.32 + shelf * 0.46 - fissure * 0.50 + (mid - 0.5) * 0.20 + (grit - 0.5) * 0.11 + fine * 0.06;
          break;
        }
      }
      const i = y * SIZE + x;
      height[i] = relief;
      for (let channel = 0; channel < 3; channel++) {
        albedo[i * 4 + channel] = Math.round(THREE.MathUtils.clamp(rgb[channel], 0, 255));
      }
      albedo[i * 4 + 3] = 255;
    }
  }
  const at = (x: number, y: number) => height[mod(y, SIZE) * SIZE + mod(x, SIZE)];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const dx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1)
        - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
      const dy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1)
        - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
      const z = kind === 'snow' ? 5 : kind === 'cliffRock' ? 1.55 : 3;
      const scale = 127 / Math.hypot(dx, dy, z);
      const i = (y * SIZE + x) * 4;
      normal[i] = Math.round(128 - dx * scale);
      normal[i + 1] = Math.round(128 - dy * scale);
      normal[i + 2] = Math.round(128 + z * scale);
      normal[i + 3] = 255;
    }
  }
  const pair = { albedo: pixelTexture(albedo, SIZE, true, true), normalMap: pixelTexture(normal, SIZE, false, true) };
  pair.albedo.name = kind;
  pair.normalMap.name = kind === 'bronzeMetal' ? 'bronzeNormal' : kind + 'Normal';
  reliefPairs.set(kind, pair);
  return pair;
}

const surfaceRelief: Partial<Record<Surface, ReliefSurface>> = {
  stoneBrickTex: 'stoneBrick',
  roofTileTex: 'roofTile',
  timberWoodTex: 'timberWood',
  bronzeMetalTex: 'bronzeMetal',
  cliffGrainTex: 'cliffRock'
};

export function surfaceNormalMap(surface: Surface) {
  const kind = surfaceRelief[surface];
  return kind ? createReliefTextures(kind).normalMap : null;
}

const fireBlooms = new Map<'fire' | 'neutral', THREE.DataTexture>();
export function createFireBloomTexture(tint: 'fire' | 'neutral' = 'fire') {
  const cached = fireBlooms.get(tint);
  if (cached) return cached;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.min(1, Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5) * 2);
      const i = (y * size + x) * 4;
      data[i] = tint === 'neutral' ? 255 : Math.round(255 - r * 101);
      data[i + 1] = tint === 'neutral' ? 255 : Math.round(213 * (1 - r) ** 2 + 5);
      data[i + 2] = tint === 'neutral' ? 255 : Math.round(106 * (1 - r) ** 3 + 14);
      data[i + 3] = Math.round(218 * (1 - r) ** 2.6);
    }
  }
  const texture = pixelTexture(data, size, true, false);
  fireBlooms.set(tint, texture);
  return texture;
}

export function createFlagstonePlazaTexture() {
  return createReliefTextures('flagstone').albedo;
}

export function createMeadowGrassTexture() {
  return createReliefTextures('meadow').albedo;
}

export function createContactAOTexture() {
  return spriteTexture('shadowBlobTex');
}

export type WeatherMode = 'motes' | 'leaves' | 'snow' | 'rain' | 'embers';

export function weatherTexture(mode: WeatherMode) {
  return makeTexture('weather-' + mode, ctx => {
    if (mode === 'rain') {
      const streak = ctx.createLinearGradient(86, 16, 166, 240);
      streak.addColorStop(0, 'rgba(255,255,255,0)');
      streak.addColorStop(1, 'rgba(255,255,255,0.92)');
      ctx.strokeStyle = streak;
      ctx.lineWidth = 17;
      ctx.beginPath();
      ctx.moveTo(86, 16);
      ctx.lineTo(166, 240);
      ctx.stroke();
    } else if (mode === 'leaves') {
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      const outline = [[50, 102], [91, 112], [77, 64], [112, 88], [128, 34], [146, 86],
        [179, 63], [164, 110], [205, 99], [181, 150], [137, 171], [133, 220], [119, 174], [73, 151]];
      for (const [x, y] of outline) ctx.lineTo(x, y);
      ctx.fill();
    } else {
      const glow = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
      glow.addColorStop(0, '#fff');
      glow.addColorStop(mode === 'snow' ? 0.48 : 0.23, 'rgba(255,255,255,0.76)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, SIZE, SIZE);
    }
  });
}

export function surfaceTexture(kind: Surface) {
  const relief = surfaceRelief[kind];
  if (relief) return createReliefTextures(relief).albedo;
  return makeTexture(kind, ctx => {
    const image = ctx.createImageData(SIZE, SIZE);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const u = x / SIZE;
        const v = y / SIZE;
        const noise = hash(x, y) - 0.5;
        const organic = Math.sin(TAU * (u * 13 + v * 9)) * Math.cos(TAU * (u * 7 - v * 11));
        let value = 225 + noise * 14 + organic * 6;
        let warm = 0;
        switch (kind) {
          case 'rammedEarthTex':
            value += 14 * Math.sin(TAU * (v * 6 + 0.07 * Math.sin(TAU * u))) +
              7 * Math.sin(TAU * (v * 22 + 0.08 * organic));
            warm = 7;
            break;
          case 'cobbleRoadTex':
            value += tile(u, v, 5, 8, true, noise) - 10 *
              (Math.exp(-440 * (u - 0.28) ** 2) + Math.exp(-440 * (u - 0.72) ** 2));
            warm = 7;
            break;
          case 'marbleTileTex':
            value += tile(u, v, 4, 4, false, noise) + 10 -
              10 * Math.max(0, Math.sin(TAU * (v + u + 0.13 * organic))) ** 14;
            warm = 4;
            break;
          case 'waterWaveTex': {
            const ripple = Math.sin(TAU * (u * 3 + v * 2 + 0.21 * Math.sin(TAU * v * 3)));
            const crossing = Math.sin(TAU * (u * 2 - v * 5 + 0.13 * Math.sin(TAU * u)));
            const glint = Math.max(0, ripple) ** 9 * (0.5 + 0.5 * crossing);
            value = 207 + 39 * glint + 12 * crossing + organic * 6;
            break;
          }
          case 'cliffGrainTex': {
            const ledges = Math.sin(TAU * (v * 13 + 0.18 * Math.sin(TAU * u * 4)));
            value = 231 + ledges * 10 + organic * 10 + noise * 8;
            break;
          }
          case 'groundGrainTex': value += noise * 18 + organic * 5; break;
        }
        const offset = 4 * (y * SIZE + x);
        image.data[offset] = value + warm;
        image.data[offset + 1] = value;
        image.data[offset + 2] = value - warm;
        image.data[offset + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
  }, true);
}

// Workspace-drawn monoline faction insignia on a 100-unit grid.
const factionStrokes: Readonly<Record<string, string>> = {
  '秦': 'M25 16H75 M20 26H80 M14 37H86 M51 9Q45 41 11 61 M56 37Q68 51 89 61 M37 58L64 53 M50 56V91 M24 68H77 M48 69Q37 80 21 87 M51 69Q64 80 80 87',
  '齊': 'M45 9L56 15 M13 23H87 M19 32L33 44L45 30 M55 30L68 43L82 31 M15 50L35 39 M65 40L87 49 M29 50V65Q29 83 17 92 M73 50V91 M40 54H61 M41 65H61 M40 76H61',
  '趙': 'M13 27H45 M29 13V43 M9 43H49 M32 44V72 M32 58H47 M19 52Q19 73 10 86 M18 66Q40 92 91 87 M67 13V32 M54 20L59 28 M82 19L76 28 M53 77V36H81V74Q81 80 73 77 M54 49H80 M54 62H80',
};

export function bannerTex(char: string, bgHex: string, borderHex: string, textHex: string) {
  return makeTexture(JSON.stringify([char, bgHex, borderHex, textHex]), ctx => {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 8;
    ctx.strokeRect(13, 13, 230, 230);
    ctx.lineWidth = 2;
    ctx.strokeRect(25, 25, 206, 206);
    const strokes = factionStrokes[char];
    if (strokes) {
      ctx.translate(46, 46);
      ctx.scale(1.64, 1.64);
      ctx.strokeStyle = textHex;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 4.7;
      ctx.stroke(new Path2D(strokes));
      return;
    }
    ctx.fillStyle = textHex;
    ctx.font = 'bold 152px KaiTi, STKaiti, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(char, 128, 132);
  });
}

export function spriteTexture(kind: SpriteMap) {
  return makeTexture(kind, ctx => {
    const glow = kind === 'glowHaloTex';
    const rgb = glow ? '255,141,42' : '21,17,12';
    const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    gradient.addColorStop(0, 'rgba(' + rgb + (glow ? ',0.84)' : ',0.65)'));
    gradient.addColorStop(0.42, 'rgba(' + rgb + (glow ? ',0.28)' : ',0.38)'));
    gradient.addColorStop(1, 'rgba(' + rgb + ',0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, SIZE, SIZE);
  });
}

export function preloadProceduralTextures() {
  createFlagstonePlazaTexture();
  createMeadowGrassTexture();
  createContactAOTexture();
  for (const surface of surfaces) surfaceTexture(surface);
  for (const mode of ['motes', 'leaves', 'snow', 'rain', 'embers'] as const) weatherTexture(mode);
  spriteTexture('glowHaloTex');
}

export const waterFlowTime = { value: 0 };

export function animateWaterTexture(t: number) {
  waterFlowTime.value = t;
  surfaceTexture('waterWaveTex').offset.set((t * 0.055) % 1, (-t * 0.031) % 1);
}

let glowMaterial: THREE.SpriteMaterial | undefined;
let fireGlowMaterial: THREE.SpriteMaterial | undefined;
export function fireGlowHalo(size: number) {
  fireGlowMaterial ??= new THREE.SpriteMaterial({
    map: createFireBloomTexture(), blending: THREE.AdditiveBlending,
    transparent: true, depthWrite: false, toneMapped: false, opacity: 0.84
  });
  const sprite = new THREE.Sprite(fireGlowMaterial);
  sprite.scale.set(size, size, 1);
  sprite.userData.sharedResources = true;
  return sprite;
}

export function glowHalo(size: number) {
  glowMaterial ??= new THREE.SpriteMaterial({
    map: spriteTexture('glowHaloTex'), blending: THREE.AdditiveBlending,
    transparent: true, depthWrite: false, opacity: 0.78
  });
  const sprite = new THREE.Sprite(glowMaterial);
  sprite.scale.set(size, size, 1);
  sprite.userData.sharedResources = true;
  return sprite;
}

let shadowMaterial: THREE.MeshBasicMaterial | undefined;
const shadowGeometry = new THREE.PlaneGeometry();
export function contactShadow(width: number, depth = width) {
  shadowMaterial ??= new THREE.MeshBasicMaterial({
    map: createContactAOTexture(), transparent: true, opacity: 0.62,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2
  });
  const mesh = new THREE.Mesh(shadowGeometry, shadowMaterial);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.03;
  mesh.scale.set(width, depth, 1);
  // Cleanup for a parent group must preserve these shared resources.
  mesh.userData.sharedResources = true;
  return mesh;
}

