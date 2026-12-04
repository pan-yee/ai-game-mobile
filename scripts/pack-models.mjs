import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SRC_ROOT = 'c:/github/ai-game-mobile/assets-src/models';
const OUT_PACK = 'c:/github/ai-game-mobile/public/assets/zhanguo-pack.zgz';

// Exact curated list of models actually used in scene3d.ts (zero dead weight!)
const USED_MODELS = [
  // Castle Kit
  'castle/tower-square-base.glb',
  'castle/tower-square-mid-door.glb',
  'castle/tower-square-mid-windows.glb',
  'castle/tower-square-top.glb',
  'castle/tower-square-roof.glb',
  'castle/tower-hexagon-base.glb',
  'castle/tower-hexagon-top.glb',
  'castle/tower-hexagon-roof.glb',
  'castle/wall.glb',
  'castle/wall-narrow-wood-fence.glb',
  'castle/gate.glb',
  'castle/flag-banner-long.glb',
  'castle/flag-pennant.glb',
  'castle/flag-wide.glb',
  // Tower Defense Kit
  'td/tower-round-bottom-a.glb',
  'td/tower-round-bottom-b.glb',
  'td/tower-round-bottom-c.glb',
  'td/tower-round-middle-a.glb',
  'td/tower-round-middle-b.glb',
  'td/tower-round-middle-c.glb',
  'td/tower-round-top-a.glb',
  'td/tower-round-top-b.glb',
  'td/tower-round-top-c.glb',
  'td/tower-round-crystals.glb',
  'td/tower-square-bottom-a.glb',
  'td/tower-square-bottom-b.glb',
  'td/tower-square-bottom-c.glb',
  'td/tower-square-middle-a.glb',
  'td/tower-square-middle-b.glb',
  'td/tower-square-middle-c.glb',
  'td/tower-square-top-a.glb',
  'td/tower-square-top-b.glb',
  'td/tower-square-top-c.glb',
  'td/weapon-ballista.glb',
  'td/weapon-cannon.glb',
  'td/weapon-ammo-arrow.glb',
  'td/weapon-ammo-cannonball.glb',
  'td/detail-crystal.glb',
  'td/detail-crystal-large.glb',
  // Fantasy Town Kit
  'town/wall-wood.glb',
  'town/wall-wood-door.glb',
  'town/wall-wood-window-shutters.glb',
  'town/roof-high-point.glb',
  'town/banner-red.glb',
  'town/banner-green.glb',
  'town/lantern.glb',
  'town/stall-red.glb',
  'town/fence.glb',
  // Nature Kit
  'nature/tree_pineDefaultA.glb',
  'nature/tree_pineTallA.glb',
  'nature/tree_oak.glb',
  'nature/tree_cone.glb',
  'nature/rock_largeA.glb',
  'nature/rock_smallA.glb',
  'nature/flower_redA.glb',
  'nature/flower_yellowA.glb',
  'nature/flower_purpleA.glb',
  'nature/plant_bush.glb',
  'nature/plant_bushSmall.glb',
  'nature/stump_round.glb',
  'nature/log.glb',
  // Rigged Characters & Trimmed Animations
  'chars/character-male-b.glb',
  'kaykit/Rogue.glb',
  'kaykit/Rig_Medium_General.glb',
  'kaykit/Rig_Medium_MovementBasic.glb',
  'kaykit/dagger.gltf',
  'kaykit/crossbow_1handed.gltf',
  'skeletons/Skeleton_Warrior.glb',
  'skeletons/Skeleton_Minion.glb',
  'skeletons/Skeleton_Mage.glb',
  'skeletons/Skeleton_Blade.gltf',
  'skeletons/Skeleton_Axe.gltf',
  'skeletons/Skeleton_Shield_Small_A.gltf'
];

// External resources referenced by those models (textures + .bin buffers)
const AUX_FILES = [
  'castle/Textures/colormap.png',
  'td/Textures/colormap.png',
  'town/Textures/colormap.png',
  'chars/Textures/colormap.png',
  'kaykit/rogue_texture.png',
  'kaykit/dagger.bin',
  'kaykit/crossbow_1handed.bin',
  'skeletons/skeleton_texture.png',
  'skeletons/Skeleton_Blade.bin',
  'skeletons/Skeleton_Axe.bin',
  'skeletons/Skeleton_Shield_Small_A.bin'
];

// Trim bloated animation libraries down to ONLY the clips actually played!
const ANIM_ALLOWLIST = {
  'kaykit/Rig_Medium_General.glb': new Set(['Idle_A', 'Throw']),
  'kaykit/Rig_Medium_MovementBasic.glb': new Set(['Running_A', 'Walking_A', 'Walking_B']),
  'chars/character-male-b.glb': new Set(['idle', 'walk', 'sprint'])
};

/**
 * Strips unused animation clips from a GLB and compacts bufferViews + BIN chunk.
 * Cuts ~1.5 MB of unused animation tracks down to ~220 KB!
 */
function trimGlbAnimations(buf, keepSet) {
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546c67) return buf;
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
  const binHeaderOffset = 20 + jsonLen;
  const binLen = buf.readUInt32LE(binHeaderOffset);
  const binData = buf.slice(binHeaderOffset + 8, binHeaderOffset + 8 + binLen);

  // Filter animations
  if (Array.isArray(gltf.animations)) {
    gltf.animations = gltf.animations.filter((a) => keepSet.has(a.name));
  }

  // Collect all referenced accessors
  const usedAcc = new Set();
  const addAcc = (idx) => {
    if (typeof idx === 'number') usedAcc.add(idx);
  };
  for (const m of gltf.meshes || []) {
    for (const p of m.primitives || []) {
      addAcc(p.indices);
      for (const v of Object.values(p.attributes || {})) addAcc(v);
      for (const t of p.targets || []) {
        for (const v of Object.values(t)) addAcc(v);
      }
    }
  }
  for (const s of gltf.skins || []) addAcc(s.inverseBindMatrices);
  for (const a of gltf.animations || []) {
    for (const sm of a.samplers || []) {
      addAcc(sm.input);
      addAcc(sm.output);
    }
  }

  // Collect all referenced bufferViews
  const usedBv = new Set();
  for (const idx of usedAcc) {
    const acc = gltf.accessors?.[idx];
    if (!acc) continue;
    if (typeof acc.bufferView === 'number') usedBv.add(acc.bufferView);
    if (acc.sparse) {
      if (typeof acc.sparse.indices?.bufferView === 'number') usedBv.add(acc.sparse.indices.bufferView);
      if (typeof acc.sparse.values?.bufferView === 'number') usedBv.add(acc.sparse.values.bufferView);
    }
  }
  for (const img of gltf.images || []) {
    if (typeof img.bufferView === 'number') usedBv.add(img.bufferView);
  }

  // Remap bufferViews & compact BIN chunk with 4-byte alignment
  const bvMap = new Map();
  const newBvs = [];
  const binChunks = [];
  let byteOffset = 0;

  for (const oldIdx of [...usedBv].sort((a, b) => a - b)) {
    const bv = gltf.bufferViews[oldIdx];
    const start = bv.byteOffset || 0;
    const slice = binData.slice(start, start + bv.byteLength);
    // Pad to 4-byte boundary
    const pad = (4 - (byteOffset % 4)) % 4;
    if (pad > 0) {
      binChunks.push(Buffer.alloc(pad));
      byteOffset += pad;
    }
    bvMap.set(oldIdx, newBvs.length);
    newBvs.push({ ...bv, buffer: 0, byteOffset });
    binChunks.push(slice);
    byteOffset += slice.length;
  }

  // Pad final BIN chunk to 4-byte boundary
  const endPad = (4 - (byteOffset % 4)) % 4;
  if (endPad > 0) {
    binChunks.push(Buffer.alloc(endPad));
    byteOffset += endPad;
  }

  // Remap accessors
  const accMap = new Map();
  const newAccs = [];
  for (const oldIdx of [...usedAcc].sort((a, b) => a - b)) {
    const acc = { ...gltf.accessors[oldIdx] };
    if (typeof acc.bufferView === 'number') acc.bufferView = bvMap.get(acc.bufferView);
    if (acc.sparse) {
      acc.sparse = structuredClone(acc.sparse);
      if (typeof acc.sparse.indices?.bufferView === 'number') {
        acc.sparse.indices.bufferView = bvMap.get(acc.sparse.indices.bufferView);
      }
      if (typeof acc.sparse.values?.bufferView === 'number') {
        acc.sparse.values.bufferView = bvMap.get(acc.sparse.values.bufferView);
      }
    }
    accMap.set(oldIdx, newAccs.length);
    newAccs.push(acc);
  }

  // Rewrite accessor indices everywhere
  for (const m of gltf.meshes || []) {
    for (const p of m.primitives || []) {
      if (typeof p.indices === 'number') p.indices = accMap.get(p.indices);
      for (const k of Object.keys(p.attributes || {})) {
        p.attributes[k] = accMap.get(p.attributes[k]);
      }
      for (const t of p.targets || []) {
        for (const k of Object.keys(t)) t[k] = accMap.get(t[k]);
      }
    }
  }
  for (const s of gltf.skins || []) {
    if (typeof s.inverseBindMatrices === 'number') s.inverseBindMatrices = accMap.get(s.inverseBindMatrices);
  }
  for (const a of gltf.animations || []) {
    for (const sm of a.samplers || []) {
      sm.input = accMap.get(sm.input);
      sm.output = accMap.get(sm.output);
    }
  }
  for (const img of gltf.images || []) {
    if (typeof img.bufferView === 'number') img.bufferView = bvMap.get(img.bufferView);
  }

  gltf.accessors = newAccs;
  gltf.bufferViews = newBvs;
  gltf.buffers = [{ byteLength: byteOffset }];

  let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jPad = (4 - (jsonBuf.length % 4)) % 4;
  if (jPad > 0) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jPad, 0x20)]);

  const newBin = Buffer.concat(binChunks);
  const totalLen = 12 + 8 + jsonBuf.length + 8 + newBin.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jHead = Buffer.alloc(8);
  jHead.writeUInt32LE(jsonBuf.length, 0);
  jHead.writeUInt32LE(0x4e4f534a, 4);

  const bHead = Buffer.alloc(8);
  bHead.writeUInt32LE(newBin.length, 0);
  bHead.writeUInt32LE(0x004e4942, 4);

  return Buffer.concat([header, jHead, jsonBuf, bHead, newBin]);
}

const MIME = {
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.png': 'image/png'
};

const entries = [];
const chunks = [];
let offset = 0;

for (const rel of [...AUX_FILES, ...USED_MODELS]) {
  const full = path.join(SRC_ROOT, rel);
  let buf = fs.readFileSync(full);
  const origLen = buf.length;
  if (ANIM_ALLOWLIST[rel]) {
    buf = trimGlbAnimations(buf, ANIM_ALLOWLIST[rel]);
    console.log(`TRIMMED ${rel}: ${Math.round(origLen / 1024)}KB -> ${Math.round(buf.length / 1024)}KB`);
  }
  const ext = path.extname(rel).toLowerCase();
  const isModel = USED_MODELS.includes(rel);
  const dir = rel.split('/')[0];
  const key = path.basename(rel, ext);
  entries.push({
    path: rel,
    key,
    dir,
    isModel,
    mime: MIME[ext] || 'application/octet-stream',
    offset,
    length: buf.length
  });
  chunks.push(buf);
  offset += buf.length;
}

const headerJson = Buffer.from(JSON.stringify({ entries }), 'utf8');
const lenPrefix = Buffer.alloc(4);
lenPrefix.writeUInt32LE(headerJson.length, 0);

const pack = Buffer.concat([lenPrefix, headerJson, ...chunks]);
const gz = zlib.gzipSync(pack, { level: 9 });
fs.mkdirSync(path.dirname(OUT_PACK), { recursive: true });
fs.writeFileSync(OUT_PACK, gz);
console.log(
  `PACKED ${entries.length} files (${USED_MODELS.length} models + ${AUX_FILES.length} aux) -> zhanguo-pack.zgz: ${Math.round(pack.length / 1024)}KB raw -> ${Math.round(gz.length / 1024)}KB wire!`
);
