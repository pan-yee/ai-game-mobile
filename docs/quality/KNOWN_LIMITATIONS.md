# Known limitations

- The stock check covers all 50 stages with Bai Qi and Chapter 1 with Sun Bin and Li Mu. Seeds vary by stage and route. The two alternate generals use a scripted manual opening and then autobattle. Human difficulty and device storage remain open.
- The trace localizes reproduced Edge Vulkan frame gaps to the GPU presentation path. Driver-level timing and allocations, sustained device frame pacing and longer retention trends remain unmeasured.
- HUD and world-label checks use 844 ? 390 landscape and 390 ? 844 portrait emulation, with manual battle and two zoom settings. Physical touch, safe areas, screen readers, measured contrast, cold load and thermals remain open.
- The v3.0.2 worker upgrades from v3.0.1 in production-built bundles on localhost. Production CDN evidence covers the previously deployed v3.0.1 target. Physical install UI, iOS standalone, storage eviction and the deployed v3.0.2 update remain open.
- Trusted desktop input unlocked the AudioSystem and exercised mute, resume and the BGM volume slider. Physical-device autoplay, listening and mix acceptance remain open.
- The Windows Edge-App Portable Launcher requires Node.js 22 or newer and locally installed Edge. Saves live in its dedicated Edge profile and are tied to the loopback origin and port. A signed, standalone Electron or Tauri installer is an optional separate release target.
