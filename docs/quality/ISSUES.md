# Release issue ledger

P0 blocks all testing or destroys data. P1 blocks the affected commercial release target. P2 affects quality or verification coverage. P3 is polish. “Sprint 2” denotes the commit containing this ledger. Its hash is available from Git history.

| ID | Description and impact | Reproduce | Severity | Fix commit | Acceptance criteria | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Q-01 | Public music generation metadata and incomplete runtime license notices | Inspect the initial Vite public asset payload at `803ba71` | P2 | Sprint 2 | Fresh dist excludes the sidecar and includes verbatim Three.js and Wardspire notices | Fixed, verified |
| Q-02 | No single multi-seed campaign/endless invariant gate | Run test suite at `803ba71` and inspect soak coverage | P2 | Sprint 2 | Ten named stage/seed combinations finish, Endless logs at least 18,000 ticks, numeric/water checks and economy/save boundaries pass | Fixed, verified with funded scenarios |
| Q-03 | Orthographic haze and insufficient pixel density obscure detail | Compare camera fog and renderer DPR code before/after `c31dab0` | P2 | `c31dab0` | Ortho fog is null, 2× buffer at DPR 2 in high mode, normal and zoomed view legible | Fixed, Stage 1 browser verified |
| Q-04 | Shore/moat crossing can break map readability and movement rules | Issue rally in non-bridge water on a water map | P1 | `f4fc6a1` | Rally target snaps dry and tested units stay on dry ground or bridge deck | Fixed in exercised scenarios |
| Q-05 | Music and WebP commercial rights need records | Read public asset inventory and trace tracked history and source folders | P1 | Open | Archive applicable terms and source/creator records for five files, or replace with documented assets | Open |
| Q-06 | Physical mobile performance and thermal envelope unknown | Run a sustained battle on physical Android and iOS devices | P1 | Open | Record device, OS, browser, FPS/frame times, thermals and thermal throttling across both presets | Open |
| Q-07 | PWA installation/offline and Windows native target lack artifacts | Inspect dist for a web manifest/service worker and repository for packaging output | P1 per target | Open | PWA install/offline tests and signed native package verified if each target is in scope | Open |
| Q-08 | Three.js chunk exceeds Vite's 500 kB warning threshold | Run `npm.cmd run build` | P2 | Open | Establish target phone cold-load budget and meet it in measured traces | Open |
| Q-09 | First-run messages cover foreground tactical space at 420 CSS px | Start Stage 1 from a fresh profile and inspect portrait | P3 | Open | Onboarding, objective and interactive world labels have clear priority at 360–420 CSS px | Open |
| Q-10 | Browser restart check has limited scene and memory coverage | Repeat reset smoke on Stage 1 and compare tracked WebGL objects | P2 | Open | Add chapter transitions and device heap/driver memory sampling | Stage 1 bounded, broader coverage open |
| Q-11 | Fixed asset URLs can outlive releases in immutable cache | Compare `public/_headers`, `netlify.toml` and the unhashed BGM/model paths | P2 | Open | Verify final CDN headers and use versioned paths or revalidation for mutable asset names | Open |
