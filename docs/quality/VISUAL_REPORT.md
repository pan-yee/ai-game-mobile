# Sprint 3 visual verification

Fresh Edge 158 profile, desktop NVIDIA GeForce RTX 5060 Laptop GPU through ANGLE Vulkan 1.4.325. Stage 1 was captured at 390 x 844 CSS px, DPR 2, with a 780 x 1688 WebGL canvas. The standard view and the 1.46x interactive zoom closeup were visually inspected.

- The top HUD ended at y=103.19 CSS px. The guide began at y=107.19, leaving a 4 px gap, and ended at y=220.56. The in-battle objective toast still had an active message and was hidden while the guide was shown. Both guide buttons fit at 360, 390 and 420 px.
- The keep, mounted hero and nearby build pads were visible in the center. Roof tiers, flagstones, the bridge and terrain transitions were distinct. The banner above the hero is a timed in-world shout.
- The closeup showed roof ridges, wall trim, raised pads, the mounted silhouette and contact grounding. The existing Three.js terrain, lighting and camera were reviewed in Vulkan. This web repository has no Godot project, so the Godot import, scene-exit and 4.7.2-specific look gate do not apply to the delivered artifact.

[First run](sprint3-evidence/first-run-390x844.png) · [Interactive closeup](sprint3-evidence/first-run-closeup-390x844.png) · [Measured layout and backend](sprint3-evidence/browser-results.json)

Sprint 2 verified the 420 x 850 emulated portrait view on Intel ANGLE D3D11 and exercised pause, resume and the Settings panel. Physical device safe areas, landscape, sustained high-density VFX and cross-chapter art signoff remain open. [Art bible](../ART_BIBLE.md) · [Renderer](../../src/game/scene3d.ts)
