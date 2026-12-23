# Feature inventory

Runtime checks were made on the live site, https://chennai-drive.vercel.app/. "Recording" is a file in `source-footage/selected/`.

| Feature | Description | Code | Runtime result | Recording | Time in trailer | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Driving with physics and collisions | Cars and bikes on Marina roads | `src/game/engine.ts` | Verified, collisions logged per frame | hookOrbit, weave | 0–4 s, 12–16 s | Included |
| Chennai landmarks | Central, Egmore, Parthasarathy Temple, High Court and others | `src/game/city-stream.ts` | Verified, 24 of 24 scouted places loaded | central, egmore | 4–12 s | Included |
| City map with place search | 14,893 places, "Go there now" | `src/game/engine.ts` (`travel`) | Verified, count read in the live search box | mapSlow | 16–20 s | Included as "14,000+ places" |
| Ten vehicles | Four cars, three motorcycles, scooter, bicycle, auto | `src/game/engine.ts` (`select`) | Verified, all ten selected by key | vehiclesSlow | 20–26 s | Included; the vehicle section shows four of ten |
| Six cameras | Chase, Wide, First person, Low, Cinematic, Overhead | `src/game/camera-rig.ts:3` | Verified, all six cycled | none | none | Left out of the slower cut |
| Four times of day | Early morning, midday, golden hour, night | `src/game/coastal-light.ts` (`setTime`) | Verified | daynightSlow | 26–30 s | Included; three of four are shown |
| Runs in the browser | WebGPU, no install | `src/game/engine.ts` | Verified | none | 36–40 s | Included as end card text |
| Live HUD and minimap | Speed, area, minimap | `src/game/engine.ts` | Verified | weave | 12–16 s | Shown, not titled |
| Traffic and pedestrians | Buses, autos, cars, people | `src/game/live-traffic.ts`, `src/game/pedestrians.ts` | Verified | most clips | throughout | Shown, not titled |
| Tamil and English signs | Station and shop boards | `src/game/city-stream.ts` | Verified | egmore | 8–12 s | Shown, not titled |
| Auto drive | Follows the road by itself | `src/game/engine.ts:359` | Verified | none | none | Left out, needs explanation |
| Routes on the map | "Set a route" | map panel | Control seen, not tested | none | none | Left out |
| Phone and tablet play | Touch controls | not tested | Not verified | none | none | Left out |
