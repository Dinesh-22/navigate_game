import type { Road } from "../world/chennai";

export type Edge = {
  road: Road; ax: number; az: number; bx: number; bz: number; length: number; tx: number; tz: number; angle: number;
  next: Edge[];
  /** Distance along the edge at which a signal's stop line sits. */
  stop?: number; axis: number;
};

/** Directed, ground-level driving graph. One-way streets yield a single edge. */
export function buildEdges(roads: Road[], signals: { x: number; z: number; axis: number }[] = []) {
  const edges: Edge[] = [], starts = new Map<string, Edge[]>();
  function add(road: Road, ax: number, az: number, bx: number, bz: number) {
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 0.6) return;
    const edge: Edge = { road, ax, az, bx, bz, length, tx: (bx - ax) / length, tz: (bz - az) / length, angle: Math.atan2(ax - bx, az - bz), next: [], axis: 0 };
    for (const s of signals) {
      const along = (s.x - ax) * edge.tx + (s.z - az) * edge.tz;
      const across = Math.abs((s.x - ax) * -edge.tz + (s.z - az) * edge.tx);
      const axis = Math.abs(edge.tx) > Math.abs(edge.tz) ? 1 : 0;
      if (along > 5 && along <= length + 0.5 && across < road[4] / 2 + 2 && axis === s.axis) { edge.stop = along - 5.4; edge.axis = axis; }
    }
    edges.push(edge);
    const key = `${ax},${az}`, list = starts.get(key);
    if (list) list.push(edge); else starts.set(key, [edge]);
  }
  for (const road of roads) {
    if (road[7] || road[5] > 5 || road[4] < 4.7) continue;
    add(road, road[0], road[1], road[2], road[3]);
    if (!road[6]) add(road, road[2], road[3], road[0], road[1]);
  }
  for (const edge of edges) {
    edge.next = (starts.get(`${edge.bx},${edge.bz}`) ?? [])
      .filter(next => next.road !== edge.road && Math.cos(next.angle - edge.angle) > -0.58)
      .sort((a, b) => Math.cos(b.angle - edge.angle) - Math.cos(a.angle - edge.angle));
  }
  return edges;
}

/** Offset to the left of the centreline for a lane, counted from the kerb. */
export function laneOffset(road: Road, lane: number) {
  const width = road[4], span = road[6] ? width : width / 2;
  const lanes = Math.max(1, Math.round(span / 3.2));
  return width / 2 - (Math.min(lane, lanes - 1) + 0.5) * span / lanes;
}
