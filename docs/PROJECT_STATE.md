# Project state

## Current milestone

Citywide play: realistic Chennai people and traffic, 40 landmarks, instant travel to any mapped place, and automatic Vercel deploys from `main`.

## Completed

- Static Next.js app, Three.js WebGPU with WebGL 2 fallback, Rapier collision, 3,898 streamed city tiles, worker meshing and shader facades.
- Ten-machine garage (cars first, auto last), six cameras, boost, horn, lights, photo mode, autopilot, gamepad, touch and synthesised sound.
- Skinned driver and riders with reach-solved hands and feet. Crowds use baked walk cycles: trousers, veshti and sari.
- Traffic: Tamil Nadu bus, auto with driver and passenger, commuter motorcycle, scooter, van, coach and cars.
- Landmarks built in the tile worker, with bilingual name boards. Chennai Central has its clock tower, sheds and trains.
- Launch trailer: "Watch trailer" on the garage screen (`src/ui/trailer.tsx`, `public/media/`), landscape or vertical by screen shape. Sources are in `marketing/trailer/`.
- Map with 14,900 places plus street search. A pick travels straight to the entrance, or to open ground beside parks and beaches. "Set a route" gives turn cues.

## Important paths

- `src/world/landmarks.ts` (data, popular places, aliases), `landmark-mesh.ts` (shapes), `visits.json` (arrival spots from `tools/world/visits.mjs`), `arrival.ts`, `atlas.ts`.
- `src/game/people.ts` and `rider.ts` (figures), `garage.ts`, `city-vehicles.ts`, `city-traffic.ts`, `pedestrians.ts`.
- `tools/world/`: `places.py`, `vehicles.mjs`, `assets/build.mjs`, `bundle.mjs`. Deployment: `.github/workflows/ci.yml`, `vercel.json`, [DEPLOYMENT.md](DEPLOYMENT.md).
- Checks: `tests/shots.mjs` (fixed cameras) and `tests/profile.mjs` (scripted drive).

## Last checks

Lint, typecheck, build, 21 Vitest and 5 hardware Playwright tests pass (2026-12-23). High at 1080p on the RTX 4060 Laptop GPU: 60 FPS average, 59.5 FPS 1% low over 40 s at Marina. The pilot stood still for 46% of that run, so dense inner-city streets still need a profile. All 39 landmark entrances resolve, and 16 varied places were checked by screenshot.

## Next three tasks

1. Check the trailer and vehicle loading in Firefox, Safari and on a real phone.
2. Architecture density: compound walls, recessed shopfronts and finer landmark detail.
3. Pedestrian crossings, turning traffic wheels, a second shadow cascade.

## Blockers

- `pnpm` is not on PATH, and Playwright's pinned browser is not installed. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to a cached headless shell. System Chrome gets no GPU in headless mode here.
- Landmark shapes are estimates from general knowledge, not surveys. Positions and footprints are mapped.
