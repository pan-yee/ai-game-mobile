# Sprint 3 performance report

## Simulation

`npx.cmd tsx scripts/bench-sim.ts --save docs/quality/perf-after.json` captured 80 timed engine ticks per population at 20 Hz on Node v26.14.0. The capture is dated 2026-12-05 09:31:33.342 UTC. Production spawn factories maintain the starting population before each timed tick.

| Active units | Sprint 2 mean ms | Sprint 3 mean ms | Sprint 2 p99 ms | Sprint 3 p99 ms | Sprint 3 heap delta KiB |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 25 | | 0.054 | | 0.108 | +7,999.6 |
| 50 | 0.109 | 0.135 | 0.439 | 0.564 | -11,754.9 |
| 100 | 0.199 | 0.253 | 0.645 | 0.872 | +6,176.1 |
| 300 | 0.579 | 0.564 | 1.100 | 0.927 | +12,782.2 |
| 500 | 1.380 | 1.637 | 1.958 | 2.331 | -6,828.9 |

The 25-unit row exercises the linear path. A threshold regression verified zero observed hash inserts for enemy lookup and crowd spacing at 47 units, an indexed lookup at 48, and a return to the linear path at 47. Sprint 2 sampled 50 units and above. In this capture, the 300-unit mean and p99 improved relative to Sprint 2. Both timings rose at 50, 100 and 500. Short CPU runs and GC-sensitive heap deltas limit comparisons. Device frame time and retained memory require separate measurements. Sprint 2 raw data is in `bf337cb:docs/quality/perf-after.json`. [Raw Sprint 3 capture](perf-after.json) · [Harness](../../scripts/bench-sim.ts)

## Lobby and deferred renderer

| Artifact | Raw bytes | Vite gzip kB | Load phase |
| --- | ---: | ---: | --- |
| Lobby entry JS | 258,202 | 86.19 | Initial |
| CSS | 49,161 | 11.28 | Initial |
| Battle scene JS | 108,055 | 40.91 | Start or idle |
| Three.js core | 200,639 | 56.33 | Start or idle |
| Three.js WebGL renderer | 322,054 | 77.78 | Start or idle |
| Three.js addons | 6,235 | 2.13 | Start or idle |

The initial JS fell from 887,982 bytes across two Sprint 2 chunks to 258,202 bytes, a 70.9% reduction. The initial gzip sum fell from 258.96 to 86.19 kB. The final Vite build emitted no chunk-size warnings. On the controlled local Edge reload, the Lobby's first contentful paint was 200.0 ms and its idle scene fetch started at 212.3 ms. Renderer creation waited for Start. In a separate fresh navigation inside the same harness, the immediate double-click was recorded at 1,697.3 ms and the scene request at 1,997.0 ms. The battle entered successfully. These are single localhost timings. [Browser capture](sprint3-evidence/browser-results.json)

## Fifteen restarts

Edge 158 with NVIDIA ANGLE Vulkan rendered five chapters in sequence three times. Each restart sampled Three.js geometries, textures and shader programs and counted descendants of the CSS2D layer. Each active sample followed a tower build, a wave trigger and 1.5 seconds of simulated time.

| Round | Fresh geometry | Active geometry | Fresh / active textures | Fresh / active programs | Fresh / active CSS2D descendants |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 137-156 | 144-251 | 21-33 / 21-33 | 28-31 / 28-31 | 19-27 / 21-30 |
| 2 | 137-156 | 150-257 | 33 / 33 | 30-31 / 30-31 | 19-27 / 21-30 |
| 3 | 137-156 | 145-251 | 33 / 33 | 30-31 / 30-31 | 19-27 / 21-30 |

Textures plateaued after initial biome traversal. The same-stage CSS2D counts repeated across warm traversals. Geometry and program counts stayed within the harness bounds, with no monotonic growth in round peaks. Driver allocations and retained JS heap were outside this sample. [All 30 samples](sprint3-evidence/browser-results.json) · [Browser harness](../../scripts/verify-commercial-preview.mjs)
