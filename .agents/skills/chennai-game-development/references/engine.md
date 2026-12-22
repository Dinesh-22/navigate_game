# Engine and rendering

## Next.js and TypeScript
- Use App Router; static landing page and `/play`. Put the game entry in a `"use client"` component. Use `next/dynamic` with `ssr: false` inside that client component, not a Server Component. Import browser-only libraries inside the lazy game boundary. No DOM/GPU access at module evaluation on the server.
- Prefer `output: 'export'` for V1; avoid server actions, dynamic server routes and default server image optimization. Use static assets and configure deployment base paths if needed.
- React renders HUD, menus, settings, loading/error states. Keep transforms, physics bodies and input state in engine-owned objects; publish compact HUD snapshots at 5-10 Hz or on changes. Do not add R3F/ECS/global state libraries unless the existing architecture demonstrably benefits.
- Use TypeScript strict mode, typed configs, small modules, no blanket `any`. One game instance per mount. Guard async startup against unmount and React development remounts.

## Three.js + WebGPU
- Use `WebGPURenderer` from `three/webgpu`, `three/tsl` for custom shading. Pin one Three version and compatible types; check installed signatures. Initialize asynchronously before gameplay and handle failure. Serve over HTTPS or localhost. Prefer built-in WebGL2 backend fallback; expose a forced WebGL2 test mode using `forceWebGL: true`. If neither works, show helpful error, not a blank canvas. Report actual backend, not just `navigator.gpu` presence.
- Use standard PBR materials first. Do not use legacy `ShaderMaterial`, `RawShaderMaterial`, `onBeforeCompile` or legacy `EffectComposer` with WebGPURenderer; use TSL/node materials and compatible post-processing. Feature-gate GPU-only compute/effects; fallback must preserve gameplay.
- Single renderer, scene and animation loop (`setAnimationLoop` after init); resize via ResizeObserver, clamp DPR (start 1-1.5), adaptive quality with hysteresis. Pause on hidden tab and reset timing on resume. Stop loop, detach listeners, cancel loads, terminate workers, dispose materials/geometries/textures/renderer and physics on teardown. Handle device/context loss with recovery or clear restart UI.
- Use directional sun, ambient/hemisphere light, fog, color-managed textures, tone mapping and restrained bloom. Shadow only nearby important meshes. Avoid per-building lights, expensive reflections and full-scene dynamic shadows. Use shared geometry/materials, instancing and tile-local batches. Frustum/distance cull, LOD with hysteresis, atlas textures; use GLB with Meshopt and KTX2 where supported and measured.

## Simulation and vehicle
- Use metre units, Y-up, X east, negative Z north. Fixed 60 Hz simulation, accumulator, bounded delta and catch-up (e.g. 4 steps); interpolate visuals; reset accumulator on pause. Avoid allocations in frame loops and decouple simulation from renderer timing.
- Offer a car and a motorcycle at the start of a drive. Share the keyboard controls, chase camera and reset flow. Give the car and motorcycle distinct acceleration, braking, steering response and collider dimensions. Use a visual lean for the motorcycle with stable arcade handling at low speed. Use W/A/S/D or arrows, Space to brake, R to reset and Escape to pause. Consume keys only while the game has focus and clear held keys on blur. Add touch and gamepad support after keyboard controls are stable.
- Add Rapier when collisions are needed; simple primitive/convex colliders, static simplified road/building colliders in nearby tiles. Keep visible meshes separate from collider geometry. Use collision groups and CCD where appropriate; avoid per-frame physics body recreation. Ensure safe spawn away from walls/water and reset if out of bounds.
- Camera chase spring, adjustable distance, obstacle-aware camera raycast, no jitter; avoid motion sickness from aggressive shake. Add first-person mode later. Spawn the selected vehicle clear of obstacles and dispose of its collider and input state when leaving the drive.
- Use road graph lanes with left-hand driving. NPCs use cheap waypoint/lane-following, intersection rules, distance-based updates and bounded active population. No LLM per NPC. Add walking only when driving stable.

## Profiling and initial budgets
Target 60 FPS on reference desktop (RTX 4060 class), 30 FPS fallback; p95 frame <= 20 ms / <= 40 ms respectively on repeatable route. Start with <= 300 draw calls and <= 500k visible triangles, <= 10 MB compressed initial playable transfer excluding optional packs, <= 512 MB estimated resident texture/geometry budget. These are provisional targets, not guarantees. Profile CPU and GPU separately where available; use renderer counters and frame-time samples. Prefer reducing shadows/DPR/LOD distance before removing gameplay. Track peak resident tiles and resources during long drives; verify no monotonic growth after eviction.

Official references (consult only for relevant API uncertainty):
- https://threejs.org/manual/pages/webgpurenderer
- https://nextjs.org/docs/app/guides/lazy-loading
