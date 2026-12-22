# Project state

## Current milestone

The Marina Beach / Kamarajar Salai reference district has had its first full visual and motion overhaul (M0–M8 first pass). Quality is not yet at the 8/10 target. See [VISUAL_AUDIT.md](VISUAL_AUDIT.md).

## Completed

- Static Next.js app, Three.js WebGPU with WebGL 2 fallback, Rapier collision, city map, routing and optional live speeds.
- 3,898 projected city tiles plus an enriched 2 km Marina window: Microsoft footprints, kerbs, planting, lighthouse, signals, crossings, bus stops and beach props.
- Worker tile meshing, shader facades with nearby trim, Tamil/English shop signs, kerbs, markings, lamps, utility lines, palms, broadleaf trees, sand and animated sea.
- Morning, midday, golden and night presets. Low, Standard, High and Film quality with adaptive resolution.
- Spring chase camera, hood view (C), drag to look, body pitch and roll, steered wheels.
- Instanced left-hand traffic that obeys mapped signals, and pedestrians whose stride follows distance walked.

## Important paths

- `src/world/tile-mesh.ts` builds geometry. `src/game/city-materials.ts` holds shaders. `src/game/city-render.ts` assembles tiles.
- `src/game/{city-traffic,pedestrians,street-graph,street-models}.ts` run street life. `camera-rig.ts`, `quality.ts` and `coastal-light.ts` cover presentation.
- World rebuild: `tools/world/generate-drive-world.py`, then `tools/world/marina.py`.
- Checks: `tests/shots.mjs` (fixed cameras) and `tests/profile.mjs` (scripted drive). [Results](PERFORMANCE.md).

## Last checks

Lint, typecheck, production build, 14 Vitest tests and 4 hardware Playwright tests pass. High holds 60 FPS at 1080p on the RTX 4060 Laptop GPU.

## Next three tasks

1. Architecture density: compound walls and gates, recessed shopfronts, scanned plaster and asphalt textures, and Marina landmark models.
2. Cross-fade detail rings, add a second shadow cascade and turn traffic wheels.
3. Pedestrian crossing behaviour, more body variety and ambient audio. Then extend `marina.py` enrichment to Mylapore and Santhome.

## Blockers

- `pnpm` is not on PATH, and Playwright's pinned browser is not installed. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to a cached headless shell. System Chrome gets no GPU in headless mode here.
- Mapillary needs API access, and Wikimedia limits bulk retrieval.
