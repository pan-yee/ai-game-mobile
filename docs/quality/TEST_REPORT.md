# Sprint 7 test report

`npm.cmd test -- --reporter=verbose` passed all 138 tests across six files. The production build and Windows portable package completed successfully.

The stock campaign check starts separate saves from `DEFAULT_META`. Bai Qi clears Stages 1-50 with seeds 173-222. Sun Bin and Li Mu each clear Stages 1-10 with seeds 370-379 and 542-551 respectively. Sun Bin opens each battle in rally stance and Li Mu opens in defend stance. Both hand back to autobattle after two simulated seconds.

Bai Qi's first no-upgrade run defeated Stages 1-46 and lost the Stage 47 keep after 15.10 simulated seconds. In the verified route, the player buys five levels each of Mozi Fortification and Crossbow Mastery before Stage 47 at production shop prices. The 1,380 jade comes from earlier campaign rewards. The test accounts for rewards and purchases, validates each stage unlock, checks finite state, nonnegative gold and legal water or bridge position each tick, and round-trips the save. All 70 battles clear under 60 simulated seconds each. Campaign balance values are unchanged. Human difficulty and fully manual routes remain unmeasured. [Stock tests](../../tests/stock-campaign-balance.test.ts) | [Per-stage evidence](sprint7-evidence/stock-campaign.json)

The cross-version worker check serves production artifacts from commit `3658832` and the new build on one localhost origin in the same Edge profile. It observes the waiting worker, lets the old document go away, waits for activation, and verifies cache cleanup, local storage retention and a rendered v3.0.2 offline battle. [Upgrade evidence](sprint7-evidence/sw-upgrade-browser.json)

Reproduce the upgrade with `STUDIO_UPGRADE_FROM` pointing to the archived production `dist` from `3658832` and the current v3.0.2 build in `dist`. Run `node scripts/verify-sprint5-studio.mjs` with `STUDIO_OUTPUT` set to the desired evidence directory. The harness starts and closes its own loopback server.

# Sprint 5 test report

All 136 Vitest tests passed across six files. The production build completed with zero TypeScript errors and no Vite chunk-size warnings.

A deterministic Chapter 1 test uses Bai Qi and seeds 173-182 from one cloned `DEFAULT_META`. The account starts at Stage 1 with 150 starter jade and five starter tickets. It carries forward real stage rewards, stars, merit rank bonuses and one earned ticket per win. The test spends no jade or tickets. It uses the default autobattle settings, normal wave timers and the first offered allusion at each draft. It verifies one victory per stage, finite keep and entity state, nonnegative gold, dry movement or valid bridge crossings every tick, Stage 11 unlock and an exact save-code round trip. The pacing gate is 60 simulated seconds per stage on this deterministic route.

| Stage | Simulated seconds | Starting gold | Ending gold | Jade after clear | Stars |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 44.55 | 52 | 204 | 399 | 3 |
| 2 | 23.55 | 50 | 184 | 660 | 3 |
| 3 | 19.35 | 54 | 88 | 933 | 3 |
| 4 | 25.10 | 56 | 57 | 1,254 | 3 |
| 5 | 28.85 | 62 | 441 | 1,625 | 3 |
| 6 | 17.15 | 64 | 123 | 2,018 | 3 |
| 7 | 19.40 | 66 | 80 | 2,451 | 3 |
| 8 | 23.35 | 72 | 257 | 2,937 | 2 |
| 9 | 24.20 | 76 | 307.5 | 3,528 | 3 |
| 10 | 22.50 | 84 | 376 | 4,301 | 3 |

Every stage passed with the existing wave and camp values in `campaigns50.ts`. The run establishes one reproducible route through Chapter 1. Balance across other generals and seeds, and human pacing, remain outside this sample. [Stock campaign suite](../../tests/stock-campaign-balance.test.ts)

## Browser verification

The studio harness passed on fresh Vite preview and the live HTTPS origin. Trusted mouse and keyboard input exercised audio unlock, mute and resume, BGM slider endpoints, forward and reverse focus wrap, Escape and focus restoration. Both hosts passed Space/M/R/F command routing and auto and camera pressed-state transitions. Fresh and zoomed views covered all five chapters. The 844 x 390 manual-mode HUD groups stayed in the viewport with zero group intersections. The status strip had 341 CSS px of content in 205 CSS px and scrolled the full 136 CSS px. The controlled offline run showed an active worker, rejected an uncached network probe and rendered the live battle with 150 geometries after reload. Both runs recorded zero uncaught page exceptions. [Local evidence](sprint5-evidence/local-browser.json) | [Hosted evidence](sprint5-evidence/hosted-browser.json)

## Portable launcher verification

Built with npm run package:win and ran the packaged launcher.mjs on an OS-assigned loopback port. Node 26.14.0 served the game HTML, manifest and MP3 with HTTP 200 and the expected MIME types. Edge 158 opened the local game as an app and loaded the game document title. A test-only DevTools close shut down the Edge process and the launcher. The launcher returned exit code 0 and the loopback port stopped responding. [Windows evidence](sprint5-evidence/windows-portable.json)

## Sprint 3 test report

`npm.cmd test` passed **135/135 tests across 5 files** in 13.68 seconds on Windows, Node v26.14.0 and Vitest 4.1.12. Node emitted the experimental localStorage warning. `npm.cmd run build` passed TypeScript and Vite 6.4.6 without a chunk-size warning.

## Stock campaign progression

The test carries the same account progress through victory, title-star recording, and unlocks. Bai Qi uses the default autobattle and auto-upgrade settings, advances on game timers, and accepts offered allusion drafts. It injects no gold and uses seeds 173, 174 and 175. The test verifies nonnegative economy and sampled dry navigation each tick, Stage 4 unlock after the third victory, and a save-code round trip.

| Stage | Starting gold | Ending gold | Fixed 20 Hz ticks | Result |
| ---: | ---: | ---: | ---: | --- |
| 1 | 52 | 204 | 891 | Victory |
| 2 | 50 | 184 | 471 | Victory |
| 3 | 54 | 87 | 387 | Victory |

## Release checks

- PWA tests verified manifest identity and scope, both PNG signatures and dimensions, icon and theme markup, cache header configuration, release queries, obsolete-cache removal, and network-first navigation and cache-first static fetch behavior.
- Edge production preview returned HTTP 200 for the manifest and all three icons. Chromium returned zero manifest or installability errors. The active worker controlled the page and cached the release shell and six bundles. With networking disabled and HTTP cache disabled, an uncached probe failed, an offline reload reopened the Lobby, the scene rendered, and the versioned model pack came back with HTTP 200.
- An immediate double-click on Start entered battle. The production browser run found zero uncaught runtime exceptions and completed 15 restarts across Stages 1, 11, 24, 33 and 41. A separate reload verified idle prefetch while the Lobby stayed visible and the renderer had not been created.
- Local Vite preview served the shell, manifest, worker, PNG and MP3 with expected MIME types and HTTP 200. The model pack returned HTTP 200 with an empty Content-Type and was retrieved as a binary payload. Vite's own preview headers differ from the checked-in hosting rules.

[Stock test](../../tests/ai-bot-soak.test.ts) · [Release regressions](../../tests/commercial-polish.test.ts) · [Browser evidence](sprint3-evidence/browser-results.json)

# Sprint 2 results

Windows, Node v26.14.0, Vitest 4.1.12. At `bf337cb`, `npm.cmd test` passed **130/130 tests across 5 files** in 13.54 seconds. The targeted six-test suite was also run with `--reporter=verbose` to capture the soak counters. `npm.cmd run build` completed TypeScript checking and Vite 6.4.6 bundling. A separate strict TypeScript check included the new test file. Vite printed one chunk-size warning. Vitest emitted a Node experimental localStorage warning in the full run.

| Stage | Seed | General | Fixed ticks | Result |
| ---: | ---: | --- | ---: | --- |
| 1 | 173 | Bai Qi | 37 | Victory |
| 5 | 1170 | Sun Bin | 70 | Victory |
| 10 | 2167 | Li Mu | 277 | Victory |
| 15 | 3164 | Bai Qi | 220 | Victory |
| 22 | 4161 | Sun Bin | 322 | Victory |
| 30 | 5158 | Li Mu | 258 | Victory |
| 35 | 6155 | Bai Qi | 392 | Victory |
| 42 | 7152 | Sun Bin | 371 | Victory |
| 48 | 8149 | Li Mu | 314 | Victory |
| 50 | 9146 | Bai Qi | 368 | Victory |
| Endless on 22 | 9301 | Li Mu | 18,000 | Still active, wave 25 |

**20,629 fixed ticks = 1,031.45 simulated seconds (17:11.45).** Timing counts active steps using the engine time delta. Campaign runs finish at terminal victory. The Endless run is time-boxed. Each run begins with 25,000 test gold and builds towers through production APIs. Fast victories measure stress fixtures with excess resources. Existing stock Stage 1 timing tests cover fresh-save behavior.

- Every simulated tick checked hero, camp, ally and enemy numeric fields, keep health and gold, plus positions against `isPointInWater`. No exceptions, non-finite numeric fields, negative gold or prohibited positions occurred in those observed ticks.
- The suite confirms build, upgrade, demolish and refund, wave calls, siege launch, prosperity, feast, forge, Auto/Manual, rally snap, assault/defend, pause behavior and save-code round-trips. The ten campaign runs collectively accepted all 36 stratagems and all 12 siege/defense tactics.
- Boundary tests probe zero and one-below-price spending across build/upgrade, prosperity, feast, forge, siege, recruits and both decks, plus 50-call bursts for five actions, corrupted JSON, 64 seeded checksum-payload mutations, non-finite save fields and v1/v2 storage and share structures.
- One engine ran 20 dirty/reset cycles across all generals and chapters, compared its reset snapshot to an equivalent fresh engine, and stepped the new run. These checks establish state isolation for sampled fields.
- Mock Web Audio tested 500 event requests independently of the CPU soak. Browser WebGL, portrait visual and restart checks are in the [visual](VISUAL_REPORT.md) and [performance](PERFORMANCE_REPORT.md) reports.

[Soak source](../../tests/ai-bot-soak.test.ts)
