import { type PerspectiveCamera, Vector3 } from "three/webgpu";

export const CAMERA_MODES = ["Chase", "Wide", "First person", "Low", "Cinematic", "Overhead"] as const;
export type CameraMode = (typeof CAMERA_MODES)[number];
type Pose = { x: number; y: number; z: number; heading: number; speed: number; steering: number; lean: number };

/** Critically damped spring. Exact for any step, so motion does not depend on frame rate. */
export function spring(state: { value: number; velocity: number }, target: number, omega: number, dt: number) {
  const offset = state.value - target, decay = Math.exp(-omega * dt), drive = (state.velocity + omega * offset) * dt;
  state.value = target + (offset + drive) * decay;
  state.velocity = (state.velocity - omega * drive) * decay;
  return state.value;
}

export function createCameraRig(camera: PerspectiveCamera, canvas: HTMLCanvasElement, occlusion: (x: number, y: number, z: number, tx: number, ty: number, tz: number) => number) {
  const axis = () => ({ value: 0, velocity: 0 });
  const heading = axis(), height = axis(), distance = axis(), look = axis(), fov = axis(), behind = axis();
  let mode: CameraMode = "Chase", clear = 1, orbitYaw = 0, orbitPitch = 0, zoom = 1, idle = 0, dragging = false, drift = 0, change = 1;
  const eye = new Vector3(), aim = new Vector3(), lastEye = new Vector3(), lastAim = new Vector3(), fromEye = new Vector3(), fromAim = new Vector3(), origin = new Vector3();

  const down = (e: PointerEvent) => { dragging = true; canvas.setPointerCapture(e.pointerId); };
  const move = (e: PointerEvent) => {
    if (!dragging) return;
    orbitYaw -= e.movementX * 0.0045;
    orbitPitch = Math.max(-0.16, Math.min(1.1, orbitPitch + e.movementY * 0.003));
    idle = 0;
  };
  const release = () => { dragging = false; };
  const wheel = (e: WheelEvent) => { e.preventDefault(); zoom = Math.max(0.55, Math.min(2.2, zoom * Math.exp(e.deltaY * 0.0009))); };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("wheel", wheel, { passive: false });

  return {
    set(next: CameraMode) {
      if (next === mode) return;
      mode = next; change = 0; clear = 1; orbitYaw = orbitPitch = 0;
      fromEye.copy(lastEye); fromAim.copy(lastAim);
    },
    next() { this.set(CAMERA_MODES[(CAMERA_MODES.indexOf(mode) + 1) % CAMERA_MODES.length]); return mode; },
    get mode() { return mode; },
    get inside() { return mode === "First person" && change > 0.6; },
    update(pose: Pose, bike: boolean, seat: [number, number, number], dt: number, snap: boolean, lift = 0, back = false) {
      const speed = Math.abs(pose.speed);
      const near = mode === "Wide" ? 10.5 : mode === "Low" ? (bike ? 3.4 : 4.6) : bike ? 4.6 : 5.9;
      const span = near * zoom + Math.min(speed, 45) * (mode === "Low" ? 0.015 : 0.042);
      const lens = (mode === "First person" ? (bike ? 72 : 66) : mode === "Low" ? 66 : mode === "Cinematic" ? 46 : 58) + Math.min(speed / 45, 1) ** 1.3 * (mode === "Cinematic" ? 4 : 14);
      if (snap) {
        for (const [state, value] of [[heading, pose.heading], [height, pose.y], [distance, span], [look, 0], [fov, lens], [behind, 0]] as const) { state.value = value; state.velocity = 0; }
        clear = 1; change = 1; orbitYaw = orbitPitch = 0;
      }
      idle += dt; drift += dt; change = Math.min(1, change + dt / 0.55);
      // Free look eases home once the vehicle is moving and the pointer is released.
      if (!dragging && idle > 1.4 && speed > 2 && mode !== "Cinematic") { const k = Math.exp(-2.6 * dt); orbitYaw *= k; orbitPitch *= k; }
      spring(heading, pose.heading, mode === "First person" ? 22 : 6.5, dt);
      spring(height, pose.y, 9, dt);
      spring(distance, span, 3.2, dt);
      spring(look, pose.steering * Math.min(speed / 12, 1), 3.6, dt);
      spring(fov, lens, 3, dt);
      spring(behind, back ? Math.PI : 0, 13, dt);
      origin.set(pose.x, height.value, pose.z);
      const hx = Math.sin(pose.heading), hz = Math.cos(pose.heading);
      let roll = 0;
      if (mode === "First person") {
        const yaw = heading.value + orbitYaw + behind.value + look.value * 0.12, tilt = bike ? pose.lean * 0.3 : 0;
        const right = seat[0] - (bike ? pose.lean * 0.42 : 0);
        eye.set(pose.x + hz * right + hx * seat[2], pose.y + seat[1], pose.z - hx * right + hz * seat[2]);
        const drop = (bike ? 0.3 : 0.1) + orbitPitch;
        aim.set(eye.x - Math.sin(yaw) * 10, eye.y - drop * 10, eye.z - Math.cos(yaw) * 10);
        roll = tilt;
      } else if (mode === "Overhead") {
        const h = (24 + speed * 0.35) * zoom;
        eye.set(pose.x + Math.sin(heading.value) * 3, height.value + h, pose.z + Math.cos(heading.value) * 3);
        aim.set(pose.x - Math.sin(heading.value) * 5, height.value, pose.z - Math.cos(heading.value) * 5);
      } else {
        const cinematic = mode === "Cinematic", low = mode === "Low";
        const yaw = heading.value + orbitYaw + behind.value + (cinematic ? drift * 0.16 + 0.9 : low ? 0.42 : 0);
        const pitch = (cinematic ? 0.1 + Math.sin(drift * 0.21) * 0.07 : low ? 0.015 : 0.17) + orbitPitch + lift * 0.5;
        const pivot = height.value + (low ? 0.62 : 1.45), reach = distance.value * (cinematic ? 1.12 : 1) + lift * 26, sx = Math.sin(yaw), sz = Math.cos(yaw);
        eye.set(pose.x + sx * reach * Math.cos(pitch), pivot + Math.sin(pitch) * reach + (low ? 0 : 0.25) + lift * 14, pose.z + sz * reach * Math.cos(pitch));
        const lead = cinematic ? 0.6 : low ? 3 : 7;
        aim.set(pose.x - sx * lead - Math.cos(yaw) * look.value * 1.5, height.value + (cinematic ? 0.85 : 1.2), pose.z - sz * lead + Math.sin(yaw) * look.value * 1.5);
        const free = occlusion(pose.x, pivot, pose.z, eye.x, eye.y, eye.z);
        // Pull in quickly to avoid clipping, then recover slowly so passing posts do not pump the view.
        clear += (free - clear) * (snap ? 1 : 1 - Math.exp(-(free < clear ? 26 : 2.6) * dt));
        const safe = Math.min(clear, free);
        eye.set(pose.x + (eye.x - pose.x) * safe, pivot + (eye.y - pivot) * safe, pose.z + (eye.z - pose.z) * safe);
      }
      // Views blend relative to the vehicle, so a switch at speed does not drag behind it.
      if (change < 1) {
        const t = change * change * (3 - 2 * change);
        eye.sub(origin).lerp(fromEye, 1 - t).add(origin);
        aim.sub(origin).lerp(fromAim, 1 - t).add(origin);
      }
      lastEye.subVectors(eye, origin); lastAim.subVectors(aim, origin);
      camera.position.copy(eye);
      if (Math.abs(camera.fov - fov.value) > 0.01) { camera.fov = fov.value; camera.updateProjectionMatrix(); }
      if (mode === "Overhead") camera.up.set(-Math.sin(heading.value), 0.001, -Math.cos(heading.value)); else camera.up.set(0, 1, 0);
      camera.lookAt(aim);
      camera.up.set(0, 1, 0);
      if (roll) camera.rotateZ(roll);
      return aim;
    },
    dispose() {
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", release);
      canvas.removeEventListener("pointercancel", release);
      canvas.removeEventListener("wheel", wheel);
    },
  };
}
