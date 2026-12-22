# Chennai Drive — repository instructions

## Product and scope
Build Chennai Drive, an original, browser-first Chennai driving and exploration game. The first playable fixture includes a selectable car and motorcycle with distinct handling. Deliver a polished Marina Beach / Kamarajar Salai slice of roughly 2 × 2 km before expanding through data generation. Prioritize real street geometry, recognizable coastal scenery, Tamil/English signage and left-hand traffic. No backend, accounts, multiplayer or runtime AI in V1 unless requested.

Use [Bike NYC](https://bikenyc.netlify.app/) as a reference for browser-based street exploration. Aim for believable scale, detailed streetscapes, cohesive lighting and smooth camera motion. Create an original Chennai environment, vehicles, HUD and visual identity using original or appropriately licensed assets.

## Fixed architecture
- Next.js App Router, React, strict TypeScript, pnpm (use existing lockfile if present), CSS/Tailwind only as needed. Static export preferred; use client-side gameplay.
- Three.js WebGPURenderer with WebGL2 fallback; TSL for custom materials. Keep simulation and rendering outside React; React owns menus/HUD/settings. Rapier for physics when the first driving slice requires it.
- Offline OpenStreetMap extraction and deterministic city generation; projected metre coordinates, tiled data, workers for decoding, GLB/shared assets. No live map API calls per frame.
- Vitest for pure logic; Playwright for browser smoke/visual checks; ESLint, typecheck, production build. Pin compatible dependencies with lockfile; verify installed APIs rather than guessing.
- Use the [Chennai game-development skill](.agents/skills/chennai-game-development/SKILL.md) for game-specific engineering. Open only the technical reference relevant to the task.

## Token and execution policy (mandatory)
1. Start with `git status --short`, root package manifest and `docs/PROJECT_STATE.md` if present. Use `rg --files` scoped to the task; never dump the entire repository.
2. For simple fixes, skip formal planning. For larger work, choose one vertical slice and state at most 3-5 steps. Implement directly in files; never print whole source files or long progress logs in chat.
3. Read targeted symbols and small line ranges. Exclude `.git`, `.next`, `node_modules`, `out`, caches, raw/generated GIS data, textures, binary models, coverage and test artifacts. Inspect dataset schemas, counts and small samples using scripts, not full JSON.
4. Reuse working modules and libraries. Do not refactor unrelated code, add speculative abstractions, duplicate engines, or generate hand-written city objects at scale. Use deterministic scripts and templates instead of repeated AI output.
5. Prefer one agent. Do not spawn parallel agents or repeatedly research the same API. Use local types/tests first, official docs only when needed. Do not assume this file can switch models or enforce token limits; model selection is controlled by the caller.
6. Run targeted tests first, summarize output (retain complete logs locally only if useful). On repeated identical failures, change hypothesis; after 2 unsuccessful targeted fixes, record the blocker and continue independent work if safe. Do not hide failing tests.
7. Use a compact checkpoint in `docs/PROJECT_STATE.md` (create if absent, <= 60 lines): current milestone, completed work, key paths, last checks, next 3 tasks, blockers. Update at milestone or handoff, not after every edit. Record only durable tradeoffs in `docs/DECISIONS.md`.
8. Stop when requested acceptance criteria are met. No unsolicited scope expansion or exhaustive reports. Final response: changes, checks, blockers/next step (normally <= 150 words). Never claim tests or FPS that were not measured.

## Repository boundaries
- `src/app/` routes and static shell; `src/ui/` React HUD and menus.
- `src/game/` engine lifecycle, simulation, rendering, input, camera, physics, vehicles, world streaming; no imports from UI or server modules.
- `src/world/` shared data schemas, coordinates and road graph; `src/workers/` background decoding.
- `tools/world/` offline extraction, generation and validation; `public/world/` versioned generated tiles; `public/assets/` licensed shared assets.
- `tests/` fixtures and browser scenarios; `docs/` compact project notes. Create folders only when used.

## Quality gates
Keep the gameplay loop allocation-light and avoid React state writes per frame. Dispose GPU and physics resources on unload. Start with keyboard controls, chase camera, driving and collision for both vehicles, then add real roads, coast and buildings. Defer NPCs, weather and missions. Handle renderer initialization errors gracefully and preserve gameplay on WebGL2. Keep deterministic seeds and asset/data provenance, display OpenStreetMap attribution and comply with licenses. Do not use unlicensed imagery or proprietary map tiles. Do not commit secrets, raw city dumps or large generated binaries by default.

Provide scripts `lint`, `typecheck`, `test`, `build`, `test:e2e` as applicable. Run relevant checks for each change and the complete available suite at milestone boundaries. Verify rendered gameplay with screenshots for visual work; screenshots are not proof of performance. Never delete user changes, force push, deploy publicly or incur paid costs without permission.
