# Sprint 3 test report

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
