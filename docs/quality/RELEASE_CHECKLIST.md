# Release checklist

**Web status:** local static web artifact passed build and browser smoke and is suitable for controlled RC review. Public commercial signoff is pending. **PWA status:** browser build available, manifest and service worker absent, install and offline acceptance pending. **Native Windows status:** no `.exe`, installer or signing pipeline produced in this sprint.

- [x] Verified `release/commercial-polish-v1` and ran `npm.cmd test` (130/130) and `npm.cmd run build` (TypeScript passed).
- [x] Enumerated all 14 fresh `dist/` files including hidden entries. No source maps, temporary output, package manifests, dependency directories or standalone dev/test artifacts found.
- [x] Scanned emitted files and the inflated model pack for common API key/token/private-key patterns, email patterns, the provider request identifier field and source map directives. Zero matches. Checked the MP3 container tags and found no EXIF/XMP containers in the WebPs. This records scan scope and results, with no claim of exhaustive sensitive-data detection. The production playtest hook remains compiled into app JS.
- [x] Matched bundled runtime dependency to `npm.cmd ls --omit=dev --all`. Published Three.js MIT and Wardspire Apache-2.0 license copies alongside aligned credits.
- [x] Browser smoke covered local Vite preview and WebGL Stage 1 with pause/resume and 12 restart cycles.
- [ ] Confirm commercial use for the BGM and four WebPs. [Asset audit](../../THIRD_PARTY_LICENSES.md)
- [ ] Verify staging deployment, HTTPS, MIME/asset loads and actual cache headers. Static media paths are fixed and the project includes an immutable assets rule.
- [ ] Run physical Android/iOS device and accessibility acceptance. Verify PWA installation/offline behavior and native Windows packaging if those products are targeted.

| Dist path | Bytes |
| --- | ---: |
| `index.html` | 33823 |
| `_headers` | 129 |
| `credits.txt` | 1037 |
| `licenses/three-MIT.txt` | 1081 |
| `licenses/wardspire-Apache-2.0.txt` | 11539 |
| `assets/index-De_Po1os.css` | 48469 |
| `assets/index-DqwNpvDJ.js` | 368674 |
| `assets/three-DquGDTAg.js` | 519308 |
| `assets/bgm-warring-states.mp3` | 480716 |
| `assets/general-baiqi.webp` | 14390 |
| `assets/general-limu.webp` | 22272 |
| `assets/general-sunbin.webp` | 22318 |
| `assets/hero-banner.webp` | 118286 |
| `assets/zhanguo-pack.zgz` | 611464 |
| **Total** | **2253506** |
