# Release checklist

**Web and PWA status.** The local production artifact passed build, browser installability inspection and offline battle launch. Public commercial release remains pending commercial rights, hosted checks and physical-device acceptance. Native Windows packaging remains a separate release target.

- [x] Ran `npm.cmd test` on `release/commercial-polish-v1` with 135/135 passing. `npm.cmd run build` passed TypeScript and Vite without chunk-size warnings.
- [x] Verified manifest, original icons, active worker, precache and offline reload into a battle on production preview.
- [x] Verified the immediate Start path, idle scene fetch and first-run portrait overlay priority. Completed 15 Vulkan restarts across five biomes and weather modes.
- [x] Checked host rules for shell, worker and manifest revalidation. Media uses one-hour revalidation with the release query. Bump the media version and worker cache name for subsequent releases.
- [x] Carried forward the Sprint 2 runtime license notices and scanned the new dist inventory for unexpected file types. The production playtest hook remains compiled into app JS.
- [ ] Confirm commercial rights for the BGM and four WebPs. [Asset audit](../../THIRD_PARTY_LICENSES.md)
- [ ] Verify HTTPS, the model-pack MIME response, final CDN cache headers and old-to-new worker activation on staging. Vite preview serves its own headers locally.
- [ ] Verify install UI, standalone and offline behavior on physical Android and iOS. Measure cold-load, touch, accessibility, frame pacing and thermals.
- [ ] Define and verify native Windows installer and signing if that product is selected.

## Production output inventory

| Dist path | Bytes |
| --- | ---: |
| `_headers` | 216 |
| `assets/bgm-warring-states.mp3` | 480,716 |
| `assets/general-baiqi.webp` | 14,390 |
| `assets/general-limu.webp` | 22,272 |
| `assets/general-sunbin.webp` | 22,318 |
| `assets/hero-banner.webp` | 118,286 |
| `assets/index-CCJGJwEe.css` | 49,161 |
| `assets/index-D8T2Z6VL.js` | 258,202 |
| `assets/scene3d-Grk5mHCc.js` | 108,055 |
| `assets/three-addons-CDjG7fFb.js` | 6,235 |
| `assets/three-BmiAn5G9.js` | 200,639 |
| `assets/three-webgl-DWsTHPzU.js` | 322,054 |
| `assets/zhanguo-pack.zgz` | 611,464 |
| `credits.txt` | 1,037 |
| `icons/favicon.svg` | 1,004 |
| `icons/icon-192.png` | 10,557 |
| `icons/icon-512.png` | 26,881 |
| `index.html` | 33,926 |
| `licenses/three-MIT.txt` | 1,081 |
| `licenses/wardspire-Apache-2.0.txt` | 11,539 |
| `manifest.webmanifest` | 387 |
| `sw.js` | 2,679 |
| **Total, 22 files** | **2,303,099** |
