import { type BufferGeometry, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, type Material, Matrix4, Quaternion, Vector3, type Object3D } from "three/webgpu";
import type { Road } from "../world/chennai";
import { propMaterial, signalGreen, trafficMaterial } from "./city-materials";
import { surfaceGeometry } from "./city-props";
import { seededRandom } from "./fixture";
import { buildEdges, laneOffset, type Edge } from "./street-graph";
import { VEHICLE_SHAPES } from "./street-models";

const SHAPES = { ...VEHICLE_SHAPES, sedan: VEHICLE_SHAPES.car, coach: VEHICLE_SHAPES.bus, bike: VEHICLE_SHAPES.scooter };
export type TrafficKind = keyof typeof SHAPES;
type Kind = TrafficKind;
/** dye: bodywork paint, clothing, or a plain instance colour. */
export type TrafficPart = { geometry: BufferGeometry; material?: Material; dye?: "paint" | "cloth" | "shell" };
type Actor = { kind: Kind; slot: number; edge?: Edge; along: number; speed: number; yaw: number; x: number; z: number; lane: number; drift: number; length: number; pace: number; waiting: number };

const LENGTH: Record<Kind, number> = { car: 3.95, sedan: 3.95, auto: 2.7, bus: 10.1, coach: 10.1, scooter: 1.75, bike: 1.9, van: 4.1 };
const MIX: Kind[] = ["bike", "auto", "car", "scooter", "sedan", "bus", "bike", "auto", "car", "bike", "van", "auto", "scooter", "sedan", "bike", "coach"];
const PAINTS: Record<Kind, number[]> = {
  car: [0xe9e8e2, 0xb8bcbe, 0x5a6064, 0x8c1f1c, 0x24446b, 0xe4e1d6, 0x33373a], sedan: [0xf0f0ec, 0x1d2023, 0x9aa0a4, 0x5b1a1e, 0x2c3c52], auto: [0xffffff], bus: [0xffffff, 0xe6ffe0], coach: [0xffffff], bike: [0x202328, 0x7a1b1b, 0x1f3f66],
  scooter: [0x2d3440, 0x8e2323, 0x27557d, 0xd8d8d2, 0x3a3a3a], van: [0xf1efe6, 0xdcc25a, 0x9ab4c0],
};
const NEAR = 38, FAR = 210, GONE = 270;

export function createCityTraffic(parent: Object3D, getSpeed: (road: Road) => number, count = 54) {
  const random = seededRandom(73038), material = propMaterial(0.38);
  const actors: Actor[] = [], sizes = new Map<Kind, number>();
  for (let i = 0; i < count; i++) {
    const kind = MIX[i % MIX.length], slot = sizes.get(kind) ?? 0;
    sizes.set(kind, slot + 1);
    actors.push({ kind, slot, along: 0, speed: 0, yaw: 0, x: 0, z: 0, lane: Math.floor(random() * 3), drift: (random() - 0.5) * (kind === "scooter" ? 1.5 : 0.35), length: LENGTH[kind], pace: 0.82 + random() * 0.3, waiting: 0 });
  }
  const paint = new Color(), matrix = new Matrix4(), position = new Vector3(), turn = new Quaternion(), one = new Vector3(1, 1, 1), up = new Vector3(0, 1, 0);
  const hidden = new Matrix4().makeScale(0, 0, 0);
  const meshes = new Map<Kind, InstancedMesh<BufferGeometry, Material>>([...sizes].map(([kind, size]) => {
    const mesh = new InstancedMesh(surfaceGeometry(SHAPES[kind], ["style"]), material, size);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    for (let i = 0; i < size; i++) { mesh.setMatrixAt(i, hidden); mesh.setColorAt(i, paint.set(PAINTS[kind][i % PAINTS[kind].length])); }
    parent.add(mesh);
    return [kind, mesh] as const;
  }));
  const detailed = trafficMaterial();
  const coachPaint = [0xb03428, 0x24569a, 0x1c6b52], SHIRTS = [0xd8d4c6, 0x7d9db5, 0xa3563f, 0x55684f, 0xc7b16a, 0x33404f, 0xb9c4c9, 0x7b4f6d], TROUSERS = [0x23282f, 0x3b3a36, 0x32445a, 0x57503f];
  const SHELLS = [0x1b1d20, 0xe4e1d8, 0x8f1d1a, 0x274d7d, 0x35383c], KHAKI = 0xb08d52;
  const extra = new Map<Kind, InstancedMesh[]>();
  /** Swaps a placeholder silhouette for detailed parts that all follow one set of matrices. */
  function upgrade(kind: Kind, parts: TrafficPart[], length: number) {
    const old = meshes.get(kind)!, size = sizes.get(kind)!, matrices = old.instanceMatrix;
    const dyes = (choices: number[], step: number) => { const out = new Float32Array(size * 3); for (let i = 0; i < size; i++) paint.set(choices[(i * step + i) % choices.length]).toArray(out, i * 3); return new InstancedBufferAttribute(out, 3); };
    const list = parts.map(({ geometry, material: own, dye }) => {
      if (dye === "paint") geometry.setAttribute("paint", dyes(kind === "coach" ? coachPaint : PAINTS[kind], 0));
      if (dye === "cloth") { geometry.setAttribute("upper", dyes(kind === "auto" ? [KHAKI] : SHIRTS, 2)); geometry.setAttribute("lower", dyes(kind === "auto" ? [KHAKI, 0x6b6250] : TROUSERS, 0)); }
      const mesh = new InstancedMesh(geometry, own ?? detailed, size);
      mesh.instanceMatrix = matrices;
      if (dye === "shell") mesh.instanceColor = dyes(SHELLS, 1);
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    });
    old.removeFromParent();
    old.geometry.dispose();
    meshes.set(kind, list[0]);
    extra.set(kind, list.slice(1));
    for (const actor of actors) if (actor.kind === kind) actor.length = length;
  }
  let edges: Edge[] = [], local: Edge[] = [], frame = 0;

  function target(actor: Actor) {
    const e = actor.edge!, side = laneOffset(e.road, actor.kind === "bus" ? 0 : actor.lane) + actor.drift;
    position.set(e.ax + e.tx * actor.along + e.tz * side, 0, e.az + e.tz * actor.along - e.tx * side);
  }
  function place(actor: Actor, x: number, z: number, minimum: number) {
    for (let attempt = 0; attempt < 5 && local.length; attempt++) {
      const edge = local[Math.floor(random() * local.length)];
      if (actor.length > 7 && edge.road[5] > 4) continue;
      actor.edge = edge;
      actor.along = edge.length * random();
      target(actor);
      const distance = Math.hypot(position.x - x, position.z - z);
      if (distance < minimum || distance > FAR || actors.some(o => o !== actor && o.edge && Math.hypot(o.x - position.x, o.z - position.z) < (o.length + actor.length) / 2 + 3)) { actor.edge = undefined; continue; }
      actor.x = position.x; actor.z = position.z; actor.yaw = edge.angle; actor.waiting = 0;
      actor.speed = getSpeed(edge.road) / 3.6 * 0.7;
      return;
    }
  }
  return {
    upgrade,
    /** Removes vehicles around an arrival point so the player never appears inside one. */
    clear(x: number, z: number) { for (const a of actors) if (a.edge && Math.hypot(a.x - x, a.z - z) < 24) a.edge = undefined; },
    get edges() { return edges; },
    rebuild(roads: Road[], signals: { x: number; z: number; axis: number }[]) {
      edges = buildEdges(roads, signals);
      const index = new Map(edges.map(e => [`${e.ax},${e.az},${e.bx},${e.bz}`, e]));
      for (const actor of actors) if (actor.edge) actor.edge = index.get(`${actor.edge.ax},${actor.edge.az},${actor.edge.bx},${actor.edge.bz}`);
      local = [];
    },
    update(x: number, z: number, dt: number, clock: number) {
      const first = !local.length;
      if (++frame % 45 === 1 || first) local = edges.filter(e => { const d = Math.hypot((e.ax + e.bx) / 2 - x, (e.az + e.bz) / 2 - z); return d > NEAR && d < FAR; });
      for (let i = 0; i < actors.length; i++) {
        const actor = actors[i], mesh = meshes.get(actor.kind)!;
        if (actor.edge && (Math.hypot(actor.x - x, actor.z - z) > GONE || actor.waiting > 45)) actor.edge = undefined;
        // After the first fill, newcomers appear well down the road rather than beside the player.
        if (!actor.edge && (first || frame % 20 === i % 20)) place(actor, x, z, first ? NEAR : 120);
        if (!actor.edge) { mesh.setMatrixAt(actor.slot, hidden); continue; }
        const edge = actor.edge, fx = -Math.sin(actor.yaw), fz = -Math.cos(actor.yaw);
        let speed = getSpeed(edge.road) / 3.6 * actor.pace * (actor.length > 7 ? 0.82 : 1);
        const bend = edge.next[0];
        if (bend && edge.length - actor.along < 12) speed *= Math.max(0.35, Math.cos(bend.angle - edge.angle));
        if (edge.stop !== undefined && actor.along < edge.stop && !signalGreen(clock, edge.axis)) speed = Math.min(speed, Math.max(0, (edge.stop - actor.along - actor.length / 2) * 0.8));
        const give = (ox: number, oz: number, length: number, yaw?: number) => {
          const dx = ox - actor.x, dz = oz - actor.z, ahead = dx * fx + dz * fz;
          if (ahead <= 0 || ahead > 26 || Math.abs(dx * fz - dz * fx) > 1.35 || (yaw !== undefined && Math.cos(yaw - actor.yaw) < -0.2)) return;
          speed = Math.min(speed, Math.max(0, (ahead - (actor.length + length) / 2 - 1.3) * 0.9));
        };
        for (const other of actors) if (other !== actor && other.edge) give(other.x, other.z, other.length, other.yaw);
        give(x, z, 4.2);
        actor.waiting = speed < 0.2 ? actor.waiting + dt : 0;
        actor.speed += Math.max(-7 * dt, Math.min(2.3 * dt, speed - actor.speed));
        actor.along += actor.speed * dt;
        if (actor.along >= edge.length) {
          actor.along -= edge.length;
          actor.edge = edge.next.length > 1 && random() < 0.2 ? edge.next[1] : edge.next[0];
          if (!actor.edge) { mesh.setMatrixAt(actor.slot, hidden); continue; }
        }
        target(actor);
        const follow = 1 - Math.exp(-dt * 5);
        // Advance rigidly along the heading and only smooth the correction, so speed never pulses at segment joins.
        actor.x += fx * actor.speed * dt; actor.z += fz * actor.speed * dt;
        actor.x += (position.x - actor.x) * follow; actor.z += (position.z - actor.z) * follow;
        const swing = Math.atan2(Math.sin(actor.edge!.angle - actor.yaw), Math.cos(actor.edge!.angle - actor.yaw));
        actor.yaw += swing * (1 - Math.exp(-dt * Math.min(4, actor.speed * 0.6)));
        mesh.setMatrixAt(actor.slot, matrix.compose(position.set(actor.x, 0.005, actor.z), turn.setFromAxisAngle(up, actor.yaw), one));
      }
      for (const mesh of meshes.values()) mesh.instanceMatrix.needsUpdate = true;
    },
    obstructs(x: number, z: number) {
      return actors.some(a => {
        if (!a.edge) return false;
        const dx = x - a.x, dz = z - a.z, along = Math.abs(dx * Math.sin(a.yaw) + dz * Math.cos(a.yaw)), across = Math.abs(dx * Math.cos(a.yaw) - dz * Math.sin(a.yaw));
        return along < a.length / 2 + 0.9 && across < (a.length > 7 ? 1.9 : a.length < 2 ? 1 : 1.5);
      });
    },
    get count() { return actors.reduce((n, a) => n + Number(Boolean(a.edge)), 0); },
    dispose() {
      for (const mesh of [...meshes.values(), ...[...extra.values()].flat()]) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.dispose(); }
      material.dispose();
      detailed.dispose();
    },
  };
}
