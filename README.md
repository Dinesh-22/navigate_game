# Madras Drive

Madras Drive is a browser-based driving game on real Chennai streets. Drive a car or motorcycle, start in six neighborhoods, and set a destination on the Chennai map. See the [project checkpoint](docs/PROJECT_STATE.md) for current coverage and checks.

The [Chennai source catalog](docs/CHENNAI_DATA.md) lists the citywide map, satellite, photos and model files collected for the real-world engine.

## Run locally

Use Node.js 22.12 or newer and the pnpm version pinned in `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open `/play` on the local server. Use WASD or the arrow keys to drive, Space to brake, R to restart, and Escape to pause. Add `?renderer=webgl` to force WebGL 2.

Press M for the city map. Click a destination or select a neighborhood to see a route and turn cues on the minimap. On the garage screen, choose a starting neighborhood and daylight or evening lighting.

## City data and live traffic

Generate the lightweight browser files from the local source library after installing the Node dependencies and `osmium-tool`. The generator uses Python 3 with NumPy, Pillow, pyproj, Rasterio, and Shapely.

```sh
python3 tools/world/generate-drive-world.py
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

For frame timing, serve the export with `pnpm exec sirv out --host 127.0.0.1 --port 4173`. In a second terminal, run `node tests/profile.mjs auto` or `node tests/profile.mjs webgl`. The profile uses a 1440 × 900 viewport, a five-second warm-up and a one-minute drive. On an appropriate Linux desktop, set `MADRAS_GPU=hardware MADRAS_HEADED=1` to use the Vulkan hardware path and check the reported adapter.
