# Sprint 7 progress

- Extended one continuous Bai Qi stock route to all 50 campaign stages and added fresh Chapter 1 routes for Sun Bin and Li Mu.
- Used earned jade at the standard shop price to complete the final chapter after a no-upgrade failure on Stage 47.
- Reproduced the long frame gap and traced it to browser GPU-thread EGL presentation. The runtime renderer remains unchanged.
- Built v3.0.2 and the Windows portable package. Verified an actual service worker upgrade across both production versions on one localhost origin.

[Issues](ISSUES.md) | [Tests](TEST_REPORT.md) | [Performance](PERFORMANCE_REPORT.md) | [Release gates](RELEASE_CHECKLIST.md)

# Sprint 5 progress

Windows release-branch verification, 2026-12-05.

- Extended stock campaign coverage to Stages 1-10 with recorded stage times, account rewards and tick-by-tick economy and navigation checks.
- Added a headless Edge studio harness for both fresh production preview and the public Cloudflare Pages deployment. It records trusted input, AudioSystem transitions, visual captures, frame pacing, Three.js render counters, memory and controlled offline reload.
- Built the Windows portable package with a loopback-only Node server, Edge app window, batch entry point, instructions and license notices. The package output is ignored by Git.
- Audited every dist path and the canonical root against the public endpoint. Deployment changes and physical-device signoff remain pending.

[Issues](ISSUES.md) | [Tests](TEST_REPORT.md) | [Release checklist](RELEASE_CHECKLIST.md)

## Sprint 4 progress

Completed 2026-12-05 on `release/commercial-polish-v1`.

- Closed Q-05 with the original 60-second procedural soundtrack, three engine portraits and Xianyang/Hangu key art. Recorded generators, exact lengths, and hashes. Removed the obsolete audio sidecar.
- Advanced the release and service-worker cache to 3.0.1. Production preview checks decode all five cached assets and compare their hashes with the build and workspace.
- Physical mobile acceptance, hosted deployment, extended memory sampling and native Windows packaging remain pending.

[Issues](ISSUES.md) · [Next actions](NEXT_ACTION.md) · [Release checklist](RELEASE_CHECKLIST.md)

## Sprint 3 progress

Completed 2026-12-05 on `release/commercial-polish-v1` after `803ba71` and `bf337cb`.

- Closed Q-07 and Q-11 at local release scope with an installable manifest, workspace-authored seal icons, a versioned worker and revalidating host rules. Offline reload rendered a battle in Edge.
- Closed Q-08 and Q-09 with deferred scene loading, separate Three.js chunks and guide-first portrait placement. Initial JS measured 258,202 bytes. Checked 360, 390 and 420 CSS px, including an inspected fresh-profile Stage 1 capture and Vulkan closeup.
- Closed Q-10 at browser smoke scope with 15 restarts across five chapter biomes and weather modes. Textures stabilized at 33 after the first traversal. Captured geometry, program and CSS2D counts.
- The simulation uses the linear path below 48 units. Added a 25-unit benchmark sample and the 47/48 threshold regression. The stock-economy run cleared Stages 1-3. All 135 tests and the production build passed.
- Deployment, physical mobile acceptance, long-session memory, commercial media clearance and a native Windows release are pending.

[Issues](ISSUES.md) · [Next actions](NEXT_ACTION.md) · [Release checklist](RELEASE_CHECKLIST.md)

## Sprint 2 progress

Completed 2026-12-05 on `release/commercial-polish-v1`.

- Added deterministic campaign, Endless, economy, legacy save and lifecycle stress checks. The full run passed 130 tests and the build passed TypeScript.
- Reviewed the 2× Stage 1 production browser output, paused/resumed play, measured closeup zoom and sampled WebGL resource counts over 12 resets. The 500-event audio-cap case passed in Vitest.
- Documented project art standards and audited resolved runtime code and every public asset. Moved the generation sidecar outside public output and shipped runtime license notices.
- Completed the quality ledger and release checklist. At that checkpoint, static web RC review could proceed locally. Commercial media, staging, physical devices, PWA and native Windows were open.

[Issues](ISSUES.md) · [Next actions](NEXT_ACTION.md) · [Reuse inventory](SEDIMENTATION.md)
