# Reusable components and verification

These are extraction candidates for `ai-game-studios` or the shared TypeScript framework. No upstream repository changes were made.

| Component | Source and scenario | Verified in this repository | Porting boundary |
| --- | --- | --- | --- |
| `SpatialHashGrid` | [spatialHash.ts](../../packages/wardspire-core/src/spatialHash.ts), radius/nearest queries for combat and crowd logic | Tests across negative/zero coordinates and clear/reuse. Stored benchmark shows improvements at 500 units. | Preserve exact query filtering, predicates and output reuse. Benchmark local density and cell size. Wardspire source is Apache-2.0. |
| `waterNav` | [waterNav.ts](../../src/game/waterNav.ts), river/moat geometry, deck passability, snapping and route segments | Existing bridge tests plus seeded wet-to-dry rally and per-tick population checks. | Adapt to level boundaries and confirm bridge/collider geometry agrees with rendering. Sampling cannot prove coverage of every segment or bespoke map. |
| Voice-capped `AudioSystem` | [audio.ts](../../src/game/audio.ts), synthesized effects, bounded voice allocation and BGM settings | Mock burst peaked at 16 voices across 500 requests. Ended nodes reclaimed and subsequent sound allocated correctly. | Use browser gesture unlock, adjust mix for the target sound library, and separately clear imported BGM rights. |
| `bench-sim.ts` | [bench-sim.ts](../../scripts/bench-sim.ts), warmup then timing at four synthetic populations | Checked-in before and after Node v26.14.0 captures, 80 active ticks each. | Wire production spawners and paths to the target game. Repeat samples by process and hardware. The harness does not render. |
| Deterministic AI soak | [ai-bot-soak.test.ts](../../tests/ai-bot-soak.test.ts), ten seed/stage fixtures plus time-boxed Endless | 20,629 active ticks and per-tick numeric/navigation invariants, economy/save/lifecycle regression checks. | Adapt actions, map and save codec, keep explicit launch/purchase assertions and choose a test funding level that matches the verification purpose. |

Suggested shared workflow for reuse is to make one seeded fixture, record actual active ticks and accepted actions, compare state at lifecycle boundaries, and attach scoped performance and hardware evidence to the release report. Current art directions and evidence templates are in the [art bible](../ART_BIBLE.md) and [baseline](BASELINE.md).
