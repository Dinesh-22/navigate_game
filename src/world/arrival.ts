import type { Road } from "./chennai";

export type Arrival = { x: number; z: number; heading: number; gap: number };

/** Kerb-lane position with a landmark up ahead, so visitors arrive looking at it. */
export function findOutlook(roads: Road[], x: number, z: number, turn: number, size: number): Arrival | undefined {
  let best: Arrival | undefined, score = 130;
  const ideal = size / 2 + 48, fx = Math.sin(turn * Math.PI / 180), fz = Math.cos(turn * Math.PI / 180);
  for (const [ax, az, bx, bz, width, kind, oneWay, bridge] of roads) {
    const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz);
    if (bridge || kind > 6 || length < 6 || Math.hypot((ax + bx) / 2 - x, (az + bz) / 2 - z) > ideal * 2.4 + length) continue;
    const tx = dx / length, tz = dz / length, side = Math.max(0, Math.min(width / 2 - 1.6, oneWay ? width / 2 - 2 : width / 4));
    for (let along = 3; along < length; along += 6) for (const way of oneWay ? [1] : [1, -1]) {
      const px = ax + tx * along + tz * way * side, pz = az + tz * along - tx * way * side, ox = x - px, oz = z - pz, gap = Math.hypot(ox, oz) || 1;
      const ahead = Math.acos(Math.max(-1, Math.min(1, (ox * tx + oz * tz) * way / gap))) * 180 / Math.PI, facade = Math.acos(Math.max(-1, Math.min(1, -(ox * fx + oz * fz) / gap))) * 180 / Math.PI;
      const cost = Math.abs(gap - ideal) * (gap < ideal ? 1.4 : 0.45) + Math.max(0, ahead - 12) * 1.5 + facade * 0.45 + (kind > 5 ? 12 : 0) + (width < 4.7 ? 8 : 0);
      if (cost < score) { score = cost; best = { x: px, z: pz, heading: Math.atan2(-tx * way, -tz * way), gap }; }
    }
  }
  return best;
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
