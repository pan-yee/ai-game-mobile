# Visual verification

The inherited visual overhaul (`1eb610a`) adds structured architecture and mounted generals, procedural flagstone/terrain materials, contact AO, chapter weather and a condensed HUD. `c31dab0` restored the orthographic high-preset 2× DPR cap and removed ortho fog. `f4fc6a1` added bridge-aware navigation and animated gold march guidance. `803ba71` added the settings controls and consolidated the pause actions.

## Observed in the production preview

Desktop Chrome with ANGLE D3D11 on Intel UHD Graphics, mobile viewport emulation at 420 × 850 CSS px. The canvas measured **840 × 1700** backing pixels at **DPR 2**. Screenshots at normal orthographic zoom and approximately 1.52× zoom showed distinct roof edges, flagstones, crenellations and river/bridge boundaries. The default ortho image showed clear foreground terrain and contained no distance wash in the reviewed view. `applyChapterFog()` sets fog to null for ortho and applies chapter fog in perspective mode.

The Settings/Pause screenshot showed the dark-gold modal with Resume, Restart, Return to Lobby, collapsible sound/graphics controls, version and credits. The battle tick stayed at **17** across a 500 ms manual advance while paused. Resume closed the pause overlay and the zoom closeup rendered afterward.

## Open visual review

- Onboarding and objective overlays occupied significant portrait world space in the Stage 1 first-run capture and partially obscured some actionable world labels.
- Five chapter palettes and effects were reviewed in source. Chapters 2–5, landscape, eco comparisons, sustained high-density VFX and fully expanded Settings controls still need screenshot review.
- Physical Android/iOS raster quality, touch response, frame pacing and thermal behavior are open. This browser check used D3D11 via ANGLE.

[Art bible](../ART_BIBLE.md) · [Renderer](../../src/game/scene3d.ts)
