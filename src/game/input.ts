import type { DriverInput } from "./driving";

export type Action = "pause" | "reset" | "map" | "camera" | "horn" | "lights" | "time" | "photo" | "mute" | "autopilot" | `vehicle-${number}`;
const ACTIONS: Record<string, Action> = {
  Escape: "pause", KeyR: "reset", KeyM: "map", KeyC: "camera", KeyV: "camera", KeyH: "horn", KeyL: "lights", KeyT: "time", KeyP: "photo", KeyN: "mute", KeyG: "autopilot",
  ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`Digit${(i + 1) % 10}`, `vehicle-${i}` as Action])),
};
const HELD = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight", "Space", "ShiftLeft", "ShiftRight", "KeyB"]);
// Standard gamepad mapping: A horn, B map, X lights, Y camera, LB look back, start pause.
const PAD: [number, Action][] = [[0, "horn"], [1, "map"], [2, "lights"], [3, "camera"], [8, "autopilot"], [9, "pause"]];

export type Touch = { throttle: number; steer: number; brake: boolean; boost: boolean };

export function attachInput(canvas: HTMLCanvasElement, act: (action: Action) => void) {
  const held = new Set<string>(), pressed = new Set<number>();
  const touch: Touch = { throttle: 0, steer: 0, brake: false, boost: false };
  let padBack = false;
  const clear = () => { held.clear(); Object.assign(touch, { throttle: 0, steer: 0, brake: false, boost: false }); };
  const down = (event: KeyboardEvent) => {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    const action = ACTIONS[event.code];
    if (!action && !HELD.has(event.code)) return;
    event.preventDefault();
    if (action) { if (!event.repeat) act(action); } else held.add(event.code);
  };
  const up = (event: KeyboardEvent) => held.delete(event.code);
  canvas.addEventListener("keydown", down);
  canvas.addEventListener("keyup", up);
  canvas.addEventListener("blur", clear);
  window.addEventListener("blur", clear);

  return {
    clear, touch,
    get lookBack() { return held.has("KeyB") || padBack; },
    read(input: DriverInput) {
      input.throttle = Number(held.has("KeyW") || held.has("ArrowUp")) - Number(held.has("KeyS") || held.has("ArrowDown"));
      input.steer = Number(held.has("KeyA") || held.has("ArrowLeft")) - Number(held.has("KeyD") || held.has("ArrowRight"));
      input.brake = held.has("Space") || touch.brake;
      input.boost = held.has("ShiftLeft") || held.has("ShiftRight") || touch.boost;
      input.throttle ||= touch.throttle;
      input.steer ||= touch.steer;
      const pad = navigator.getGamepads?.().find(item => item?.connected && item.mapping === "standard");
      padBack = Boolean(pad?.buttons[4].pressed);
      if (!pad) return;
      const x = pad.axes[0], trigger = pad.buttons[7].value - pad.buttons[6].value;
      if (Math.abs(x) > 0.12) input.steer = -Math.sign(x) * ((Math.abs(x) - 0.12) / 0.88) ** 1.5;
      if (Math.abs(trigger) > 0.05) input.throttle = trigger;
      if (pad.buttons[5].pressed) input.boost = true;
      for (const [button, action] of PAD) {
        if (!pad.buttons[button].pressed) pressed.delete(button);
        else if (!pressed.has(button)) { pressed.add(button); act(action); }
      }
    },
    dispose() {
      clear();
      canvas.removeEventListener("keydown", down);
      canvas.removeEventListener("keyup", up);
      canvas.removeEventListener("blur", clear);
      window.removeEventListener("blur", clear);
    },
  };
}
