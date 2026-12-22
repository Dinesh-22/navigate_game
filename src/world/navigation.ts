import type { Point } from "./chennai";

export type GraphData = [Point[], [from: number, to: number, roadClass: number, oneWay: number][]];
export type Route = { points: Point[]; metres: number };

class Queue {
  private entries: { value: number; score: number }[] = [];
  get size() { return this.entries.length; }
  push(value: number, score: number) {
    const item = { value, score };
    let at = this.entries.length;
    this.entries.push(item);
    while (at > 0) {
      const parent = (at - 1) >> 1;
      if (this.entries[parent].score <= score) break;
      this.entries[at] = this.entries[parent];
      at = parent;
    }
    this.entries[at] = item;
  }
  pop() {
    const first = this.entries[0].value;
    const tail = this.entries.pop()!;
    if (!this.entries.length) return first;
    let at = 0;
    while (at * 2 + 1 < this.entries.length) {
      let child = at * 2 + 1;
      if (this.entries[child + 1]?.score < this.entries[child].score) child++;
      if (this.entries[child].score >= tail.score) break;
      this.entries[at] = this.entries[child];
      at = child;
    }
    this.entries[at] = tail;
    return first;
  }
}

/** Parks and campuses can sit well away from the nearest through road. */
const REACH = 1500;
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function createNavigator([points, edges]: GraphData) {
  const adjacency: [to: number, cost: number][][] = Array.from({ length: points.length }, () => []);
  for (const [a, b, roadClass, oneWay] of edges) {
    const cost = distance(points[a], points[b]) * (1 + roadClass * 0.055);
    adjacency[a].push([b, cost]);
    if (!oneWay) adjacency[b].push([a, cost]);
  }
  // Short stubs and gated lanes are cut off from the city, so only the largest network counts as reachable.
  const parent = Int32Array.from(points, (_, i) => i), size = new Int32Array(points.length);
  const find = (id: number) => { while (parent[id] !== id) id = parent[id] = parent[parent[id]]; return id; };
  for (const [a, b] of edges) parent[find(a)] = find(b);
  for (let id = 0; id < points.length; id++) size[find(id)]++;
  const main = size.indexOf(size.reduce((most, n) => Math.max(most, n), 0));
  function nearby(position: Point, connected: boolean) {
    const closest: { id: number; gap: number }[] = [];
    for (let id = 0; id < points.length; id++) {
      if (find(id) !== main || (connected && !adjacency[id].length)) continue;
      const gap = distance(position, points[id]);
      if (gap > REACH || (closest.length === 5 && gap >= closest[4].gap)) continue;
      closest.push({ id, gap });
      closest.sort((a, b) => a.gap - b.gap);
      if (closest.length > 5) closest.pop();
    }
    // Far-off alternatives would turn the last stretch into a cross-country shortcut.
    return closest.filter(({ gap }) => gap <= Math.max(280, closest[0].gap + 60));
  }
  return (from: Point, target: Point): Route | null => {
    const starts = nearby(from, true);
    const ends = new Map(nearby(target, false).map(({ id, gap }) => [id, gap]));
    if (!starts.length || !ends.size) return null;
    const cost = new Float64Array(points.length).fill(Infinity);
    const previous = new Int32Array(points.length).fill(-1);
    const visited = new Uint8Array(points.length);
    const queue = new Queue();
    let end = -1;
    let best = Infinity;
    for (const { id, gap } of starts) {
      cost[id] = gap;
      queue.push(id, gap + distance(points[id], target));
    }
    while (queue.size) {
      const at = queue.pop();
      if (visited[at]) continue;
      visited[at] = 1;
      if (cost[at] + distance(points[at], target) >= best) break;
      const tail = ends.get(at);
      if (tail !== undefined && cost[at] + tail < best) {
        end = at;
        best = cost[at] + tail;
      }
      for (const [next, weight] of adjacency[at]) {
        const candidate = cost[at] + weight;
        if (visited[next] || candidate >= cost[next]) continue;
        cost[next] = candidate;
        previous[next] = at;
        queue.push(next, candidate + distance(points[next], target));
      }
    }
    if (end === -1) return null;
    const route: Point[] = [];
    for (let at = end; at !== -1; at = previous[at]) route.push(points[at]);
    route.reverse();
    const metres = route.reduce((total, point, index) => index ? total + distance(point, route[index - 1]) : total, 0);
    return { points: route, metres };
  };
}

export function routeCue(points:Point[],position:Point) {
  if(points.length<2) return null;
  let nearest=Infinity, at=0, along=0;
  for(let i=1;i<points.length;i++) {
    const a=points[i-1], b=points[i], dx=b[0]-a[0], dz=b[1]-a[1], squared=dx*dx+dz*dz;
    if(!squared) continue;
    const t=Math.max(0,Math.min(1,((position[0]-a[0])*dx+(position[1]-a[1])*dz)/squared));
    const gap=Math.hypot(a[0]+dx*t-position[0],a[1]+dz*t-position[1]);
    if(gap<nearest) {nearest=gap;at=i;along=(1-t)*Math.sqrt(squared);}
  }
  if(!at || nearest>85) return null;
  for(let i=at;i+1<points.length;i++) {
    const a=points[i-1], b=points[i], c=points[i+1];
    const dx=b[0]-a[0], dz=b[1]-a[1], nx=c[0]-b[0], nz=c[1]-b[1];
    const turn=Math.atan2(dx*nz-dz*nx,dx*nx+dz*nz);
    if(Math.abs(turn)>0.56 && along>10) {
      return {symbol:turn>0?"↱":"↰",text:turn>0?"Turn right":"Turn left",metres:along};
    }
    along+=Math.hypot(nx,nz);
  }
  return {symbol:"↑",text:"Continue to destination",metres:along};
}
