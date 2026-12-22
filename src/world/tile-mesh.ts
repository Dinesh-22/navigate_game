import { ShapeUtils, Vector2 } from "three";
import type { Point, Road, Tile } from "./chennai";
import { buildLandmark } from "./landmark-mesh";
import { LANDMARKS, replaced } from "./landmarks";

// Pure tile geometry. Runs in a worker, so nothing here may touch the DOM or GPU.
export type Surface = {
  position: Float32Array; normal: Int8Array; tint: Uint8Array;
  /** Walls: metres along, metres up, wall length, height. Signs: atlas u, v. Roads: across, half width. */
  extra: Float32Array;
  /** Walls: seed, architecture kind, faces street. */
  style: Uint8Array;
  index: Uint32Array;
};
export type TileMesh = {
  road: Surface; paint: Surface; walls: Surface; trim: Surface; signs: Surface;
  /** x, z, heading, scale */
  lamps: Float32Array; poles: Float32Array;
  /** x, z, seed, kind: 0 palm, 1 broadleaf, 2 broadleaf and 3 palm that still need a land-cover check */
  trees: Float32Array;
  /** type, x, z, heading, axis */
  features: Float32Array;
  colliders: Float32Array; colliderIndex: Uint32Array;
};
export type Vec = [number, number, number];
type Rgb = readonly [number, number, number];

export const KERB = 0.13;
export const PAVEMENT = 1.7;
const SHOP_ROWS = 8;
export const SHOP_SIGNS = 32, SIGN_COLUMNS = 4, SIGN_ROWS = SHOP_ROWS + Math.ceil(LANDMARKS.length / SIGN_COLUMNS);
export const ARCH = { house: 0, shop: 1, glass: 2, heritage: 3 } as const;

const rgb = (hex: number): Rgb => [hex >> 16 & 255, hex >> 8 & 255, hex & 255];
const scaled = (c: Rgb, k: number): Rgb => [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];
const WALLS = [0xe9e2d0, 0xf0e6c8, 0xe8d5b0, 0xe6c3a5, 0xd9d6cc, 0xc9d8cc, 0xbfd0d8, 0xe7b9a2, 0xf2ead9, 0xdcc9a0, 0xd4b48c, 0xe3dcc8].map(rgb);
const BRICK = [rgb(0xa8553f), rgb(0xb4654a)];
const CONCRETE = rgb(0xa9a49a), PAVING = rgb(0xaaa191), WHITE = rgb(0xe4e0d4), YELLOW = rgb(0xd8a93c), DARK = rgb(0x2b2c2d);
const TANK = rgb(0x232427), RAIL = rgb(0x5d6468), AC = rgb(0xd5d5cf), WIRE = rgb(0x1f2022);

export function hash(a: number, b = 0) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
  h = Math.imul(h ^ h >>> 13, 1274126177);
  return ((h ^ h >>> 16) >>> 0) / 4294967296;
}

export class Builder {
  position: number[] = []; normal: number[] = []; tint: number[] = []; extra: number[] = []; style: number[] = []; index: number[] = [];

  vertex(p: Vec, n: Vec, c: Rgb, e?: readonly number[], s?: readonly number[]) {
    this.position.push(p[0], p[1], p[2]);
    this.normal.push(n[0] * 127, n[1] * 127, n[2] * 127, 0);
    this.tint.push(c[0], c[1], c[2], 255);
    this.extra.push(e?.[0] ?? 0, e?.[1] ?? 0, e?.[2] ?? 0, e?.[3] ?? 0);
    this.style.push(s?.[0] ?? 0, s?.[1] ?? 0, s?.[2] ?? 0, 0);
    return this.position.length / 3 - 1;
  }
  /** Convex polygon fan. Winding is corrected to agree with the given normal. */
  face(points: Vec[], n: Vec, c: Rgb, extra?: readonly number[][], style?: readonly number[]) {
    const [a, b, d] = points;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const front = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] >= 0;
    const first = this.position.length / 3;
    points.forEach((p, i) => this.vertex(p, n, c, extra?.[i], style));
    for (let i = 1; i < points.length - 1; i++) {
      if (front) this.index.push(first, first + i, first + i + 1);
      else this.index.push(first, first + i + 1, first + i);
    }
  }
  /** Box on a wall-aligned frame: along (tx,tz), outward (nx,nz). */
  box(x: number, z: number, tx: number, tz: number, nx: number, nz: number,
    along: readonly [number, number], y: readonly [number, number], out: readonly [number, number], c: Rgb, bottom = true) {
    const at = (a: number, h: number, o: number): Vec => [x + tx * a + nx * o, h, z + tz * a + nz * o];
    const [a0, a1] = along, [y0, y1] = y, [o0, o1] = out;
    this.face([at(a0, y0, o1), at(a1, y0, o1), at(a1, y1, o1), at(a0, y1, o1)], [nx, 0, nz], c);
    this.face([at(a0, y1, o0), at(a1, y1, o0), at(a1, y1, o1), at(a0, y1, o1)], [0, 1, 0], c);
    if (bottom) this.face([at(a0, y0, o0), at(a1, y0, o0), at(a1, y0, o1), at(a0, y0, o1)], [0, -1, 0], c);
    this.face([at(a0, y0, o0), at(a0, y0, o1), at(a0, y1, o1), at(a0, y1, o0)], [-tx, 0, -tz], c);
    this.face([at(a1, y0, o0), at(a1, y0, o1), at(a1, y1, o1), at(a1, y1, o0)], [tx, 0, tz], c);
  }
  /** Free-standing box with all four sides. */
  block(x: number, z: number, w: number, d: number, y0: number, y1: number, tx: number, tz: number, c: Rgb) {
    this.box(x, z, tx, tz, -tz, tx, [-w / 2, w / 2], [y0, y1], [-d / 2, d / 2], c, false);
    const at = (a: number, h: number): Vec => [x + tx * a + tz * d / 2, h, z + tz * a - tx * d / 2];
    this.face([at(-w / 2, y0), at(w / 2, y0), at(w / 2, y1), at(-w / 2, y1)], [tz, 0, -tx], c);
  }
  finish(): Surface {
    return {
      position: new Float32Array(this.position), normal: new Int8Array(this.normal), tint: new Uint8Array(this.tint),
      extra: new Float32Array(this.extra), style: new Uint8Array(this.style), index: new Uint32Array(this.index),
    };
  }
}

/** Uniform hash grid over ground-level roads for nearest and containment tests. */
export function roadIndex(roads: Road[]) {
  const cells = new Map<number, Road[]>();
  const size = 24;
  const key = (i: number, j: number) => i * 73856093 ^ j * 19349663;
  for (const road of roads) {
    if (road[7]) continue;
    const pad = road[4] / 2 + 9;
    for (let i = Math.floor((Math.min(road[0], road[2]) - pad) / size); i <= (Math.max(road[0], road[2]) + pad) / size; i++) {
      for (let j = Math.floor((Math.min(road[1], road[3]) - pad) / size); j <= (Math.max(road[1], road[3]) + pad) / size; j++) {
        const k = key(i, j), list = cells.get(k);
        if (list) list.push(road); else cells.set(k, [road]);
      }
    }
  }
  function gap(road: Road, x: number, z: number) {
    const dx = road[2] - road[0], dz = road[3] - road[1], l = dx * dx + dz * dz;
    const t = l ? Math.max(0, Math.min(1, ((x - road[0]) * dx + (z - road[1]) * dz) / l)) : 0;
    return Math.hypot(x - road[0] - dx * t, z - road[1] - dz * t) - road[4] / 2;
  }
  return {
    /** Signed distance to the closest carriageway edge within about 9 m. Negative is on the road. */
    nearest(x: number, z: number, accept?: (road: Road) => boolean): [number, Road | undefined] {
      let best = Infinity, found: Road | undefined;
      for (const road of cells.get(key(Math.floor(x / size), Math.floor(z / size))) ?? []) {
        if (accept && !accept(road)) continue;
        const d = gap(road, x, z);
        if (d < best) { best = d; found = road; }
      }
      return [best, found];
    },
  };
}

function inside(outline: Point[], x: number, z: number) {
  let hit = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, az] = outline[i], [bx, bz] = outline[j];
    if (az > z !== bz > z && x < (bx - ax) * (z - az) / (bz - az) + ax) hit = !hit;
  }
  return hit;
}

export function buildTileMesh(tile: Tile, origin?: Point): TileMesh {
  const [roads, buildings, grounds, curbs, planting, towers, features] = tile;
  const road = new Builder(), paint = new Builder(), walls = new Builder(), trim = new Builder(), signs = new Builder();
  const lamps: number[] = [], poles: number[] = [], trees: number[] = [], spots: number[] = [];
  const colliders: number[] = [], colliderIndex: number[] = [];
  const streets = roadIndex(roads);
  // Trees and generic buildings give way to modelled landmarks, including ones centred in a neighbouring tile.
  const close = origin ? LANDMARKS.filter(l => Math.hypot(Math.max(origin[0] - l.x, 0, l.x - origin[0] - 512), Math.max(origin[1] - l.z, 0, l.z - origin[1] - 512)) < 480 && l.kind !== "bridge") : [];
  const up: Vec = [0, 1, 0];
  const bounds = buildings.map(([, , o]) => {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const [x, z] of o) { a = Math.min(a, x); b = Math.min(b, z); c = Math.max(c, x); d = Math.max(d, z); }
    return [a, b, c, d];
  });
  const occupied = (x: number, z: number, pad: number) => (close.length > 0 && replaced(x, z, close, pad)) || buildings.some(([, , outline], i) => {
    const b = bounds[i];
    return x > b[0] - pad && z > b[1] - pad && x < b[2] + pad && z < b[3] + pad &&
      (inside(outline, x, z) || inside(outline, x + pad, z) || inside(outline, x - pad, z) || inside(outline, x, z + pad) || inside(outline, x, z - pad));
  });
  function wall(points: Vec[]) {
    const base = colliders.length / 3;
    for (const p of points) colliders.push(p[0], p[1], p[2]);
    colliderIndex.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  function strip(target: Builder, a: Point, b: Point, half: number, y: number, y2: number, c: Rgb, shift = 0, extra?: number) {
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
    if (l < 0.02) return;
    const rx = -dz / l, rz = dx / l;
    const at = (p: Point, o: number, h: number): Vec => [p[0] + rx * (shift + o), h, p[1] + rz * (shift + o)];
    target.face([at(a, -half, y), at(a, half, y), at(b, half, y2), at(b, -half, y2)], up, c,
      extra === undefined ? undefined : [[-half, extra], [half, extra], [half, extra], [-half, extra]]);
  }
  /** Raised footway with a painted kerb. `side` is +1 when it lies left of a→b in x/z. */
  function footway(ax: number, az: number, bx: number, bz: number, side: number) {
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
    if (l < 0.05) return;
    const tx = dx / l, tz = dz / l, ox = -tz * side, oz = tx * side;
    const parts = Math.max(1, Math.round(l));
    for (let i = 0; i < parts; i++) {
      const s = l * i / parts, e = l * (i + 1) / parts;
      const black = (Math.floor((ax + az) + s) & 1) === 0;
      const c = scaled(black ? DARK : WHITE, 0.92);
      const p = (d: number, o: number, y: number): Vec => [ax + tx * d + ox * o, y, az + tz * d + oz * o];
      paint.face([p(s, 0, -0.03), p(e, 0, -0.03), p(e, 0, KERB), p(s, 0, KERB)], [-ox, 0, -oz], c);
      paint.face([p(s, 0, KERB), p(e, 0, KERB), p(e, 0.17, KERB), p(s, 0.17, KERB)], up, c);
    }
    const p = (d: number, o: number, y: number): Vec => [ax + tx * d + ox * o, y, az + tz * d + oz * o];
    paint.face([p(0, 0.17, KERB), p(l, 0.17, KERB), p(l, PAVEMENT, KERB), p(0, PAVEMENT, KERB)], up, PAVING, undefined, [0, 1]);
    paint.face([p(0, PAVEMENT, -0.09), p(l, PAVEMENT, -0.09), p(l, PAVEMENT, KERB), p(0, PAVEMENT, KERB)], [ox, 0, oz], scaled(PAVING, 0.8));
  }

  for (const [style, outline] of grounds) {
    const shape = outline.map(([x, z]) => new Vector2(x, z));
    if (style === 1) continue; // The terrain shader already draws sand with a soft waterline.
    for (const t of ShapeUtils.triangulateShape(shape, [])) {
      paint.face(t.map(i => [shape[i].x, -0.058, shape[i].y] as Vec), up, rgb(0x7c8a50), undefined, [0, 2]);
    }
  }

  const joined = new Set<string>();
  for (const item of roads) {
    const [x, z, nx, nz, width, type, oneWay, bridge, ay = 0, by = 0] = item;
    const dx = nx - x, dz = nz - z, length = Math.hypot(dx, dz);
    if (length < 0.05) continue;
    // Campus lanes that OpenStreetMap draws through a modelled landmark would poke out of its walls.
    if (type > 5 && close.length && replaced((x + nx) / 2, (z + nz) / 2, close, -1)) continue;
    const a: Point = [x, z], b: Point = [nx, nz], tx = dx / length, tz = dz / length, half = width / 2;
    const minor = type > 5;
    strip(road, a, b, half, ay - (minor ? 0.012 : 0), by - (minor ? 0.012 : 0), WHITE, 0, half);
    // Round joins close the wedge gaps between consecutive segments and at junctions.
    for (const [px, pz, py] of [[x, z, ay], [nx, nz, by]]) {
      const id = `${px},${pz},${width}`;
      if (joined.has(id)) continue;
      joined.add(id);
      const ring: Vec[] = [];
      for (let i = 0; i < 12; i++) ring.push([px + Math.cos(i * Math.PI / 6) * half, py - (minor ? 0.013 : 0.001), pz + Math.sin(i * Math.PI / 6) * half]);
      road.face(ring, up, WHITE, ring.map(() => [0, half]));
    }
    const slope = (t: number) => ay + (by - ay) * t / length + 0.016;
    const crossed = (px: number, pz: number) => !bridge && streets.nearest(px, pz, other => {
      if (other === item || other[5] > 5) return false;
      const l = Math.hypot(other[2] - other[0], other[3] - other[1]) || 1;
      return Math.abs(((other[2] - other[0]) * tx + (other[3] - other[1]) * tz) / l) < 0.86;
    })[0] < 0.4;
    if (type <= 5 && width >= 4.8) {
      const lanes = Math.max(1, Math.round(width / 3.2));
      for (let t = 0; t < length; t += 4) {
        const e = Math.min(length, t + 4), mx = x + tx * (t + e) / 2, mz = z + tz * (t + e) / 2;
        if (crossed(mx, mz)) continue;
        const pa: Point = [x + tx * t, z + tz * t], pb: Point = [x + tx * e, z + tz * e];
        if (width > 6) for (const side of [-1, 1]) strip(paint, pa, pb, 0.055, slope(t), slope(e), WHITE, side * (half - 0.24));
        // World-anchored dash phase stays continuous along short OSM segments.
        if ((Math.round((mx * tx + mz * tz) / 4) & 1) === 0 && width > 6) {
          for (let lane = 1; lane < lanes; lane++) {
            strip(paint, pa, [x + tx * Math.min(e, t + 3), z + tz * Math.min(e, t + 3)], 0.06, slope(t), slope(Math.min(e, t + 3)),
              !oneWay && lane * 2 === lanes ? YELLOW : WHITE, lane * width / lanes - half);
          }
        }
      }
    }
    if (bridge) {
      if (Math.min(ay, by) < 1.2) continue;
      for (const side of [-1, 1]) {
        const ox = -tz * side, oz = tx * side;
        const p = (q: Point, o: number, y: number): Vec => [q[0] + ox * o, y, q[1] + oz * o];
        const outer = [p(a, half + 0.25, ay - 0.9), p(b, half + 0.25, by - 0.9), p(b, half + 0.25, by + 0.85), p(a, half + 0.25, ay + 0.85)];
        paint.face(outer, [ox, 0, oz], CONCRETE);
        paint.face([p(a, half, ay), p(b, half, by), p(b, half, by + 0.85), p(a, half, ay + 0.85)], [-ox, 0, -oz], CONCRETE);
        paint.face([p(a, half, ay + 0.85), p(b, half, by + 0.85), p(b, half + 0.25, by + 0.85), p(a, half + 0.25, ay + 0.85)], up, WHITE);
      }
      paint.face([[x - tz * half, ay - 0.9, z + tx * half], [nx - tz * half, by - 0.9, nz + tx * half],
        [nx + tz * half, by - 0.9, nz - tx * half], [x + tz * half, ay - 0.9, z - tx * half]], [0, -1, 0], scaled(CONCRETE, 0.8));
      const height = (ay + by) / 2 - 0.9, mx = (x + nx) / 2, mz = (z + nz) / 2;
      if (length > 9 && height > 1.5 && streets.nearest(mx, mz)[0] > 1.2) {
        paint.block(mx, mz, 1.5, Math.min(2.6, width * 0.4), -0.1, height, tx, tz, CONCRETE);
        const w = 0.75;
        const c: Vec[] = [[mx - w, 0, mz - w], [mx + w, 0, mz - w], [mx + w, 0, mz + w], [mx - w, 0, mz + w]];
        for (let i = 0; i < 4; i++) {
          const p = c[i], q = c[(i + 1) % 4];
          wall([p, q, [q[0], height, q[2]], [p[0], height, p[2]]]);
        }
      }
      continue;
    }
    if (type > 5) continue;
    if (!curbs && type <= 4) {
      for (const side of [-1, 1]) for (let t = 0; t < length; t += 3) {
        const e = Math.min(length, t + 3), o = half + 0.09, m = (t + e) / 2;
        const ox = -tz * side, oz = tx * side;
        const px = x + tx * m, pz = z + tz * m;
        if (streets.nearest(px + ox * (half + 0.9), pz + oz * (half + 0.9), r => r !== item)[0] < 0.9 || occupied(px + ox * (half + 1), pz + oz * (half + 1), 0.8)) continue;
        footway(x + tx * t + ox * o, z + tz * t + oz * o, x + tx * e + ox * o, z + tz * e + oz * o, side);
      }
    }
    // Lamps on main roads and utility poles on side streets, spaced on a world-anchored grid.
    const spacing = type <= 4 ? 30 : 34;
    const start = x * tx + z * tz;
    for (let g = Math.ceil(start / spacing) * spacing; g < start + length; g += spacing) {
      const t = g - start, side = type <= 4 ? -1 : 1, off = half + (type <= 4 ? 0.55 : 0.4);
      const px = x + tx * t - tz * side * off, pz = z + tz * t + tx * side * off;
      if (streets.nearest(px, pz, r => r !== item)[0] < 0.4 || occupied(px, pz, 0.35)) continue;
      if (type <= 4) lamps.push(px, pz, Math.atan2(-tz * -side, tx * -side), 1);
      else {
        poles.push(px, pz, Math.atan2(tx, tz), 1);
        const reach = Math.min(spacing, length - t);
        if (reach > 6) for (const w of [-0.55, 0, 0.55]) for (let i = 0; i < 4; i++) {
          const sag = (k: number) => 7.05 - Math.sin(k / 4 * Math.PI) * 0.5 * reach / spacing;
          const q = (k: number): Vec => [px + tx * reach * k / 4 - tz * w, sag(k), pz + tz * reach * k / 4 + tx * w];
          const m = q(i), n = q(i + 1);
          trim.face([m, n, [n[0], n[1] + 0.025, n[2]], [m[0], m[1] + 0.025, m[2]]], [-tz, 0, tx], WIRE);
          trim.face([m, n, [n[0], n[1] + 0.025, n[2]], [m[0], m[1] + 0.025, m[2]]], [tz, 0, -tx], WIRE);
        }
      }
    }
    if (!planting && type <= 5) {
      for (let g = Math.ceil(start / 13) * 13; g < start + length; g += 13) for (const side of [-1, 1]) {
        const t = g - start, off = half + 2.6;
        const px = x + tx * t - tz * side * off, pz = z + tz * t + tx * side * off, h = hash(px * 10, pz * 10);
        if (h > 0.7 || streets.nearest(px, pz)[0] < 1.6 || occupied(px, pz, 2)) continue;
        trees.push(px, pz, h / 0.7, h < 0.16 ? 0 : 2);
      }
    }
  }
  for (const [ax, az, bx, bz, side] of curbs ?? []) footway(ax, az, bx, bz, side);
  for (const [x, z] of planting ?? []) {
    const h = hash(x * 10, z * 10), coast = x > -760 && x < 0;
    trees.push(x, z, h, hash(z * 10, x * 10) < (coast ? 0.62 : 0.24) ? 0 : 1);
  }

  // Estimated yard trees on a jittered world grid. Land cover vetoes sand and water on the main thread.
  if (origin) {
    const size = 512, cell = 19, [ox, oz] = origin;
    for (let i = 0; i < size / cell; i++) for (let j = 0; j < size / cell; j++) {
      const h = hash(ox + i * 7919, oz + j * 104729);
      if (h > 0.46) continue;
      const x = ox + (i + hash(i + ox, j + oz)) * cell, z = oz + (j + hash(j + oz, i + ox)) * cell;
      if (streets.nearest(x, z)[0] < 3.4 || occupied(x, z, 1.9)) continue;
      trees.push(x, z, h, h < 0.1 ? 3 : 2);
    }
  }

  for (const [type, x, z, heading] of features ?? []) {
    if (type > 2) { spots.push(type, x, z, heading, 0); continue; }
    const [, near] = streets.nearest(x, z, r => r[5] <= 5);
    if (!near) continue;
    const dx = near[2] - near[0], dz = near[3] - near[1], l = Math.hypot(dx, dz) || 1, tx = dx / l, tz = dz / l, half = near[4] / 2;
    const s = (x - near[0]) * tx + (z - near[1]) * tz, cx = near[0] + tx * s, cz = near[1] + tz * s;
    if (type === 1 || type === 0) {
      const o = type === 0 ? -2.4 : 0;
      for (let w = -half + 0.35; w < half - 0.3; w += 0.95) {
        const c: Point = [cx - tz * (w + 0.25), cz + tx * (w + 0.25)];
        strip(paint, [c[0] + tx * (o - 1.4), c[1] + tz * (o - 1.4)], [c[0] + tx * (o + 1.4), c[1] + tz * (o + 1.4)], 0.25, 0.018, 0.018, WHITE);
      }
      const c: Point = [cx + tx * (o - 2.6), cz + tz * (o - 2.6)];
      strip(paint, [c[0] - tz * half, c[1] + tx * half], [c[0] + tz * half, c[1] - tx * half], 0.16, 0.018, 0.018, WHITE);
    }
    if (type === 1) continue;
    // Left-hand traffic: the kerb-side is to the left of travel.
    const off = half + (type === 0 ? 0.6 : 1.05);
    spots.push(type, cx + tz * off, cz - tx * off, Math.atan2(tx, tz), Math.abs(tx) > Math.abs(tz) ? 1 : 0);
  }

  for (const [height, palette, source, id, usage = "yes"] of buildings) {
    if (source.length < 3 || usage === "lighthouse") continue;
    if (close.length) {
      let mx = 0, mz = 0;
      for (const [x, z] of source) { mx += x / source.length; mz += z / source.length; }
      if (replaced(mx, mz, close, 3)) continue;
    }
    let area = 0;
    for (let i = 0; i < source.length; i++) {
      const [ax, az] = source[i], [bx, bz] = source[(i + 1) % source.length];
      area += (ax * bz - bx * az) / 2;
    }
    const outline = area > 0 ? source : source.toReversed();
    area = Math.abs(area);
    const seed = hash(Math.round(outline[0][0] * 10) + (id?.length ?? 0), Math.round(outline[0][1] * 10) + palette);
    const pick = hash(seed * 1e6, 7), third = hash(seed * 1e6, 13);
    const heritage = usage === "heritage" || usage === "place_of_worship";
    const office = /office|commercial|bank|hotel/.test(usage);
    const kind = heritage ? ARCH.heritage : height > 20 && area > 350 && (office || pick < 0.55) ? ARCH.glass
      : office || /retail|shop|restaurant|supermarket/.test(usage) || pick < 0.5 ? ARCH.shop : ARCH.house;
    const base = kind === ARCH.heritage ? BRICK[palette % 2] : scaled(WALLS[Math.floor(seed * WALLS.length)], 0.9 + third * 0.12);
    const accent = kind === ARCH.heritage ? WHITE : scaled(WALLS[Math.floor(third * WALLS.length)], pick < 0.3 ? 0.62 : 1.02);
    const floors = Math.max(1, Math.round(height / 3.1)), storey = height / floors;
    const lip = kind === ARCH.glass ? 0.5 : 0.85, top = height + lip;
    const shape = outline.map(([x, z]) => new Vector2(x, z));
    const roof = scaled(kind === ARCH.heritage ? rgb(0x9c5a45) : rgb(0xa8a196), 0.85 + seed * 0.25);
    for (const t of ShapeUtils.triangulateShape(shape, [])) paint.face(t.map(i => [shape[i].x, height, shape[i].y] as Vec), up, roof, undefined, [0, 1]);

    let longest = 0, longestLength = 0;
    outline.forEach(([x, z], i) => {
      const [nx, nz] = outline[(i + 1) % outline.length];
      const length = Math.hypot(nx - x, nz - z);
      if (length < 0.13) return;
      if (length > longestLength) { longestLength = length; longest = i; }
      const tx = (nx - x) / length, tz = (nz - z) / length, ox = tz, oz = -tx;
      const mx = (x + nx) / 2 + ox * 1.5, mz = (z + nz) / 2 + oz * 1.5;
      const [gap, front] = streets.nearest(mx, mz);
      const street = gap < 7.5 && front !== undefined && Math.abs(((front[2] - front[0]) * tx + (front[3] - front[1]) * tz)
        / (Math.hypot(front[2] - front[0], front[3] - front[1]) || 1)) > 0.6;
      const style = [seed * 255, kind, street ? 1 : 0];
      walls.face([[x, -0.1, z], [nx, -0.1, nz], [nx, top, nz], [x, top, z]], [ox, 0, oz], base,
        [[0, 0, length, height], [length, 0, length, height], [length, top, length, height], [0, top, length, height]], style);
      wall([[x, 0, z], [nx, 0, nz], [nx, top, nz], [x, top, z]]);
      if (length < 1.4) return;
      const box = (along: [number, number], y: [number, number], out: [number, number], c: Rgb) => trim.box(x, z, tx, tz, ox, oz, along, y, out, c);
      // Parapet thickness and coping.
      trim.face([[x, top, z], [nx, top, nz], [nx - ox * 0.18, top, nz - oz * 0.18], [x - ox * 0.18, top, z - oz * 0.18]], up, accent);
      trim.face([[x - ox * 0.18, height, z - oz * 0.18], [nx - ox * 0.18, height, nz - oz * 0.18], [nx - ox * 0.18, top, nz - oz * 0.18], [x - ox * 0.18, top, z - oz * 0.18]], [-ox, 0, -oz], base);
      if (kind === ARCH.glass) return;
      if (kind === ARCH.heritage) {
        for (let f = 1; f <= floors; f++) box([-0.1, length + 0.1], [f * storey - 0.16, f * storey + 0.08], [0, f === floors ? 0.42 : 0.2], WHITE);
        return;
      }
      // These proportions mirror the facade shader so sunshades sit above the drawn openings.
      const bay = 2.7 + seed * 1.1, bays = Math.max(1, Math.floor(length / bay)), width = length / bays;
      const shops = street && kind === ARCH.shop;
      const continuous = third < 0.4;
      const column = Math.floor(hash(seed * 1e6, i) * bays);
      for (let f = shops ? 1 : 0; f < floors; f++) {
        const y = f * storey;
        if (continuous && length > 2.6) box([0, length], [y + 2.42, y + 2.5], [0, 0.42], accent);
        for (let j = 0; j < bays; j++) {
          const c = (j + 0.5) * width, h = hash(seed * 1e6 + f * 31, i * 97 + j);
          const balcony = street && f > 0 && width > 2.2 && (pick < 0.62 ? j === column || j === column + 1 : f % 2 === j % 2);
          if (balcony) {
            const s = c - width / 2 + 0.06, e = c + width / 2 - 0.06;
            box([s, e], [y - 0.06, y + 0.08], [0, 1.02], accent);
            if (third < 0.55) box([s, e], [y + 0.08, y + 0.92], [0.94, 1.02], base);
            else {
              box([s, e], [y + 0.88, y + 0.94], [0.96, 1.01], RAIL);
              box([s, e], [y + 0.46, y + 0.49], [0.97, 1], RAIL);
              for (let k = 0; k <= 8; k++) { const q = s + (e - s) * k / 8; box([q - 0.018, q + 0.018], [y + 0.08, y + 0.9], [0.965, 1], RAIL); }
            }
          } else if (!continuous && (length < 40 || street)) {
            box([c - 0.86, c + 0.86], [y + 2.36, y + 2.43], [0, 0.44], accent);
          }
          if (!balcony && h > 0.86 && f > 0) box([c + 0.75, c + 1.5], [y + 0.32, y + 0.86], [0.03, 0.34], AC);
        }
      }
      if (shops) {
        box([0, length], [storey - 0.12, storey - 0.02], [0, 1.15], accent);
        for (let j = 0; j < bays; j++) {
          if (hash(seed * 1e6 + j, i * 13) < 0.16) continue;
          const cell = Math.floor(hash(seed * 1e6 + j * 7, i + 5) * SHOP_SIGNS);
          const u = cell % SIGN_COLUMNS / SIGN_COLUMNS, v = Math.floor(cell / SIGN_COLUMNS) / SIGN_ROWS;
          const s = j * width + 0.1, e = (j + 1) * width - 0.1, y0 = storey - 0.98, y1 = storey - 0.16;
          const p = (d: number, y: number): Vec => [x + tx * d + ox * 0.16, y, z + tz * d + oz * 0.16];
          // Seen from outside, the wall runs right to left.
          signs.face([p(s, y0), p(e, y0), p(e, y1), p(s, y1)], [ox, 0, oz], WHITE,
            [[u + 1 / SIGN_COLUMNS, v], [u, v], [u, v + 1 / SIGN_ROWS], [u + 1 / SIGN_COLUMNS, v + 1 / SIGN_ROWS]]);
          if (hash(seed * 1e6 + j, i * 5) < 0.3) box([s, e], [storey - 1.06, storey - 1], [0.02, 1.5], [YELLOW, rgb(0x2f6d8f), rgb(0xa23b2e), rgb(0x3f7a52)][cell % 4]);
        }
      }
    });
    // Roof furniture: stair head room, black water tanks and a dish-height mast.
    if (area > 45 && kind !== ARCH.heritage) {
      const [ax, az] = outline[longest], [bx, bz] = outline[(longest + 1) % outline.length];
      const tx = (bx - ax) / longestLength, tz = (bz - az) / longestLength;
      const at = (d: number, o: number): Point => [ax + tx * d - tz * o, az + tz * d + tx * o];
      const room = at(longestLength * (0.3 + seed * 0.4), 3.4);
      if ([[2, 2], [-2, 2], [2, -2], [-2, -2]].every(([a, b]) => inside(outline, room[0] + tx * a - tz * b, room[1] + tz * a + tx * b))) {
        trim.block(room[0], room[1], 3.2, 3.4, height, height + 2.5, tx, tz, base);
        trim.block(room[0], room[1], 3.7, 3.9, height + 2.5, height + 2.62, tx, tz, accent);
      }
      for (let k = 0; k < 1 + (area > 160 ? 2 : 0); k++) {
        const p = at(longestLength * (third * 0.5 + 0.12) + k * 1.7, 1.8);
        if (!inside(outline, p[0], p[1])) continue;
        const ring: Vec[] = [];
        const r = 0.62, y0 = height + 0.35, y1 = y0 + 1.25;
        for (let q = 0; q < 8; q++) ring.push([p[0] + Math.cos(q * Math.PI / 4) * r, y1, p[1] + Math.sin(q * Math.PI / 4) * r]);
        trim.face(ring, up, TANK);
        ring.forEach((m, q) => {
          const n = ring[(q + 1) % 8], angle = (q + 0.5) * Math.PI / 4;
          trim.face([[m[0], y0, m[2]], [n[0], y0, n[2]], n, m], [Math.cos(angle), 0, Math.sin(angle)], TANK);
        });
        trim.block(p[0], p[1], 1.1, 1.1, height, y0, tx, tz, CONCRETE);
      }
    }
  }

  if (origin) LANDMARKS.forEach((l, i) => {
    if (Math.floor(l.x / 512) * 512 !== origin[0] || Math.floor(l.z / 512) * 512 !== origin[1]) return;
    const slot = SHOP_SIGNS + i, u = slot % SIGN_COLUMNS / SIGN_COLUMNS, v = Math.floor(slot / SIGN_COLUMNS) / SIGN_ROWS;
    buildLandmark(l, { paint, walls, signs, wall, cell: [u, v, u + 1 / SIGN_COLUMNS, v + 1 / SIGN_ROWS] });
  });
  for (const [height, ring] of towers ?? []) lighthouse(paint, height, ring, wall);
  return {
    road: road.finish(), paint: paint.finish(), walls: walls.finish(), trim: trim.finish(), signs: signs.finish(),
    lamps: new Float32Array(lamps), poles: new Float32Array(poles), trees: new Float32Array(trees), features: new Float32Array(spots),
    colliders: new Float32Array(colliders), colliderIndex: new Uint32Array(colliderIndex),
  };
}

/** Marina lighthouse: original simplified model. Footprint and total height come from OSM. */
function lighthouse(target: Builder, height: number, ring: Point[], wall: (points: Vec[]) => void) {
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const red = rgb(0xb5342b), white = rgb(0xf1ede2);
  const sides = 3, turn = 0.5;
  const prism = (r0: number, r1: number, y0: number, y1: number, c: Rgb, n = sides) => {
    const at = (i: number, r: number, y: number): Vec => [cx + Math.cos(turn + i * 2 * Math.PI / n) * r, y, cz + Math.sin(turn + i * 2 * Math.PI / n) * r];
    for (let i = 0; i < n; i++) {
      const a = turn + (i + 0.5) * 2 * Math.PI / n;
      target.face([at(i, r0, y0), at(i + 1, r0, y0), at(i + 1, r1, y1), at(i, r1, y1)], [Math.cos(a), 0, Math.sin(a)], c);
    }
    target.face(Array.from({ length: n }, (_, i) => at(i, r1, y1)), [0, 1, 0], white);
  };
  prism(8.5, 8.5, 0, 4.2, white, 10);
  const shaft = height - 8, bands = 9;
  for (let i = 0; i < bands; i++) {
    const r = (k: number) => 5.6 - 1.7 * k / bands;
    prism(r(i), r(i + 1), 4.2 + (shaft - 4.2) * i / bands, 4.2 + (shaft - 4.2) * (i + 1) / bands, i % 2 ? white : red);
  }
  prism(5.4, 5.4, shaft, shaft + 1.1, white, 12);
  prism(2.5, 2.5, shaft + 1.1, shaft + 5, rgb(0x32444c), 12);
  prism(2.9, 0.3, shaft + 5, height, red, 12);
  for (let i = 0; i < 10; i++) {
    const p = (k: number): Point => [cx + Math.cos(turn + k * Math.PI / 5) * 8.5, cz + Math.sin(turn + k * Math.PI / 5) * 8.5];
    const [ax, az] = p(i), [bx, bz] = p(i + 1);
    wall([[ax, 0, az], [bx, 0, bz], [bx, 20, bz], [ax, 20, az]]);
  }
}

export function transferables(mesh: TileMesh): Transferable[] {
  const surfaces = [mesh.road, mesh.paint, mesh.walls, mesh.trim, mesh.signs];
  return [
    ...surfaces.flatMap(s => [s.position, s.normal, s.tint, s.extra, s.style, s.index]),
    mesh.lamps, mesh.poles, mesh.trees, mesh.features, mesh.colliders, mesh.colliderIndex,
  ].map(array => array.buffer as ArrayBuffer);
}
