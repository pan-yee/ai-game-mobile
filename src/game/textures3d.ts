import * as THREE from 'three';

type Surface = 'rammedEarthTex' | 'stoneBrickTex' | 'roofTileTex' | 'cobbleRoadTex'
  | 'marbleTileTex' | 'groundGrainTex' | 'waterWaveTex';
type SpriteMap = 'glowHaloTex' | 'shadowBlobTex';
const SIZE = 256;
const TAU = Math.PI * 2;
const cache = new Map<string, THREE.CanvasTexture>();
const surfaces: Surface[] = [
  'rammedEarthTex', 'stoneBrickTex', 'roofTileTex', 'cobbleRoadTex',
  'marbleTileTex', 'groundGrainTex', 'waterWaveTex'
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
  texture.anisotropy = 4;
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
          case 'roofTileTex':
            value += 24 * Math.sin(TAU * u * 12) -
              (mod(v * 8 + (Math.floor(u * 12) % 2) * 0.2, 1) < 0.09 ? 24 : 0);
            break;
          case 'waterWaveTex':
            value = 199 + 51 * Math.max(0, Math.sin(TAU * (u * 3 + v * 2 + 0.21 * Math.sin(TAU * v * 3)))) ** 7 + organic * 7;
            break;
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

export function bannerTex(char: string, bgHex: string, borderHex: string, textHex: string) {
  return makeTexture(JSON.stringify([char, bgHex, borderHex, textHex]), ctx => {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 8;
    ctx.strokeRect(13, 13, 230, 230);
    ctx.lineWidth = 2;
    ctx.strokeRect(25, 25, 206, 206);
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
  for (const surface of surfaces) surfaceTexture(surface);
  spriteTexture('glowHaloTex');
  spriteTexture('shadowBlobTex');
}

export function animateWaterTexture(t: number) {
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
  return sprite;
}

let shadowMaterial: THREE.MeshBasicMaterial | undefined;
const shadowGeometry = new THREE.PlaneGeometry();
export function contactShadow(width: number, depth = width) {
  shadowMaterial ??= new THREE.MeshBasicMaterial({
    map: spriteTexture('shadowBlobTex'), transparent: true, opacity: 0.46,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2
  });
  const mesh = new THREE.Mesh(shadowGeometry, shadowMaterial);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.038;
  mesh.scale.set(width, depth, 1);
  // Cleanup for a parent group must preserve these shared resources.
  mesh.userData.sharedResources = true;
  return mesh;
}

