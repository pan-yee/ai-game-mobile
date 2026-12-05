# Known limitations

- The stock test covers three early stages with one seed each. Ten wider campaign fixtures use 25,000 gold for command coverage. Full campaign balance and physical device storage remain open.
- The 15-restart browser smoke bounds sampled Three.js and CSS2D counts in one renderer. Long-session JS heap, GPU driver allocations and detached listener sampling remain open.
- The stock CPU benchmark runs 80 timed ticks per population. Three.js downloads after initial Lobby paint or on Start, and first battle still pays for renderer initialization. Physical-device cold-load, frame pacing and thermal limits remain open.
- The first-run and zoom captures cover emulated portrait on a desktop Vulkan GPU. Physical touch, safe areas, landscape, shorter viewports, and all-chapter art review remain open.
- Local Chromium verified PWA installability and offline battle launch after cache activation. First setup requires a connection. Native install UI, iOS standalone, storage eviction and real CDN update behavior remain open.
- Edge decodes the original stereo soundtrack and the generated WebPs from production cache. Physical-device autoplay, in-game mix and loop listening acceptance remain open. Native Windows `.exe` packaging and signing are a separate target.
