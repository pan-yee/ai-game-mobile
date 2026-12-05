# Third-party licenses and shipped asset provenance

Audit date 2026-12-05. Byte counts are exact file lengths.

## Runtime code

| Component | Manifest / resolved | License | Distribution |
| --- | --- | --- | --- |
| Three.js | `package.json` `^0.174.0`, lockfile and installed manifest `0.174.0` | MIT, from `node_modules/three/package.json` and its LICENSE | Commercial use permitted subject to retaining the notice. [Shipped MIT notice](public/licenses/three-MIT.txt). |
| Wardspire Core | Local source under `packages/wardspire-core`, aliased by Vite and TypeScript | Apache-2.0, REZICS | Commercial use permitted subject to Apache terms. The local adaptation is identified in credits and ships with its [license](public/licenses/wardspire-Apache-2.0.txt). |

`npm.cmd ls --omit=dev --all` resolved only Three.js. Its installed manifest declares no dependencies. TypeScript, Vite, Vitest and `@types/three` are development dependencies. CoinKeep is credited as a design influence. The bundled model manifest has no CoinKeep, Kenney, Skeletons or Quaternius assets. The latter asset kits remain credited in the source asset collection.

## Complete `public/assets/` inventory

| File | Bytes | Provenance and commercial status |
| --- | ---: | --- |
| `bgm-warring-states.mp3` | 480443 | **Cleared — 100% original workspace-authored.** 44.1 kHz stereo, 60.000 s, 64 kbps. [Generator](scripts/generate-original-bgm.py) |
| `general-baiqi.webp` | 28692 | **Cleared — 100% original workspace-authored.** 512 x 512. [Generator](scripts/generate-original-keyart.mjs) |
| `general-limu.webp` | 30538 | **Cleared — 100% original workspace-authored.** 512 x 512. [Generator](scripts/generate-original-keyart.mjs) |
| `general-sunbin.webp` | 29118 | **Cleared — 100% original workspace-authored.** 512 x 512. [Generator](scripts/generate-original-keyart.mjs) |
| `hero-banner.webp` | 93836 | **Cleared — 100% original workspace-authored.** 1280 x 720. [Generator](scripts/generate-original-keyart.mjs) |
| `zhanguo-pack.zgz` | 611464 | Gzip pack produced by [pack-models.mjs](scripts/pack-models.mjs) from KayKit Adventurers 2.0 files in `assets-src/models/kaykit`. CC0 1.0 permits commercial use. [KayKit asset license](https://kaylousberg.itch.io/kaykit-adventurers) |

The six public assets total **1,274,091 bytes**. The obsolete provider sidecar was removed. The fallback pack is covered by its [vendored KayKit license](assets-src/models/kaykit/License.txt).

## Reproduce the five Sprint 4 assets

Run these commands from the repository root after installing the locked dependencies with `npm.cmd ci`.

```powershell
python scripts/generate-original-bgm.py
node scripts/generate-original-keyart.mjs
```

- The score uses Python 3.8.0 and local FFmpeg 9.0.2 with libmp3lame. Its original score and synthesized drum, pluck, flute and bell voices use no samples. It renders 2,646,000 frames with stereo room taps and a crossfaded splice. The source PCM peaks at -1.5 dBFS. FFmpeg decoded the MP3 to 60.000 s at 44.1 kHz with a -1.89 dBFS peak. The decoded frame count excludes the encoder delay and padding using gapless MP3 metadata.
- The key art uses Node 26.14.0, Vite 6.4.6, Three.js 0.174.0 and headless Edge 158.0.4370.61 with ANGLE Vulkan via SwiftShader. Vite preview serves the isolated studio bundle. [Studio scene and compositor](scripts/keyart-studio.mjs) uses the engine's procedural mounts and fortress builders, workspace-drawn faction strokes, and Canvas WebP export. The renders use no imported model pack, external image, or installed font glyphs. `EDGE_PATH` overrides the Edge executable and `ANGLE_BACKEND` overrides the default SwiftShader backend. For byte comparisons, match the recorded browser, driver and encoder builds.
- Hashes below identify the shipped outputs. `node scripts/verify-commercial-preview.mjs` checks that the production files and service-worker media cache match the workspace bytes, then decodes the five assets in Edge.

| File | SHA-256 |
| --- | --- |
| `bgm-warring-states.mp3` | `e9e4e344bd96c415cb15c95e076876ecaf79552f84af3067529939f5e53727df` |
| `general-baiqi.webp` | `12e432dec6c02faf957568a1101d24de80b1006acc3aa6690b6b8a22495a1c2a` |
| `general-limu.webp` | `27d6947a244bc7a41375635d04571bbdaeb7728573aee79f3b88c7f785443caa` |
| `general-sunbin.webp` | `882ab5368d5347438641c23c0e1d52221160f2841228e6a00dab8494aaf5bf54` |
| `hero-banner.webp` | `e434c794586b18f0220099ea7fe22c848224a9ce0229998d9fcdc73b0865b513` |

## Fallback pack contents

Decompressing the actual pack and reading its length-prefixed manifest gives the following embedded files. Sizes are uncompressed payload lengths and exclude the manifest.

| Pack member | Bytes |
| --- | ---: |
| `kaykit/rogue_texture.png` | 15026 |
| `kaykit/Rogue.glb` | 409188 |
| `kaykit/Rig_Medium_General.glb` | 458784 |
| `kaykit/Rig_Medium_MovementBasic.glb` | 480176 |

The packer retains `Idle_A`, `Throw`, `Running_A`, `Walking_A` and `Walking_B` from the animation banks. Construction meshes, procedural CanvasTextures and synthesized Web Audio effects are generated by project code.

## Original PWA seal icons

The dark-gold lacquer seal is 100% original workspace-authored vector geometry. The generator defines the border, battlements and flame with its own rectangles and polygons. It writes the SVG and rasterizes the same geometry into antialiased PNGs using Pillow. No third-party artwork, font, stock image or generation service was used. Pillow is a generation-time tool and does not ship in the web runtime.

| File | Dimensions | Bytes |
| --- | --- | ---: |
| `public/icons/favicon.svg` | 64 x 64 viewBox | 1004 |
| `public/icons/icon-192.png` | 192 x 192 | 10557 |
| `public/icons/icon-512.png` | 512 x 512 | 26881 |

[Icon generator](scripts/generate-seal-icons.py)

[Repository credits](CREDITS.md) · [Player-facing credits](public/credits.txt) · [Source-kit attributions](assets-src/models/CREDITS.txt)


## Complete distribution scope

The production build takes `index.html`, app TypeScript and CSS, campaign data, the shell and cache implementation, the manifest, and hosting rules from this workspace. Generated JavaScript includes the workspace app and the audited MIT and Apache-2.0 runtime components above. `sw.js` is emitted from the checked-in worker with the build's chunk URLs inserted. Distribution also includes the two upstream license notices and workspace credits. The model pack, five media assets, and three icons account for every other shipped file. All nine were reproduced byte-for-byte on the verification host, including the icons generated with Pillow 10.4.0. The [release checklist](docs/quality/RELEASE_CHECKLIST.md) lists all 22 output paths and byte lengths.
