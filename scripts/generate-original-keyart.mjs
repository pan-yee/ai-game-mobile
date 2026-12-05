import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const edge = process.env.EDGE_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const angle = process.env.ANGLE_BACKEND ?? 'swiftshader';
const output = process.argv[2] ?? join(root, 'public/assets');
const jobs = [
  ['baiqi', 'general-baiqi.webp', 512, 512],
  ['sunbin', 'general-sunbin.webp', 512, 512],
  ['limu', 'general-limu.webp', 512, 512],
  ['lobby', 'hero-banner.webp', 1280, 720],
];

const work = await mkdtemp(join(tmpdir(), 'zhanguo-keyart-'));
const studio = join(work, 'studio');
const profile = join(work, 'edge');
let browser, server, ws;
let id = 0;
const pending = new Map();

function call(method, params = {}) {
  const job = ++id;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(job);
      reject(new Error('Edge timed out: ' + method));
    }, 90_000);
    pending.set(job, (message) => {
      clearTimeout(timer);
      if (message.error) reject(new Error(JSON.stringify(message.error)));
      else resolve(message.result);
    });
    ws.send(JSON.stringify({ id: job, method, params }));
  });
}

try {
  const config = { configFile: false, root, publicDir: false, build: { outDir: studio, emptyOutDir: false } };
  await build({ ...config, build: { ...config.build, lib: {
    entry: join(root, 'scripts/keyart-studio.mjs'), formats: ['es'], fileName: () => 'studio.js'
  } } });
  await writeFile(join(studio, 'index.html'), '<!doctype html><script type="module" src="./studio.js"></script>');
  server = await preview({ ...config, preview: { host: '127.0.0.1', port: 0 } });
  browser = spawn(edge, ['--headless=new', '--remote-debugging-port=0', '--no-first-run',
    '--no-default-browser-check', '--disable-background-networking',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=' + angle,
    '--enable-features=Vulkan', '--user-data-dir=' + profile, 'about:blank'],
  { windowsHide: true, stdio: 'ignore' });
  let launchError;
  browser.on('error', error => { launchError = error; });

  const portFile = join(profile, 'DevToolsActivePort');
  let portInfo;
  for (let attempt = 0; !portInfo && attempt < 150; attempt++) {
    if (launchError || browser.exitCode !== null) throw launchError ?? new Error('Edge closed on launch');
    portInfo = await readFile(portFile, 'utf8').catch(() => '');
    if (!portInfo) await delay(100);
  }
  assert(portInfo, 'Edge did not expose a debugging port');
  const endpoint = 'http://127.0.0.1:' + portInfo.split('\n')[0].trim();
  const { Browser: version } = await (await fetch(endpoint + '/json/version')).json();
  const targets = await (await fetch(endpoint + '/json/list')).json();
  ws = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  ws.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    const callback = pending.get(message.id);
    pending.delete(message.id);
    callback?.(message);
  });

  await call('Page.enable');
  const page = 'http://127.0.0.1:' + server.httpServer.address().port + '/';
  const images = [];
  for (const [key, file, w, h] of jobs) {
    await call('Page.navigate', { url: page });
    const { result, exceptionDetails } = await call('Runtime.evaluate', {
      expression: `(async () => {
        const moduleUrl = ${JSON.stringify(page + 'studio.js')};
        await import(moduleUrl);
        return window.captureKeyArt(${JSON.stringify(key)});
      })()`, awaitPromise: true, returnByValue: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    const { image, ...stats } = result.value;
    assert.deepEqual([stats.w, stats.h], [w, h]);
    assert(stats.triangles > 1000 && stats.max - stats.min > 100 && stats.lit > w * h * .06, JSON.stringify(stats));
    assert(image.startsWith('data:image/webp;base64,'));
    const bytes = Buffer.from(image.split(',')[1], 'base64');
    assert(bytes.length >= 18_000 && bytes.length <= 140_000, file + ' size: ' + bytes.length);
    console.log(JSON.stringify({ file, bytes: bytes.length, version, ...stats }));
    images.push([file, bytes]);
  }
  for (const [file, bytes] of images) await writeFile(join(output, file), bytes);
} finally {
  if (ws?.readyState === WebSocket.OPEN) {
    // Browser.close may terminate the socket before replying.
    ws.send(JSON.stringify({ id: ++id, method: 'Browser.close' }));
    ws.close();
  }
  if (browser?.exitCode === null) browser.kill();
  await server?.close();
  await rm(work, { recursive: true, force: true, maxRetries: 12, retryDelay: 100 });
}
