# Performance report

Before `2026-12-05T07:39:56.993Z`, after `2026-12-05T07:52:09.250Z`. Both checked-in captures report Node v26.14.0, 20 Hz and 80 timed engine ticks per population. The benchmark uses production spawn factories and maintains the requested starting population for each timed tick.

| Units | Mean before ms | Mean after ms | p99 before ms | p99 after ms | Heap delta before KiB | Heap delta after KiB |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 50 | 0.098 | 0.109 | 0.403 | 0.439 | −493.6 | +3707.8 |
| 100 | 0.151 | 0.199 | 0.309 | 0.645 | +2172.0 | +4658.9 |
| 300 | 0.711 | 0.579 | 0.959 | 1.100 | +5241.5 | −6838.8 |
| 500 | 2.345 | 1.380 | 3.005 | 1.958 | +3913.7 | −3931.9 |

At 500 units, mean fell 41.2% and p99 fell 34.8%. At 300 units mean fell 18.6% while p99 rose 14.7%. Both measured timings rose at 50 and 100. Short captures and garbage collection limit inference from the timings and heap deltas. These are engine CPU timings without rendering. [Before](perf-before.json) · [After](perf-after.json) · [Harness](../../scripts/bench-sim.ts)

## Twelve restart leak smoke check

Production preview, desktop Chrome with Intel UHD via ANGLE D3D11, 420 × 850 CSS px at DPR 2. A DevTools Protocol harness wrapped WebGL2 create/delete calls. After a warmup reset, it invoked the battle reset hook 12 additional times on Stage 1, advanced a 50 ms step and sampled live tracked resources. The hook uses the same battle start path as the restart button.

| Resource | Warmup | Range over 12 restarts | Last |
| --- | ---: | ---: | ---: |
| Buffers | 514 | 506–514 | 514 |
| Vertex arrays | 236 | 231–236 | 236 |
| Textures | 25 | 25 | 25 |
| Programs | 28 | 28 | 28 |
| Framebuffers | 4 | 4 | 4 |
| Renderbuffers | 1 | 1 | 1 |
| Canvases including minimap | 2 | 2 | 2 |

No accumulation appeared in these counts and no uncaught browser exception was observed. This sampled API objects in one renderer and one stage, with ordinary gameplay scheduling. Driver memory, retained JS heap and other stage transitions remain unmeasured.

## Audio event cap

A Vitest burst made 500 requests at the same mock Web Audio clock time using five real production event keys. The engine scheduled 16 total voices with a peak concurrency of 16. Simulated `onended` callbacks returned live nodes to 0. A fresh three-voice capture sound played and was released afterward. Browser audio hardware, autoplay policy and acoustic output were outside the mock check.

## Bundle

| Artifact | Raw bytes | Vite gzip kB |
| --- | ---: | ---: |
| `index.html` | 33823 | 8.87 |
| App JS | 368674 | 127.10 |
| Three.js chunk | 519308 | 131.86 |
| CSS | 48469 | 11.13 |
| Static game media | 1269446 | Already encoded/compressed |
| Entire dist, 14 files | 2253506 | Depends on server transport |

Vite flags the 519,308-byte renderer chunk. See [release checklist](RELEASE_CHECKLIST.md) for the exact output inventory.
