# Commercial polish baseline

Sprint 2 started on `release/commercial-polish-v1` at `803ba71` with a clean working tree. The project builds a browser game from TypeScript, Three.js and Vite with locally adapted Wardspire Core at 20 Hz. Deployment input is `dist/`.

| Starting commit | Change recorded in history |
| --- | --- |
| `803ba71` | Settings, audio mixer, spatial hash and stability hardening |
| `f4fc6a1` | Bridge-only movement and manual direction indicators |
| `c31dab0` | Orthographic clarity, 2× DPR cap and stage-selection layout |
| `1eb610a` | Scene art, HUD, tutorial and visual overhaul |
| `e28cfbf` | Mounted generals, asset slimming, saves and perspective camera |
| `7e0cf50` | Auto Battle and Manual Commander |
| `8a22a44` | Design, architecture and tester roadmap |
| `8c6ba74` | Siege focus and captured-city banners |
| `578d068` | HUD, minimap and siege UX audit fixes |
| `278354d` | Tax economy, siege prompts, occupation and army expansion |

Baseline performance is the checked-in [before capture](perf-before.json) paired with the [after capture](perf-after.json), both 80 steps per population on Node 26.14.0. The initial dist snapshot contained 13 files totaling 2,241,813 bytes, including an 862-byte audio provenance sidecar. Its largest chunk was already Three.js at 519,308 bytes. The shipped art and initial lifecycle behaviors were inherited from prior commits. Sprint 2's verification is recorded in the [test](TEST_REPORT.md), [visual](VISUAL_REPORT.md) and [performance](PERFORMANCE_REPORT.md) reports.
