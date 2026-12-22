import { Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, type Object3D } from "three/webgpu";
import { KERB } from "../world/tile-mesh";
import { seededRandom } from "./fixture";
import { crowdMaterial, type PeopleSource, walkers } from "./people";
import type { Edge } from "./street-graph";

type Walker = { edge?: Edge; along: number; way: 1 | -1; side: 1 | -1; speed: number; phase: number; x: number; y: number; z: number; yaw: number; idle: boolean; home?: [number, number, number] };
const STRIDE = 1.36, RANGE = 135;
const TOPS = [0xe8e6dd, 0x5b8db8, 0xb9423a, 0xd9b44a, 0x3e6b52, 0x8a5a92, 0xd77f4a, 0x94b7c4, 0x2f3c55];
const LOWER = [0x2d3440, 0x4a4238, 0xe9e4d6, 0x39506b, 0x5c4a3b], VESHTI = [0xf2efe6, 0xe9e3d2, 0xf4f2ec, 0x3f5f86, 0x7c3b36, 0x4f6f55], SARIS = [0xb3202c, 0x1f7a62, 0xd98a1f, 0x6a2c80, 0x1d5ea8, 0xc9356e, 0xe0b52c, 0x25808c];

export function createPedestrians(parent: Object3D, source: PeopleSource, count = 84) {
  const random = seededRandom(515), color = new Color(), palettes = [LOWER, VESHTI, SARIS];
  const groups = walkers(source).map((walk, kind) => {
    const size = Math.round(count * [0.4, 0.2, 0.4][kind]), material = crowdMaterial(walk), base = walk.geometry, geometry = new InstancedBufferGeometry();
    for (const [name, value] of Object.entries(base.attributes)) geometry.setAttribute(name, value);
    geometry.setIndex(base.index);
    geometry.instanceCount = size;
    const pose = new InstancedBufferAttribute(new Float32Array(size * 4), 4).setUsage(DynamicDrawUsage), gait = new InstancedBufferAttribute(new Float32Array(size * 4), 4).setUsage(DynamicDrawUsage);
    const top = new Float32Array(size * 3), lower = new Float32Array(size * 3);
    for (let i = 0; i < size; i++) {
      color.set(TOPS[Math.floor(random() * TOPS.length)]).toArray(top, i * 3);
      color.set(palettes[kind][Math.floor(random() * palettes[kind].length)]).toArray(lower, i * 3);
    }
    geometry.setAttribute("pose", pose); geometry.setAttribute("gait", gait);
    geometry.setAttribute("top", new InstancedBufferAttribute(top, 3)); geometry.setAttribute("lower", new InstancedBufferAttribute(lower, 3));
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    const walkers: Walker[] = Array.from({ length: size }, () => ({ along: 0, way: random() < 0.5 ? 1 : -1, side: random() < 0.5 ? 1 : -1, speed: 0.95 + random() * 0.55, phase: random() * 6, x: 0, y: 0, z: 0, yaw: 0, idle: false }));
    return { mesh, geometry, material, walk, pose, gait, walkers };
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
        group.gait.setXYZW(i, w.phase, swing + ((w.idle ? 0 : 1) - swing) * Math.min(1, dt * 6), 0.92 + (i * 0.37 % 1) * 0.13, 0.72 + (i * 0.61 % 1) * 0.42);
      });
      for (const { pose, gait } of groups) pose.needsUpdate = gait.needsUpdate = true;
    },
    /** Closest walkers as [kind, x, z, yaw], for diagnostics. */
    near: (x: number, z: number) => groups.map((g, kind) => g.walkers.filter(w => Number.isFinite(w.x)).map(w => [kind, w.x, w.z, w.yaw]).sort((a, b) => Math.hypot(a[1] - x, a[2] - z) - Math.hypot(b[1] - x, b[2] - z))[0]),
    dispose() {
      for (const { mesh, geometry, material, walk } of groups) { mesh.removeFromParent(); geometry.dispose(); walk.geometry.dispose(); walk.positions.dispose(); walk.normals.dispose(); material.dispose(); }
    },
  };
}
