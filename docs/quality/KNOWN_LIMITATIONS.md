# Known limitations

- The bot's 25,000 starting gold enables broad command coverage and accelerates victories. It does not establish ordinary progression balance or universal navigation correctness.
- Finite-state and water checks cover sampled game entities, positions and ticks. The dirty-reset test checks simulation state. The one-stage WebGL smoke tracks live objects via API calls and does not measure memory retained by the JS heap, GPU driver or detached listeners.
- Audio cap evidence comes from a mocked Web Audio context. Real autoplay, BGM looping, output peaks and device acoustic quality remain open.
- Visual inspection covered Stage 1 in desktop Chrome at an emulated mobile viewport and DPR. Real Android/iOS GPU thermals, touch feel, safe areas and landscape remain unverified.
- A Three.js chunk warning remains. The benchmark captures are short and host-specific. Static mutable media URLs currently coexist with an immutable asset cache rule.
- Music and promotional artwork retain commercial provenance gaps. The static web build has no PWA manifest/service worker or native Windows package.
