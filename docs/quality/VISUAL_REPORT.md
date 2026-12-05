# Sprint 4 visual verification

Inspected all four final WebPs at shipping resolution. The 512 x 512 portraits keep the riders, horse heads and faction marks legible against colored vignette lighting. The lower crop emphasizes the mounted silhouettes and allows room for the bronze border.

| Asset | Inspection | Bytes |
| --- | --- | ---: |
| [Bai Qi](../../public/assets/general-baiqi.webp) | Crimson crest, charcoal armor and Qin standard against warm firelight. | 28,692 |
| [Sun Bin](../../public/assets/general-sunbin.webp) | Jade strategist crown, warm white horse, Qi standard and teal rim. | 29,118 |
| [Li Mu](../../public/assets/general-limu.webp) | Silver plume, cool white steed, Zhao standard and azure rim. | 30,538 |
| [Lobby key art](../../public/assets/hero-banner.webp) | 1280 x 720 view with stepped Xianyang roofs, Hangu gate wings, a mounted foreground hero, long shadows, haze and embers. The vignette softens the edges and the lobby scrim supports text contrast. | 93,836 |

Two independent runs of the isolated studio in Edge 158 and ANGLE Vulkan SwiftShader matched byte-for-byte. All four images decoded in the production cache. The 390 CSS px lobby capture showed a legible cream-and-gold title over the dark scrim and the new Bai Qi thumbnail in the general selector. [Capture and provenance](../../THIRD_PARTY_LICENSES.md)

The production battle was separately inspected on the RTX 5060 Laptop GPU through ANGLE Vulkan. Stage 1 at 390 x 844 CSS px and DPR 2 retained visible silhouette and roof detail during 1.52x interactive zoom. The player guide cleared the HUD at 360, 390 and 420 CSS px. The preview passed 15 restarts across five biomes and an offline battle reload. This Vite/Three.js workspace has no Godot project. Physical-device art and performance acceptance are still open.

## Sprint 3 visual verification

Fresh Edge 158 profile, desktop NVIDIA GeForce RTX 5060 Laptop GPU through ANGLE Vulkan 1.4.325. Stage 1 was captured at 390 x 844 CSS px, DPR 2, with a 780 x 1688 WebGL canvas. The standard view and the 1.46x interactive zoom closeup were visually inspected.

- The top HUD ended at y=103.19 CSS px. The guide began at y=107.19, leaving a 4 px gap, and ended at y=220.56. The in-battle objective toast still had an active message and was hidden while the guide was shown. Both guide buttons fit at 360, 390 and 420 px.
- The keep, mounted hero and nearby build pads were visible in the center. Roof tiers, flagstones, the bridge and terrain transitions were distinct. The banner above the hero is a timed in-world shout.
- The closeup showed roof ridges, wall trim, raised pads, the mounted silhouette and contact grounding. The existing Three.js terrain, lighting and camera were reviewed in Vulkan. This web repository has no Godot project, so the Godot import, scene-exit and 4.7.2-specific look gate do not apply to the delivered artifact.

[First run](sprint3-evidence/first-run-390x844.png) · [Interactive closeup](sprint3-evidence/first-run-closeup-390x844.png) · [Measured layout and backend](sprint3-evidence/browser-results.json)

Sprint 2 verified the 420 x 850 emulated portrait view on Intel ANGLE D3D11 and exercised pause, resume and the Settings panel. Physical device safe areas, landscape, sustained high-density VFX and cross-chapter art signoff remain open. [Art bible](../ART_BIBLE.md) · [Renderer](../../src/game/scene3d.ts)
