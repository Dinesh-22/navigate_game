---
name: chennai-game-development
description: Develop and optimize Chennai Drive, a browser-based Chennai open-world game using Next.js App Router, TypeScript, Three.js WebGPURenderer, WebGL2 fallback and real-world geospatial data. Use for game initialization, procedural city generation, world streaming, vehicle physics, camera/input, shaders, visual quality, gameplay testing and rendering performance. Load only relevant technical references; do not invoke for unrelated repository edits.
---

# Chennai game development

## Work efficiently
Follow the [repository instructions](../../../AGENTS.md) and start from the [project checkpoint](../../../docs/PROJECT_STATE.md). Choose one playable outcome and open the reference relevant to that work.

- [Engine and rendering](references/engine.md) covers the game shell, rendering, controls, vehicle handling and profiling.
- [Chennai world pipeline](references/world.md) covers geography, import, projection, city generation, streaming and art direction.
- [Delivery and verification](references/delivery.md) covers milestone gates, tests, performance measurement and release.

## Bootstrap if repository is empty
Initialize Next.js App Router with strict TypeScript and one package manager; add Three.js and compatible types, then only dependencies needed for the current slice. Use a client-only game entry and imperative engine. Set up scripts and a deterministic fixture before downloading real city data. Implement `/play` with loading, error, pause and controls states. Prefer static hosting; do not add server APIs or a database without a concrete requirement.

## Milestone order
1. Playable fixture with car and motorcycle selection, keyboard driving, chase camera, collision, reset, minimal HUD and renderer fallback.
2. Real Marina slice: bounded, licensed OSM snapshot; coast, connected road graph, buildings, street furniture, landmark proxies and visible attribution.
3. Streaming: tiles, LOD, caching, worker decoding, cleanup and stable frame times; then expand along Chennai's connected road corridors.
4. Polish the lighting, local architecture, Tamil/English signage, audio, minimap and accessibility.
5. Optional: left-hand NPC traffic, pedestrians, day/night, weather, missions. Add individually only after baseline performance passes.

## Build and verify
Implement the smallest end-to-end change. Use deterministic random seeds, SI units, explicit ownership/disposal and typed module boundaries. Add regression tests for logic and a browser smoke test for gameplay changes. Capture one or two representative screenshots for visual changes. Measure frame timing on a fixed route before and after performance work; distinguish software-rendered CI from real GPU tests. If blocked, record exact failing command, relevant error and next action in project state. Finish with actual results, not aspirational claims.
