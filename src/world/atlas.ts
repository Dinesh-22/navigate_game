import { CITY_URL, readPacked, type Point } from "./chennai";
import { FAMOUS } from "./landmarks";

export type Place = [name: string, tamil: string, category: number, rank: number, x: number, z: number];
type StreetData = [names: string[], ways: number[][]];
export const CATEGORIES = [
  { label: "Areas", color: "#f4e7cf", mark: "" }, { label: "Sights", color: "#ffcf4a", mark: "★" }, { label: "Worship", color: "#e58bd0", mark: "✦" }, { label: "Transit", color: "#58b7ff", mark: "T" },
  { label: "Health", color: "#ff6b6b", mark: "+" }, { label: "Education", color: "#9ec5ff", mark: "E" }, { label: "Food", color: "#ff9f45", mark: "F" }, { label: "Shops", color: "#7be0a5", mark: "S" },
  { label: "Stays", color: "#c5a3ff", mark: "H" }, { label: "Parks", color: "#79d06b", mark: "P" }, { label: "Civic", color: "#b8c4cc", mark: "C" }, { label: "Offices", color: "#8fa3b5", mark: "O" }, { label: "Buildings", color: "#a9a294", mark: "B" },
] as const;

const CELL = 160;
const key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, m => /[\u0B80-\u0BFF]/.test(m) ? m : "").toLowerCase().replace(/['’]/g, "").replace(/[.,()-]/g, " ").replace(/\s+/g, " ").trim();

export function createAtlas(raw: Place[], [names, ways]: StreetData, famous: typeof FAMOUS = FAMOUS) {
  const also = new Map<Place, string[]>(), heads = famous.map((f): Place => { const place: Place = [f.name, f.tamil, f.category, 0, f.x, f.z]; also.set(place, f.also.split(",").map(fold)); return place; });
  const titles = famous.map(f => new Set(fold(f.name).split(" ").filter(word => word.length > 4)));
  // The curated entry stands in for the same place as mapped.
  const places = [...heads, ...raw.filter(p => !heads.some((h, i) => Math.hypot(h[4] - p[4], h[5] - p[5]) < (fold(h[0]) === fold(p[0]) ? 1200 : 160) && (fold(h[0]) === fold(p[0]) || (h[2] === p[2] && fold(p[0]).split(" ").some(word => titles[i].has(word))))))];
  const cells = new Map<number, number[]>(), segments: number[] = [], areas = places.filter(p => p[2] === 0 && p[3] > 0);
  const paths: { kind: number; points: Point[] }[] = [], middles = new Map<number, { x: number; z: number; length: number }>();
  for (const [kind, name, x0, z0, ...steps] of ways) {
    let x = x0, z = z0, length = 0;
    const points: Point[] = [[x, z]];
    for (let i = 0; i < steps.length; i += 2) {
      const nx = x + steps[i], nz = z + steps[i + 1];
      points.push([nx, nz]);
      length += Math.hypot(steps[i], steps[i + 1]);
      if (name >= 0) {
        const id = segments.length / 5;
        segments.push(x, z, nx, nz, name);
        const pieces = Math.ceil(Math.hypot(nx - x, nz - z) / (CELL / 2)) || 1, touched = new Set<number>();
        for (let s = 0; s <= pieces; s++) touched.add(key(Math.floor((x + (nx - x) * s / pieces) / CELL), Math.floor((z + (nz - z) * s / pieces) / CELL)));
        for (const k of touched) { const list = cells.get(k); if (list) list.push(id); else cells.set(k, [id]); }
      }
      x = nx; z = nz;
    }
    paths.push({ kind, points });
    // The longest way stands in for the whole street when it is searched.
    if (name >= 0 && length > (middles.get(name)?.length ?? 0)) { const m = points[points.length >> 1]; middles.set(name, { x: m[0], z: m[1], length }); }
  }
  const streets = [...middles].map(([name, m]): Place => [names[name], "", -1, 4, m.x, m.z]);
  const index = [...places, ...streets].map(place => ({ place, text: `${fold(place[0])} ${fold(place[1])}`.trim(), also: also.get(place) }));

  function area(x: number, z: number) {
    let best = Infinity, found = "";
    for (const p of areas) { const d = Math.hypot(p[4] - x, p[5] - z) * (p[3] === 1 ? 0.8 : 1); if (d < best) { best = d; found = p[0]; } }
    return best < 3500 ? found : "";
  }
  return {
    places, paths, area,
    /** Current street, the closest different street, and the neighbourhood. */
    locate(x: number, z: number) {
      const near = new Map<number, number>(), ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
      for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const id of cells.get(key(i, j)) ?? []) {
        const at = id * 5, ax = segments[at], az = segments[at + 1], dx = segments[at + 2] - ax, dz = segments[at + 3] - az, name = segments[at + 4];
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
        if (d < (near.get(name) ?? 160)) near.set(name, d);
      }
      const order = [...near].sort((a, b) => a[1] - b[1]);
      return { street: order[0] && order[0][1] < 45 ? names[order[0][0]] : "", cross: order[1] ? names[order[1][0]] : "", area: area(x, z) };
    },
    /** Ranked by match quality, then prominence, then distance. */
    search(query: string, x: number, z: number, limit = 40): Place[] {
      const q = fold(query);
      if (!q) return [];
      const words = q.split(" "), hits: { place: Place; score: number }[] = [];
      for (const { place, text, also } of index) {
        if (!words.every(word => text.includes(word) || also?.some(name => name.includes(word)))) continue;
        const match = text === q || text.startsWith(`${q} `) || also?.some(name => name === q || name.startsWith(`${q} `)) ? 0 : text.startsWith(q) ? 1 : text.includes(` ${q}`) || also?.some(name => name.includes(q)) ? 2 : 3;
        hits.push({ place, score: match * 4 + (also === undefined ? place[3] : -5) + Math.min(3, Math.hypot(place[4] - x, place[5] - z) / 9000) });
      }
      return hits.sort((a, b) => a.score - b.score).slice(0, limit).map(hit => hit.place);
    },
  };
}
export type Atlas = ReturnType<typeof createAtlas>;

let shared: Promise<Atlas> | undefined;
export function loadAtlas() {
  shared ??= Promise.all([readPacked<Place[]>(`${CITY_URL}places.json.gz`), readPacked<StreetData>(`${CITY_URL}streets.json.gz`)])
    .then(([places, streets]) => createAtlas(places, streets))
    .catch(error => { shared = undefined; throw error; });
  return shared;
}
