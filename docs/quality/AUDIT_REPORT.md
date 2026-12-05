# Sprint 2 commercial audit

Sprint 4 closed the five media provenance checks described in this historical report. [Current provenance audit](../../THIRD_PARTY_LICENSES.md)

The simulation and browser build passed the checks in this sprint. Full commercial release remains gated by artwork/music provenance, physical-device acceptance and deployment checks. The static package is suitable for controlled web RC review.

- **Simulation** — Ten funded campaign scenarios won, Endless reached wave 25, and the new suite logged 20,629 active ticks with per-tick state checks. Economy boundaries, save parsing and repeated restarts passed. [Test report](TEST_REPORT.md)
- **Rendering and UX** — At 420 × 850 CSS pixels and 2× DPR on desktop Chrome, battle closeup retained crisp stone and roof detail and the pause panel stopped ticks. Stage 1 introductory overlays still occupy a substantial portion of the portrait view. [Visual report](VISUAL_REPORT.md)
- **Performance** — The stored captures show large-population improvements at 500 units, with slower measured means at 50 and 100 units and a slower p99 at 300. WebGL object counts were bounded on 12 same-stage browser restarts. [Performance report](PERFORMANCE_REPORT.md)
- **Distribution** — The public artifact has two runtime license notices and an exact asset inventory. The historical music sidecar is outside the public path. Five shipped media files still require commercial provenance confirmation. [Provenance audit](../../THIRD_PARTY_LICENSES.md)
- **Platform** — The artifact is a static web build. Installability, offline support and native Windows distribution are open. [Release checklist](RELEASE_CHECKLIST.md)
