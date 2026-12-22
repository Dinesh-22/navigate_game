import { type PerspectiveCamera, Vector3 } from "three/webgpu";

export type CameraMode = "chase" | "hood";
type Pose = { x: number; y: number; z: number; heading: number; speed: number; steering: number };

/** Critically damped spring. Exact for any step, so motion does not depend on frame rate. */
export function spring(state: { value: number; velocity: number }, target: number, omega: number, dt: number) {
  const offset = state.value - target, decay = Math.exp(-omega * dt), drive = (state.velocity + omega * offset) * dt;
  state.value = target + (offset + drive) * decay;
  state.velocity = (state.velocity - omega * drive) * decay;
  return state.value;
}

export function createCameraRig(camera: PerspectiveCamera, canvas: HTMLCanvasElement, occlusion: (x: number, y: number, z: number, tx: number, ty: number, tz: number) => number) {
  const axis = () => ({ value: 0, velocity: 0 });
  const heading = axis(), height = axis(), distance = axis(), look = axis(), fov = axis(), blend = axis();
  let mode: CameraMode = "chase", clear = 1, orbitYaw = 0, orbitPitch = 0, idle = 0, dragging = false, motorcycle = false;
  const eye = new Vector3(), aim = new Vector3(), hoodEye = new Vector3(), hoodAim = new Vector3();

  const down = (e: PointerEvent) => { dragging = true; canvas.setPointerCapture(e.pointerId); };
  const move = (e: PointerEvent) => {
    if (!dragging) return;
    orbitYaw -= e.movementX * 0.0045;
    orbitPitch = Math.max(-0.12, Math.min(0.85, orbitPitch + e.movementY * 0.003));
    idle = 0;
  };
  const release = () => { dragging = false; };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);

  return {
    toggle() { mode = mode === "chase" ? "hood" : "chase"; },
    get mode() { return mode; },
    update(pose: Pose, bike: boolean, dt: number, snap: boolean, lift = 0) {
      motorcycle = bike;
      const speed = Math.abs(pose.speed), back = (motorcycle ? 5.1 : 6.1) + Math.min(speed, 34) * 0.045;
      if (snap) {
        for (const [state, value] of [[heading, pose.heading], [height, pose.y], [distance, back], [look, 0], [fov, 58], [blend, mode === "hood" ? 1 : 0]] as const) { state.value = value; state.velocity = 0; }
        clear = 1; orbitYaw = orbitPitch = 0;
      }
      idle += dt;
      // Free look eases home once the car is moving and the pointer is released.
      if (!dragging && idle > 1.4 && speed > 2) { const k = Math.exp(-2.6 * dt); orbitYaw *= k; orbitPitch *= k; }
      spring(heading, pose.heading, 6.5, dt);
      spring(height, pose.y, 9, dt);
      spring(distance, back, 3.2, dt);
      spring(look, pose.steering * Math.min(speed / 12, 1), 3.6, dt);
      spring(fov, 58 + Math.min(speed / 34, 1) ** 1.4 * 13, 2.4, dt);
      spring(blend, mode === "hood" ? 1 : 0, 7, dt);

      const yaw = heading.value + orbitYaw, sx = Math.sin(yaw), sz = Math.cos(yaw), pivot = height.value + 1.5;
      const pitch = 0.17 + orbitPitch + lift * 0.5, reach = distance.value + lift * 26;
      eye.set(pose.x + sx * reach * Math.cos(pitch), pivot + Math.sin(pitch) * reach + 0.25 + lift * 14, pose.z + sz * reach * Math.cos(pitch));
      const hx = Math.sin(pose.heading), hz = Math.cos(pose.heading);
      aim.set(pose.x - sx * 7 - Math.cos(yaw) * look.value * 1.5, height.value + 1.25, pose.z - sz * 7 + Math.sin(yaw) * look.value * 1.5);
      const free = occlusion(pose.x, pivot, pose.z, eye.x, eye.y, eye.z);
      // Pull in quickly to avoid clipping, then recover slowly so passing posts do not pump the view.
      clear += (free - clear) * (snap ? 1 : 1 - Math.exp(-(free < clear ? 26 : 2.6) * dt));
      const safe = Math.min(clear, free);
      eye.set(pose.x + (eye.x - pose.x) * safe, pivot + (eye.y - pivot) * safe, pose.z + (eye.z - pose.z) * safe);

      hoodEye.set(pose.x - hx * (motorcycle ? 0.12 : 0.55), pose.y + (motorcycle ? 1.62 : 1.4), pose.z - hz * (motorcycle ? 0.12 : 0.55));
      const hoodYaw = pose.heading + orbitYaw + look.value * 0.1;
      hoodAim.set(hoodEye.x - Math.sin(hoodYaw) * 12, hoodEye.y - 0.5 - orbitPitch * 8, hoodEye.z - Math.cos(hoodYaw) * 12);
      const b = Math.max(0, Math.min(1, blend.value));
      camera.position.lerpVectors(eye, hoodEye, b);
      aim.lerp(hoodAim, b);
      if (Math.abs(camera.fov - fov.value) > 0.01) { camera.fov = fov.value; camera.updateProjectionMatrix(); }
      camera.lookAt(aim);
      return aim;
    },
    dispose() {
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", release);
      canvas.removeEventListener("pointercancel", release);
    },
  };
}
