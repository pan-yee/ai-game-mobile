import { spawn } from 'node:child_process';
import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.zgz': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8'
};
const root = fileURLToPath(new URL('./dist', import.meta.url));
const requestedPort = process.env.ZHANGUO_PORT ?? '43117';
const port = Number(requestedPort);
if (!/^\d+$/.test(requestedPort) || port > 65535) throw new Error('Invalid ZHANGUO_PORT');
const serverOnly = process.argv.includes('--server-only');
const candidates = [
  process.env.EDGE_PATH,
  process.env['ProgramFiles(x86)'] && join(process.env['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe'),
  process.env.ProgramFiles && join(process.env.ProgramFiles, 'Microsoft/Edge/Application/msedge.exe'),
  process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Microsoft/Edge/Application/msedge.exe')
];
const edge = candidates.find(file => file && existsSync(file));
if (!serverOnly && !edge) throw new Error('Microsoft Edge was not found. Set EDGE_PATH to msedge.exe.');

const server = createServer(async (request, response) => {
  const send = status => response.writeHead(status).end();
  if (request.method !== 'GET' && request.method !== 'HEAD') return send(405);
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    const file = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(root + sep) || pathname.includes('\\')) return send(404);
    const type = types[extname(file)];
    if (!type) return send(404);
    const info = await stat(file);
    if (!info.isFile()) return send(404);
    response.writeHead(200, {
      'Content-Type': type,
      'Content-Length': info.size,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff'
    });
    if (request.method === 'HEAD') return response.end();
    const stream = createReadStream(file);
    stream.on('error', () => response.destroy());
    response.on('close', () => stream.destroy());
    stream.pipe(response);
  } catch {
    send(404);
  }
});

let browser;
function shutdown() {
  server.close();
  server.closeAllConnections();
  if (browser && browser.exitCode === null) browser.kill();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
server.on('error', error => {
  console.error(error.message);
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => {
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  console.log(url);
  if (serverOnly) return;
  const profile = fileURLToPath(new URL('./edge-profile', import.meta.url));
  browser = spawn(edge, [
    '--app=' + url, '--user-data-dir=' + profile,
    '--no-first-run', '--no-default-browser-check',
    '--disable-background-mode', '--disable-background-networking'
  ], { stdio: 'ignore' });
  browser.once('error', error => {
    console.error(error.message);
    process.exitCode = 1;
    shutdown();
  });
  browser.once('exit', code => {
    if (code) process.exitCode = code;
    shutdown();
  });
});
