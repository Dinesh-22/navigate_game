import {
  Color, DataTexture, DirectionalLight, EquirectangularReflectionMapping, FloatType, Fog, HemisphereLight, Matrix4, RGBAFormat, Vector3, type Scene,
} from "three/webgpu";
import { atmosphere } from "./city-materials";

export type TimeOfDay = "morning" | "midday" | "golden" | "night";
type Preset = { sun: [number, number, number]; light: number; power: number; zenith: number; horizon: number; sky: number; ground: number; fill: number; env: number; fog: [number, number]; night: number; exposure: number };

// The sun rises over the Bay of Bengal (+x) and sets inland.
const PRESETS: Record<TimeOfDay, Preset> = {
  morning: { sun: [0.78, 0.42, -0.36], light: 0xffe2bd, power: 3.5, zenith: 0x2f72b8, horizon: 0xc3d3dc, sky: 0xbfd8ee, ground: 0xb79f7d, fill: 0.62, env: 0.6, fog: [160, 1700], night: 0, exposure: 0.82 },
  midday: { sun: [0.28, 0.9, 0.24], light: 0xfff4e2, power: 3.9, zenith: 0x2a70bd, horizon: 0xcfdfe8, sky: 0xc4dcf0, ground: 0xc0ab8b, fill: 0.72, env: 0.62, fog: [240, 1900], night: 0, exposure: 0.9 },
  golden: { sun: [-0.8, 0.26, -0.44], light: 0xffb870, power: 3.6, zenith: 0x5b82ad, horizon: 0xf0c89c, sky: 0xb9c4dc, ground: 0xb58a62, fill: 0.5, env: 0.52, fog: [140, 1600], night: 0.12, exposure: 0.92 },
  night: { sun: [-0.4, 0.7, -0.5], light: 0x9db4e0, power: 0.75, zenith: 0x0b1428, horizon: 0x2b3047, sky: 0x5a6f9c, ground: 0x4a4238, fill: 1.05, env: 0.6, fog: [110, 900], night: 1, exposure: 1.55 },
};

function skyRadiance(p: Preset) {
  const width = 128, height = 64, pixels = new Float32Array(width * height * 4);
  const zenith = new Color(p.zenith), horizon = new Color(p.horizon), ground = new Color(p.ground), light = new Color(p.light), c = new Color();
  const sun = new Vector3(...p.sun).normalize(), d = new Vector3();
  for (let row = 0; row < height; row++) {
    const angle = Math.PI * ((row + 0.5) / height - 0.5);
    for (let i = 0; i < width; i++) {
      const az = Math.PI * ((i + 0.5) / width * 2 - 1);
      d.set(Math.cos(angle) * Math.cos(az), Math.sin(angle), Math.cos(angle) * Math.sin(az));
      if (d.y > 0) c.copy(horizon).lerp(zenith, Math.min(1, Math.sqrt(d.y) * 1.05));
      else c.copy(horizon).lerp(ground, Math.min(1, -d.y * 6)).multiplyScalar(1 - 0.45 * Math.min(1, -d.y * 6));
      const glow = 9 * Math.max(0, d.dot(sun)) ** 90 * (1 - p.night);
      pixels.set([c.r + light.r * glow, c.g + light.g * glow, c.b + light.b * glow, 1], (row * width + i) * 4);
    }
  }
  const map = new DataTexture(pixels, width, height, RGBAFormat, FloatType);
  map.mapping = EquirectangularReflectionMapping;
  map.needsUpdate = true;
  return map;
}

export function coastalLight(scene: Scene) {
  const sun = new DirectionalLight();
  const fill = new HemisphereLight();
  const fog = new Fog(0, 1, 2);
  scene.fog = fog;
  sun.castShadow = true;
  sun.shadow.normalBias = 0.05;
  sun.shadow.bias = -0.00015;
  scene.add(sun, sun.target, fill);
  let env: DataTexture | undefined, exposure = 1;
  let reach = 80, texels = 2048;
  const direction = new Vector3(), toLight = new Matrix4(), fromLight = new Matrix4(), point = new Vector3(), origin = new Vector3(), up = new Vector3(0, 1, 0);

  function setTime(id: TimeOfDay) {
    const p = PRESETS[id];
    direction.set(...p.sun).normalize();
    toLight.lookAt(direction, origin, up);
    fromLight.copy(toLight);
    toLight.invert();
    sun.color.set(p.light);
    sun.intensity = p.power;
    fill.color.set(p.sky);
    fill.groundColor.set(p.ground);
    fill.intensity = p.fill;
    fog.color.set(p.horizon);
    [fog.near, fog.far] = p.fog;
    atmosphere.night.value = p.night;
    atmosphere.sun.value.copy(direction);
    atmosphere.sunColor.value.set(p.light);
    atmosphere.zenith.value.set(p.zenith);
    atmosphere.horizon.value.set(p.horizon);
    const previous = env;
    env = skyRadiance(p);
    scene.environment = env;
    scene.environmentIntensity = p.env;
    previous?.dispose();
    exposure = p.exposure;
  }
  function setShadows(size: number, radius: number) {
    texels = size;
    reach = radius;
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.setScalar(size);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    Object.assign(sun.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: 1, far: 420 });
    sun.shadow.camera.updateProjectionMatrix();
  }
  setTime("morning");
  setShadows(texels, reach);
  return {
    sun, fog, setTime, setShadows,
    get exposure() { return exposure; },
    /** Moves the shadow volume in whole texels in light space, so edges do not crawl. */
    follow(x: number, z: number) {
      const texel = reach * 2 / texels;
      point.set(x, 0, z).applyMatrix4(toLight);
      point.x = Math.round(point.x / texel) * texel;
      point.y = Math.round(point.y / texel) * texel;
      point.applyMatrix4(fromLight);
      sun.target.position.copy(point);
      sun.position.copy(point).addScaledVector(direction, 210);
    },
    dispose() {
      sun.shadow.dispose();
      scene.environment = null;
      env?.dispose();
    },
  };
}
