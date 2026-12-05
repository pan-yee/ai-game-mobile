# Release checklist

**Sprint 5.** The published 3.0.1 web bundle and fresh production build were checked on the release branch. Physical Android and iOS acceptance remains open.

- [x] Passed 136 Vitest tests across six files, including the unfunded Chapter 1 test. TypeScript and Vite built without chunk-size warnings. [Test report](TEST_REPORT.md)
- [x] Audited all 22 dist paths and the canonical root on HTTPS. The 21 public artifacts return 200 with matching bytes and MIME types when HTML is requested at the root route. /index.html returns 308 to / with no-cache. /_headers is consumed as configuration and the direct URL returns the SPA fallback. All explicit cache rules match, including the binary model pack. Icons, credits and licenses use the host default policy. [HTTP evidence](sprint5-evidence/hosted-http.json)
- [x] A fresh Edge profile activated the worker on both origins and rendered a battle after an offline reload. Earlier local Chromium checks covered manifest installability and original media decodes. [Local browser](sprint5-evidence/local-browser.json) | [Hosted browser](sprint5-evidence/hosted-browser.json)
- [x] Inspected chapter and closeup captures, a manual landscape battle and Settings. Qualified visual signoff records the status-strip overflow and projected pad-label occlusion. [Visual report](VISUAL_REPORT.md)
- [x] Audited the commercial media provenance and runtime notices in the unchanged web artifact. [Asset audit](../../THIRD_PARTY_LICENSES.md)
- [x] Built and verified the Windows Edge-App Portable Launcher with Node.js and installed Edge. The package contains the fresh web bundle, a loopback server, the batch entry point, README and license notices. All three loopback probes returned HTTP 200. A test-only DevTools close ended the launcher with exit code 0 and released the port. Output is ignored by Git at release/zhanguo-3d-win-portable/. [Windows evidence](sprint5-evidence/windows-portable.json)
- [ ] Verify install UI, standalone and offline behavior on physical Android and iOS. Measure cold load, touch, accessibility, frame pacing and thermals.
- [ ] Verify cross-version worker replacement on the next authorized deployment.
- [ ] Verify a signed standalone Electron or Tauri installer if that optional target is selected.

## Production output inventory

| Dist path | Bytes |
| --- | ---: |
| `_headers` | 230 |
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
| `credits.txt` | 1,394 |
| `icons/favicon.svg` | 1,018 |
| `icons/icon-192.png` | 10,557 |
| `icons/icon-512.png` | 26,881 |
| `index.html` | 34,538 |
| `licenses/three-MIT.txt` | 1,102 |
| `licenses/wardspire-Apache-2.0.txt` | 11,539 |
| `manifest.webmanifest` | 401 |
| `sw.js` | 2,746 |
| **Total, 22 files** | **2,308,728** |
