import * as THREE from 'three';
import {
  buildHillBastion, buildMountedWarringGeneral, buildWarringRoyalKeep, texturedStone,
} from '../src/game/zhanguoProps3d.ts';

const palettes = {
  baiqi: { sky: '#522117', edge: '#10060b', light: 0xffbd76, rim: 0xff773c, spark: '255,165,79' },
  sunbin: { sky: '#225e54', edge: '#031414', light: 0xffe0a9, rim: 0x51ffe0, spark: '153,243,198' },
  limu: { sky: '#384e69', edge: '#080f1f', light: 0xe8f2ff, rim: 0x71bdff, spark: '160,215,255' },
  lobby: { sky: '#8b5029', edge: '#160e0c', light: 0xffce8e, rim: 0xff9151, spark: '255,164,67' },
};

function random(seed) {
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 2 ** 32);
}

function directional(scene, color, intensity, position, shadow = false) {
  const light = new THREE.DirectionalLight(color, intensity);
  light.position.set(...position);
  if (shadow) {
    light.castShadow = true;
    light.shadow.mapSize.set(2048, 2048);
    Object.assign(light.shadow.camera, { left: -16, right: 16, bottom: -16, top: 16, far: 65 });
    light.shadow.normalBias = .028;
    light.shadow.bias = -.0003;
  }
  scene.add(light);
}

function wideSet(scene, hero, rng) {
  hero.position.set(4.05, .03, 4.5);
  hero.rotation.y = -.43;
  const groundGeometry = new THREE.PlaneGeometry(300, 300);
  const uv = groundGeometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 37, uv.getY(i) * 37);
  const soil = texturedStone(0x9c7654, 'groundGrainTex').clone();
  soil.bumpMap = soil.map;
  soil.bumpScale = .13;
  const ground = new THREE.Mesh(groundGeometry, soil);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const pathGeometry = new THREE.PlaneGeometry(3.2, 23);
  const pathUV = pathGeometry.attributes.uv;
  for (let i = 0; i < pathUV.count; i++) pathUV.setY(i, pathUV.getY(i) * 8);
  const path = new THREE.Mesh(pathGeometry, texturedStone(0xb49d79, 'cobbleRoadTex'));
  path.rotation.x = -Math.PI / 2;
  path.rotation.z = -.19;
  path.position.set(-.4, .013, -.4);
  path.receiveShadow = true;
  scene.add(path);

  const palace = buildWarringRoyalKeep('xianyang', [], []);
  palace.scale.setScalar(2.42);
  palace.position.set(-1.0, .58, -12);
  palace.rotation.y = -.16;
  scene.add(palace);
  for (const side of [-1, 1]) {
    const gate = buildWarringRoyalKeep('hangu', [], []);
    gate.scale.setScalar(1.44);
    gate.position.set(side * 7.8, .21, -7.5 + side);
    scene.add(gate);
    for (let n = 0; n < 4; n++) {
      const tower = buildHillBastion('hangu', 2 + rng() * 2);
      tower.position.set(side * (12 + n * 5), 0, -11 - n * 4);
      tower.scale.setScalar(1.55);
      scene.add(tower);
    }
  }
  const stones = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1, 0),
    texturedStone(0x89766a, 'stoneBrickTex'), 58);
  const rock = new THREE.Object3D();
  for (let i = 0; i < stones.count; i++) {
    const side = i < stones.count / 2 ? -1 : 1;
    rock.position.set(side * (18 + rng() * 44), rng() * 2 - 1, -36 - rng() * 45);
    rock.scale.set(3 + rng() * 11, 4 + rng() * 18, 3 + rng() * 10);
    rock.rotation.set(rng() * .6, rng() * 6, rng() * .4 - .2);
    rock.updateMatrix();
    stones.setMatrixAt(i, rock.matrix);
  }
  scene.add(stones);
}

function compose(ctx, canvas, palette, wide, rng) {
  const { width: w, height: h } = canvas;
  const x = w * (wide ? .35 : .46);
  const y = h * (wide ? .40 : .49);
  const backdrop = ctx.createRadialGradient(x, y, 12, x, y, w * .70);
  backdrop.addColorStop(0, wide ? '#c58142' : palette.sky);
  backdrop.addColorStop(.49, palette.sky);
  backdrop.addColorStop(1, palette.edge);
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(canvas, 0, 0, w, h);

  const haze = ctx.createRadialGradient(x, y, 8, x, y, w * .53);
  haze.addColorStop(0, 'rgba(' + palette.spark + ',0.13)');
  haze.addColorStop(1, 'rgba(' + palette.spark + ',0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < (wide ? 134 : 88); i++) {
    const px = rng() * w, py = rng() * h;
    const r = .4 + rng() ** 3 * (wide ? 3.3 : 2.0);
    ctx.fillStyle = 'rgba(' + palette.spark + ',' + (.10 + rng() * .54) + ')';
    ctx.beginPath();
    ctx.ellipse(px, py, r * .65, r * 1.3, .5, 0, Math.PI * 2);
    ctx.fill();
  }

  const shade = ctx.createRadialGradient(w * .53, h * .46, h * .20, w * .53, h * .46, w * .62);
  shade.addColorStop(0, 'transparent');
  shade.addColorStop(.6, wide ? 'rgba(14,8,9,.18)' : 'rgba(8,5,11,.20)');
  shade.addColorStop(1, wide ? 'rgba(13,6,4,.92)' : 'rgba(8,5,11,.89)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);
  if (wide) {
    const title = ctx.createLinearGradient(0, 0, w, 0);
    title.addColorStop(0, 'rgba(13,7,7,.69)');
    title.addColorStop(.43, 'rgba(13,7,7,.28)');
    title.addColorStop(.69, 'transparent');
    ctx.fillStyle = title;
    ctx.fillRect(0, 0, w, h);
    return;
  }

  ctx.strokeStyle = '#bc925661';
  ctx.strokeRect(12.5, 12.5, w - 25, h - 25);
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      ctx.save();
      ctx.translate(sx > 0 ? 14 : w - 14, sy > 0 ? 14 : h - 14);
      ctx.scale(sx, sy);
      ctx.strokeStyle = '#d2ac71';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(0, 42); ctx.lineTo(0, 10); ctx.lineTo(10, 0); ctx.lineTo(42, 0);
      ctx.moveTo(6, 29); ctx.lineTo(6, 14); ctx.lineTo(14, 6); ctx.lineTo(29, 6);
      ctx.moveTo(14, 9); ctx.lineTo(19, 14); ctx.lineTo(14, 19); ctx.lineTo(9, 14); ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
  }
}

window.captureKeyArt = (id) => {
  const wide = id === 'lobby';
  const [w, h] = wide ? [1280, 720] : [512, 512];
  const palette = palettes[id];
  const rng = random(51793);
  const scene = new THREE.Scene();
  if (wide) scene.fog = new THREE.FogExp2(0x795339, .024);
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(w * 2, h * 2, false);
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = wide ? 1.28 : 1.43;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const hero = buildMountedWarringGeneral(wide ? 'baiqi' : id);
  scene.add(hero.root);
  scene.add(new THREE.HemisphereLight(wide ? 0xffdfb5 : 0xe3e4ff, 0x3e2429, wide ? 1.15 : 1.47));
  directional(scene, palette.light, wide ? 3.8 : 3.2, [-9, 7, 9], wide);
  directional(scene, palette.rim, wide ? 2.35 : 4.5, [3, 4, -5]);
  directional(scene, wide ? 0x9eaecd : 0xffd6c0, .8, [6, 1, 5]);

  let camera;
  if (wide) {
    wideSet(scene, hero.root, rng);
    camera = new THREE.PerspectiveCamera(40, w / h, .1, 175);
    camera.position.set(7.7, 3.4, 12);
    camera.lookAt(.1, 2.36, -5);
  } else {
    camera = new THREE.OrthographicCamera(-1.48, 1.48, 1.48, -1.48, .1, 40);
    camera.position.set(id === 'sunbin' ? 4.25 : id === 'limu' ? 5.85 : 5.2, 3.10, 5.1);
    camera.lookAt(-.08, 2.02, .24);
    // Turn the standard towards the camera and clear the rider's silhouette.
    hero.flag.position.x -= id === 'sunbin' ? .19 : .35;
    hero.flag.position.z += .09;
    hero.flag.position.y -= .12;
    hero.flag.rotation.y = .80;
  }

  renderer.render(scene, camera);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const backend = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  // Composite at the shipping dimensions after supersampling the 3D pass.
  const render = document.createElement('canvas');
  render.width = w;
  render.height = h;
  const downsample = render.getContext('2d');
  downsample.imageSmoothingQuality = 'high';
  downsample.drawImage(renderer.domElement, 0, 0, w, h);
  compose(ctx, render, palette, wide, rng);

  const pixels = ctx.getImageData(0, 0, w, h).data;
  let min = 255, max = 0, lit = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const luma = .2126 * pixels[i] + .7152 * pixels[i + 1] + .0722 * pixels[i + 2];
    min = Math.min(min, luma);
    max = Math.max(max, luma);
    lit += luma > 60;
  }
  const image = canvas.toDataURL('image/webp', wide ? .93 : .91);
  renderer.dispose();
  renderer.forceContextLoss();
  return { image, backend, w, h, min, max, lit, triangles: renderer.info.render.triangles };
};
