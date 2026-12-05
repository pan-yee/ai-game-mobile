import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const output = resolve('docs/quality/sprint5-evidence');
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

async function verifyBrowser(site, origin) {
  const profile = await mkdtemp(join(tmpdir(), 'zhanguo-sprint5-'));
  const browser = spawn(process.env.EDGE_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
    '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--use-gl=angle', '--use-angle=vulkan',
    '--enable-features=Vulkan', '--enable-unsafe-swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc',
    '--user-data-dir=' + profile, 'about:blank'
  ], { windowsHide: true, stdio: 'ignore' });
  const result = { origin, capturedAt: new Date().toISOString(), checks: {}, exceptions: [] };
  let ws;
  const jobs = new Map();
  let seq = 0;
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
      if (message.method === 'Runtime.exceptionThrown') result.exceptions.push(message.params.exceptionDetails);
      const job = jobs.get(message.id);
      if (job) {
        jobs.delete(message.id);
        job(message);
      }
    });
    for (const domain of ['Runtime', 'Page', 'Network', 'HeapProfiler']) await call(domain + '.enable');
    await call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await call('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.__THREE_DEVTOOLS__ = new EventTarget();
      window.__THREE_DEVTOOLS__.addEventListener('observe', ({detail}) => {
        if (detail.isWebGLRenderer) window.studioRenderer = new WeakRef(detail);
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
          statusScroll: (() => {
            const strip = document.querySelector('.hud-sub-strip');
            const initial = strip.scrollLeft;
            strip.scrollLeft = strip.scrollWidth;
            const scroll = { client: strip.clientWidth, content: strip.scrollWidth, max: strip.scrollLeft };
            strip.scrollLeft = initial;
            return scroll;
          })()};
      })()`);
      await capture('landscape-844x390-hud');
      await click('#btn-pause');
      await until(() => visible('#modal-settings'));
      await capture('landscape-844x390-settings');
      await key('Escape', 'Escape', 27);
      const { width, height, statusScroll, ...boxes } = layout;
      const inside = box => box.x >= 0 && box.y >= 0 && box.right <= width + 0.5 && box.bottom <= height + 0.5;
      const overlap = (a, b) => a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y;
      const pairs = Object.entries(boxes).flatMap(([name, box], i, entries) =>
        entries.slice(i + 1).filter(([, other]) => overlap(box, other)).map(([other]) => [name, other]));
      check('landscape viewport', width === 844 && height === 390 &&
        Object.values(boxes).every(inside) && pairs.length === 0 &&
        statusScroll.max >= statusScroll.content - statusScroll.client - 1 && boxes.manual.x < 20, { ...layout, overlaps: pairs });
    });

    await section('60-second soak', async () => {
      await call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
      const heap = async () => {
        const before = await evaluate('performance.memory?.usedJSHeapSize');
        await call('HeapProfiler.collectGarbage');
        return { before, after: await evaluate('performance.memory?.usedJSHeapSize'),
          cdp: (await call('Runtime.getHeapUsage')).usedSize };
      };
      await evaluate(`${hook}.startBattle('endless', 1)`);
      await evaluate(`${hook}.triggerWave()`);
      const startState = await evaluate(`${hook}.snapshot()`);
      const startHeap = await heap();
      const { frames, timeline } = await evaluate(`new Promise(resolve => {
        const frames = [], timeline = [];
        let start, previous, nextMark = 0;
        function sample(now) {
          if (start === undefined) start = previous = now;
          const draft = document.querySelector('#modal-draft:not(.hidden) .draft-card.recommended');
          if (draft && draft.checkVisibility()) draft.click();
          const info = window.studioRenderer?.deref()?.info.render;
          if (now > previous) frames.push([now - previous, info?.calls ?? null, info?.triangles ?? null]);
          if (now - start >= nextMark) {
            const state = ${hook}.snapshot();
            timeline.push({ wallMs: now - start, tick: state.tick, phase: state.phase, wave: state.wave,
              usedJSHeapSize: performance.memory?.usedJSHeapSize });
            nextMark = now - start + 1000;
          }
          previous = now;
          if (now - start < 60000) requestAnimationFrame(sample);
          else resolve({ frames, timeline });
        }
        requestAnimationFrame(sample);
      })`);
      const endState = await evaluate(`${hook}.snapshot()`);
      const warmHeap = await heap();
      const switches = [];
      for (const stage of [11, 23, 33, 50, 1]) {
        const level = await reset(stage);
        await delay(300);
        switches.push({ stage, level, heap: await heap(), renderer: await evaluate(`${hook}.getRenderStats()`) });
      }
      const times = frames.map(row => row[0]).sort((a, b) => a - b);
      const mean = list => list.reduce((sum, value) => sum + value, 0) / list.length;
      const tail = times.slice(-Math.ceil(times.length / 100));
      const endHeap = switches.at(-1).heap;
      result.soak = { frames: frames.length, elapsedMs: mean(times) * times.length, longestFrameMs: times.at(-1), avgFPS: 1000 / mean(times),
        low1PercentFPS: 1000 / mean(tail), p95FrameMs: times[Math.ceil(times.length * .95) - 1],
        calls: { mean: mean(frames.map(row => row[1])), max: Math.max(...frames.map(row => row[1])) },
        triangles: { mean: mean(frames.map(row => row[2])), max: Math.max(...frames.map(row => row[2])) },
        startHeap, warmHeap, switches, endHeap, startState, endState, timeline };
      await writeFile(join(output, site + '-frames.json'), JSON.stringify(frames) + '\n');
      check('60-second soak', times.length > 60 && frames.every(row => row[1] > 0 && row[2] > 0) &&
        endState.mode === 'endless' && endState.phase === 'battle' && endState.tick - startState.tick >= 600 &&
        timeline.every((sample, i) => sample.phase === 'battle' && (i === 0 || sample.tick > timeline[i - 1].tick)) &&
        switches.every(row => row.level === row.stage), { frames: times.length, simulatedSeconds: endState.stats.elapsed - startState.stats.elapsed });
      check('retained JS heap budget', endHeap.cdp <= Math.max(startHeap.cdp, warmHeap.cdp) + 12 * 1024 * 1024,
        { growthBytes: endHeap.cdp - warmHeap.cdp, allowanceBytes: 12 * 1024 * 1024 });
    });

    await section('controlled offline battle', async () => {
      const worker = await until(() => evaluate('navigator.serviceWorker.controller?.scriptURL'));
      await call('Network.emulateNetworkConditions', {
        offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0
      });
      const offline = await evaluate("fetch('./sprint5-offline-probe', {cache:'no-store'}).then(() => false, () => true)");
      await call('Page.reload');
      await until(() => visible('#btn-start-battle'));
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
    check('uncaught exceptions', result.exceptions.length === 0, result.exceptions.length);
  } catch (error) {
    check('browser setup', false, String(error.stack ?? error));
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

const hostedFiles = await verifyHostedFiles();
const outcomes = { hostedFiles };
for (const [site, origin] of Object.entries(origins)) {
  // Isolate the two frame-time samples from one another.
  if (!process.env.SPRINT5_SITE || process.env.SPRINT5_SITE === site) {
    outcomes[site] = await verifyBrowser(site, origin);
  }
}
console.log(outcomes);
if (Object.values(outcomes).includes(false)) process.exitCode = 1;
