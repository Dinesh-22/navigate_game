# Chennai Drive

Chennai Drive is a browser-based driving game on real Chennai streets. Choose from ten machines, from an electric GT to an auto, then open the city map and pick any of about 15,000 places to go straight there. 40 landmarks have their own models, including Chennai Central, Egmore, Kapaleeshwarar Temple, the High Court and Chepauk stadium.

- [Project checkpoint](docs/PROJECT_STATE.md): current coverage and checks
- [Deploying to Vercel](docs/DEPLOYMENT.md): setup, releases and rollback
- [Asset licences and credits](docs/ASSET_LICENSES.md) and the [Chennai source catalog](docs/CHENNAI_DATA.md)

## Run locally

Use Node.js 22.12 or newer and the pnpm version pinned in `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open `/play` on the local server. Add `?renderer=webgl` to force WebGL 2.

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| WASD or arrows | Drive | C / V | Next or previous camera |
| Space | Brake | B | Look back |
| Shift | Boost | L / H | Lights, horn |
| 0–9 | Change vehicle | T | Time of day |
| M | City map | G | Auto drive |
| P | Photo mode | R / Esc | Restart, pause |

On the map, "Go there now" takes you to the place you pick. Switch to "Set a route" to drive there with turn cues instead. Gamepads and touch controls also work.

## City data and live traffic

Generate the lightweight browser files from the local source library after installing the Node dependencies and `osmium-tool`. The generator uses Python 3 with NumPy, Pillow, pyproj, Rasterio, and Shapely.

```sh
python3 tools/world/generate-drive-world.py
python3 tools/world/marina.py
python3 tools/world/places.py                                    # searchable places and street names
node tools/world/vehicles.mjs                                    # CC0 garage models
(cd tools/world/assets && npm install && node build.mjs)         # auto, bus, motorcycle and people
node --experimental-strip-types tools/world/visits.mjs           # arrival spots, after changing landmarks
```

The output goes to `public/world/generated/`. A checkout without the generated library opens the coastal driving fixture. Use `?fixture=1` to open it explicitly.

Run `pnpm traffic:local` in a separate terminal to enable the optional loopback relay. It caches recent MTC bus-derived road speeds from [reclaim.city](https://api.reclaim.city/docs/) and applies them to simulated vehicles on nearby matched roads. The city map shows the available observations as a traffic layer. Traffic continues with local simulation if the relay or feed is unavailable.

## Verify

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

The browser suite serves the static export and writes screenshots to `test-results/`. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to use an existing Chromium or Chrome installation.

For frame timing, serve the export with `pnpm exec sirv out --host 127.0.0.1 --port 4173`. In a second terminal, run `node tests/profile.mjs auto` or `node tests/profile.mjs webgl`. The profile uses a 1440 × 900 viewport, a five-second warm-up and a one-minute drive. On an appropriate Linux desktop, set `CHENNAI_GPU=hardware CHENNAI_HEADED=1` to use the Vulkan hardware path and check the reported adapter.
