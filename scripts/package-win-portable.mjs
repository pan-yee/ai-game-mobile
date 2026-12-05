import { spawnSync } from 'node:child_process';
import { cp, mkdir, realpath, rm, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const release = resolve(root, 'release');
const output = join(release, 'zhanguo-3d-win-portable');
const bundle = join(output, 'dist');

const npm = process.env.npm_execpath;
if (!npm) throw new Error('Run this packager with npm run package:win.');
const build = spawnSync(process.execPath, [npm, 'run', 'build'], { cwd: root, stdio: 'inherit' });
if (build.error) throw build.error;
if (build.status !== 0) process.exit(build.status ?? 1);

await mkdir(output, { recursive: true });
const bundleParent = await realpath(output);
if (!bundleParent.startsWith(release + sep) || bundleParent !== output) {
  throw new Error('Portable output resolves outside its intended directory');
}
const existingBundle = await realpath(bundle).catch(error => {
  if (error.code === 'ENOENT') return bundle;
  throw error;
});
if (existingBundle !== bundle) throw new Error('Portable dist resolves outside its intended directory');
// Preserve the dedicated user profile when refreshing the bundle.
await rm(bundle, { recursive: true, force: true });
await cp(join(root, 'dist'), bundle, { recursive: true });
await cp(join(root, 'scripts/win-portable-launcher.mjs'), join(output, 'launcher.mjs'));
await cp(join(root, 'THIRD_PARTY_LICENSES.md'), join(output, 'THIRD_PARTY_LICENSES.md'));
await writeFile(join(output, '\u542f\u52a8-\u6218\u56fd\u70fd\u706b\u5f553D.bat'), [
  '@echo off', 'cd /d "%~dp0"', 'where node >nul 2>nul',
  'if errorlevel 1 (echo Install Node.js and add it to PATH. & pause & exit /b 1)',
  'node launcher.mjs', 'if errorlevel 1 pause', ''
].join('\r\n'));
await writeFile(join(output, 'README-WINDOWS.txt'), [
  'Zhanguo 3D - Windows Edge-App Portable Edition', '',
  'Extract the full folder to a writable location. Requires Node.js 22 or newer on PATH and Microsoft Edge.',
  'Double-click \u542f\u52a8-\u6218\u56fd\u70fd\u706b\u5f553D.bat. Play offline in the dedicated Edge app window.',
  'Keep the console open while playing. Close the app window to stop the local server.',
  'The launcher uses 127.0.0.1:43117 and keeps saves in the dedicated edge-profile folder.',
  'If the port is busy, close the other launcher or set ZHANGUO_PORT to a fixed free port.',
  'Changing ports creates a separate save origin. Keep using the same port for your saves.',
  'Set EDGE_PATH if Edge is installed outside its standard Windows locations.', ''
].join('\r\n'));
console.log(output);
