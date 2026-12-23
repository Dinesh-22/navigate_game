# Capture plan

- Source: the live site, `https://chennai-drive.vercel.app/play?diagnostics=1&quality=film`. No game code was changed.
- Browser: a separate Chrome 159 profile in kiosk mode at 1920 × 1080, on the RTX 4060 through PRIME offload, WebGPU backend.
- Recorder: OBS 30.2.3 over WebSocket with an isolated config, NVENC H.264 at CQP 14, MKV. It records one uniquely titled window.
- Driving: `driver.mjs` sends throttle, brake and steering through the game's analogue touch input. Physics, traffic and collisions are the game's own.
- Cameras: the six in-game cameras, plus mouse orbit and wheel zoom, all available to players. HUD-free shots use the game's photo mode (P).

## Frame rate method

In real time this machine shows only about 40 distinct frames per second in a visible window. The GPU sits near 30%, so frame delivery to the Intel-driven desktop is the likely limit.

To get true 60 fps motion, `clock.mjs` advances the page clock by exactly 1/60 s per rendered frame while OBS records in slow time. `conform.py` then keeps one copy of each frame. A clip is rejected unless the number of distinct frames equals the number of game steps. Nothing is interpolated, blended or duplicated.

This is **60 unique game-rendered frames per second, captured slower than real time**. Do not describe it as real-time 60 fps capture. Two interface shots (city map and garage menu) can hold still, so they are sampled evenly instead.

## Shots

The full list with places, vehicles, cameras and inputs is in `automation/gameplay-capture/shots.mjs`.

## Repeat it

```sh
export TRAILER_TMP=$(mktemp -d)
automation/obs-control/start-obs.sh &
cd automation && node gameplay-capture/takes.mjs record [shot,shot]
python3 gameplay-capture/conform.py [shot shot]
```
