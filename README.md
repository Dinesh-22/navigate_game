<div align="center">

# Chennai Drive

**Drive the real streets of Chennai, right in your browser.**

[![CI and deploy](https://github.com/Dinesh-22/navigate_game/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Dinesh-22/navigate_game/actions/workflows/ci.yml)

[**▶ Play now**](https://chennai-drive.vercel.app/) · [**Watch the trailer**](https://chennai-drive.vercel.app/media/trailer.mp4)

<a href="https://chennai-drive.vercel.app/"><img src="docs/screenshots/marina.jpg" alt="A red muscle car on Kamarajar Promenade beside Marina Beach at golden hour" width="900"></a>

</div>

Chennai Drive is a browser-based driving game on real Chennai streets. Choose from ten machines, from an electric GT to an auto, then open the city map and pick any of about 15,000 places to go straight there. There is nothing to install and no account to create.

## Screenshots

| | |
| --- | --- |
| ![An auto outside Chennai Central station](docs/screenshots/central.jpg) | ![A motorcycle in front of Kapaleeshwarar Temple](docs/screenshots/temple.jpg) |
| **Chennai Central** in an auto | **Kapaleeshwarar Temple**, Mylapore |
| ![An electric GT on the promenade at night](docs/screenshots/night.jpg) | ![The Chennai city map with place search](docs/screenshots/map.jpg) |
| **Night drive** on Kamarajar Promenade | **City map** with place and street search |

![The garage, with ten vehicles to choose from](docs/screenshots/garage.jpg)

All screenshots were taken in the game.

## Features

- **Real city:** streets, buildings and places from OpenStreetMap, with signs in Tamil and English.
- **40 modelled landmarks:** including Chennai Central, Egmore, Kapaleeshwarar Temple, the High Court and Chepauk stadium.
- **Ten machines:** cars, motorcycles, a scooter, a bicycle and an auto.
- **Living streets:** left-hand traffic with buses, autos and two-wheelers, plus pedestrians.
- **Go anywhere:** jump straight to a place, or set a route and follow turn cues.
- **Your view:** six cameras, four times of day, photo mode and auto drive.
- **Any controls:** keyboard, gamepad or touch.

## Built with

Next.js static export, React, TypeScript, Three.js (WebGPU with a WebGL 2 fallback) and Rapier physics. There is no backend.

## Run locally

Use Node.js 22.12 or newer and the pnpm version pinned in `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open <http://localhost:3000>. Add `?renderer=webgl` to force WebGL 2.

## Controls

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

## Documentation

- [Project checkpoint](docs/PROJECT_STATE.md): current coverage and checks
- [Deploying to Vercel](docs/DEPLOYMENT.md): setup, releases and rollback
- [Asset licences and credits](docs/ASSET_LICENSES.md) and the [Chennai source catalog](docs/CHENNAI_DATA.md)
- [Launch trailer project](marketing/trailer/documentation/PRODUCTION_DECISIONS.md)

## Credits

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL). Contains Microsoft building footprints, modified Copernicus Sentinel data (2026) and © ESA WorldCover 2021 (CC BY 4.0). Vehicle and people models are by Tevy (CC0) and five Sketchfab authors (CC BY 4.0), all credited in [asset licences](docs/ASSET_LICENSES.md).
