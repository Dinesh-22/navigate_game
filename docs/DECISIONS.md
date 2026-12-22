# Architecture decisions

## Playable fixture before the OSM import

The first `/play` release uses a seeded procedural coastal route with static collider footprints. This gives driving, camera and renderer tests a reproducible scene. Chennai road geometry, OpenStreetMap attribution and tile streaming belong to subsequent map milestones.

## Browser rendering and arcade physics

React owns the screen states and a sampled HUD. The Three.js engine owns the scene and fixed 60 Hz simulation. Rapier sweeps the vehicle collider through simplified static geometry, while engine code controls acceleration, steering and motorcycle lean. Both renderer backends use the same TSL materials. Static export keeps deployment portable.

## Citywide offline source library

Use the Greater Chennai Corporation polygon and a context buffer for acquisition. OpenStreetMap supplies the primary road topology. Keep supplementary buildings, satellite imagery and reference photos in separate offline layers with their original provenance. The game should consume bounded generated tiles and approved assets from this library.

## Worker-built tiles and shader facades

`src/world/tile-mesh.ts` turns a tile into transferable buffers inside the tile worker, so the main thread only uploads. One TSL material draws windows, grilles, shutters, weathering and night lighting from wall-space coordinates. Real geometry is limited to silhouettes such as sunshades, balconies, parapets and tanks, and only for nearby tiles. The proportions in the mesher and `facadeMaterial` must be changed together.

## Measured data and estimates

Road alignment, footprints, lighthouse size, signals, crossings and bus stops are mapped. These are estimates: untagged building heights, the 9.6 m width of untagged one-way main carriageways at Marina, façades, shops, lamps, trees, beach stalls and boats. Tile buildings carry `heightSource` where known.

## Lighting presets and post-processing

Four presets drive sun, sky, fog, image-based light and exposure together through shared uniforms. High uses 4× MSAA and light bloom. Film adds half-resolution GTAO and supersampling. Temporal anti-aliasing was skipped because moving leaves and instanced traffic lack motion vectors. WebGL 2 renders directly without the post chain.

## Landmarks as parametric shapes in the tile worker

A dozen archetypes (station, palace, gopuram, church and so on) build 40 landmarks from one data row each. They reuse tile surfaces and materials, so streaming, shadows and disposal need no extra code. Mapped buildings and campus lanes inside a landmark's footprint are dropped. Footprints were fitted so that no main road crosses them.

## Arrival spots

Landmark arrivals are computed offline and checked in, because the nearest road is often behind the building. Other places use the nearest street within 40 m, then open ground beside the place.

## Openly licensed people and street vehicles

Hand-built figures did not look real. CC BY 4.0 models from Sketchfab, found through the Objaverse index, are optimised offline. The outputs stay out of git, and credits appear in the pause menu and ASSET_LICENSES.md.
