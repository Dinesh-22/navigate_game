# Architecture decisions

## Playable fixture before the OSM import

The first `/play` release uses a seeded procedural coastal route with static collider footprints. This gives driving, camera and renderer tests a reproducible scene. Chennai road geometry, OpenStreetMap attribution and tile streaming belong to subsequent map milestones.

## Browser rendering and arcade physics

React owns the screen states and a sampled HUD. The Three.js engine owns the scene and fixed 60 Hz simulation. Rapier sweeps the vehicle collider through simplified static geometry, while engine code controls acceleration, steering and motorcycle lean. Both renderer backends use the same TSL materials. Static export keeps deployment portable.

## Citywide offline source library

Use the Greater Chennai Corporation polygon and a context buffer for acquisition. OpenStreetMap supplies the primary road topology. Keep supplementary buildings, satellite imagery and reference photos in separate offline layers with their original provenance. The game should consume bounded generated tiles and approved assets from this library.
