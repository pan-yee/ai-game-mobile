# Sprint 7 Vulkan look review

The five-chapter browser sequence checks normal play and an interactive wheel closeup at Stages 1, 11, 23, 33 and 50. Visual review covers terrain and routes, lighting and weather, camera framing, hero and fortress detail, and world-space HUD readability. The river and bridge separate cleanly from Stage 1's green banks. Stage 11's amber foliage and Stage 23's snow remain distinct. Stage 33's dark slate, pines and warm effects preserve its rainy identity. Stage 50's bridges, turquoise canals and pale towers define the capital. Large transient wave and siege rings can still dominate portions of individual closeups.

| Stage | Foreground Vulkan captures |
| --- | --- |
| 1 | [Battle](sprint7-evidence/foreground/ch1-stage01-dusk.png), [closeup](sprint7-evidence/foreground/ch1-stage01-dusk-closeup.png) |
| 11 | [Battle](sprint7-evidence/foreground/ch2-stage11-autumn.png), [closeup](sprint7-evidence/foreground/ch2-stage11-autumn-closeup.png) |
| 23 | [Battle](sprint7-evidence/foreground/ch3-stage23-winter.png), [closeup](sprint7-evidence/foreground/ch3-stage23-winter-closeup.png) |
| 33 | [Battle](sprint7-evidence/foreground/ch4-stage33-rain.png), [closeup](sprint7-evidence/foreground/ch4-stage33-rain-closeup.png) |
| 50 | [Battle](sprint7-evidence/foreground/ch5-stage50-imperial.png), [closeup](sprint7-evidence/foreground/ch5-stage50-imperial-closeup.png) |

The sampled orthographic camera keeps the core route readable at both zoom levels. Desktop/browser review leaves physical-device contrast, touch, safe areas and thermal behavior open. This is a Three.js/Vite repository with no Godot project or scene to import or run. [Foreground run](sprint7-evidence/foreground/local-browser.json) | [Landscape HUD](sprint7-evidence/foreground/landscape-844x390-hud.png) | [Portrait HUD](sprint7-evidence/foreground/portrait-390x844-hud.png)

# Sprint 5 visual verification

Reviewed the five chapter views and interactive closeups in Edge on an NVIDIA GeForce RTX 5060 Laptop GPU through ANGLE Vulkan. Desktop captures use 1280 x 800 CSS px at DPR 1. Landscape uses 844 x 390 CSS px at DPR 2.

| Stage | Desktop observation | Preview captures |
| ---: | --- | --- |
| 1 | Warm light separates the keep roof and rider from pale flagstones. The bridge and river edge are legible at normal scale and zoom. | [Battle](sprint5-evidence/ch1-stage01-dusk.png), [closeup](sprint5-evidence/ch1-stage01-dusk-closeup.png) |
| 11 | Amber ground and autumn foliage frame the red-brown keep. The warm palette is closest to Chapter 1. Roof and raised pads remain distinct. | [Battle](sprint5-evidence/ch2-stage11-autumn.png), [closeup](sprint5-evidence/ch2-stage11-autumn-closeup.png) |
| 23 | Snow canopies, pale paving and the blue water separate the playable surfaces. Warm VFX and dark roof tiles stay legible against them. | [Battle](sprint5-evidence/ch3-stage23-winter.png), [closeup](sprint5-evidence/ch3-stage23-winter-closeup.png) |
| 33 | Rain and cool night lighting change the contrast and atmosphere. The selected stage shares Stage 23's terrain theme, including snowy canopies and stonework. | [Battle](sprint5-evidence/ch4-stage33-rain.png), [closeup](sprint5-evidence/ch4-stage33-rain-closeup.png) |
| 50 | Pale masonry, gold paving, cyan canals and pink accents distinguish the capital. Both bridge approaches are visible and the dark roof reads against the courtyard. | [Battle](sprint5-evidence/ch5-stage50-imperial.png), [closeup](sprint5-evidence/ch5-stage50-imperial-closeup.png) |

The assembled HUD groups fit in the landscape viewport without intersecting each other. The manual dock sits on the left and the Settings dialog fits vertically. The status strip intentionally scrolls horizontally and can show a partial pill at the edge. Projected pad labels can overlap each other, timed world shouts or the minimap as the camera moves. Keep both exceptions open for a stricter zero-clipping and zero-overlap signoff. Text contrast was visually reviewed in these captures. Physical touch, screen-reader acceptance, and measured contrast ratios remain open. [Landscape HUD](sprint5-evidence/landscape-844x390-hud.png) | [Settings](sprint5-evidence/landscape-844x390-settings.png)

The hosted normal and closeup frames show the same chapter weather and palette, with transient combat VFX differing between runs. [Hosted Stage 1](sprint5-evidence/hosted-ch1-stage01-dusk.png) | [Stage 11](sprint5-evidence/hosted-ch2-stage11-autumn.png) | [Stage 23](sprint5-evidence/hosted-ch3-stage23-winter.png) | [Stage 33](sprint5-evidence/hosted-ch4-stage33-rain.png) | [Stage 50](sprint5-evidence/hosted-ch5-stage50-imperial.png) | [Hosted landscape](sprint5-evidence/hosted-landscape-844x390-hud.png)

The verification uses the existing Three.js terrain, lighting, camera, hero assets and HUD on a shipping web bundle. The repository contains no Godot project to import or run against the Godot-specific look gate.

## Sprint 4 visual verification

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
