import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const output = resolve(process.env.STUDIO_OUTPUT ?? 'docs/quality/sprint6-evidence');
const origins = {
  local: process.env.PREVIEW_URL ?? 'http://127.0.0.1:4173/',
  hosted: 'https://ai-game-zhanguo-3d.pages.dev/'
};
const stages = [
  [1, 'ch1-stage01-dusk'], [11, 'ch2-stage11-autumn'], [23, 'ch3-stage23-winter'],
  [33, 'ch4-stage33-rain'], [50, 'ch5-stage50-imperial']
];
const hook = 'window.__OHMYGAME_PLAYTEST__';
await mkdir(output, { recursive: true });

async function until(read, ms = 30000) {
  const end = Date.now() + ms;
  do {
    const value = await read();
    if (value) return value;
    await delay(50);
  } while (Date.now() < end);
  throw new Error('Timed out waiting for ' + read);
}

async function verifyHostedFiles() {
  const types = {
    '.txt': /text\/plain/, '.html': /text\/html/, '.js': /(?:text|application)\/javascript/,
    '.css': /text\/css/, '.webmanifest': /application\/manifest\+json/, '.png': /image\/png/,
    '.svg': /image\/svg\+xml/, '.webp': /image\/webp/, '.mp3': /audio\/mpeg/,
    '.zgz': /application\/octet-stream/
  };
  const rules = (await readFile('dist/_headers', 'utf8')).trim().split(/\r?\n\r?\n/)
    .map(block => block.split(/\r?\n/).map(line => line.trim()));
  const files = (await readdir('dist', { recursive: true, withFileTypes: true }))
    .filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name))
    .sort().map(file => [file, '/' + file.slice(5).replaceAll('\\', '/')]);
  files.push(['dist/index.html', '/']);
  const hash = bytes => createHash('sha256').update(bytes).digest('hex');
  const rows = await Promise.all(files.map(async ([file, path]) => {
    try {
      const response = await fetch(new URL(path, origins.hosted), { redirect: 'manual', signal: AbortSignal.timeout(30000) });
      const expected = rules.find(([pattern]) => pattern.endsWith('*')
        ? path.startsWith(pattern.slice(0, -1)) : pattern === path)?.[1].split(': ')[1] ?? null;
      const mime = response.headers.get('content-type');
      const cache = response.headers.get('cache-control');
      const bytesMatch = hash(Buffer.from(await response.arrayBuffer())) === hash(await readFile(file));
      const config = path === '/_headers';
      return { path, status: response.status, location: response.headers.get('location'), mime, cache, expected, bytesMatch,
        mimeOK: types[extname(path) || (config ? '.txt' : '.html')]?.test(mime) ?? false,
        cacheOK: expected === null ? null : cache === expected };
    } catch (error) {
      return { path, error: String(error.cause ?? error) };
    }
  }));
  await writeFile(join(output, 'hosted-http.json'), JSON.stringify(rows, null, 2) + '\n');
  return rows.every(row => {
    if (row.path === '/_headers') return row.status === 200 && /text\/html/.test(row.mime) && !row.bytesMatch;
    if (row.path === '/index.html') return row.status === 308 &&
      new URL(row.location, origins.hosted).href === origins.hosted && row.cacheOK;
    return row.status === 200 && row.mimeOK && row.cacheOK !== false && row.bytesMatch;
  });
}

async function verifyBrowser(site, origin, upgrade) {
  const profile = await mkdtemp(join(tmpdir(), 'zhanguo-sprint5-'));
  const foreground = process.env.STUDIO_FOREGROUND === '1';
  const traceOnly = process.env.STUDIO_TRACE === 'only';
  const unthrottled = foreground || process.env.STUDIO_UNTHROTTLED === '1';
  const browser = spawn(process.env.EDGE_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
    ...(upgrade ? ['--disable-back-forward-cache'] : []),
    ...(foreground ? ['--window-size=1280,900'] : ['--headless=new']),
    ...(unthrottled ? ['--disable-background-timer-throttling', '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows'] : []),
    '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--use-gl=angle', '--use-angle=vulkan',
    '--enable-features=Vulkan', '--enable-unsafe-swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc',
    ...(process.env.STUDIO_DISABLE_FRAME_LIMIT ? ['--disable-frame-rate-limit'] : []),
    '--user-data-dir=' + profile, 'about:blank'
  ], { windowsHide: !foreground, stdio: 'ignore' });
  const result = { origin, capturedAt: new Date().toISOString(), checks: {}, exceptions: [],
    foreground, unthrottled, frameLimiterDisabled: Boolean(process.env.STUDIO_DISABLE_FRAME_LIMIT) };
  let ws;
  const jobs = new Map();
  let seq = 0;
  let trace;
  let traceComplete;
  const frameEvent = /BeginFrame|DrawFrame|SwapBuffers|FireAnimationFrame|RunTask/;
  const workerVersions = new Map();
  function call(method, params = {}) {
    const id = ++seq;
    const job = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        jobs.delete(id);
        reject(new Error('CDP timeout: ' + method));
      }, 90000);
      jobs.set(id, message => {
        clearTimeout(timer);
        if (message.error) reject(new Error(JSON.stringify(message.error)));
        else resolve(message.result);
      });
    });
    ws.send(JSON.stringify({ id, method, params }));
    return job;
  }
  async function evaluate(expression) {
    const data = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (data.exceptionDetails) throw new Error(data.exceptionDetails.exception?.description ?? data.exceptionDetails.text);
    return data.result.value;
  }
  async function capture(name) {
    const { data } = await call('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(output, (site === 'local' ? '' : 'hosted-') + name + '.png'), Buffer.from(data, 'base64'));
  }
  function check(name, passed, details) {
    result.checks[name] = { passed: Boolean(passed), details };
  }
  async function section(name, run) {
    try { await run(); }
    catch (error) { check(name, false, String(error.stack ?? error)); }
  }
  const visible = selector => evaluate('!!document.querySelector(' + JSON.stringify(selector) + ')?.checkVisibility()');
  async function click(selector) {
    const { x, y } = await evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      el.scrollIntoView({block: 'nearest', inline: 'nearest'});
      const {left, top, width, height} = el.getBoundingClientRect();
      return {x: left + width / 2, y: top + height / 2};
    })()`);
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }
  async function key(code, key, windowsVirtualKeyCode, modifiers = 0) {
    for (const type of ['rawKeyDown', 'keyUp']) {
      await call('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode, modifiers });
    }
  }
  const focus = () => evaluate("document.activeElement.id || document.activeElement.tagName");
  const audio = () => evaluate(`(() => {
    const track = window.studioTrack;
    return track && {paused: track.paused, time: track.currentTime, volume: track.volume,
      context: window.studioAudio?.state, trusted: window.studioTrusted};
  })()`);
  const reset = stage => evaluate(`(async () => {
    const hook = ${hook};
    hook.setSeed(${173 + stage});
    await hook.reset('baiqi', ${stage});
    hook.triggerWave();
    return hook.snapshot().levelId;
  })()`);
  const inspectMobile = (frames = 90) => evaluate(`new Promise(resolve => {
    const labels = '.world-pad-tag, .world-camp-tag, .world-shout-bubble';
    const obstacles = '.battle-hud-top, .battle-dock, #manual-command-bar, #minimap-wrap';
    const visible = el => el.checkVisibility({visibilityProperty: true, opacityProperty: true});
    const boxes = selector => Array.from(document.querySelectorAll(selector)).filter(visible)
      .map(el => ({ name: el.id || el.textContent, rect: el.getBoundingClientRect().toJSON() }))
      .filter(({rect}) => rect.width > 0 && rect.height > 0);
    const intersects = (a, b) => a.left < b.right - 0.5 && a.right > b.left + 0.5 &&
      a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
    const collisions = new Set(), clipped = new Set();
    let seenLabels = 0, hiddenLabels = 0, seenPills = 0, remaining = ${frames};
    function sample() {
      const world = boxes(labels);
      const hud = boxes(obstacles);
      const strip = document.querySelector('.hud-sub-strip').getBoundingClientRect();
      const pills = boxes('.hud-status-row > :not(#hud-bonds), #hud-bonds > *');
      seenLabels = Math.max(seenLabels, world.length);
      hiddenLabels = Math.max(hiddenLabels, document.querySelectorAll('[data-hud-clipped]').length);
      seenPills = Math.max(seenPills, pills.length);
      for (let i = 0; i < world.length; i++) {
        for (const other of [...world.slice(i + 1), ...hud]) {
          if (intersects(world[i].rect, other.rect)) collisions.add(world[i].name + ' / ' + other.name);
        }
      }
      for (const {name, rect} of pills) {
        if (rect.left < Math.max(0, strip.left) - 0.5 || rect.right > Math.min(innerWidth, strip.right) + 0.5) clipped.add(name);
      }
      if (--remaining) requestAnimationFrame(sample);
      else resolve({frames: ${frames}, seenLabels, hiddenLabels, seenPills, collisions: [...collisions], clipped: [...clipped]});
    }
    requestAnimationFrame(sample);
  })`);
  try {
    const endpoint = await until(async () => {
      const file = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '');
      return file && 'http://127.0.0.1:' + file.split('\n')[0].trim();
    });
    result.browser = (await (await fetch(endpoint + '/json/version')).json()).Browser;
    const pages = await (await fetch(endpoint + '/json/list')).json();
    ws = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });
    ws.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data);
      if (message.method === 'ServiceWorker.workerVersionUpdated') {
        for (const version of message.params.versions) workerVersions.set(version.versionId, version);
      }
      if (message.method === 'Tracing.dataCollected' && trace) {
        trace.eventCount += message.params.value.length;
        for (const event of message.params.value) {
          if (event.name === 'studio-soak-anchor' || event.name === 'thread_name' ||
              event.dur >= 2000 || frameEvent.test(event.name)) trace.events.push(event);
        }
      }
      if (message.method === 'Tracing.tracingComplete') traceComplete?.(message.params);
      if (message.method === 'Runtime.exceptionThrown') result.exceptions.push(message.params.exceptionDetails);
      const job = jobs.get(message.id);
      if (job) {
        jobs.delete(message.id);
        job(message);
      }
    });
    for (const domain of ['Runtime', 'Page', 'Network', 'HeapProfiler']) await call(domain + '.enable');
    if (upgrade) {
      await call('ServiceWorker.enable');
      const cacheNames = () => evaluate('caches.keys()');
      const readVersion = () => evaluate("document.querySelector('.settings-footer span')?.textContent");
      const controlled = () => evaluate('navigator.serviceWorker.controller?.state === "activated"');
      const workerResponse = () => evaluate("performance.getEntriesByType('navigation')[0]?.workerStart > 0");
      const verify = (condition, message) => { if (!condition) throw new Error(message); };
      const oldCache = 'zhanguo-3d-v3.0.1';
      const newCache = 'zhanguo-3d-v3.0.3';
      await call('Page.navigate', { url: origin });
      await until(async () => await readVersion() === 'v3.0.1' && await controlled() &&
        await evaluate(`Boolean(${hook})`));
      await evaluate("localStorage.setItem('sprint7-upgrade-marker', 'preserved'); caches.open('sprint7-unrelated').then(() => true)");
      const before = await cacheNames();
      verify(before.includes(oldCache) && !before.includes(newCache), 'Old worker did not install alone');

      upgrade.publish();
      await evaluate('navigator.serviceWorker.ready.then(reg => reg.update()).then(() => true)');
      await until(() => evaluate("navigator.serviceWorker.ready.then(reg => reg.waiting?.state === 'installed')"));
      const waiting = await cacheNames();
      const candidate = await until(() => [...workerVersions.values()].find(version => version.status === 'installed'));
      result.upgradeLifecycle = { before, waiting, candidate: candidate.versionId, state: candidate.status };
      verify(waiting.includes(oldCache) && waiting.includes(newCache), 'Waiting worker lost a release cache');
      verify(await readVersion() === 'v3.0.1' && await controlled(), 'Waiting worker displaced an open client');

      // Let the real waiting worker activate when its final old client goes away.
      await call('Page.navigate', { url: 'about:blank' });
      await until(() => evaluate("location.href === 'about:blank'"));
      await until(() => workerVersions.get(candidate.versionId)?.status === 'activated');
      result.upgradeLifecycle.state = 'activated';
      await call('Page.navigate', { url: origin });
      await until(async () => await readVersion() === 'v3.0.3' && await controlled() &&
        !(await cacheNames()).includes(oldCache));
      const after = await cacheNames();
      const preserved = await evaluate("localStorage.getItem('sprint7-upgrade-marker') === 'preserved'");
      verify(after.includes(newCache) && after.includes('sprint7-unrelated') && preserved,
        'Activation lost the new cache, unrelated cache or existing local storage');

      await call('Network.emulateNetworkConditions', {
        offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0
      });
      const offline = await evaluate("fetch('./sprint7-offline-probe').then(() => false, () => true)");
      await call('Page.reload');
      await until(async () => await readVersion() === 'v3.0.3' && await workerResponse() &&
        await evaluate(`Boolean(${hook})`));
      await evaluate(`${hook}.startBattle()`);
      const geometries = await until(() => evaluate(`${hook}.getRenderStats()?.geometries`));
      const phase = await evaluate(`${hook}.snapshot().phase`);
      verify(offline && phase === 'battle' && result.exceptions.length === 0,
        'Upgraded offline battle failed');
      check('cross-version service worker upgrade', true, { before, waiting, after, preserved,
        version: await readVersion(), offline, workerNavigation: await workerResponse(), phase, geometries });
      return true;
    }
    await call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await call('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.studioResourceCounts = { programsLinked: 0, canvasNoiseWrites: 0 };
      const putImageData = CanvasRenderingContext2D.prototype.putImageData;
      CanvasRenderingContext2D.prototype.putImageData = function (...args) {
        window.studioResourceCounts.canvasNoiseWrites++;
        return putImageData.apply(this, args);
      };
      window.__THREE_DEVTOOLS__ = new EventTarget();
      window.__THREE_DEVTOOLS__.addEventListener('observe', ({detail}) => {
        if (!detail.isWebGLRenderer) return;
        window.studioRenderer = new WeakRef(detail);
        const gl = detail.getContext();
        const linkProgram = gl.linkProgram.bind(gl);
        gl.linkProgram = (program) => {
          window.studioResourceCounts.programsLinked++;
          return linkProgram(program);
        };
      });
      const AudioElement = window.Audio;
      window.Audio = class extends AudioElement {
        constructor(...args) { super(...args); window.studioTrack = this; }
      };
      const AudioCtx = window.AudioContext;
      window.AudioContext = class extends AudioCtx {
        constructor(...args) { super(...args); window.studioAudio = this; }
      };
      addEventListener('click', event => {
        if (event.target.closest('#btn-start-battle')) window.studioTrusted = event.isTrusted && navigator.userActivation.isActive;
      }, true);
    ` });
    await call('Page.navigate', { url: origin });
    await until(() => evaluate(`Boolean(${hook})`));
    await click('#btn-start-battle');
    await delay(500);
    if (await visible('#btn-start-battle')) await click('#btn-start-battle');
    await delay(500);
    if (await visible('#btn-start-battle')) {
      result.startDiagnostics = await evaluate(`({
        active: document.querySelector('.screen.active')?.id,
        modal: [...document.querySelectorAll('.modal-overlay')].filter(el => el.checkVisibility()).map(el => el.id),
        target: (() => {
          const {x, y, width, height} = document.querySelector('#btn-start-battle').getBoundingClientRect();
          return document.elementFromPoint(x + width / 2, y + height / 2)?.outerHTML.slice(0, 300);
        })()
      })`);
      await capture('start-diagnostic');
    }
    await until(() => evaluate(`${hook}?.getRenderStats()?.geometries > 0`));
    result.renderer = await evaluate(`(() => {
      const gl = document.querySelector('#three-stage canvas').getContext('webgl2');
      return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
    })()`);
    check('Vulkan', /Vulkan/i.test(result.renderer), result.renderer);
    await section('accessibility and audio', async () => {
      const started = await until(async () => {
        const state = await audio();
        return state?.time > 0.1 && state;
      });
      check('trusted audio unlock', started.trusted && started.context === 'running' && !started.paused, started);
      if (await visible('#btn-guide-skip')) await click('#btn-guide-skip');
      await click('#btn-mute');
      const muted = await audio();
      await click('#btn-mute');
      const resumed = await until(async () => {
        const state = await audio();
        return !state.paused && state.time > muted.time && state;
      });
      check('mute and BGM resume', muted.paused && !resumed.paused, { muted, resumed });
      await evaluate(`
        window.studioHotkeys = [];
        for (const id of ['btn-pause','btn-auto-battle','btn-grand-siege','btn-counter-attack']) {
          document.getElementById(id).addEventListener('click', () => studioHotkeys.push(id));
        }
      `);
      await key('Space', ' ', 32);
      const initial = await focus();
      await key('Tab', 'Tab', 9, 8);
      const reverse = await focus();
      await key('Tab', 'Tab', 9);
      const forward = await focus();
      const focusCycle = [forward];
      for (let n = 0; n < 6; n++) {
        await key('Tab', 'Tab', 9);
        focusCycle.push(await focus());
      }
      await click('#settings-controls summary');
      await evaluate("document.querySelector('#bgmVolume').focus()");
      await key('Home', 'Home', 36);
      const zero = await audio();
      await key('End', 'End', 35);
      const full = await audio();
      await key('Escape', 'Escape', 27);
      const restored = await focus();
      check('settings focus trap and Escape', initial === 'btn-close-settings' && reverse === 'A' &&
        forward === initial && focusCycle.at(-1) === initial && restored === 'btn-pause' &&
        !(await visible('#modal-settings')), { initial, reverse, forward, focusCycle, restored });
      check('real BGM volume slider', zero.volume === 0 && full.volume > 0 && !full.paused, { zero, full });
      const auto = () => evaluate("document.querySelector('#btn-auto-battle').getAttribute('aria-pressed')");
      const camera = () => evaluate("document.querySelector('#btn-camera-mode').getAttribute('aria-pressed')");
      const cameraBefore = await camera();
      await click('#btn-camera-mode');
      const cameraAfter = await camera();
      await click('#btn-camera-mode');
      check('camera toggle aria-pressed', cameraBefore !== cameraAfter && await camera() === cameraBefore,
        { before: cameraBefore, after: cameraAfter });
      const before = await auto();
      await key('KeyM', 'm', 77);
      const after = await auto();
      await key('KeyR', 'r', 82);
      await key('KeyF', 'f', 70);
      const hotkeys = await evaluate('studioHotkeys');
      check('battle hotkey routing', hotkeys.join() === 'btn-pause,btn-auto-battle,btn-grand-siege,btn-counter-attack', hotkeys);
      check('auto toggle aria-pressed', before === 'true' && after === 'false', { before, after });
    });

    if (process.env.STUDIO_CPU_PROFILE) {
      await evaluate(`${hook}.startBattle('endless', 1)`);
      await evaluate(`${hook}.triggerWave()`);
      await call('Profiler.enable');
      await call('Profiler.start');
      await delay(18000);
      const resetMs = [];
      for (const [stage] of stages.slice(1)) {
        const started = Date.now();
        await reset(stage);
        resetMs.push(Date.now() - started);
        await delay(500);
      }
      const { profile: cpu } = await call('Profiler.stop');
      await writeFile(join(output, site + '.cpuprofile'), JSON.stringify(cpu));
      check('CPU profile', true, { resetMs });
      return true;
    }

    await section('five biome captures', async () => {
      const biomes = [];
      for (const [stage, name] of stages) {
        const level = await reset(stage);
        await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 640, y: 400, deltaX: 0, deltaY: 640 });
        await until(() => evaluate(`${hook}.getCameraFocusState().zoom < 0.95`));
        await delay(400);
        await capture(name);
        const zoomBefore = await evaluate(`${hook}.getCameraFocusState().zoom`);
        await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 640, y: 400, deltaX: 0, deltaY: -640 });
        await until(async () => (await evaluate(`${hook}.getCameraFocusState().zoom`)) > zoomBefore + 0.3);
        await until(() => evaluate("!document.querySelector('#ult-cutin').getAnimations({subtree:true}).some(anim => anim.playState === 'running')"));
        await capture(name + '-closeup');
        const zoomAfter = await evaluate(`${hook}.getCameraFocusState().zoom`);
        const state = await evaluate(`({biome: ${hook}.snapshot().biome, stats: ${hook}.getRenderStats()})`);
        biomes.push({ stage, level, zoomBefore, zoomAfter, ...state });
      }
      check('five biome captures', biomes.every((row, i) => row.level === row.stage &&
        row.zoomAfter > row.zoomBefore && row.stats.chapter === i + 1) &&
        new Set(biomes.map(row => row.stats.weather)).size === 5, biomes);
    });
    await section('landscape viewport', async () => {
      await reset(1);
      await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 640, y: 400, deltaX: 0, deltaY: 640 });
      await call('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true,
        screenOrientation: { type: 'landscapePrimary', angle: 90 } });
      await evaluate(`${hook}.setAutoBattle(false)`);
      await delay(300);
      const layout = await evaluate(`(() => {
        const rect = selector => {
          const {x, y, right, bottom} = document.querySelector(selector).getBoundingClientRect();
          return {x, y, right, bottom};
        };
        return {width: innerWidth, height: innerHeight, hud: rect('.battle-hud-top'),
          manual: rect('#manual-command-bar'), dock: rect('.battle-dock'),
          minimap: rect('#minimap-wrap'), joystick: rect('#joystick-zone'),
        };
      })()`);
      const normal = await inspectMobile();
      await capture('landscape-844x390-hud');
      await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 400, y: 200, deltaX: 0, deltaY: -640 });
      await delay(200);
      const zoom = await inspectMobile();
      await click('#btn-pause');
      await until(() => visible('#modal-settings'));
      await capture('landscape-844x390-settings');
      await key('Escape', 'Escape', 27);
      const { width, height, ...boxes } = layout;
      const inside = box => box.x >= 0 && box.y >= 0 && box.right <= width + 0.5 && box.bottom <= height + 0.5;
      const overlap = (a, b) => a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y;
      const pairs = Object.entries(boxes).flatMap(([name, box], i, entries) =>
        entries.slice(i + 1).filter(([, other]) => overlap(box, other)).map(([other]) => [name, other]));
      check('landscape viewport', width === 844 && height === 390 &&
        Object.values(boxes).every(inside) && pairs.length === 0 &&
        boxes.manual.x < 20 && [normal, zoom].every(row => row.seenLabels > 0 && row.seenPills > 0 &&
          row.collisions.length === 0 && row.clipped.length === 0), { ...layout, overlaps: pairs, normal, zoom });
    });

    await section('portrait viewport', async () => {
      await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true,
        screenOrientation: { type: 'portraitPrimary', angle: 0 } });
      await reset(1);
      await evaluate(`${hook}.setAutoBattle(false)`);
      await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 195, y: 400, deltaX: 0, deltaY: 640 });
      await delay(300);
      const normal = await inspectMobile();
      await capture('portrait-390x844-hud');
      await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 195, y: 400, deltaX: 0, deltaY: -640 });
      await delay(200);
      const zoom = await inspectMobile();
      check('portrait viewport', [normal, zoom].every(row => row.seenLabels > 0 && row.collisions.length === 0),
        { normal, zoom });
    });

    await section(traceOnly ? 'trace setup' : '60-second soak', async () => {
      if (foreground) await call('Page.bringToFront');
      await call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
      const heap = async () => {
        const before = await evaluate('performance.memory?.usedJSHeapSize');
        await call('HeapProfiler.collectGarbage');
        return { before, after: await evaluate('performance.memory?.usedJSHeapSize'),
          cdp: (await call('Runtime.getHeapUsage')).usedSize };
      };
      await evaluate(`${hook}.startBattle('endless', 1)`);
      await evaluate(`${hook}.triggerWave()`);
      await evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
      result.modelPackPageRequests = await evaluate("performance.getEntriesByType('resource').filter(entry => entry.name.includes('zhanguo-pack.zgz')).length");
      const startState = await evaluate(`${hook}.snapshot()`);
      const startHeap = await heap();
      const sampleBattle = (stages, duration = 60000) => evaluate(`new Promise((resolve, reject) => {
        const frames = [], timeline = [], switches = [], longTasks = [];
        const observer = new PerformanceObserver(list => {
          for (const entry of list.getEntries()) longTasks.push({ start: entry.startTime, ms: entry.duration });
        });
        observer.observe({entryTypes: ['longtask']});
        const stages = ${JSON.stringify(stages)};
        const resourceStart = {...window.studioResourceCounts};
        performance.mark('studio-soak-anchor');
        const anchor = performance.getEntriesByName('studio-soak-anchor').at(-1).startTime;
        const visibility = new Set();
        let start, previous, nextMark = 0;
        function sample(now) {
          if (start === undefined) start = previous = now;
          const elapsed = now - start;
          visibility.add(document.visibilityState + '/' + document.hasFocus());
          const draft = document.querySelector('#modal-draft:not(.hidden) .draft-card.recommended');
          if (draft && draft.checkVisibility()) draft.click();
          const info = window.studioRenderer?.deref()?.info.render;
          if (now > previous) frames.push([now - previous, info?.calls ?? null, info?.triangles ?? null, elapsed]);
          if (elapsed >= nextMark) {
            const state = ${hook}.snapshot();
            timeline.push({ wallMs: elapsed, tick: state.tick, phase: state.phase, wave: state.wave,
              usedJSHeapSize: performance.memory?.usedJSHeapSize });
            nextMark = elapsed + 1000;
          }
          previous = now;
          if (switches.length < stages.length && elapsed >= (switches.length + 1) * 10000) {
            const stage = stages[switches.length];
            const entry = { stage, wallMs: elapsed, started: performance.now(), frame: frames.length,
              resourcesBefore: {...window.studioResourceCounts} };
            switches.push(entry);
            ${hook}.setSeed(173 + stage);
            ${hook}.reset('baiqi', stage).then(() => {
              entry.resetMs = performance.now() - entry.started;
              ${hook}.triggerWave();
              entry.level = ${hook}.snapshot().levelId;
              requestAnimationFrame(() => {
                entry.resourcesAfterFirstRender = {...window.studioResourceCounts};
              });
            }).catch(reject);
          }
          if (elapsed < ${duration}) requestAnimationFrame(sample);
          else {
            observer.disconnect();
            resolve({ frames, timeline, switches, longTasks, timeOrigin: start, anchor, visibility: [...visibility], resourceStart, resourceEnd: {...window.studioResourceCounts} });
          }
        }
        requestAnimationFrame(sample);
      })`);
      const mean = list => list.reduce((sum, value) => sum + value, 0) / list.length;
      const summarize = ({ frames, ...details }) => {
        const times = frames.map(row => row[0]).sort((a, b) => a - b);
        const tail = times.slice(-Math.ceil(times.length / 100));
        const worst = frames.reduce((a, b) => a[0] > b[0] ? a : b);
        for (const entry of details.switches) {
          entry.nextFrameMs = frames[entry.frame]?.[0];
          entry.worstFirst500ms = Math.max(...frames.slice(entry.frame).filter(row => row[3] - row[0] <= entry.wallMs + 500).map(row => row[0]));
        }
        return { ...details, frames: frames.length, elapsedMs: frames.at(-1)[3], longestFrameMs: times.at(-1),
          worstFrameAtMs: worst[3], avgFPS: 1000 / mean(times), low1PercentFPS: 1000 / mean(tail),
          p95FrameMs: times[Math.ceil(times.length * .95) - 1],
          calls: { mean: mean(frames.map(row => row[1])), max: Math.max(...frames.map(row => row[1])) },
          triangles: { mean: mean(frames.map(row => row[2])), max: Math.max(...frames.map(row => row[2])) } };
      };
      const traceBattle = async () => {
        trace = { eventCount: 0, events: [] };
        const complete = new Promise(resolve => { traceComplete = resolve; });
        await call('Tracing.start', {
          traceConfig: {
            recordMode: 'recordAsMuchAsPossible',
            traceBufferSizeInKb: 262144,
            includedCategories: ['toplevel', 'devtools.timeline', 'blink.user_timing', 'cc', 'viz', 'gpu']
          }
        });
        const run = await sampleBattle([], traceOnly ? 10000 : 14000);
        await call('Tracing.end');
        const status = await Promise.race([complete, delay(60000, null, { ref: false })]);
        if (!status || status.dataLossOccurred) {
          throw new Error((status ? 'Chromium trace data loss' : 'Chromium trace export timed out') +
            ' after ' + trace.eventCount + ' events');
        }
        const anchor = trace.events.find(event => event.name === 'studio-soak-anchor');
        if (!anchor) throw new Error('Missing Chromium trace clock anchor');
        const names = Object.fromEntries(trace.events.filter(event => event.name === 'thread_name')
          .map(event => [event.pid + ':' + event.tid, event.args.name]));
        const start = anchor.ts + (run.timeOrigin - run.anchor) * 1000;
        const gaps = run.frames.filter(row => row[0] >= 50).map(([ms, , , at]) => {
          const from = start + (at - ms) * 1000;
          const to = start + at * 1000;
          const events = trace.events.filter(event => event.ts >= from - 600000 && event.ts <= to &&
            event.ts + (event.dur ?? 0) >= from);
          const counts = {};
          for (const event of events) {
            if (!frameEvent.test(event.name)) continue;
            const key = (names[event.pid + ':' + event.tid] ?? event.tid) + '/' + event.name;
            counts[key] = (counts[key] ?? 0) + 1;
          }
          return { ms, at, counts, longest: events.filter(event => event.dur >= 2000)
            .sort((a, b) => b.dur - a.dur).slice(0, 20).map(event => ({
              name: event.name, thread: names[event.pid + ':' + event.tid],
              startMs: (event.ts - start) / 1000, ms: event.dur / 1000
            })) };
        });
        const traced = { ...summarize(run), trace: { events: trace.eventCount, gaps } };
        trace = undefined;
        return traced;
      };
      if (!traceOnly) {
        const steady = await sampleBattle([]);
        const endState = await evaluate(`${hook}.snapshot()`);
        const warmHeap = await heap();
        await evaluate(`${hook}.startBattle('endless', 1)`);
        await evaluate(`${hook}.triggerWave()`);
        const mixed = await sampleBattle([11, 23, 33, 50, 1]);
        const endHeap = await heap();
        result.soak = { steady: summarize(steady), mixed: summarize(mixed), startHeap, warmHeap, endHeap, startState, endState };
        await writeFile(join(output, site + '-frames.json'), JSON.stringify({ steady: steady.frames, mixed: mixed.frames }) + '\n');
        check('60-second soak', [steady, mixed].every(run => run.frames.length > 60 &&
          run.frames.every(row => row[1] > 0 && row[2] > 0)) && endState.mode === 'endless' &&
          endState.phase === 'battle' && endState.tick - startState.tick >= 600 &&
          mixed.switches.length === 5 && mixed.switches.every(row => row.level === row.stage),
          { steadyFrames: steady.frames.length, mixedFrames: mixed.frames.length, switches: mixed.switches });
        check('retained JS heap budget', endHeap.cdp <= Math.max(startHeap.cdp, warmHeap.cdp) + 12 * 1024 * 1024,
          { growthBytes: endHeap.cdp - warmHeap.cdp, allowanceBytes: 12 * 1024 * 1024 });
      }

      if (traceOnly || process.env.STUDIO_TRACE === '1') {
        await section('Chromium trace', async () => {
          await evaluate(`${hook}.startBattle('endless', 1)`);
          await evaluate(`${hook}.triggerWave()`);
          result.diagnostic = await traceBattle();
          check('Chromium trace', true, { events: result.diagnostic.trace.events });
        });
      }
    });

    await section('controlled offline battle', async () => {
      const worker = await until(() => evaluate('navigator.serviceWorker.controller?.scriptURL'));
      await call('Network.emulateNetworkConditions', {
        offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0
      });
      const offline = await evaluate("fetch('./sprint5-offline-probe', {cache:'no-store'}).then(() => false, () => true)");
      await call('Page.reload');
      await until(() => visible('#btn-start-battle'));
      await until(() => evaluate(`Boolean(${hook})`));
      await evaluate(`${hook}.startBattle()`);
      await until(() => evaluate(`${hook}.getRenderStats()?.geometries > 0`));
      const details = await evaluate(`({
        navigationWorker: performance.getEntriesByType('navigation')[0].workerStart > 0,
        phase: ${hook}.snapshot().phase,
        geometries: ${hook}.getRenderStats().geometries
      })`);
      await capture('offline-battle');
      check('controlled offline battle', offline && details.navigationWorker && details.phase === 'battle',
        { worker, offline, ...details });
    });
    await section('compositor control', async () => {
      await call('Network.emulateNetworkConditions', {
        offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1
      });
      await call('Page.navigate', { url: 'about:blank' });
      await until(() => evaluate("location.href === 'about:blank' && document.readyState === 'complete'"));
      const control = await evaluate(`new Promise(resolve => {
        let start, previous, frames = 0, longestFrameMs = 0, gapsOver100Ms = 0;
        function sample(now) {
          start ??= now;
          if (previous !== undefined) {
            const gap = now - previous;
            longestFrameMs = Math.max(longestFrameMs, gap);
            if (gap > 100) gapsOver100Ms++;
            frames++;
          }
          previous = now;
          if (now - start < 10000) requestAnimationFrame(sample);
          else resolve({ frames, longestFrameMs, gapsOver100Ms, elapsedMs: now - start });
        }
        requestAnimationFrame(sample);
      })`);
      check('compositor control', control.frames > 0, control);
    });
    check('uncaught exceptions', result.exceptions.length === 0, result.exceptions.length);
  } catch (error) {
    check(upgrade ? 'cross-version service worker upgrade' : 'browser setup', false, String(error.stack ?? error));
  } finally {
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ id: ++seq, method: 'Browser.close' }));
      ws.close();
    }
    if (browser.exitCode === null) browser.kill();
    await writeFile(join(output, site + '-browser.json'), JSON.stringify(result, null, 2) + '\n');
  }
  return Object.values(result.checks).every(entry => entry.passed);
}

async function serveUpgrade(oldDist) {
  let dist = resolve(oldDist);
  const newDist = resolve('dist');
  const types = {
    '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain',
    '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png',
    '.webp': 'image/webp', '.mp3': 'audio/mpeg'
  };
  const server = createServer(async (request, response) => {
    const pathname = new URL(request.url, 'http://127.0.0.1').pathname;
    if (!/^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]*$/.test(pathname)) {
      response.writeHead(404).end();
      return;
    }
    const file = pathname === '/' ? '/index.html' : pathname;
    if (file.endsWith('/.') || file.endsWith('/..')) {
      response.writeHead(404).end();
      return;
    }
    try {
      const asset = file.startsWith('/assets/') || file.startsWith('/icons/');
      const bytes = await readFile(join(dist, file)).catch(error => {
        // Keep old hashed assets available as on an additive deployment.
        if (error.code !== 'ENOENT' || !asset || dist !== newDist) throw error;
        return readFile(join(resolve(oldDist), file));
      });
      response.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream',
        'Cache-Control': asset && /[?&]v=/.test(request.url) ? 'public, max-age=31536000, immutable' : 'no-cache' });
      response.end(bytes);
    } catch (error) {
      response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    return await verifyBrowser('sw-upgrade', 'http://127.0.0.1:' + server.address().port + '/',
      { publish: () => { dist = newDist; } });
  } finally {
    server.close();
  }
}

const outcomes = {};
if (process.env.STUDIO_UPGRADE_FROM) {
  outcomes.upgrade = await serveUpgrade(process.env.STUDIO_UPGRADE_FROM);
} else {
  if (process.env.SPRINT5_SITE !== 'local') outcomes.hostedFiles = await verifyHostedFiles();
  for (const [site, origin] of Object.entries(origins)) {
    // Isolate the two frame-time samples from one another.
    if (!process.env.SPRINT5_SITE || process.env.SPRINT5_SITE === site) {
      outcomes[site] = await verifyBrowser(site, origin);
    }
  }
}
console.log(outcomes);
if (Object.values(outcomes).includes(false)) process.exitCode = 1;
