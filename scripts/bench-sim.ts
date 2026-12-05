import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DEFAULT_META } from '../src/game/storage';
import { War3DEngine } from '../src/game/war3dEngine';

const steps = 80;
const tickHz = 20;

function measure(activeUnits: number) {
  const engine = new War3DEngine(structuredClone(DEFAULT_META));
  engine.autoUpgrade = false;
  engine.autoBattle = false;
  engine.prepTimer = Infinity;
  engine.wave = 1;
  engine.keepHp = engine.keepMaxHp = 1_000_000;
  const camps = engine.camps.filter(camp => !camp.destroyed);
  // Use the production factories, including Wardspire spawn commands and road IDs.
  function refill() {
    for (let i = engine.allies.length; i < activeUnits / 5; i++) {
      engine['summonGuardsAround']((i % 11) - 5, (i % 13) - 6, 1, -1);
    }
    for (let i = engine.enemies.length; i < activeUnits - engine.allies.length; i++) {
      engine['spawnWaveEnemy'](camps[i % camps.length].id, 'infantry');
    }
    if (engine.allies.length + engine.enemies.length !== activeUnits) {
      throw new Error('Unexpected benchmark population');
    }
  }
  const heapBefore = process.memoryUsage().heapUsed;
  const startTime = engine.time;
  const durations = [];
  for (let i = 0; i < steps; i++) {
    refill();
    const start = performance.now();
    engine.step(1 / tickHz);
    durations.push(performance.now() - start);
  }
  if (Math.abs(engine.time - startTime - steps / tickHz) > 1e-8) {
    throw new Error('Benchmark did not finish all fixed steps');
  }
  const heapDeltaKB = (process.memoryUsage().heapUsed - heapBefore) / 1024;
  durations.sort((a, b) => a - b);
  return {
    activeUnits,
    finalActiveUnits: engine.allies.length + engine.enemies.length,
    avgTickMs: durations.reduce((sum, duration) => sum + duration, 0) / steps,
    p99TickMs: durations[Math.ceil(steps * 0.99) - 1],
    heapDeltaKB
  };
}

const populations = [25, 50, 100, 300, 500];
for (const count of populations) measure(count);
const result = JSON.stringify({
  capturedAt: new Date().toISOString(),
  node: process.version,
  tickHz,
  steps,
  results: populations.map(measure)
}, null, 2) + '\n';
const saveIndex = process.argv.indexOf('--save');
if (saveIndex !== -1) {
  const path = process.argv[saveIndex + 1];
  if (!path) throw new Error('--save requires a path');
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, result);
}
process.stdout.write(result);
