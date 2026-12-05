# Known limitations

- The stock campaign test covers Stages 1?20 with one seed per stage, Bai Qi and default autobattle. The wider command-coverage fixtures use 25,000 gold. Stages 21?50, other stock routes, human balance and device storage remain open.
- The Sprint 6 Vulkan suite samples one steady Stage 1 minute and one minute with five warm chapter switches. Cold first visits still generate stage-specific meshes. Long frame gaps remain outside the first switch frames. GPU driver allocations and longer retention trends remain open.
- HUD and world-label checks use 844 ? 390 landscape and 390 ? 844 portrait emulation, with manual battle and two zoom settings. Physical touch, safe areas, screen readers, measured contrast, cold load and thermals remain open.
- Production CDN verification covers the deployed 3.0.1 build. Cloudflare Pages redirects /index.html to / and consumes _headers as configuration. First PWA setup requires a connection. Physical install UI, iOS standalone, storage eviction and cross-version worker updates remain open.
- Trusted desktop input unlocked the AudioSystem and exercised mute, resume and the BGM volume slider. Physical-device autoplay, listening and mix acceptance remain open.
- The Windows Edge-App Portable Launcher requires Node.js 22 or newer and locally installed Edge. Saves live in its dedicated Edge profile and are tied to the loopback origin and port. A signed, standalone Electron or Tauri installer is an optional separate release target.
