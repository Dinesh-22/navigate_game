import type { Landmark } from "./landmarks";
import type { Builder, Vec } from "./tile-mesh";

type Rgb = readonly [number, number, number];
export type LandmarkTargets = { paint: Builder; walls: Builder; signs: Builder; wall(points: Vec[]): void; /** Atlas rectangle for a landmark name: u0, v0, u1, v1. */ cell: readonly [number, number, number, number] };
const rgb = (hex: number): Rgb => [hex >> 16 & 255, hex >> 8 & 255, hex & 255];
const shade = (c: Rgb, k: number): Rgb => [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];
const DARK = rgb(0x2c2a29), GLASS = rgb(0x31485a), SLATE = rgb(0x6d4a40), GOLD = rgb(0xd9a53a), STONE = rgb(0xb9ad98), STEEL = rgb(0x9aa3a8), WHITE = rgb(0xf0ece2), PAVE = rgb(0xb3a994);
// Facade shader kinds, see ARCH in tile-mesh.
const PLAIN_GLASS = 2, ARCHED = 3;
const QUARTER = Math.PI / 2;

/** A building frame. Local x runs across the front, y is up and z points out of the front. */
class Frame {
  constructor(readonly to: LandmarkTargets, readonly x: number, readonly z: number, readonly turn: number) {}
  sub(x: number, z: number, turn = 0) { const p = this.at(x, 0, z); return new Frame(this.to, p[0], p[2], this.turn + turn); }
  at(x: number, y: number, z: number): Vec { const c = Math.cos(this.turn), s = Math.sin(this.turn); return [this.x + x * c + z * s, y, this.z - x * s + z * c]; }
  along(x: number, y: number, z: number): Vec { const l = Math.hypot(x, y, z) || 1, c = Math.cos(this.turn), s = Math.sin(this.turn); return [(x * c + z * s) / l, y / l, (z * c - x * s) / l]; }
  face(points: Vec[], n: Vec, color: Rgb) { this.to.paint.face(points.map(p => this.at(...p)), this.along(...n), color); }
  /** Four sides and a top. */
  box(x: number, z: number, w: number, d: number, y0: number, y1: number, color: Rgb) {
    const a = w / 2, b = d / 2;
    this.face([[x - a, y0, z + b], [x + a, y0, z + b], [x + a, y1, z + b], [x - a, y1, z + b]], [0, 0, 1], color);
    this.face([[x - a, y0, z - b], [x + a, y0, z - b], [x + a, y1, z - b], [x - a, y1, z - b]], [0, 0, -1], color);
    this.face([[x + a, y0, z - b], [x + a, y0, z + b], [x + a, y1, z + b], [x + a, y1, z - b]], [1, 0, 0], color);
    this.face([[x - a, y0, z - b], [x - a, y0, z + b], [x - a, y1, z + b], [x - a, y1, z - b]], [-1, 0, 0], color);
    this.face([[x - a, y1, z - b], [x + a, y1, z - b], [x + a, y1, z + b], [x - a, y1, z + b]], [0, 1, 0], color);
    if (y0 > 2) this.face([[x - a, y0, z - b], [x + a, y0, z - b], [x + a, y0, z + b], [x - a, y0, z + b]], [0, -1, 0], shade(color, 0.8));
  }
  /** Walls whose openings come from the facade shader, plus a flat roof and collision. */
  hall(x: number, z: number, w: number, d: number, h: number, color: Rgb, kind: number, solid = true) {
    const a = w / 2, b = d / 2, corners: [number, number][] = [[x - a, z + b], [x + a, z + b], [x + a, z - b], [x - a, z - b]], normals: Vec[] = [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]];
    corners.forEach(([x0, z0], i) => {
      const [x1, z1] = corners[(i + 1) % 4], length = Math.hypot(x1 - x0, z1 - z0);
      this.to.walls.face([this.at(x0, -0.1, z0), this.at(x1, -0.1, z1), this.at(x1, h, z1), this.at(x0, h, z0)], this.along(...normals[i]), color, [[0, 0, length, h], [length, 0, length, h], [length, h, length, h], [0, h, length, h]], [110, kind, 0]);
    });
    this.face([[x - a, h, z - b], [x + a, h, z - b], [x + a, h, z + b], [x - a, h, z + b]], [0, 1, 0], kind === PLAIN_GLASS ? PAVE : SLATE);
    if (solid) this.solid(x, z, w, d, h);
  }
  solid(x: number, z: number, w: number, d: number, h: number) {
    const a = w / 2, b = d / 2, c: [number, number][] = [[x - a, z - b], [x + a, z - b], [x + a, z + b], [x - a, z + b]];
    c.forEach(([x0, z0], i) => { const [x1, z1] = c[(i + 1) % 4]; this.to.wall([this.at(x0, 0, z0), this.at(x1, 0, z1), this.at(x1, h, z1), this.at(x0, h, z0)]); });
  }
  /** Surface of revolution from [radius, height] pairs. Covers domes, columns, minarets and spires. */
  turned(x: number, z: number, profile: [number, number][], sides: number, color: Rgb | ((i: number) => Rgb)) {
    for (let i = 0; i < profile.length - 1; i++) {
      const [r0, y0] = profile[i], [r1, y1] = profile[i + 1], c = typeof color === "function" ? color(i) : color;
      for (let k = 0; k < sides; k++) {
        const p = (q: number, r: number, y: number): Vec => { const t = (q + 0.5) / sides * Math.PI * 2; return [x + Math.cos(t) * r, y, z + Math.sin(t) * r]; };
        const m = (k + 1) / sides * Math.PI * 2, slope = Math.hypot(y1 - y0, r0 - r1) || 1, out = (y1 - y0) / slope, up = (r0 - r1) / slope;
        const points = [p(k, r0, y0), p(k + 1, r0, y0), p(k + 1, r1, y1), p(k, r1, y1)];
        this.face(r1 < 0.01 ? points.slice(0, 3) : r0 < 0.01 ? points.slice(1) : points, [Math.cos(m) * out, up, Math.sin(m) * out], c);
      }
    }
  }
  dome(x: number, z: number, r: number, y: number, color: Rgb, bulge = 1.08, sides = 16) {
    const profile: [number, number][] = [[r, y]];
    for (let i = 1; i <= 7; i++) { const t = i / 7 * QUARTER; profile.push([r * (i < 4 ? bulge - (bulge - 1) * Math.abs(i - 1.5) / 2 : 1) * Math.cos(t), y + r * 1.12 * Math.sin(t)]); }
    profile[7][0] = 0;
    this.turned(x, z, profile, sides, color);
    this.turned(x, z, [[0.16, y + r * 1.1], [0.1, y + r * 1.1 + 0.9], [0.26, y + r * 1.1 + 1.1], [0, y + r * 1.1 + 2.2]], 6, GOLD);
  }
  pyramid(x: number, z: number, w: number, d: number, y: number, h: number, color: Rgb) {
    const a = w / 2, b = d / 2, tip: Vec = [x, y + h, z];
    this.face([[x - a, y, z + b], [x + a, y, z + b], tip], [0, b, h], color); this.face([[x - a, y, z - b], [x + a, y, z - b], tip], [0, b, -h], color);
    this.face([[x + a, y, z - b], [x + a, y, z + b], tip], [h, a, 0], color); this.face([[x - a, y, z - b], [x - a, y, z + b], tip], [-h, a, 0], color);
  }
  /** Pitched roof with its ridge along x, or along z when `deep`. */
  gable(x: number, z: number, w: number, d: number, y: number, h: number, color: Rgb, end: Rgb, deep = false) {
    if (deep) { this.sub(x, z, QUARTER).gable(0, 0, d, w, y, h, color, end); return; }
    const a = w / 2, b = d / 2;
    for (const s of [1, -1]) {
      this.face([[x - a, y, z + b * s], [x + a, y, z + b * s], [x + a, y + h, z], [x - a, y + h, z]], [0, b, h * s], color);
      this.face([[x + a * s, y, z - b], [x + a * s, y, z + b], [x + a * s, y + h, z]], [s, 0, 0], end);
    }
  }
  /** Pointed or round arch panel on a front-facing plane at `z`. */
  arch(x: number, y: number, z: number, w: number, h: number, color: Rgb, pointed = false) {
    const r = w / 2, top = h - (pointed ? r * 1.35 : r), points: Vec[] = [[x - r, y, z], [x + r, y, z]];
    for (let i = 0; i <= 8; i++) { const t = i / 8 * Math.PI, c = Math.cos(t), lift = pointed ? 1.35 * (1 - Math.abs(c) ** 1.35) : Math.sin(t); points.push([x + c * r, y + top + lift * r, z]); }
    this.face(points, [0, 0, 1], color);
  }
  /** Row of openings with raised surrounds. */
  arcade(x0: number, x1: number, y: number, z: number, h: number, count: number, color: Rgb, trim: Rgb, pointed = false) {
    const step = (x1 - x0) / count;
    for (let i = 0; i < count; i++) { const x = x0 + (i + 0.5) * step; this.arch(x, y, z + 0.1, step * 0.8, h, trim, pointed); this.arch(x, y, z + 0.2, step * 0.6, h - step * 0.13, color, pointed); }
  }
  sign(x: number, y: number, z: number, w: number, h = w / 4) {
    const [u0, v0, u1, v1] = this.to.cell;
    this.to.signs.face([this.at(x - w / 2, y, z), this.at(x + w / 2, y, z), this.at(x + w / 2, y + h, z), this.at(x - w / 2, y + h, z)], this.along(0, 0, 1), [255, 255, 255], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  }
  sides(w: number, d: number, each: (f: Frame, width: number, reach: number) => void) { for (let i = 0; i < 4; i++) each(this.sub(0, 0, i * QUARTER), i % 2 ? d : w, (i % 2 ? w : d) / 2); }
}

/** Square tower with paired openings, a clock stage and a spire, dome or battlement. */
function clockTower(f: Frame, size: number, height: number, wall: Rgb, trim: Rgb, cap: Landmark["cap"], from = 0) {
  const shaft = height * (cap === "none" ? 0.94 : 0.7), belfry = shaft * 0.78;
  f.box(0, 0, size, size, from, shaft, wall);
  for (const y of [from + (shaft - from) * 0.34, belfry - 0.5, shaft]) f.box(0, 0, size + 0.8, size + 0.8, y - 0.35, y + 0.35, trim);
  f.sides(size, size, (side, w, reach) => {
    for (const s of [-1, 1]) side.box(s * (w / 2 - 0.35), reach, 0.9, 0.5, from, shaft, trim);
    side.arcade(-w * 0.34, w * 0.34, belfry + 0.5, reach, shaft - belfry - 1.4, 2, DARK, trim);
    const r = w * 0.27, y = belfry - r - 1.7, dial = (radius: number, z: number, c: Rgb) => side.face(Array.from({ length: 20 }, (_, i): Vec => [Math.cos(i / 10 * Math.PI) * radius, y + Math.sin(i / 10 * Math.PI) * radius, z]), [0, 0, 1], c);
    dial(r * 1.2, reach + 0.12, trim); dial(r, reach + 0.2, rgb(0xf7f3e6));
    const hand = (angle: number, length: number, t: number) => { const c = Math.cos(angle), s = Math.sin(angle); side.face([[-s * t, y + c * t, reach + 0.28], [s * t, y - c * t, reach + 0.28], [c * length + s * t, y + s * length - c * t, reach + 0.28], [c * length - s * t, y + s * length + c * t, reach + 0.28]], [0, 0, 1], DARK); };
    hand(2.1, r * 0.55, 0.12); hand(0.9, r * 0.82, 0.08);
  });
  if (cap === "none") { f.sides(size, size, (side, w, reach) => { for (let i = 0; i < 4; i++) side.box((i - 1.5) * w / 4, reach - 0.3, w / 7, 0.6, shaft + 0.35, shaft + 1.5, trim); }); return; }
  for (const x of [-1, 1]) for (const z of [-1, 1]) f.turned(x * size * 0.46, z * size * 0.46, [[size * 0.1, shaft], [size * 0.1, shaft + size * 0.34], [size * 0.13, shaft + size * 0.36], [0, shaft + size * 0.62]], 8, trim);
  if (cap === "spire") {
    f.box(0, 0, size * 0.72, size * 0.72, shaft, shaft + size * 0.22, wall);
    f.pyramid(0, 0, size * 0.86, size * 0.86, shaft + size * 0.22, height - shaft - size * 0.22, shade(SLATE, 0.8));
  } else {
    f.turned(0, 0, [[size * 0.42, shaft], [size * 0.42, shaft + size * 0.3], [size * 0.48, shaft + size * 0.33]], 12, trim);
    f.dome(0, 0, size * 0.44, shaft + size * 0.33, trim, 1.14);
  }
}

/** Madras Gothic and Indo-Saracenic public buildings: arcaded brick with white dressings. */
function palace(f: Frame, l: Landmark, depth = l.depth, z = 0) {
  const { width: w, height: h } = l, wall = rgb(l.wall ?? 0xa8452f), trim = rgb(l.trim ?? 0xe9e4d6), b = f.sub(0, z), floors = Math.max(2, Math.round(h / 6.2)), storey = h / floors, pointed = l.cap === "dome";
  b.hall(0, 0, w, depth, h, wall, ARCHED);
  b.sides(w, depth, (side, width, reach) => {
    for (let i = 1; i <= floors; i++) side.box(0, reach + 0.2, width + 0.8, 0.7, i * storey - 0.4, i * storey + 0.15, trim);
    side.box(0, reach - 0.1, width, 0.4, h + 0.15, h + 1.25, wall);
    side.box(0, reach - 0.05, width + 0.2, 0.7, h + 1.25, h + 1.5, trim);
    const n = Math.max(3, Math.round(width / 5.2));
    side.arcade(-width / 2 + 1.5, width / 2 - 1.5, 0, reach, storey - 0.9, n, DARK, trim, pointed);
    for (let i = 0; i <= n; i++) side.box(-width / 2 + 1.5 + i * (width - 3) / n, reach + 0.25, 0.7, 0.6, 0, h, i % 3 ? shade(wall, 0.92) : trim);
  });
  // Corner pavilions.
  const post = Math.min(7, w * 0.09 + 2.4), crown = h * 1.22;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const c = b.sub(sx * (w / 2 - post * 0.3), sz * (depth / 2 - post * 0.3));
    c.box(0, 0, post, post, 0, crown, wall);
    c.box(0, 0, post + 0.6, post + 0.6, crown, crown + 0.5, trim);
    c.sides(post, post, (side, _, reach) => { side.arcade(-post * 0.3, post * 0.3, h * 0.12, reach, h * 0.34, 1, DARK, trim, pointed); side.arcade(-post * 0.36, post * 0.36, h * 0.62, reach, h * 0.44, 2, DARK, trim, pointed); });
    if (l.cap === "dome") c.dome(0, 0, post * 0.42, crown + 0.5, trim, 1.16, 12);
    else if (l.cap === "none") c.box(0, 0, post * 0.8, post * 0.8, crown + 0.5, crown + 1.4, trim);
    else c.pyramid(0, 0, post + 0.3, post + 0.3, crown + 0.5, post * 1.1, SLATE);
  }
  // Entrance bay.
  const bay = Math.min(22, w * 0.2), front = depth / 2 + 1.6;
  b.box(0, front - 1.4, bay, 3.4, 0, h + 1.4, wall);
  b.arch(0, 0, front + 0.42, bay * 0.62, h * 0.82, trim, pointed); b.arch(0, 0, front + 0.54, bay * 0.5, h * 0.74, DARK, pointed);
  b.gable(0, front - 1.4, bay, 3.4, h + 1.4, bay * 0.2, SLATE, wall, true);
  if (l.cap === "none") for (let i = 0; i < 8; i++) b.turned((i - 3.5) * w / 11, depth / 2 + 3.4, [[0.75, 0], [0.62, h * 0.9], [0.95, h * 0.94], [0.95, h]], 10, trim);
  if (l.cap === "none") b.box(0, depth / 2 + 2.2, w * 0.7, 4.2, h, h + 1.6, trim);
  const top = h + 1.4;
  b.sign(0, h * 0.8 + 0.5, front + 0.72, Math.min(bay * 0.94, 15));
  if (l.tower) clockTower(b.sub((l.towerAt ?? 0) * w, l.towerAt && Math.abs(l.towerAt) > 0.3 ? depth / 2 - 4 : 0), Math.min(11, Math.max(6, l.tower * 0.22)), l.tower, wall, trim, l.cap);
  else if (l.cap === "dome") { b.turned(0, 0, [[8.6, top], [8.6, top + 4], [9.4, top + 4.4]], 16, trim); b.dome(0, 0, 8.4, top + 4.4, rgb(0xcfd6d0), 1.12, 20); }
}

/** Head house, platforms, vaulted sheds and waiting trains. */
function station(f: Frame, l: Landmark) {
  palace(f, l);
  const { width: w, depth: d, height: h } = l, wall = rgb(l.wall!), trim = rgb(l.trim!);
  // Pitched roofs and end wings.
  for (const s of [-1, 1]) { f.gable(s * w * 0.29, 0, w * 0.34, d * 0.92, h + 1.2, 5, SLATE, wall); f.box(s * w * 0.43, d / 2 + 0.9, w * 0.1, 2.4, 0, h + 2.4, wall); f.gable(s * w * 0.43, d / 2 + 0.9, w * 0.1, 2.4, h + 2.4, 3, SLATE, trim, true); f.arch(s * w * 0.43, h * 0.5, d / 2 + 2.24, w * 0.055, h * 0.46, DARK); }
  // Porte-cochere for autos and taxis.
  const reach = d / 2 + 8;
  f.box(0, reach - 2, w * 0.44, 7, 5.2, 5.9, trim);
  for (let i = 0; i <= 8; i++) f.turned((i / 8 - 0.5) * w * 0.42, reach + 1, [[0.42, 0], [0.34, 4.6], [0.6, 5.2]], 8, trim);
  f.sign(0, 5.95, reach + 1.55, 13, 3.1);
  if (!l.shed) return;
  const [sw, sd, sx] = l.shed, spans = Math.max(3, Math.round(sw / 24)), span = sw / spans, back = -d / 2 - 3, eave = 6.6, rise = span * 0.2, bays = Math.max(3, Math.round(sd / 12));
  const s = f.sub(sx, back - sd / 2);
  s.solid(0, 0, sw, sd, 6);
  for (let i = 0; i < spans; i++) {
    const cx = (i - (spans - 1) / 2) * span;
    // Island platform, two tracks and the trains standing at them.
    s.box(cx, 0, span * 0.38, sd, 0, 0.9, PAVE);
    for (const e of [-1, 1]) s.box(cx + e * span * 0.185, 0, 0.35, sd, 0.9, 0.93, rgb(0xd9b13c));
    for (const e of [-1, 1]) for (const r of [-0.75, 0.75]) s.box(cx + e * span * 0.34 + r, 0, 0.12, sd, 0, 0.18, STEEL);
    for (const e of [-1, 1]) if ((i * 2 + (e > 0 ? 1 : 0)) % 3) train(s, cx + e * span * 0.335, sd, i + e);
    for (let q = 0; q < 6; q++) {
      const a = q / 6 * Math.PI, z = (q + 1) / 6 * Math.PI, x0 = cx - Math.cos(a) * span / 2, x1 = cx - Math.cos(z) * span / 2, y0 = eave + Math.sin(a) * rise, y1 = eave + Math.sin(z) * rise, m = (a + z) / 2;
      const skin = q === 2 || q === 3 ? rgb(0xc9d3d2) : rgb(0x8e979a);
      s.face([[x0, y0, -sd / 2], [x1, y1, -sd / 2], [x1, y1, sd / 2], [x0, y0, sd / 2]], [-Math.cos(m) * rise, span / 2 * Math.sin(m), 0], skin);
      s.face([[x0, y0 - 0.12, -sd / 2], [x1, y1 - 0.12, -sd / 2], [x1, y1 - 0.12, sd / 2], [x0, y0 - 0.12, sd / 2]], [Math.cos(m) * rise, -span / 2 * Math.sin(m), 0], shade(skin, 0.7));
    }
    for (let k = 0; k <= bays; k++) {
      const z = (k / bays - 0.5) * (sd - 1);
      for (const e of [-1, 1]) { s.turned(cx + e * span * 0.12, z, [[0.17, 0.9], [0.14, eave]], 6, rgb(0x5c6b66)); }
      s.box(cx, z, span, 0.16, eave - 0.1, eave + 0.22, rgb(0x55625f));
    }
  }
}
/** A rake of coaches led by a red electric locomotive. */
function train(f: Frame, x: number, length: number, seed: number) {
  const liveries: [Rgb, Rgb][] = [[rgb(0x2a4f86), rgb(0x9fc0da)], [rgb(0xa42a2c), rgb(0xc9ccd0)], [rgb(0x2c6a5a), rgb(0xe5d9b0)]], [body, band] = liveries[Math.abs(seed) % 3];
  const coach = Math.min(22, length - 6), count = Math.min(9, Math.floor((length - 4) / (coach + 1.4)));
  for (let i = 0; i < count; i++) {
    const z = length / 2 - 4 - coach / 2 - i * (coach + 1.4), engine = i === 0 && count > 2, c = engine ? rgb(0xc43a2b) : body;
    f.box(x, z, 2.7, coach - 1, 0.35, 0.95, DARK);
    f.box(x, z, 3.1, coach, 0.95, 3.5, c);
    f.box(x, z, 3.14, coach + 0.02, engine ? 1.7 : 2.05, engine ? 2.05 : 2.85, engine ? rgb(0xe8e1cf) : band);
    if (!engine) for (const e of [-1, 1]) for (let k = 0; k < 9; k++) f.box(x + e * 1.58, z + (k - 4) * coach / 9.6, 0.06, 1.25, 2.12, 2.78, DARK);
    else for (const e of [-1, 1]) f.box(x, z + e * (coach / 2 + 0.03), 2.3, 0.08, 2.5, 3.2, DARK);
    f.box(x, z, 2.6, coach - 0.3, 3.5, 3.95, STEEL);
  }
}

const TIERS = [0xc65b4a, 0x3f8d87, 0xd9a441, 0x5b79b5, 0xc97fa0, 0x6fa05a, 0xe0c27a].map(rgb);
/** Tapering Dravidian gateway with painted figures on every storey and brass kalasams along the ridge. */
function gopuram(f: Frame, width: number, depth: number, height: number, seed = 0) {
  const base = height * 0.24, count = Math.max(3, Math.round(height / 5)), top = height * 0.86, step = (top - base) / count;
  f.box(0, 0, width, depth, 0, base, STONE);
  for (const s of [0, 1]) { const g = f.sub(0, 0, s * Math.PI); g.arch(0, 0, depth / 2 + 0.12, width * 0.27, base * 0.86, rgb(0x54402c)); g.box(-width * 0.19, depth / 2 + 0.2, width * 0.05, 0.5, 0, base * 0.9, shade(STONE, 0.86)); g.box(width * 0.19, depth / 2 + 0.2, width * 0.05, 0.5, 0, base * 0.9, shade(STONE, 0.86)); }
  f.box(0, 0, width + 1, depth + 1, base, base + 0.6, rgb(0xe9d9b0));
  for (let i = 0; i < count; i++) {
    const k = 1 - 0.52 * i / count, y = base + 0.6 + i * step, w = width * 0.92 * k, d = depth * 0.86 * k, tone = shade(TIERS[(i + seed) % TIERS.length], 1.08);
    f.box(0, 0, w, d, y, y + step * 0.78, tone);
    f.box(0, 0, w + 0.9, d + 0.9, y + step * 0.78, y + step, rgb(0xf0e3bf));
    f.sides(w, d, (side, sw, reach) => {
      side.arch(0, y + 0.05, reach + 0.22, Math.min(2.2, sw * 0.16), step * 0.72, DARK);
      const n = Math.max(2, Math.round(sw / 1.5));
      for (let q = 0; q < n; q++) {
        const x = (q + 0.5 - n / 2) * sw / n;
        if (Math.abs(x) < sw * 0.1) continue;
        const c = TIERS[(q * 3 + i + seed) % TIERS.length], h = step * (q % 2 ? 0.7 : 0.56);
        // Body, head and crown read as sculpture from the street.
        side.box(x, reach + 0.24, sw / n * 0.42, 0.5, y, y + h * 0.66, c);
        side.box(x, reach + 0.28, sw / n * 0.24, 0.4, y + h * 0.66, y + h * 0.88, rgb(0xd8a27c));
        side.pyramid(x, reach + 0.28, sw / n * 0.28, 0.42, y + h * 0.88, h * 0.26, GOLD);
      }
    });
  }
  // Barrel-vaulted crown.
  const w = width * 0.46, d = depth * 0.46, y = base + 0.6 + count * step, r = d / 2;
  for (let q = 0; q < 8; q++) {
    const a = q / 8 * Math.PI, b = (q + 1) / 8 * Math.PI, m = (a + b) / 2, rise = height - y - 1.2;
    f.face([[-w / 2, y + Math.sin(a) * rise, Math.cos(a) * r], [w / 2, y + Math.sin(a) * rise, Math.cos(a) * r], [w / 2, y + Math.sin(b) * rise, Math.cos(b) * r], [-w / 2, y + Math.sin(b) * rise, Math.cos(b) * r]], [0, Math.sin(m) * r, Math.cos(m) * rise], shade(TIERS[(seed + 2) % 7], q % 2 ? 1.05 : 0.9));
  }
  for (const s of [-1, 1]) f.sub(s * w / 2, 0, s * QUARTER).arch(0, y, 0.05, d, height - y - 1.2, rgb(0xe0b85a));
  const pots = Math.max(3, Math.round(w / 1.5));
  for (let i = 0; i < pots; i++) f.turned((i + 0.5 - pots / 2) * w / pots, 0, [[0.16, height - 1.3], [0.34, height - 0.95], [0.12, height - 0.6], [0, height]], 6, GOLD);
}
function temple(f: Frame, l: Landmark) {
  const { width: w, depth: d, height: h } = l, gate = Math.min(w * 0.4, h * 0.55), thick = gate * 0.62, wallHeight = 4.6, z = d / 2 - thick / 2;
  // Red and white striped compound wall, a signature of Tamil temples.
  const stripes = (g: Frame, length: number, reach: number) => { const n = Math.round(length / 1.3); for (let i = 0; i < n; i++) g.box((i + 0.5 - n / 2) * length / n, reach - 0.4, length / n, 0.8, 0, wallHeight, i % 2 ? rgb(0xb23a2c) : WHITE); };
  f.sides(w, d, (side, length, reach) => stripes(side, length, reach));
  f.solid(0, 0, w, d, wallHeight);
  f.face([[-w / 2, 0.02, -d / 2], [w / 2, 0.02, -d / 2], [w / 2, 0.02, d / 2], [-w / 2, 0.02, d / 2]], [0, 1, 0], PAVE);
  gopuram(f.sub(0, z), gate, thick, h);
  gopuram(f.sub(0, -d / 2 + thick * 0.4), gate * 0.6, thick * 0.6, h * 0.58, 3);
  // Pillared hall and sanctum tower.
  const hall = d * 0.42;
  f.box(0, -d * 0.02, w * 0.5, hall, 5.4, 6.3, rgb(0xe6d6b0));
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) f.box(s * w * 0.235, -d * 0.02 + (i - 2.5) * hall / 6.2, 0.9, 0.9, 0, 5.4, STONE);
  f.box(0, -d * 0.04, w * 0.38, hall * 0.8, 0, 5.4, shade(STONE, 0.9));
  for (const [x, zz, s] of [[0, -d * 0.12, 1], [-w * 0.3, -d * 0.24, 0.62], [w * 0.3, -d * 0.24, 0.62], [w * 0.3, d * 0.12, 0.5]]) {
    const v = f.sub(x, zz), r = w * 0.085 * s + 1;
    v.box(0, 0, r * 2, r * 2, 0, 6.3, STONE);
    for (let i = 0; i < 3; i++) v.box(0, 0, r * (1.9 - i * 0.4), r * (1.9 - i * 0.4), 6.3 + i * r * 0.62, 6.3 + (i + 1) * r * 0.62, TIERS[(i * 2 + 1) % 7]);
    v.dome(0, 0, r * 0.6, 6.3 + r * 1.86, GOLD, 1.12, 10);
  }
  f.turned(w * 0.0, d * 0.24, [[0.7, 0], [0.7, 1.2], [0.24, 1.4], [0.2, h * 0.4], [0, h * 0.42]], 8, GOLD);
  f.sign(0, wallHeight + 0.4, d / 2 + 0.7, Math.min(gate * 0.8, 9));
}

function church(f: Frame, l: Landmark) {
  const { width: w, depth: d, height: h } = l, wall = rgb(l.wall ?? 0xf1eee6), spire = l.tower ?? h * 2, size = Math.min(w * 0.42, 9), roof = rgb(0x9a4b38);
  const nave = d - size, z = -size / 2;
  f.hall(0, z, w, nave, h, wall, ARCHED);
  f.gable(0, z, w + 1, nave + 0.6, h, w * 0.34, roof, wall, true);
  f.sides(w, d, (side, length, reach) => { if (side.turn === f.turn) return; const n = Math.max(3, Math.round(length / 5)); for (let i = 0; i <= n; i++) side.box((i / n - 0.5) * (length - 1), reach - (reach > w ? size * 0 : 0) + 0.4, 0.9, 1.2, 0, h * 0.86, shade(wall, 0.95)); });
  const t = f.sub(0, d / 2 - size / 2), shaft = spire * 0.56;
  f.solid(0, d / 2 - size / 2, size, size, h);
  t.box(0, 0, size, size, 0, shaft, wall);
  for (const y of [h * 0.55, h, shaft]) t.box(0, 0, size + 0.7, size + 0.7, y - 0.3, y + 0.3, shade(wall, 0.9));
  t.sides(size, size, (side, length, reach) => { side.arch(0, 0, reach + 0.12, length * 0.46, h * 0.46, rgb(0x5a3d28), true); side.arcade(-length * 0.32, length * 0.32, shaft * 0.66, reach, shaft * 0.26, 2, DARK, shade(wall, 0.92), true); });
  for (const x of [-1, 1]) for (const zz of [-1, 1]) t.turned(x * size * 0.45, zz * size * 0.45, [[0.6, shaft], [0.6, shaft + 1.6], [0, shaft + 5]], 6, wall);
  t.turned(0, 0, [[size * 0.5, shaft + 0.3], [size * 0.3, shaft + (spire - shaft) * 0.42], [0, spire]], 8, l.wall === 0xf3f1ea ? WHITE : shade(wall, 0.96));
  t.box(0, 0, 0.16, 0.16, spire - 0.3, spire + 2, DARK); t.box(0, 0, 1.1, 0.16, spire + 1, spire + 1.2, DARK);
  // Front gable shoulders and rose window.
  f.box(0, d / 2 - size, w + 0.6, 1, 0, h + w * 0.2, wall);
  t.sign(0, h * 0.56, size / 2 + 0.3, size * 0.96);
  f.face(Array.from({ length: 14 }, (_, i): Vec => [Math.cos(i / 7 * Math.PI) * size * 0.2, h * 0.94 + size * 0.24 + Math.sin(i / 7 * Math.PI) * size * 0.2, d / 2 + 0.2]), [0, 0, 1], rgb(0x35537a));
}

function mosque(f: Frame, l: Landmark) {
  const { width: w, depth: d, height: h } = l, wall = rgb(l.wall ?? 0xf1efe6), tall = l.tower ?? h * 2.6, trim = shade(wall, 1.06), n = Math.round(w / 5) | 1, green = rgb(0x4d8a72);
  f.hall(0, 0, w, d, h, wall, ARCHED);
  f.sides(w, d, (side, length, reach) => {
    side.arcade(-length / 2 + 1, length / 2 - 1, 0, reach, h * 0.74, Math.max(3, Math.round(length / 5)), rgb(0x3d4a45), trim, true);
    side.box(0, reach + 0.2, length + 0.8, 1, h - 0.6, h, trim);
    for (let i = 0; i < n * 2; i++) side.box((i + 0.5 - n) * length / (n * 2), reach, length / (n * 4), 0.4, h, h + 1.1, trim);
  });
  f.turned(0, 0, [[w * 0.17, h], [w * 0.17, h + 3], [w * 0.185, h + 3.3]], 16, trim); f.dome(0, 0, w * 0.17, h + 3.3, l.wall ? shade(wall, 0.95) : green, 1.2, 20);
  for (const s of [-1, 1]) { f.turned(s * w * 0.32, 0, [[w * 0.09, h], [w * 0.09, h + 1.8], [w * 0.1, h + 2]], 12, trim); f.dome(s * w * 0.32, 0, w * 0.09, h + 2, l.wall ? shade(wall, 0.95) : green, 1.2, 14); }
  for (const x of [-1, 1]) for (const z of l.wall ? [1] : [1, -1]) {
    const m = f.sub(x * (w / 2 + 0.6), z * (d / 2 + 0.6)), r = 1.7;
    m.turned(0, 0, [[r * 1.25, 0], [r * 1.25, h * 0.4], [r, h * 0.44], [r * 0.9, tall * 0.55], [r * 1.5, tall * 0.57], [r * 1.5, tall * 0.6], [r * 0.8, tall * 0.61], [r * 0.7, tall * 0.8], [r * 1.25, tall * 0.82], [r * 1.25, tall * 0.85], [r * 0.7, tall * 0.86], [r * 0.7, tall * 0.92]], 12, i => i === 4 || i === 8 ? green : trim);
    m.dome(0, 0, r * 0.75, tall * 0.92, green, 1.2, 12);
  }
  f.sign(0, h * 0.78, d / 2 + 0.75, 9);
}

/** Bowl with raked seating, tensile canopies, floodlights and a green pitch. */
function stadium(f: Frame, l: Landmark) {
  const { width: w, depth: d, height: h } = l, sides = 48, seats = rgb(l.wall ?? 0x3f78a8), chepauk = l.width === l.depth;
  const at = (i: number, k: number, y: number): Vec => { const t = i / sides * Math.PI * 2; return [Math.cos(t) * w / 2 * k, y, Math.sin(t) * d / 2 * k]; };
  const ring = (i: number, k0: number, y0: number, k1: number, y1: number, n: Vec, c: Rgb) => f.face([at(i, k0, y0), at(i + 1, k0, y0), at(i + 1, k1, y1), at(i, k1, y1)], n, c);
  for (let i = 0; i < sides; i++) {
    const t = (i + 0.5) / sides * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), out: Vec = [c * d, 0, s * w], wall = i % 2 ? rgb(0xe3ded1) : rgb(0xd5cfc1);
    ring(i, 1, 0, 1, h * 0.72, out, wall);
    f.to.wall([at(i, 1, 0), at(i + 1, 1, 0), at(i + 1, 1, h), at(i, 1, h)].map(p => f.at(...p)));
    for (const y of [0.2, 0.45]) ring(i, 1.004, h * y, 1.004, h * (y + 0.12), out, GLASS);
    for (let q = 0; q < 5; q++) { const k = 0.96 - q * 0.056, y = h * (0.7 - q * 0.13); ring(i, k, y, k - 0.05, y - h * 0.11, [-c * d * 0.5, w * 0.5, -s * w * 0.5], (i + q) % 6 ? seats : WHITE); }
    ring(i, 1, h * 0.72, 0.96, h * 0.7, [0, 1, 0], STONE);
    ring(i, 0.68, 0.03, 0, 0.03, [0, 1, 0], i % 4 < 2 ? rgb(0x5c8f43) : rgb(0x67994c));
    // Canopies open between bays, like the restored Chepauk stands.
    if (chepauk ? i % 4 !== 3 : i % 2 === 0) { ring(i, 1.03, h * 0.84, 0.78, h, [-c * 0.3, 1, -s * 0.3], WHITE); ring(i, 1.03, h * 0.83, 0.78, h * 0.99, [c * 0.3, -1, s * 0.3], shade(WHITE, 0.7)); const p = at(i + 0.5, 1.005, 0); f.turned(p[0], p[2], [[0.5, 0], [0.4, h * 0.86]], 6, STEEL); }
  }
  if (chepauk) f.box(0, 0, 3.4, 20, 0.03, 0.06, rgb(0xc9b385));
  for (let q = 0; q < 4; q++) { const p = at((q + 0.5) * sides / 4, 1.07, 0), m = f.sub(p[0], p[2], Math.atan2(p[0], p[2]) + Math.PI); m.turned(0, 0, [[1.1, 0], [0.6, h * 2]], 8, STEEL); m.box(0, 0.3, 9, 0.8, h * 1.9, h * 2.25, rgb(0xf5f3df)); }
  const g = f.sub(0, 0, 0);
  g.box(0, d / 2 - 1, 34, 7, 0, h * 0.8, WHITE); g.arcade(-14, 14, 0, d / 2 + 2.5, h * 0.4, 5, DARK, seats); g.sign(0, h * 0.46, d / 2 + 2.75, 26);
}

function tower(f: Frame, l: Landmark) {
  const { width: w, depth: d, height: h } = l, wall = rgb(l.wall ?? 0xd9d5ca), floors = l.storeys ?? Math.round(h / 3.6), step = h / floors;
  f.box(0, 0, w + 10, d + 10, 0, 5.4, shade(wall, 0.92)); f.solid(0, 0, w + 10, d + 10, h);
  f.hall(0, 0, w, d, h, shade(wall, 0.8), PLAIN_GLASS, false);
  f.sides(w, d, (side, length, reach) => {
    for (let i = 1; i <= floors; i++) side.box(0, reach + 0.3, length + 1.2, 0.9, i * step - 0.8, i * step - 0.15, wall);
    const n = Math.round(length / 4.6); for (let i = 0; i <= n; i++) side.box((i / n - 0.5) * length, reach + 0.35, 0.55, 1, 5.4, h, wall);
  });
  f.box(0, 0, w * 0.5, d * 0.4, h, h + 5, wall); f.turned(0, 0, [[0.3, h + 5], [0.08, h + 16]], 6, STEEL);
  f.sign(0, 5.6, d / 2 + 5.1, 14); f.sign(0, h + 0.2, d / 2 - 0.5, Math.min(w * 0.8, 22));
}
function mall(f: Frame, l: Landmark) {
  const { width: w, depth: d, height: h } = l, wall = rgb(l.wall ?? 0xd9d2c4);
  f.hall(0, 0, w, d, h, shade(wall, 0.95), PLAIN_GLASS);
  f.sides(w, d, (side, length, reach) => {
    const n = Math.max(3, Math.round(length / 22));
    for (let i = 0; i < n; i++) if (i % 2 === 0) { side.box((i + 0.5 - n / 2) * length / n, reach + 0.6, length / n * 0.9, 1.6, 6, h + 1.6, i % 4 ? wall : shade(wall, 0.84)); }
    side.box(0, reach + 0.8, length, 2.4, 5.2, 5.9, WHITE);
  });
  const drum = Math.min(w * 0.13, 17);
  f.turned(0, d / 2 - 1, [[drum, 0], [drum, h + 5], [drum + 1.2, h + 5.4], [drum + 1.2, h + 6.4], [0, h + 7]], 24, i => i === 0 ? GLASS : WHITE);
  for (let i = 1; i < 7; i++) f.turned(0, d / 2 - 1, [[drum + 0.25, i * h / 6], [drum + 0.25, i * h / 6 + 0.5]], 24, WHITE);
  f.box(0, d / 2 + drum - 0.4, 26, 0.8, h * 0.62, h * 0.62 + 6.6, DARK); f.sign(0, h * 0.62 + 0.3, d / 2 + drum + 0.1, 24, 6);
}
function terminal(f: Frame, l: Landmark) {
  const { width: w, depth: d, height: h } = l, bays = Math.round(w / 20);
  f.hall(0, -4, w, d - 8, h * 0.72, rgb(0x9db6c0), PLAIN_GLASS);
  // Wing-shaped roof on raking columns.
  for (let i = 0; i < 8; i++) {
    const z = (t: number) => d / 2 + 14 - t * (d + 22), y = (t: number) => h * (0.8 + 0.24 * Math.sin(t * Math.PI * 0.86 + 0.35)), a = i / 8, b = (i + 1) / 8, slope = (y(b) - y(a)) / (z(a) - z(b));
    f.face([[-w / 2 - 5, y(a), z(a)], [w / 2 + 5, y(a), z(a)], [w / 2 + 5, y(b), z(b)], [-w / 2 - 5, y(b), z(b)]], [0, 1, slope], WHITE);
    f.face([[-w / 2 - 5, y(a) - 0.7, z(a)], [w / 2 + 5, y(a) - 0.7, z(a)], [w / 2 + 5, y(b) - 0.7, z(b)], [-w / 2 - 5, y(b) - 0.7, z(b)]], [0, -1, -slope], shade(WHITE, 0.8));
  }
  for (let i = 0; i <= bays; i++) f.turned((i / bays - 0.5) * w, d / 2 + 6, [[0.7, 0], [0.5, h * 0.92]], 8, STEEL);
  f.box(0, d / 2 + 13.6, w * 0.3, 0.6, h * 0.84, h * 0.84 + 6, rgb(0x1d3f63)); f.sign(0, h * 0.84 + 0.2, d / 2 + 14, 23, 5.6);
}

/** The stone temple car of Valluvar Kottam. */
function chariot(f: Frame, l: Landmark) {
  const { width: w, height: h } = l, stone = rgb(0xb7a78d);
  f.box(0, 0, w * 1.15, w * 1.15, 0, 1.6, shade(stone, 0.85)); f.solid(0, 0, w * 1.15, w * 1.15, 10);
  for (let i = 0; i < 4; i++) f.box(0, 0, w * (0.72 + i * 0.09), w * (0.72 + i * 0.09), 1.6 + i * 1.7, 3.3 + i * 1.7, shade(stone, i % 2 ? 1.06 : 0.92));
  for (const s of [-1, 1]) for (const z of [-0.3, 0.3]) f.sub(s * w * 0.56, z * w, s * QUARTER).face(Array.from({ length: 18 }, (_, i): Vec => [Math.cos(i / 9 * Math.PI) * 2.5, 2.7 + Math.sin(i / 9 * Math.PI) * 2.5, 0.1]), [0, 0, 1], shade(stone, 0.7));
  for (const x of [-1, 1]) for (const z of [-1, 1]) f.turned(x * w * 0.36, z * w * 0.36, [[0.6, 8.4], [0.5, 13.5], [0.8, 14]], 8, stone);
  f.box(0, 0, w * 0.5, w * 0.5, 8.4, 14, shade(stone, 0.7));
  const n = 7; for (let i = 0; i < n; i++) { const k = 1 - i / n * 0.72, y = 14 + i * (h - 20) / n; f.box(0, 0, w * k, w * k, y, y + (h - 20) / n * 0.6, i % 2 ? shade(stone, 1.08) : stone); f.box(0, 0, w * k * 1.08, w * k * 1.08, y + (h - 20) / n * 0.6, y + (h - 20) / n, shade(stone, 0.88)); }
  f.dome(0, 0, w * 0.2, h - 6, stone, 1.2, 12); f.sign(0, 1.9, w * 0.62, 9);
}
function memorial(f: Frame, l: Landmark) {
  const { width: w, depth: d, height: h } = l, wall = rgb(l.wall ?? 0xf0ede4);
  f.box(0, 0, w, d, 0, 0.5, PAVE);
  if (w < 20) { // Victory War Memorial: a ring of pillars round a tall drum.
    f.turned(0, 0, [[w * 0.3, 0.5], [w * 0.3, h * 0.5], [w * 0.34, h * 0.52], [w * 0.34, h * 0.6], [w * 0.2, h * 0.62], [w * 0.17, h], [0, h + 1]], 20, wall);
    for (let i = 0; i < 12; i++) f.turned(Math.cos(i / 6 * Math.PI) * w * 0.43, Math.sin(i / 6 * Math.PI) * w * 0.43, [[0.5, 0.5], [0.42, 4.6], [0.7, 5]], 8, wall);
    f.solid(0, 0, w, d, 5); f.sign(0, 5.2, w * 0.4, 7); return;
  }
  // Twin rising arcs over the entrance.
  for (const s of [-1, 1]) {
    f.box(s * w * 0.32, d / 2 - 1.5, 2.2, 2.2, 0, h * 0.7, wall);
    for (let i = 0; i < 7; i++) { const x0 = s * w * (0.32 - i * 0.045), y = h * 0.7 + Math.sin(i / 7 * QUARTER) * h * 0.3; f.box(x0, d / 2 - 1.5, w * 0.05, 2, y - 1.6, y, wall); }
    f.solid(s * w * 0.32, d / 2 - 1.5, 2.2, 2.2, 5);
  }
  f.box(0, d / 2 - 1.5, w * 0.7, 0.5, h * 0.42, h * 0.42 + 3.6, rgb(0x1f2a33)); f.sign(0, h * 0.42 + 0.1, d / 2 - 1.2, 13.6, 3.4);
  f.box(0, -d * 0.2, 7, 7, 0.5, 1.3, rgb(0x20242a)); f.turned(0, -d * 0.2, [[0.4, 1.3], [0.2, 2.2], [0.5, 2.4], [0, 3.4]], 8, GOLD);
}
/** White bowstring arches on both parapets. */
function bridge(f: Frame, l: Landmark) {
  const { width: w, depth: d, height: h } = l, spans = 3, span = d / spans;
  for (const s of [-1, 1]) {
    const g = f.sub(s * w / 2, 0, QUARTER);
    g.box(0, 0, d, 0.5, 2.2, 3.4, WHITE);
    for (let i = 0; i < spans; i++) {
      const c = (i - (spans - 1) / 2) * span, y = (t: number) => 3 + Math.sin(t * Math.PI) * h * 0.8;
      for (let q = 0; q < 14; q++) {
        const a = q / 14, b = (q + 1) / 14, xa = c + (a - 0.5) * span, xb = c + (b - 0.5) * span;
        for (const z of [-0.5, 0.5]) g.face([[xa, y(a) - 0.5, z], [xb, y(b) - 0.5, z], [xb, y(b) + 0.4, z], [xa, y(a) + 0.4, z]], [0, 0, z], WHITE);
        g.face([[xa, y(a) + 0.4, -0.5], [xb, y(b) + 0.4, -0.5], [xb, y(b) + 0.4, 0.5], [xa, y(a) + 0.4, 0.5]], [0, 1, 0], WHITE);
        g.face([[xa, y(a) - 0.5, -0.5], [xb, y(b) - 0.5, -0.5], [xb, y(b) - 0.5, 0.5], [xa, y(a) - 0.5, 0.5]], [0, -1, 0], shade(WHITE, 0.8));
        if (q && q % 2 === 0) g.box(xa, 0, 0.35, 0.35, 3.4, y(a) - 0.3, WHITE);
      }
    }
  }
}

const BUILD: Record<Landmark["kind"], (f: Frame, l: Landmark) => void> = { station, palace: (f, l) => palace(f, l), gopuram: temple, church, mosque, stadium, tower, mall, terminal, chariot, memorial, bridge };
export function buildLandmark(l: Landmark, to: LandmarkTargets) { BUILD[l.kind](new Frame(to, l.x, l.z, l.turn * Math.PI / 180), l); }
