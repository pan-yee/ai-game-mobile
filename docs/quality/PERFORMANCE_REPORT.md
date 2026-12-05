# Sprint 7 Vulkan frame pacing

The Sprint 6 five-switch run recorded a 508.2 ms interval ending at 7,808.7 ms, before the first switch. Its average was 145.70 FPS and its slowest-1% mean corresponded to 4.13 FPS. Neither Sprint 6 sample reported any main-thread Long Tasks. The raw frame rows show a recurring cluster near 500 ms at different points in battle. [Sprint 6 browser](sprint6-evidence/local-browser.json) | [Sprint 6 frames](sprint6-evidence/local-frames.json)

A new Edge 158 trace on the same RTX 5060 Laptop GPU and ANGLE Vulkan backend reproduced the pattern on the unmodified v3.0.1 product. In the separate 14-second diagnostic, the worst 499.9 ms gap ended at 7,971.1 ms. Chromium's GPU thread entered `SkiaOutputSurfaceImplOnGpu::SwapBuffers` for 499.757 ms, including 498.209 ms in `NativeViewGLSurfaceEGL:RealSwapBuffers`. The longest overlapping renderer-main task was 2.972 ms. All nine diagnostic gaps over 50 ms aligned with GPU presentation spans of 477-498 ms. Compositor scheduling and renderer events were captured alongside the GPU thread using a User Timing mark to align clocks. The baseline blank-tab control also recorded a 483.3 ms interval. The trace identifies where the browser stalls. The driver or operating-system reason inside the presentation call remains unmeasured. [Baseline trace summary](sprint7-evidence/baseline/local-browser.json)

The page made zero model-pack requests before the steady sample and the release renderer has no caller of the GLB pack loader. The service worker precaches the pack file as bytes. WebGL program links occur during the battle, but renderer-main task durations rule out an approximately 500 ms synchronous compilation or application stall for the observed diagnostic gaps. Sprint 7 makes no scene prewarming or simulation timing changes.

The regular soaks run without tracing overhead at 1280 x 800 CSS pixels and DPR 1. Each mode includes a steady 60-second Endless sample and another 60-second sample that switches to Stages 11, 23, 33, 50 and 1. The comparison changes presentation conditions and release version. It cannot attribute FPS differences to app optimization. The unthrottled modes pass `--disable-background-timer-throttling`, `--disable-renderer-backgrounding` and `--disable-backgrounding-occluded-windows`. Vertical sync and the browser frame limiter stay enabled.

| Capture | Sample | Avg FPS | 1% low FPS | p95 ms | Max ms | Draw calls mean / max |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| [Sprint 6 v3.0.1 headless](sprint6-evidence/local-browser.json) | steady | 145.00 | 5.16 | 8.40 | 512.40 | 557.40 / 846 |
| [Sprint 6 v3.0.1 headless](sprint6-evidence/local-browser.json) | mixed | 145.70 | 4.13 | 8.30 | 508.20 | 374.20 / 503 |
| [Sprint 7 v3.0.1 baseline](sprint7-evidence/baseline/local-browser.json) | steady | 145.59 | 5.20 | 8.40 | 508.20 | 559.40 / 866 |
| [Sprint 7 v3.0.1 baseline](sprint7-evidence/baseline/local-browser.json) | mixed | 164.34 | 5.92 | 8.30 | 504.10 | 376.39 / 501 |
| [Sprint 7 v3.0.2 headless unthrottled](sprint7-evidence/headless-unthrottled/local-browser.json) | steady | 139.68 | 4.88 | 8.40 | 495.80 | 555.52 / 846 |
| [Sprint 7 v3.0.2 headless unthrottled](sprint7-evidence/headless-unthrottled/local-browser.json) | mixed | 159.67 | 5.49 | 8.30 | 516.50 | 380.14 / 502 |
| [Sprint 7 v3.0.2 foreground unthrottled](sprint7-evidence/foreground/local-browser.json) | steady | 113.35 | 3.49 | 12.40 | 516.70 | 454.32 / 789 |
| [Sprint 7 v3.0.2 foreground unthrottled](sprint7-evidence/foreground/local-browser.json) | mixed | 144.84 | 5.77 | 8.40 | 504.20 | 322.28 / 424 |

CDP retained JS heap in bytes after forced GC. The linked JSON also records pre-collection measurements and the per-second JS heap timeline. All three Sprint 7 mixed samples finished below their corresponding post-steady heap.

| Capture | Before steady | After steady | After five switches |
| --- | ---: | ---: | ---: |
| Sprint 6 v3.0.1 headless | 12,364,116 | 15,679,708 | 13,405,084 |
| Sprint 7 v3.0.1 baseline | 12,074,420 | 15,641,504 | 13,486,112 |
| Sprint 7 v3.0.2 headless unthrottled | 12,324,032 | 15,971,740 | 13,533,816 |
| Sprint 7 v3.0.2 foreground unthrottled | 11,963,644 | 15,508,140 | 13,539,596 |

The five warm foreground resets took 20.70-34.00 ms and their first following frame intervals measured 29.10-45.80 ms. The main loop caps elapsed time per frame, so the longer intervals reduce simulation progress and change scene density. The steady samples advanced 876 ticks in the baseline, 860 with headless throttling disabled, and 818 in foreground.

Background-throttling flags did not eliminate the gaps. The foreground browser reported a visible, focused document throughout both samples and still showed 516.7 ms and 504.2 ms maxima. Its blank-tab control also recorded a 487.4 ms interval. Q-14 remains open for the presentation stall. [Foreground frames](sprint7-evidence/foreground/local-frames.json) | [Unthrottled headless frames](sprint7-evidence/headless-unthrottled/local-frames.json) | [Baseline frames](sprint7-evidence/baseline/local-frames.json)

Trace export did not complete on the first v3.0.2 diagnostic attempts. The 60-second samples and blank controls completed independently. A 10-second headless diagnostic rerun with bounded event retention captured the same presentation path. Its 491.6 ms interval included a 489.420 ms EGL swap. [Headless trace rerun](sprint7-evidence/headless-unthrottled/trace-retry.json)

In the 10-second foreground diagnostic, a 475.0 ms interval overlapped a 470.985 ms EGL swap. Five other approximately 500 ms intervals aligned with GPU-thread `SkiaOutputSurfaceImplOnGpu::FinishPaintCurrentFrame` spans of 462.724-498.214 ms. The two shorter 54.1 ms and 87.6 ms trace intervals have no attributed cause here. [Foreground trace rerun](sprint7-evidence/foreground/trace-retry.json)

To repeat the release capture, serve production `dist` with `npm.cmd run preview -- --host 127.0.0.1` and run the following in a separate PowerShell session. Omit `STUDIO_FOREGROUND` and set `STUDIO_UNTHROTTLED=1` for the headless control. The diagnostic is a separate timed sample after the two soaks. Set `STUDIO_TRACE=only` to run the shorter trace without repeating the soaks.

```powershell
$env:SPRINT5_SITE = 'local'
$env:STUDIO_OUTPUT = 'docs/quality/sprint7-evidence/foreground'
$env:STUDIO_FOREGROUND = '1'
$env:STUDIO_TRACE = '1'
node scripts/verify-sprint5-studio.mjs
```

# Sprint 5 performance report

Edge 158.0.4370.61 used hardware ANGLE Vulkan 1.4.325 on an NVIDIA GeForce RTX 5060 Laptop GPU. Preview and hosted captures ran sequentially at 1280 x 800 CSS px, DPR 1, default High graphics. Each run sampled requestAnimationFrame for 60 wall-clock seconds of a live Stage 1 Endless battle. The stock engine advanced during the sample. The harness accepted the offered recommended draft when present and performed five scene switches after sampling (11, 23, 33, 50 and 1). It read Three.js renderer.info.render directly using the renderer's observer event.

| Origin | Wall seconds | Frames | Average FPS | 1% low FPS | p95 frame ms | Longest frame ms | Draw calls mean / max | Triangles mean / max |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Local | 60.003 | 7,612 | 126.86 | 4.76 | 8.40 | 516.70 | 610.7 / 927 | 212,860 / 271,014 |
| Hosted | 60.249 | 6,535 | 108.47 | 2.79 | 8.40 | 516.50 | 576.3 / 832 | 206,517 / 249,906 |

Average FPS is the reciprocal of the mean frame interval. The 1% low is the reciprocal of the mean of the slowest 1% of frame intervals. These are browser frame intervals, with rendering, scheduling and main-thread work included. Both runs show long stalls in the slowest tail despite the p95 results. The game caps frame delta, so simulated elapsed seconds are lower than wall time. The frame pacing improvement point remains withheld.

Each heap triplet is performance.memory used JS heap before GC, after forced CDP GC, and CDP used heap after GC, in MiB. The range uses once-per-second performance.memory measurements during the one-minute battle.

| Origin | Simulated seconds | Start triplet | After 60s triplet | After fifth switch triplet | Sampled JS heap range |
| --- | ---: | ---: | ---: | ---: | ---: |
| Local | 43.95 | 61.36 / 26.91 / 12.10 | 43.97 / 39.98 / 15.73 | 45.70 / 27.32 / 12.21 | 27.53-65.47 |
| Hosted | 37.90 | 51.94 / 26.89 / 12.08 | 47.59 / 37.67 / 15.25 | 50.91 / 27.64 / 12.84 | 27.51-50.67 |

Both runs returned below their warm-battle CDP retained heap by the final switch. This bounds observed retained JS heap for the sampled cycle. GPU driver allocations and longer-session behavior remain open. [Local browser](sprint5-evidence/local-browser.json) | [Local frames](sprint5-evidence/local-frames.json) | [Hosted browser](sprint5-evidence/hosted-browser.json) | [Hosted frames](sprint5-evidence/hosted-frames.json)

## Sprint 3 performance report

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
