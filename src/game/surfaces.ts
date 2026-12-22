import { BackSide, MeshBasicNodeMaterial, MeshStandardNodeMaterial, Vector3 } from "three/webgpu";
import { color, float, mix, mx_noise_float, positionLocal, positionWorld, time, uniform, uv, vec2, vec3 } from "three/tsl";

export const SUN_DIRECTION = new Vector3(0.76, 0.54, -0.36).normalize();

export function skyMaterial(evening = uniform(0)) {
  const direction = positionLocal.normalize();
  const rise = direction.y.max(0);
  const glow = direction.dot(uniform(SUN_DIRECTION)).max(0);
  const cloudUv = direction.xz.div(rise.add(0.28));
  const clouds = mx_noise_float(cloudUv.mul(vec2(3, 12))).smoothstep(0.04, 0.55)
    .mul(rise.smoothstep(0.015, 0.2)).mul(float(1).sub(rise.smoothstep(0.45, 0.78)));
  const sky = mix(color(0xf6dfc9), color(0x4887be), rise.smoothstep(0.01, 0.45));
  const lit = mix(sky, color(0xfff9ef), clouds.mul(0.63));
  const sun = color(0xffd5a0).mul(glow.pow(22).mul(0.72).add(glow.smoothstep(0.9992, 0.99965).mul(4)));

  const material = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, fog: false });
  material.colorNode = mix(lit.add(sun), mix(color(0x777492), color(0x1b334e), rise.smoothstep(0.02, 0.58)), evening);
  return material;
}

export function grainMaterial(dark: number, light: number, roughness = 0.95) {
  const material = new MeshStandardNodeMaterial({ roughness });
  const coarse = mx_noise_float(positionWorld.mul(0.31)).mul(0.62);
  const grain = mx_noise_float(positionWorld.mul(32)).mul(0.84);
  material.colorNode = mix(color(dark), color(light), coarse.add(grain).add(0.5).clamp());
  return material;
}

export function waterMaterial() {
  const position = positionWorld;
  const along = position.z.mul(0.092).sin().mul(0.7);
  const ripples = position.x.mul(1.8).add(along).sub(time.mul(1.3)).sin();
  const chop = mx_noise_float(position.mul(vec3(0.47, 1, 0.23)).add(time.mul(0.09)));
  const shallow = position.x.smoothstep(49, 122);
  const water = mix(color(0x69a79e), color(0x366d80), shallow);
  const reflection = position.z.add(position.x.mul(2.1)).abs().smoothstep(8, 126).oneMinus();
  const glints = ripples.mul(0.55).add(chop.mul(0.8)).smoothstep(0.17, 0.71);

  const material = new MeshBasicNodeMaterial();
  material.colorNode = mix(water, color(0xf4c694), glints.mul(reflection.mul(0.74).add(0.085)));
  return material;
}

export function contactMaterial() {
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, color: 0x231f24 });
  material.opacityNode = uv().sub(vec2(0.5)).length().smoothstep(0.08, 0.5).oneMinus().mul(0.62);
  return material;
}
