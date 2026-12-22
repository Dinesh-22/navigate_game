// Finds a clear spot in front of every modelled landmark, facing its entrance, and writes src/world/visits.json.
// Usage: node --experimental-strip-types tools/world/visits.mjs
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { LANDMARKS, local, replaced } from "../../src/world/landmarks.ts";

const cache = new Map();
function tile(i, j) {
  const id = `${i}_${j}`, file = `public/world/generated/${id}.json.gz`;
  if (!cache.has(id)) cache.set(id, existsSync(file) ? JSON.parse(gunzipSync(readFileSync(file))) : [[], []]);
  return cache.get(id);
}
const toSegment = (x, z, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - ax - dx * t, z - az - dz * t); };
const inside = (ring, x, z) => { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, az] = ring[i], [bx, bz] = ring[j]; if (az > z !== bz > z && x < (bx - ax) * (z - az) / (bz - az) + ax) hit = !hit; } return hit; };
const out = {};
for (const l of LANDMARKS) {
  const roads = [], blocks = [], ci = Math.floor(l.x / 512), cj = Math.floor(l.z / 512);
  for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
    const [r, b] = tile(i, j);
    roads.push(...r.filter(q => !q[7] && q[5] <= 7));
    for (const [, , ring] of b) {
      const mx = ring.reduce((t, p) => t + p[0], 0) / ring.length, mz = ring.reduce((t, p) => t + p[1], 0) / ring.length;
      if (Math.hypot(mx - l.x, mz - l.z) < 330 && !replaced(mx, mz, LANDMARKS, 3)) blocks.push(ring);
    }
  }
  if (l.kind === "bridge") continue; // The nearest-road rule already lands on the approach.
  const a = l.turn * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), at = (x, z) => [l.x + x * c + z * s, l.z - x * s + z * c];
  const ideal = Math.max(24, Math.min(66, Math.max(l.width * 0.42, (l.tower ?? l.height) * 0.95) + 6));
  let best, score = Infinity;
  for (let d = 16; d <= 110; d += 3) for (let side = -0.45; side <= 0.451; side += 0.09) {
    const u = side * l.width, [x, z] = at(u, l.depth / 2 + d);
    if (replaced(x, z, LANDMARKS.filter(o => o !== l), 6) || local(l, x, z)[1] < l.depth / 2 + 12) continue;
    let room = Infinity, sight = 0;
    for (const ring of blocks) for (let k = 0; k < ring.length; k++) { const p = ring[k], q = ring[(k + 1) % ring.length]; room = Math.min(room, toSegment(x, z, ...p, ...q)); }
    if (room < 3.5 || blocks.some(ring => inside(ring, x, z))) continue;
    for (const across of [-0.3, 0, 0.3]) { const [tx, tz] = at(across * l.width, l.depth / 2 + 2); for (let k = 1; k < 24; k++) if (blocks.some(ring => inside(ring, x + (tx - x) * k / 24, z + (tz - z) * k / 24))) { sight++; break; } }
    const road = roads.reduce((m, r) => Math.min(m, toSegment(x, z, r[0], r[1], r[2], r[3]) - r[4] / 2), 60);
    const cost = Math.abs(d - ideal) * (d < ideal ? 1.3 : 0.7) + Math.abs(u) * 0.5 + Math.max(0, road) * 0.7 + sight * 28 + (room < 7 ? 6 : 0);
    if (cost < score) { score = cost; best = { x, z, d, sight, road, room }; }
  }
  if (!best) { console.log("no clear spot:", l.name); continue; }
  out[l.name] = [Math.round(best.x * 10) / 10, Math.round(best.z * 10) / 10];
  console.log(l.name.padEnd(30), `${best.d} m from the front`, `road ${best.road.toFixed(0)} m`, best.sight ? `partly hidden ${best.sight}/3` : "");
}
writeFileSync("src/world/visits.json", `${JSON.stringify(out, null, 1).replace(/\[\n\s+(-?[\d.]+),\n\s+(-?[\d.]+)\n\s+\]/g, "[$1, $2]")}\n`);
