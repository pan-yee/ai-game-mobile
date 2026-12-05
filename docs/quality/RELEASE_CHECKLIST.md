# Release checklist

**Web and PWA status.** The local production artifact passed build, browser installability inspection and offline battle launch. Public commercial release remains pending hosted checks and physical-device acceptance. Native Windows packaging remains a separate release target.

- [x] Ran `npm.cmd test` on `release/commercial-polish-v1` with 135/135 passing. `npm.cmd run build` passed TypeScript and Vite without chunk-size warnings.
- [x] Verified manifest, icons, worker, offline battle reload, media cache hashes, WebP dimensions, MP3 decode and muted playback in Edge. The PCM splice was checked after decode. Physical-device listening remains open.
- [x] Verified the immediate Start path, idle scene fetch and first-run portrait overlay priority. Completed 15 Vulkan restarts across five biomes and weather modes. One intermediate run hit the Stage 33 geometry ceiling. The final run passed the same ceiling.
- [x] Checked host rules for shell, worker and manifest revalidation. Media uses one-hour revalidation with the 3.0.1 release query. Bump the media version and worker cache name for subsequent releases.
- [x] Compared the shipped notices byte-for-byte with the runtime licenses and checked all 22 production paths against the expected shell, chunks and public files. The production playtest hook remains compiled into app JS.
- [x] Cleared all five replacement files as original workspace-authored media and checked the provenance of all 22 dist files. [Asset audit](../../THIRD_PARTY_LICENSES.md)
- [ ] Verify HTTPS, the model-pack MIME response, final CDN cache headers and old-to-new worker activation on staging. Vite preview serves its own headers locally.
- [ ] Verify install UI, standalone and offline behavior on physical Android and iOS. Measure cold-load, touch, accessibility, frame pacing and thermals.
- [ ] Define and verify native Windows installer and signing if that product is selected.

## Production output inventory

| Dist path | Bytes |
| --- | ---: |
| `_headers` | 216 |
| `assets/bgm-warring-states.mp3` | 480,443 |
| `assets/general-baiqi.webp` | 28,692 |
| `assets/general-limu.webp` | 30,538 |
| `assets/general-sunbin.webp` | 29,118 |
| `assets/hero-banner.webp` | 93,836 |
| `assets/index-BnyZbJeB.js` | 258,202 |
| `assets/index-CLPfarWW.css` | 49,161 |
| `assets/scene3d-De-aTWvW.js` | 108,699 |
| `assets/three-addons-CDjG7fFb.js` | 6,235 |
| `assets/three-BmiAn5G9.js` | 200,639 |
| `assets/three-webgl-DWsTHPzU.js` | 322,054 |
| `assets/zhanguo-pack.zgz` | 611,464 |
| `credits.txt` | 1,377 |
| `icons/favicon.svg` | 1,004 |
| `icons/icon-192.png` | 10,557 |
| `icons/icon-512.png` | 26,881 |
| `index.html` | 33,926 |
| `licenses/three-MIT.txt` | 1,081 |
| `licenses/wardspire-Apache-2.0.txt` | 11,539 |
| `manifest.webmanifest` | 387 |
| `sw.js` | 2,679 |
| **Total, 22 files** | **2,308,728** |
