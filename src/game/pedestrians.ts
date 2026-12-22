import { Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshStandardNodeMaterial, type Node, type Object3D } from "three/webgpu";
import { attribute, cameraViewMatrix, Fn, mix, normalGeometry, positionGeometry, vec3 } from "three/tsl";
import { KERB } from "../world/tile-mesh";
import { surfaceGeometry } from "./city-props";
import { seededRandom } from "./fixture";
import { PEOPLE } from "./street-models";
import type { Edge } from "./street-graph";

type Walker = { edge?: Edge; along: number; way: 1 | -1; side: 1 | -1; speed: number; phase: number; x: number; y: number; z: number; yaw: number; idle: boolean; home?: [number, number, number] };
const STRIDE = 1.36, RANGE = 135;
const TOPS = [0xe8e6dd, 0x5b8db8, 0xb9423a, 0xd9b44a, 0x3e6b52, 0x8a5a92, 0xd77f4a, 0x94b7c4, 0x2f3c55];
const LOWER = [0x2d3440, 0x4a4238, 0xe9e4d6, 0x39506b, 0x5c4a3b], SARIS = [0xb3202c, 0x1f7a62, 0xd98a1f, 0x6a2c80, 0x1d5ea8, 0xc9356e, 0xe0b52c, 0x25808c];

/** Limb swing is driven by distance walked, so feet keep pace with the ground at any speed. */
function walkerMaterial() {
  const material = new MeshStandardNodeMaterial({ roughness: 0.85 });
  const pose = attribute<"vec4">("pose", "vec4"), gait = attribute<"vec4">("gait", "vec4"), style = attribute<"vec4">("style", "vec4").mul(255).round();
  const spun = (v: Node<"vec3">) => { const c = pose.w.cos(), s = pose.w.sin(); return vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))); };
  material.positionNode = Fn(() => {
    const p = positionGeometry, part = style.x, swing = gait.x.sin().mul(gait.y);
    const leg = part.equal(1).toFloat().sub(part.equal(2).toFloat()), arm = part.equal(3).toFloat().sub(part.equal(4).toFloat());
    const angle = swing.mul(leg.mul(0.48).add(arm.mul(0.4)));
    const pivot = mix(mix(p.y, 0.9, leg.abs()), 1.4, arm.abs());
    const y = p.y.sub(pivot), c = angle.cos(), s = angle.sin();
    // Shoes carry no limb tag, so everything under the ankle follows its own leg by side.
    const shoe = p.y.lessThan(0.075).toFloat().mul(leg.abs().oneMinus()), shoeAngle = swing.mul(0.48).mul(p.x.sign().negate());
    const sari = style.y.equal(2).toFloat().mul(leg.abs().oneMinus()).mul(p.y.smoothstep(0.05, 0.95).oneMinus());
    const local = vec3(p.x, pivot.add(y.mul(c)).sub(p.z.mul(s)), y.mul(s).add(p.z.mul(c)));
    const step = shoeAngle.sin().mul(-0.86).mul(shoe).add(sari.mul(swing).mul(p.x).mul(0.5));
    const lift = shoeAngle.cos().oneMinus().mul(0.86).mul(shoe).add(gait.x.mul(2).cos().mul(0.016).mul(gait.y));
    return spun(local.add(vec3(0, lift, step)).mul(gait.z)).add(pose.xyz);
  })();
  material.normalNode = cameraViewMatrix.transformDirection(spun(normalGeometry)).toVarying().normalize();
  const tint = attribute<"vec4">("tint", "vec4").rgb.pow(2.2);
  material.colorNode = tint.mul(mix(mix(vec3(1), attribute<"vec3">("top", "vec3"), style.y.equal(1).toFloat()), attribute<"vec3">("lower", "vec3"), style.y.equal(2).toFloat()));
  return material;
}

export function createPedestrians(parent: Object3D, count = 90) {
  const random = seededRandom(515), material = walkerMaterial(), color = new Color();
  const groups = PEOPLE.map((shape, kind) => {
    const size = Math.round(count * (kind ? 0.42 : 0.58)), base = surfaceGeometry(shape, ["style"]), geometry = new InstancedBufferGeometry();
    for (const [name, value] of Object.entries(base.attributes)) geometry.setAttribute(name, value);
    geometry.setIndex(base.index);
    geometry.instanceCount = size;
    const pose = new InstancedBufferAttribute(new Float32Array(size * 4), 4).setUsage(DynamicDrawUsage), gait = new InstancedBufferAttribute(new Float32Array(size * 4), 4).setUsage(DynamicDrawUsage);
    const top = new Float32Array(size * 3), lower = new Float32Array(size * 3);
    for (let i = 0; i < size; i++) {
      color.set(TOPS[Math.floor(random() * TOPS.length)]).toArray(top, i * 3);
      color.set((kind ? SARIS : LOWER)[Math.floor(random() * (kind ? SARIS : LOWER).length)]).toArray(lower, i * 3);
    }
    geometry.setAttribute("pose", pose); geometry.setAttribute("gait", gait);
    geometry.setAttribute("top", new InstancedBufferAttribute(top, 3)); geometry.setAttribute("lower", new InstancedBufferAttribute(lower, 3));
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    const walkers: Walker[] = Array.from({ length: size }, () => ({ along: 0, way: random() < 0.5 ? 1 : -1, side: random() < 0.5 ? 1 : -1, speed: 0.95 + random() * 0.55, phase: random() * 6, x: 0, y: 0, z: 0, yaw: 0, idle: false }));
    return { mesh, geometry, pose, gait, walkers };
  });
  let local: Edge[] = [], homes: [number, number, number][] = [], frame = 0;
  const offset = (e: Edge) => e.road[4] / 2 + (e.road[5] <= 4 ? 1.05 : 0.6);

  return {
    update(x: number, z: number, dt: number, edges: Edge[], features: () => Float32Array[]) {
      const first = !local.length;
      if (frame++ % 60 === 0 || first) {
        local = edges.filter(e => e.length > 4 && Math.hypot((e.ax + e.bx) / 2 - x, (e.az + e.bz) / 2 - z) < RANGE);
        homes = [];
        for (const list of features()) for (let i = 0; i < list.length; i += 5) {
          if (list[i] >= 2 && list[i] !== 4 && Math.hypot(list[i + 1] - x, list[i + 2] - z) < RANGE) homes.push([list[i + 1], list[i + 2], list[i]]);
        }
      }
      for (const group of groups) group.walkers.forEach((w, i) => {
        const gone = Math.hypot(w.x - x, w.z - z) > RANGE + 25;
        if ((!w.edge && !w.home) || gone) {
          w.edge = undefined; w.home = undefined;
          const minimum = first ? 7 : 70;
          if (homes.length && random() < 0.4) {
            const h = homes[Math.floor(random() * homes.length)], a = random() * Math.PI * 2, r = 1.7 + random() * 1.6;
            if (Math.hypot(h[0] - x, h[1] - z) > minimum) { w.home = h; w.x = h[0] + Math.sin(a) * r; w.z = h[1] + Math.cos(a) * r; w.y = h[2] === 2 ? KERB : -0.09; w.yaw = a; w.idle = true; }
          } else if (local.length) {
            const e = local[Math.floor(random() * local.length)];
            w.along = random() * e.length;
            if (Math.hypot(e.ax + e.tx * w.along - x, e.az + e.tz * w.along - z) > minimum) { w.edge = e; w.idle = false; w.yaw = e.angle + (w.way < 0 ? Math.PI : 0); w.x = NaN; }
          }
          if (!w.edge && !w.home) { group.gait.setZ(i, 0); w.x = Infinity; return; }
        }
        if (w.edge) {
          let e = w.edge;
          const close = Math.hypot(w.x - x, w.z - z) < 2.6;
          const pace = close ? 0 : w.speed;
          w.along += pace * dt * w.way;
          if (w.along > e.length || w.along < 0) {
            const next = w.way > 0 ? e.next.find(n => n.road[5] <= 5) : undefined;
            if (next) { w.along -= e.length; e = w.edge = next; } else { w.way = w.way > 0 ? -1 : 1; w.along = Math.max(0, Math.min(e.length, w.along)); }
          }
          const o = offset(e) * w.side, tx = e.ax + e.tx * w.along + e.tz * o, tz = e.az + e.tz * w.along - e.tx * o;
          if (!Number.isFinite(w.x)) { w.x = tx; w.z = tz; }
          // Cap the correction at walking pace so corners are walked and not slid across.
          const dx = tx - w.x, dz = tz - w.z, d = Math.hypot(dx, dz), move = Math.min(d, pace * 1.35 * dt);
          if (d > 1e-5) { w.x += dx / d * move; w.z += dz / d * move; }
          if (d > 6) { w.edge = undefined; w.x = Infinity; return; }
          w.y = e.road[5] <= 4 ? KERB : -0.02;
          w.phase += move / STRIDE * Math.PI * 2;
          const aim = d > 0.004 ? Math.atan2(-dx, -dz) : w.yaw;
          w.yaw += Math.atan2(Math.sin(aim - w.yaw), Math.cos(aim - w.yaw)) * (1 - Math.exp(-dt * 7));
          w.idle = move < 1e-4;
        }
        group.pose.setXYZW(i, w.x, w.y, w.z, w.yaw);
        const swing = group.gait.getY(i);
        group.gait.setXYZW(i, w.phase, swing + ((w.idle ? 0 : 1) - swing) * Math.min(1, dt * 6), 0.92 + (i * 0.37 % 1) * 0.15, 0);
      });
      for (const { pose, gait } of groups) pose.needsUpdate = gait.needsUpdate = true;
    },
    dispose() {
      for (const { mesh, geometry } of groups) { mesh.removeFromParent(); geometry.dispose(); }
      material.dispose();
    },
  };
}
