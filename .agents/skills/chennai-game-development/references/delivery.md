# Delivery and verification

## Milestone gates
- Fixture passes when `/play` loads a visible canvas, both vehicles can be selected, and keyboard driving, braking, collisions, reset and camera follow work for each. Check pause, resume and remount with no unhandled console errors. Exercise forced WebGL2 and test native WebGPU when hardware is available.
- Marina: provenance manifest, visible attribution, real road shape/coast, connected route, plausible buildings, safe spawn, no obvious gaps or road/building intersections on chosen route. Distinguish placeholder art from real data.
- Streaming: cross at least 10 tile boundaries on a reproducible route, no missing colliders or duplicate objects, bounded resident tiles after backtracking, graceful network failure. Measure performance before expanding city.
- Polish: screenshot checks from street and coastal viewpoints, legible HUD, controls discoverable, quality settings functional, no broken loading or restart. No extra features until gate passes or user accepts documented tradeoff.

## Tests and commands
Use existing package scripts; create missing ones when needed: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:e2e`. Run focused unit tests for projection/inverse, deterministic generation, tile ownership, road graph connectivity, simulation timing, spawn safety, resource lifecycle. Use tiny synthetic fixtures plus bounded real snapshot tests. Avoid requiring internet for routine tests.
In Playwright, select each vehicle, wait for an explicit ready signal and simulate inputs. Assert displacement, heading, reset and the HUD for both vehicles, then check pause and route re-entry, console/page errors, fallback mode. Add screenshot checkpoints with fixed seed/time/camera; allow GPU variation instead of brittle exact pixel comparisons. Expose dev/test-only diagnostic hooks; do not ship intrusive debug UI. Use software rendering CI for functional smoke only; GPU feature/performance validation requires real supported hardware. Record skipped checks and reason.

## Performance protocol
Use a fixed seed, route, viewport, device, browser, backend and quality tier. Warm up before collecting 60 seconds of frame times; report median FPS, p95/p99 frame time, draw calls, visible triangles, tile count, initial transfer and resource counts if available. Compare before/after using same setup. Test at least one forced WebGL2 run and native WebGPU where available. Keep logs and screenshots in ignored artifacts directory; summarize numbers in project state. Do not invent FPS, GPU memory or load times; estimates must be labeled.

## Release and continuity
Use CI with frozen lockfile, lint, types, unit tests, static build and browser smoke. Cache dependencies, not stale world data; generate/version tile artifacts separately and validate manifest references. Deploy `out/` with HTTPS and correct MIME/cache headers for GLB, WASM and binary tiles; immutable hashed assets, short-cache manifest; configure host path and CORS if asset origin differs. No service worker until clear offline requirement; no SharedArrayBuffer unless host headers and compatibility are verified. Do not publish/deploy without user authorization.

Keep `docs/PROJECT_STATE.md` <= 60 lines: milestone; done; important paths; checks/results; next 3 tasks; blockers. Keep decisions append-only and brief (decision, rationale, tradeoff). At context reset start from checkpoint and git status, not whole history. Use lower reasoning for routine work when caller can select it, reserve higher effort for design or stubborn failures. Avoid exact model IDs unless verified in current CLI; Markdown cannot control model routing or hard token quotas.
