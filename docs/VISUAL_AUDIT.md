# Visual audit

`CHENNAI_GPU=hardware node tests/shots.mjs <dir> [names]` captures fixed cameras. Images stay local under `test-results/`: `baseline/` is before the overhaul and `pass4/` is current. `film/`, `low/` and `webgl/` hold preset and fallback checks. Both references were rendered for comparison: Bike NYC's aerial loading view and Slop New York at street level.

Subjective scores for the Marina district, out of 10:

| Category | Before | Now | Main deficiency |
| --- | --- | --- | --- |
| Geographical authenticity | 6 | 7 | Most building heights are inferred. Named landmarks other than the lighthouse are generic. |
| Building architecture | 2 | 6 | Openings are drawn in the shader, not recessed. No compound walls. Shop interiors are abstract. |
| Road quality | 3 | 7 | Flat junction polygons, no gutters or manholes. Side roads have no shoulders. |
| Material realism | 3 | 6 | Fully procedural. No scanned textures or normal maps outside the sea. |
| Lighting and shadows | 4 | 7 | One shadow cascade, so far shadows vanish. Street lamps are decals, not lights. |
| Vegetation and detail | 1 | 7 | Two tree species. Open ground lacks grass, walls and litter. |
| Vehicle animation | 4 | 6 | Traffic wheels do not turn. Player suspension is a simple spring. |
| Camera smoothness | 5 | 8 | Measured 11 mm worst-case displacement change. Needs hands-on review. |
| Traffic and pedestrians | 3 | 6 | People cross side streets without looking and share two body shapes. |
| Rendering stability | 6 | 7 | Leaf edges shimmer slightly. Detail rings switch without a cross-fade. |
| World streaming | 6 | 7 | No blend when a tile gains street detail. |
| Overall immersion | 3 | 7 | No audio. |

The 8/10 target is met only for the camera. Bike NYC remains clearly ahead in architectural density and material detail, so parity is not claimed.
