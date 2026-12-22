# Project state

## Current milestone

The streaming Chennai build is playable, with six starting neighborhoods and an offline citywide source library. The procedural fixture remains available for regression tests and checkouts without generated world data.

## Completed

- Static Next.js app with a Three.js WebGPU/WebGL 2 engine, two vehicles, fixed-step Rapier collisions, chase camera and HUD.
- Downloaded and checked city and buffered OpenStreetMap extracts. Built an offline SVG map and downloaded a bounded PMTiles basemap.
- Acquired DataMeet boundaries, 15 Overture GeoParquet layers (14 populated), four Microsoft footprint tiles, Copernicus elevation, ESA land cover, and Sentinel-2 true-colour data.
- Cached all 160 Panoramax images returned by the area query, five curated Wikimedia originals, and 5,866 Commons geotags. Collected three levels of detail for each vehicle candidate and the MakeHuman base mesh and rig.
- Generated 3,898 projected city tiles, a whole-city map and a routing graph. Added a minimap, destination routing, turn cues, licensed player vehicles, and original simulated traffic informed by the supplied Chennai photos.
- Added an optional local relay for MTC bus-derived speed observations. Simulated vehicles use the observations where nearby roads match.

## Important paths

- [Chennai source catalog](CHENNAI_DATA.md) records coverage, licensing, and local commands.
- `data/raw/chennai/` holds ignored local downloads, preview maps, image credits and checksum inventory.
- `tools/world/` holds extraction, tile generation, imagery acquisition, and validation utilities.
- `src/game/`, `src/world/`, and `src/workers/` own streaming, driving, traffic and offline routing. Generated browser data lives under `public/world/generated/`.

## Last checks

- OSM publisher checksum matched and both extracts have zero missing way nodes. Verified PMTiles, Microsoft gzip shards, GeoParquet metadata and asset file signatures.
- Lint, TypeScript, static build, seven Vitest tests, and four hardware-browser Playwright tests passed. Verified routes between all six starting neighborhoods and rendered the city drive and full-map route in Chromium.
- Previous fixture baseline at 1440 × 900 on an RTX 4060 Laptop GPU was 144.9 median FPS and 7.0 ms p95 on both renderers.

## Next three tasks

1. Profile the streaming city on a repeatable drive and tune tile residency and traffic rendering.
2. Validate more flyovers and junctions against the city data, then refine traffic and collision behaviour.
3. Add distinctive Chennai landmarks, street-level materials and pedestrian assets.

## Blockers

Street imagery has partial spatial coverage. Wikimedia rate limits affect bulk image retrieval, and Mapillary needs API access. The licensed map and terrain data can support city-engine work now.
