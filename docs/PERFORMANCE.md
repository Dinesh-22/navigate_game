# Performance

`CHENNAI_GPU=hardware node tests/profile.mjs` drives a lane-following test pilot from Marina spawn for 120 s after an 8 s warm-up, against a static server of `out/`. External requests are blocked and adaptive resolution is off. `CHENNAI_QUALITY` and `PROFILE_SECONDS` override the preset and duration.

Machine: RTX 4060 Laptop GPU, Linux, Chrome headless shell 159, WebGPU, production build, 1920 × 1080. Frame rate is capped by 60 Hz vsync, so these numbers show the target being held and not the available headroom.

| Run (22 Dec 2026) | Avg FPS | 1% low | Median | p95 | p99 | CPU mean | Draws (peak) | Triangles |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Before overhaul, 30 s, blocked route | 60.0 | 59.5 | 16.7 ms | 16.8 ms | 16.8 ms | 6.0 ms | 339 | 0.19 M |
| High, 120 s | 60.0 | 55.7 | 16.7 ms | 16.8 ms | 16.8 ms | 7.5 ms | 266 | 2.5 M |
| High, 40 s | 59.9 | 53.0 | 16.7 ms | 16.7 ms | 16.8 ms | 8.4 ms | 264 | 2.3 M |
| Film, 30 s (2400 × 1350 internal) | 60.0 | 59.5 | 16.7 ms | 16.8 ms | 16.8 ms | 9.9 ms | 371 | 2.9 M |

The 120 s run covered 713 m with no collisions, one long main-thread task and up to 24 tiles. The worst frame-to-frame change in camera displacement was 11 mm. Garage was ready in 2.0–4.9 s from a local server.

Not measured: GPU frame time, uncapped frame rate, cold network loading, sustained memory over long sessions (the browser's heap figure is coarsely bucketed), other GPUs, and WebGL 2 pacing.
