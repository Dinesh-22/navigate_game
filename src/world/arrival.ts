import type { Road, Tile } from "./chennai";

export type Arrival = { x: number; z: number; heading: number; gap: number };

/** Heading that points a vehicle at a target. */
export const facing = (x: number, z: number, tx: number, tz: number) => Math.atan2(x - tx, z - tz);

/** Open ground right beside a place, facing it, for parks, beaches and campuses with no road close by. */
export function findClearing(buildings: Tile[1], x: number, z: number, open: (x: number, z: number) => boolean = () => true): Arrival | undefined {
  const near = buildings.filter(([, , ring]) => ring.some(([a, b]) => Math.hypot(a - x, b - z) < 260)), room = 4.5;
  const blocked = (px: number, pz: number) => near.some(([, , ring]) => {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[j], dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(px - ax - dx * t, pz - az - dz * t) < room) return true;
      if (az > pz !== bz > pz && px < (bx - ax) * (pz - az) / (bz - az) + ax) hit = !hit;
    }
    return hit;
  });
  for (let gap = 14; gap <= 90; gap += 6) for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2, px = x + Math.sin(a) * gap, pz = z + Math.cos(a) * gap;
    if (open(px, pz) && !blocked(px, pz)) return { x: px, z: pz, heading: facing(px, pz, x, z), gap };
  }
}

/** Kerb-lane position on the closest drivable ground-level street, facing with left-hand traffic. */
export function findArrival(roads: Road[], x: number, z: number): Arrival | undefined {
  let best: Arrival | undefined, score = Infinity;
  for (const [ax, az, bx, bz, width, kind, oneWay, bridge] of roads) {
    if (bridge || kind > 7) continue;
    const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz);
    if (length < 1) continue;
    const tx = dx / length, tz = dz / length;
    // Stay clear of the junction at each end where the segment allows it.
    const margin = Math.min(length / 2, 6), along = Math.max(margin, Math.min(length - margin, (x - ax) * tx + (z - az) * tz));
    const cx = ax + tx * along, cz = az + tz * along, gap = Math.hypot(x - cx, z - cz);
    // Lanes narrower than a normal carriageway are a last resort.
    const cost = gap + (kind > 5 ? 45 : 0) + (width < 4.7 ? 30 : 0);
    if (cost >= score) continue;
    score = cost;
    // Pick the direction whose left kerb faces the place, unless the street is one-way.
    const forward = oneWay || (x - cx) * tz - (z - cz) * tx >= 0 ? 1 : -1;
    const side = Math.max(0, Math.min(width / 2 - 1.6, oneWay ? width / 2 - 2 : width / 4));
    best = { x: cx + tz * forward * side, z: cz - tx * forward * side, heading: Math.atan2(-dx * forward, -dz * forward), gap };
  }
  return best;
}
