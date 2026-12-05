import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

// Run after npm.cmd run build and npm.cmd run preview.
const origin = process.env.PREVIEW_URL ?? 'http://127.0.0.1:4173/';
const edge = process.env.EDGE_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const output = resolve(process.argv[2] ?? join(tmpdir(), 'zhanguo-sprint3-evidence'));
const profile = await mkdtemp(join(tmpdir(), 'zhanguo-edge-'));
await mkdir(output, { recursive: true });
const angle = process.env.ANGLE_BACKEND ?? 'vulkan';
const browser = spawn(edge, [
  '--headless=new', '--remote-debugging-port=0', '--no-first-run',
  '--no-default-browser-check', '--disable-background-networking',
  '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=' + angle,
  '--enable-unsafe-webgpu', '--enable-features=Vulkan',
  '--user-data-dir=' + profile, 'about:blank'
], { windowsHide: true, stdio: 'ignore' });

async function waitFor(read, timeout = 20_000) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const value = await read();
    if (value) return value;
    if (Date.now() > deadline) throw new Error('Timed out: ' + read.toString());
    await delay(60);
  }
}

let ws;
const exceptions = [];
let seq = 0;
const pending = new Map();

async function call(method, params = {}) {
  const id = ++seq;
  const result = new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
  ws.send(JSON.stringify({ id, method, params }));
  return result;
}

async function evaluate(expression) {
  const { result, exceptionDetails } = await call('Runtime.evaluate', {
    expression, awaitPromise: true, returnByValue: true, userGesture: true
  });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}

async function capture(name) {
  const { data } = await call('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(output, name + '.png'), Buffer.from(data, 'base64'));
}

try {
  const portInfo = await waitFor(() => readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => ''));
  const port = portInfo.split('\n')[0].trim();
  const endpoint = 'http://127.0.0.1:' + port;
  const { Browser: version } = await (await fetch(endpoint + '/json/version')).json();
  const targets = await (await fetch(endpoint + '/json/list')).json();
  ws = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  ws.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails.text);
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      for (const arg of message.params.args) {
        if (/THREE\.WebGLProgram|Shader Error/.test(arg.value ?? '')) exceptions.push(arg.value);
      }
    }
    const job = pending.get(message.id);
    if (job) {
      pending.delete(message.id);
      if (message.error) job.reject(new Error(JSON.stringify(message.error)));
      else job.resolve(message.result);
    }
  });
  await call('Runtime.enable');
  await call('Page.enable');
  await call('Network.enable');
  await call('Network.setCacheDisabled', { cacheDisabled: true });
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call('Emulation.setTouchEmulationEnabled', { enabled: true });
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `
    if (location.origin === ${JSON.stringify(new URL(origin).origin)} && !sessionStorage.started) {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (!window.__OHMYGAME_PLAYTEST__) return;
        sessionStorage.started = 'true';
        performance.mark('immediate-start');
        document.querySelector('#btn-start-battle').click();
        document.querySelector('#btn-start-battle').click();
      }));
    }
  ` });
  await call('Page.navigate', { url: origin });
  await waitFor(() => evaluate("Boolean(document.querySelector('#screen-battle.active canvas'))"));
  await waitFor(() => evaluate('window.__OHMYGAME_PLAYTEST__.getRenderStats().geometries > 0'));
  const portrait = await evaluate(`(() => {
    const guide = document.querySelector('#guide-bar');
    const toast = document.querySelector('#battle-toast');
    const dialogue = document.querySelector('#dialogue-banner');
    const dock = document.querySelector('.battle-dock');
    const hud = document.querySelector('.battle-hud-top');
    const canvas = document.querySelector('#three-stage canvas');
    const gl = canvas.getContext('webgl2');
    const extension = gl.getExtension('WEBGL_debug_renderer_info');
    const bounds = el => (() => {
      const {top, right, bottom, left} = el.getBoundingClientRect();
      return {top, right, bottom, left};
    })();
    return {
      guide: bounds(guide), hud: bounds(hud), guideVisible: guide.checkVisibility(),
      toastHidden: !toast.checkVisibility(),
      dialogueVisible: dialogue.checkVisibility(),
      dialogueClearance: bounds(dock).top - bounds(dialogue).bottom,
      wave: window.__OHMYGAME_PLAYTEST__.snapshot().wave,
      canvas: [canvas.width, canvas.height], stored: localStorage.getItem('zhanguo_3d_wardspire_meta_v3'),
      renderer: extension ? gl.getParameter(extension.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      paint: performance.getEntriesByType('paint').map(({name, startTime}) => [name, startTime]),
      startClickMs: performance.getEntriesByName('immediate-start')[0].startTime,
      js: performance.getEntriesByType('resource').filter(entry => entry.name.endsWith('.js'))
        .map(({name, startTime}) => [new URL(name).pathname, startTime])
    };
  })()`);
  assert(portrait.guideVisible && portrait.dialogueVisible && portrait.toastHidden, JSON.stringify(portrait));
  assert(portrait.dialogueClearance >= 12 && portrait.wave === 0, JSON.stringify(portrait));
  await capture('first-run-390x844');
  assert(portrait.guide.top >= portrait.hud.bottom && portrait.guide.bottom < 225, JSON.stringify(portrait));
  assert(portrait.guide.left >= 0 && portrait.guide.right <= 390, JSON.stringify(portrait.guide));
  assert.deepEqual(portrait.canvas, [780, 1688]);
  assert.equal(portrait.stored, null);
  await evaluate(`document.querySelector('#three-stage canvas').dispatchEvent(
    new WheelEvent('wheel', {deltaY: -480, clientX: 195, clientY: 422, bubbles: true, cancelable: true}))`);
  const zoom = await waitFor(async () => {
    const value = await evaluate('window.__OHMYGAME_PLAYTEST__.getCameraFocusState().zoom');
    return value >= 1.45 && value;
  });
  assert(zoom > 1);
  await capture('first-run-closeup-390x844');
  const rush = await evaluate(`(() => {
    document.querySelector('#btn-next-wave').click();
    return {
      wave: window.__OHMYGAME_PLAYTEST__.snapshot().wave,
      dialogueVisible: document.querySelector('#dialogue-banner').checkVisibility(),
      toastHidden: !document.querySelector('#battle-toast').checkVisibility()
    };
  })()`);
  assert.deepEqual(rush, { wave: 1, dialogueVisible: true, toastHidden: true });

  const widths = [];
  for (const width of [360, 420]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 2, mobile: true });
    const layout = await waitFor(async () => {
      const value = await evaluate(`(() => {
        const guide = document.querySelector('#guide-bar').getBoundingClientRect();
        return {
          width: innerWidth, guideTop: guide.top, guideRight: guide.right,
          hudBottom: document.querySelector('.battle-hud-top').getBoundingClientRect().bottom,
          skipRight: document.querySelector('#btn-guide-skip').getBoundingClientRect().right,
          toastHidden: getComputedStyle(document.querySelector('#battle-toast')).display === 'none'
        };
      })()`);
      return value.width === width && value;
    });
    assert(layout.guideTop >= layout.hudBottom && layout.guideRight <= width && layout.skipRight <= width && layout.toastHidden);
    widths.push(layout);
  }
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

  const pwa = await evaluate(`(async () => {
    await navigator.serviceWorker.ready;
    const manifest = await fetch('./manifest.webmanifest');
    const { icons, display, name } = await manifest.clone().json();
    const files = ['./icons/favicon.svg', ...icons.map(icon => icon.src)];
    return {
      status: manifest.status, display, name,
      icons: await Promise.all(files.map(async path => [path, (await fetch(path)).status])),
      worker: navigator.serviceWorker.controller?.scriptURL,
      caches: await caches.keys(),
      shell: (await (await caches.open('zhanguo-3d-v3.0.4')).keys())
        .map(request => new URL(request.url).pathname)
    };
  })()`);
  assert.equal(pwa.status, 200);
  assert.equal(pwa.display, 'standalone');
  assert.equal(pwa.name, '\u6218\u56fd\u70fd\u706b\u5f55 3D');
  assert(pwa.icons.every(([, status]) => status === 200));
  assert(pwa.worker?.endsWith('/sw.js'));
  assert(pwa.caches.includes('zhanguo-3d-v3.0.4'));
  for (const chunk of ['index-', 'scene3d-', 'three-', 'three-addons-', 'three-webgl-']) {
    assert(pwa.shell.some(path => path.includes('/assets/' + chunk) && path.endsWith('.js')));
  }
  const manifest = await call('Page.getAppManifest');
  assert.deepEqual(manifest.errors, []);
  const installability = await call('Page.getInstallabilityErrors');
  assert.deepEqual(installability.installabilityErrors, []);

  const mediaFiles = ['general-baiqi.webp', 'general-sunbin.webp', 'general-limu.webp',
    'hero-banner.webp', 'bgm-warring-states.mp3'];
  const media = await evaluate(`(async () => {
    const cache = await caches.open('zhanguo-3d-v3.0.4');
    return Promise.all(${JSON.stringify(mediaFiles)}.map(async file => {
      const response = await cache.match('./assets/' + file + '?v=3.0.4');
      const bytes = await response.arrayBuffer();
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
        byte => byte.toString(16).padStart(2, '0')).join('');
      if (file.endsWith('.webp')) {
        const image = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }));
        const dimensions = [image.width, image.height];
        image.close();
        return { file, hash, dimensions };
      }
      const ctx = new OfflineAudioContext(2, 1, 44100);
      const audio = await ctx.decodeAudioData(bytes);
      let peak = 0, seam = 0;
      for (let channel = 0; channel < audio.numberOfChannels; channel++) {
        const pcm = audio.getChannelData(channel);
        for (const sample of pcm) peak = Math.max(peak, Math.abs(sample));
        seam = Math.max(seam, Math.abs(pcm[0] - pcm[pcm.length - 1]));
      }
      return { file, hash, channels: audio.numberOfChannels, duration: audio.duration, peak, seam };
    }));
  })()`);
  for (const entry of media) {
    const source = await readFile(new URL('../public/assets/' + entry.file, import.meta.url));
    const dist = await readFile(new URL('../dist/assets/' + entry.file, import.meta.url));
    assert.deepEqual(dist, source);
    assert.equal(entry.hash, createHash('sha256').update(dist).digest('hex'));
    if (entry.dimensions) {
      assert.deepEqual(entry.dimensions, entry.file === 'hero-banner.webp' ? [1280, 720] : [512, 512]);
    } else {
      assert.equal(entry.channels, 2);
      assert.equal(entry.duration, 60);
      assert(entry.peak > .60 && entry.peak < 1 && entry.seam < .01, JSON.stringify(entry));
    }
  }

  // Use a fresh overview camera for the GPU resource comparison.
  await call('Page.reload');
  await waitFor(() => evaluate("Boolean(window.__OHMYGAME_PLAYTEST__ && document.querySelector('#screen-lobby.active'))"));
  const samples = [];
  const stages = [1, 11, 24, 33, 41];
  for (let round = 1; round <= 3; round++) {
    for (const [chapter, stage] of stages.entries()) {
      const { fresh, active, level, biome, built, wave, units } = await evaluate(`(async () => {
        const hook = window.__OHMYGAME_PLAYTEST__;
        hook.setSeed(173 + ${stage});
        await hook.reset('baiqi', ${stage});
        hook.step(50);
        const fresh = hook.getRenderStats();
        const pad = hook.getPads().find(pad => pad.allowedKinds.includes('crossbow'));
        const built = hook.buildPad(pad.id, 'crossbow');
        hook.triggerWave();
        hook.step(1500);
        const active = hook.getRenderStats();
        const {levelId: level, biome, wave, enemiesCount, alliesCount, caravansCount} = hook.snapshot();
        return {fresh, active, level, biome, built, wave, units: enemiesCount + alliesCount + caravansCount};
      })()`);
      assert.equal(level, stage);
      assert.equal(fresh.chapter, chapter + 1);
      assert(built && wave > 0);
      assert.equal(active.unitShadows, units, 'One contact shadow per combatant or caravan');
      samples.push({ round, stage, biome, fresh, active });
    }
  }
  assert.equal(new Set(samples.map(row => row.biome)).size, 5);
  assert.equal(new Set(samples.map(row => row.fresh.weather)).size, 5);
  // The first traversal populates permanent biome textures. Compare later
  // traversals by chapter, with room for geometry entering the camera frustum.
  for (const stage of stages) {
    const [cold, warm, last] = samples.filter(row => row.stage === stage);
    for (const state of ['fresh', 'active']) {
      assert.equal(last[state].textures, warm[state].textures, 'Texture plateau on stage ' + stage);
      assert.equal(last[state].labels, warm[state].labels, 'CSS2D labels on stage ' + stage);
      assert(Math.abs(last[state].programs - warm[state].programs) <= 1, 'Programs on stage ' + stage);
      const geometryCeiling = Math.max(cold[state].geometries, warm[state].geometries) + (state === 'fresh' ? 3 : 12);
      assert(last[state].geometries <= geometryCeiling, 'Geometry ceiling on stage ' + stage + ' (' + state + '): ' + JSON.stringify([cold[state], warm[state], last[state]]));
    }
  }

  await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await evaluate("window.__OHMYGAME_PLAYTEST__.reset('baiqi', 3)");
  assert(await evaluate("document.querySelector('#dialogue-banner').checkVisibility() && !document.querySelector('#battle-toast').checkVisibility()"));
  await capture('stage-3-water-overview');
  await evaluate(`document.querySelector('#three-stage canvas').dispatchEvent(
    new WheelEvent('wheel', {deltaY: -480, clientX: 720, clientY: 300, bubbles: true, cancelable: true}))`);
  await waitFor(() => evaluate('window.__OHMYGAME_PLAYTEST__.getCameraFocusState().zoom >= 1.45'));
  await capture('stage-3-water-closeup');
  for (const [chapter, stage] of [[3, 24], [5, 41]]) {
    await evaluate("window.__OHMYGAME_PLAYTEST__.reset('baiqi', " + stage + ")");
    await evaluate(`document.querySelector('#three-stage canvas').dispatchEvent(
      new WheelEvent('wheel', {deltaY: -480, clientX: 720, clientY: 300, bubbles: true, cancelable: true}))`);
    await waitFor(() => evaluate('window.__OHMYGAME_PLAYTEST__.getCameraFocusState().zoom >= 1.45'));
    await capture('chapter-' + chapter + '-keep-closeup');
    await evaluate("(async () => { const hook = window.__OHMYGAME_PLAYTEST__; await hook.reset('baiqi', " + stage +
      "); hook.triggerWave(); hook.step(2500); })()");
    await capture('chapter-' + chapter + '-overview');
    await evaluate(`document.querySelector('#three-stage canvas').dispatchEvent(
      new WheelEvent('wheel', {deltaY: -480, clientX: 720, clientY: 300, bubbles: true, cancelable: true}))`);
    await waitFor(() => evaluate('window.__OHMYGAME_PLAYTEST__.getCameraFocusState().zoom >= 1.45'));
    await capture('chapter-' + chapter + '-closeup');
  }
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call('Page.reload');
  const idle = await waitFor(() => evaluate(`(() => {
    const prefetch = performance.getEntriesByType('resource').find(entry => /\\/scene3d-.*\\.js$/.test(entry.name));
    const paint = performance.getEntriesByName('first-contentful-paint')[0];
    return paint && prefetch && {
      paintMs: paint.startTime,
      prefetchMs: prefetch.startTime,
      lobbyVisible: document.querySelector('#screen-lobby.active') !== null,
      rendererCreated: Boolean(window.__OHMYGAME_PLAYTEST__.getRenderStats())
    };
  })()`));
  assert(idle.lobbyVisible && !idle.rendererCreated && idle.prefetchMs >= idle.paintMs, JSON.stringify(idle));
  await capture('lobby-390x844');

  const playback = await evaluate(`(async () => {
    const audio = new Audio('./assets/bgm-warring-states.mp3?v=3.0.4');
    audio.loop = true;
    audio.muted = true;
    try {
      await audio.play();
      const deadline = performance.now() + 3500;
      while (audio.currentTime < .1 && performance.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      return { advanced: audio.currentTime >= .1, playing: !audio.paused };
    } finally {
      audio.pause();
    }
  })()`);
  assert.deepEqual(playback, { advanced: true, playing: true });

  await call('Network.emulateNetworkConditions', {
    offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0
  });
  const networkUnavailable = await evaluate("fetch('./offline-probe', {cache: 'no-store'}).then(() => false, () => true)");
  assert(networkUnavailable);
  await call('Page.reload', { ignoreCache: false });
  await waitFor(() => evaluate("Boolean(window.__OHMYGAME_PLAYTEST__ && document.querySelector('#screen-lobby.active'))"));
  const offline = await evaluate(`(async () => {
    const hook = window.__OHMYGAME_PLAYTEST__;
    await hook.startBattle();
    hook.step(50);
    return {
      rendered: hook.getRenderStats()?.geometries > 0,
      model: (await fetch('./assets/zhanguo-pack.zgz?v=3.0.4')).status,
      navigation: performance.getEntriesByType('navigation')[0].workerStart > 0
    };
  })()`);
  assert.deepEqual(offline, { rendered: true, model: 200, navigation: true });
  assert.deepEqual(exceptions, []);
  const result = { version, angle, portrait, widths, zoom, pwa, media, idle, playback, installability, samples, offline, exceptions };
  await writeFile(join(output, 'browser-results.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ version, angle, portrait, widths, zoom, pwa, idle, restarts: samples.length, offline, output }, null, 2));
} finally {
  if (ws?.readyState === WebSocket.OPEN) {
    await Promise.race([call('Browser.close').catch(() => {}), delay(1500)]);
    ws.close();
  }
  if (browser.exitCode === null) browser.kill();
}
