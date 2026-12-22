import type { DriverInput } from "./driving";

const DRIVE_KEYS = new Set([
  "KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight",
  "Space", "Escape", "KeyR", "KeyM", "KeyC",
]);

export function attachInput(
  canvas: HTMLCanvasElement,
  actions: { pause(): void; reset(): void; map?(): void; camera?(): void },
) {
  const held = new Set<string>();
  const clear = () => held.clear();
  const down = (event: KeyboardEvent) => {
    if (!DRIVE_KEYS.has(event.code) || event.altKey || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    held.add(event.code);
    if (event.repeat) return;
    if (event.code === "Escape") actions.pause();
    if (event.code === "KeyR") actions.reset();
    if (event.code === "KeyM") actions.map?.();
    if (event.code === "KeyC") actions.camera?.();
  };
  const up = (event: KeyboardEvent) => held.delete(event.code);
  canvas.addEventListener("keydown", down);
  canvas.addEventListener("keyup", up);
  canvas.addEventListener("blur", clear);
  window.addEventListener("blur", clear);

  return {
    clear,
    read(input: DriverInput) {
      input.throttle = Number(held.has("KeyW") || held.has("ArrowUp")) -
        Number(held.has("KeyS") || held.has("ArrowDown"));
      input.steer = Number(held.has("KeyA") || held.has("ArrowLeft")) -
        Number(held.has("KeyD") || held.has("ArrowRight"));
      input.brake = held.has("Space");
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
