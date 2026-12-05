import * as THREE from 'three';

type Surface = 'rammedEarthTex' | 'stoneBrickTex' | 'roofTileTex' | 'cobbleRoadTex'
  | 'marbleTileTex' | 'groundGrainTex' | 'cliffGrainTex' | 'waterWaveTex';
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

function paintGround(ctx: CanvasRenderingContext2D, flagstone: boolean) {
  const image = ctx.createImageData(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE;
      const v = y / SIZE;
      const grain = hash(x, y) - 0.5;
      const patches = periodicNoise(u, v, 5) * 0.68 + periodicNoise(u, v, 17) * 0.32;
      const flecks = periodicNoise(u, v, 63);
      const wear = Math.exp(-380 * (u - 0.27) ** 2) + Math.exp(-380 * (u - 0.73) ** 2);
      const trim = flagstone && Math.abs(mod(v + 0.125, 0.5) - 0.125) < 0.012 ? 1 : 0;
      const value = flagstone
        ? 224 + tile(u, v, 3, 4, true, grain) + 24 * (patches - 0.5) + grain * 13 - wear * 9 - trim * 10
        : 209 + 61 * (patches - 0.5) + 23 * (flecks - 0.5) + grain * 15 + (flecks > 0.87 ? 21 : 0);
      const i = 4 * (y * SIZE + x);
      image.data[i] = value + (flagstone ? 11 + trim * 12 : -5 + patches * 10);
      image.data[i + 1] = value + (flagstone ? 3 : 8);
      image.data[i + 2] = value - (flagstone ? 12 + trim * 8 : 3 + patches * 17);
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

export function createFlagstonePlazaTexture() {
  return makeTexture('flagstonePlaza', ctx => paintGround(ctx, true), true);
}

export function createMeadowGrassTexture() {
  return makeTexture('meadowGrass', ctx => paintGround(ctx, false), true);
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
          case 'stoneBrickTex': value += tile(u, v, 4, 8, true, noise) - 6; break;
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
          case 'roofTileTex': {
            const rib = mod(u * 24, 1);
            const seam = mod(v * 8 + Math.floor(u * 24) % 2 * 0.18, 1);
            value += 25 * Math.sin(Math.PI * rib) - (rib < 0.13 ? 27 : 0) - (seam < 0.075 ? 17 : 0);
            break;
          }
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

