import { Builder, type Surface, type Vec } from "../world/tile-mesh";

type Rgb = readonly [number, number, number];
const rgb = (hex: number): Rgb => [hex >> 16 & 255, hex >> 8 & 255, hex & 255];
const PAINT = rgb(0xffffff), GLASS = rgb(0x1c2a30), TYRE = rgb(0x18191a), TRIM = rgb(0x2c2f31), CHROME = rgb(0xb7bcbd), SKIN = rgb(0x7d5138);
const LAMP = [255], RED = rgb(0xc8221b), WARM = rgb(0xfff0cc);

/** Vehicles face -z, with the ground at y = 0. style.x marks lamps. */
type Profile = [z: number, y: number][];
function extrude(b: Builder, profile: Profile, half: (y: number) => number, c: Rgb, side = c) {
  const n = profile.length;
  const cz = profile.reduce((s, p) => s + p[0], 0) / n, cy = profile.reduce((s, p) => s + p[1], 0) / n;
  for (const s of [-1, 1]) b.face([[s * half(cy), cy, cz], ...profile.map(([z, y]): Vec => [s * half(y), y, z]), [s * half(profile[0][1]), profile[0][1], profile[0][0]]], [s, 0.08, 0], side);
  for (let i = 0; i < n; i++) {
    const [z, y] = profile[i], [nz, ny] = profile[(i + 1) % n], l = Math.hypot(nz - z, ny - y) || 1;
    let oy = (nz - z) / l, oz = -(ny - y) / l;
    if (oy * ((y + ny) / 2 - cy) + oz * ((z + nz) / 2 - cz) < 0) { oy = -oy; oz = -oz; }
    b.face([[-half(y), y, z], [half(y), y, z], [half(ny), ny, nz], [-half(ny), ny, nz]], [0, oy, oz], c);
  }
}
function wheel(b: Builder, x: number, z: number, r: number, w: number) {
  const ring: Vec[] = [];
  for (let i = 0; i < 12; i++) ring.push([0, r + Math.sin(i * Math.PI / 6) * r, z + Math.cos(i * Math.PI / 6) * r]);
  for (const s of [-1, 1]) {
    b.face(ring.map(([, y, q]): Vec => [x + s * w / 2, y, q]), [s, 0, 0], TYRE);
    b.face(ring.map(([, y, q]): Vec => [x + s * (w / 2 + 0.006), r + (y - r) * 0.58, z + (q - z) * 0.58]), [s, 0, 0], CHROME);
  }
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % 12], a = (i + 0.5) * Math.PI / 6;
    b.face([[x - w / 2, p[1], p[2]], [x + w / 2, p[1], p[2]], [x + w / 2, q[1], q[2]], [x - w / 2, q[1], q[2]]], [0, Math.sin(a), Math.cos(a)], TYRE);
  });
}
const box = (b: Builder, x: number, y0: number, y1: number, z: number, w: number, d: number, c: Rgb) => { b.block(x, z, w, d, y0, y1, 1, 0, c); };
function lamp(b: Builder, x: number, y: number, z: number, w: number, h: number, back: boolean) {
  b.face([[x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z]], [0, 0, back ? 1 : -1], back ? RED : WARM, undefined, LAMP);
}
function limb(b: Builder, from: Vec, to: Vec, r0: number, r1: number, c: Rgb, sides = 6, style?: number[]) {
  const d: Vec = [to[0] - from[0], to[1] - from[1], to[2] - from[2]], l = Math.hypot(...d) || 1;
  const t: Vec = [d[0] / l, d[1] / l, d[2] / l], ref: Vec = Math.abs(t[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0];
  const cross = (a: Vec, q: Vec): Vec => [a[1] * q[2] - a[2] * q[1], a[2] * q[0] - a[0] * q[2], a[0] * q[1] - a[1] * q[0]];
  let u = cross(t, ref); const ul = Math.hypot(...u); u = [u[0] / ul, u[1] / ul, u[2] / ul];
  const v = cross(t, u);
  const dir = (k: number): Vec => { const a = k / sides * Math.PI * 2, p = Math.cos(a), q = Math.sin(a); return [u[0] * p + v[0] * q, u[1] * p + v[1] * q, u[2] * p + v[2] * q]; };
  const at = (base: Vec, r: number, k: number): Vec => { const n = dir(k); return [base[0] + n[0] * r, base[1] + n[1] * r, base[2] + n[2] * r]; };
  for (let k = 0; k < sides; k++) b.face([at(from, r0, k), at(from, r0, k + 1), at(to, r1, k + 1), at(to, r1, k)], dir(k + 0.5), c, undefined, style);
  b.face(Array.from({ length: sides }, (_, k) => at(to, r1, k)), t, c, undefined, style);
}
function ball(b: Builder, c: Vec, rx: number, ry: number, color: Rgb, style?: number[]) {
  const at = (i: number, k: number): Vec => {
    const p = i / 5 * Math.PI, a = k / 8 * Math.PI * 2;
    return [c[0] + Math.sin(p) * Math.cos(a) * rx, c[1] + Math.cos(p) * ry, c[2] + Math.sin(p) * Math.sin(a) * rx];
  };
  for (let i = 0; i < 5; i++) for (let k = 0; k < 8; k++) {
    const p = (i + 0.5) / 5 * Math.PI, a = (k + 0.5) / 8 * Math.PI * 2, n: Vec = [Math.sin(p) * Math.cos(a), Math.cos(p), Math.sin(p) * Math.sin(a)];
    const q = [at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)];
    b.face(i === 0 ? [q[0], q[2], q[3]] : i === 4 ? [q[0], q[1], q[2]] : q, n, color, undefined, style);
  }
}
const make = (build: (b: Builder) => void): Surface => { const b = new Builder(); build(b); return b.finish(); };

const car = make(b => {
  const half = (y: number) => y < 0.9 ? 0.82 : 0.82 - (y - 0.9) * 0.3;
  extrude(b, [[-1.95, 0.28], [-1.98, 0.62], [-1.75, 0.8], [-0.95, 0.94], [1.78, 0.97], [1.92, 0.72], [1.9, 0.28]], half, PAINT);
  extrude(b, [[-1, 0.93], [-0.32, 1.42], [1.1, 1.45], [1.72, 0.96]], y => half(y) - 0.02, GLASS);
  extrude(b, [[-0.36, 1.42], [-0.22, 1.5], [1.02, 1.52], [1.16, 1.43]], y => half(y) + 0.005, PAINT);
  for (const s of [-1, 1]) {
    for (const z of [-0.55, 0.42, 1.32]) box(b, s * 0.69, 0.95, 1.45, z, 0.06, 0.07, PAINT);
    for (const z of [-1.25, 1.22]) wheel(b, s * 0.74, z, 0.29, 0.18);
    lamp(b, s * 0.6, 0.66, -1.985, 0.32, 0.14, false); lamp(b, s * 0.64, 0.76, 1.93, 0.22, 0.2, true);
    box(b, s * 0.9, 0.93, 1.04, -0.72, 0.14, 0.08, TRIM);
  }
  box(b, 0, 0.3, 0.5, -1.97, 1.3, 0.06, TRIM); box(b, 0, 0.42, 0.54, 1.93, 0.5, 0.03, rgb(0xf0efe6));
});
const auto = make(b => {
  const yellow = rgb(0xf0b41c), hood = rgb(0x1d1f1e);
  extrude(b, [[-1.3, 0.35], [-1.32, 0.72], [-1.02, 1.02], [-0.8, 0.42], [0.2, 0.36], [0.35, 0.95], [1.28, 0.98], [1.32, 0.34]], y => 0.42 + Math.min(1, Math.max(0, (y - 0.2) * 1.2)) * 0.22, yellow);
  extrude(b, [[-0.98, 1.02], [-0.72, 1.62], [-0.68, 1.6], [-0.92, 1]], () => 0.56, GLASS);
  extrude(b, [[-0.86, 1.6], [-0.7, 1.74], [1.05, 1.76], [1.3, 1.5], [1.32, 0.98], [1.22, 0.98], [1.18, 1.5], [1, 1.64], [-0.7, 1.62]], () => 0.66, hood);
  for (const s of [-1, 1]) {
    b.face([[s * 0.655, 0.95, 0.72], [s * 0.655, 1.66, 0.72], [s * 0.655, 1.6, 1.2], [s * 0.655, 0.95, 1.28]], [s, 0, 0], hood);
    box(b, s * 0.6, 0.95, 1.64, 0.02, 0.04, 0.04, hood); wheel(b, s * 0.52, 0.82, 0.23, 0.13); lamp(b, s * 0.45, 0.8, 1.33, 0.14, 0.12, true);
  }
  wheel(b, 0, -1.08, 0.23, 0.12); lamp(b, 0, 0.74, -1.33, 0.2, 0.18, false);
  limb(b, [0, 0.72, -0.12], [0, 1.18, -0.18], 0.17, 0.15, rgb(0xb79a5b)); ball(b, [0, 1.35, -0.2], 0.105, 0.13, SKIN);
  box(b, 0, 0.55, 0.72, 0.55, 1, 0.45, rgb(0x5a2320));
  box(b, 0, 0.44, 0.55, 1.335, 0.42, 0.02, rgb(0xf2d64a));
});
const bus = make(b => {
  const blue = rgb(0x2f79b8), cream = rgb(0xe9e4d4);
  extrude(b, [[-5, 0.42], [-5.05, 1.35], [5, 1.35], [5, 0.42]], () => 1.25, blue);
  extrude(b, [[-5.05, 1.35], [-4.92, 2.3], [5, 2.3], [5, 1.35]], () => 1.22, GLASS);
  extrude(b, [[-4.95, 2.28], [-4.75, 2.95], [4.9, 2.95], [5, 2.28]], y => 1.25 - Math.max(0, y - 2.7) * 0.5, cream);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) box(b, s * 1.225, 1.35, 2.3, -4.1 + i * 1.1, 0.05, 0.1, cream);
    b.face([[s * 1.256, 1.2, -5], [s * 1.256, 1.34, -5], [s * 1.256, 1.34, 5], [s * 1.256, 1.2, 5]], [s, 0, 0], cream);
    for (const z of [-3.1, 2.8]) wheel(b, s * 1.12, z, 0.48, 0.28);
    lamp(b, s * 0.9, 0.8, -5.06, 0.3, 0.22, false); lamp(b, s * 1, 0.95, 5.01, 0.2, 0.34, true);
    box(b, s * 1.42, 1.9, 2.35, -4.95, 0.1, 0.2, TRIM);
  }
  b.face([[-0.8, 2.46, -4.94], [0.8, 2.46, -4.94], [0.8, 2.76, -4.85], [-0.8, 2.76, -4.85]], [0, 0.2, -0.97], rgb(0xffa733), undefined, LAMP);
});
const scooter = make(b => {
  extrude(b, [[-0.78, 0.55], [-0.68, 1], [-0.58, 1], [-0.42, 0.34], [0.1, 0.3], [0.22, 0.72], [0.85, 0.76], [0.82, 0.42]], y => 0.13 + (y > 0.5 ? 0.04 : 0.02), PAINT);
  box(b, 0, 0.74, 0.82, 0.42, 0.28, 0.85, TRIM); box(b, 0, 0.98, 1.03, -0.6, 0.62, 0.05, TRIM);
  wheel(b, 0, -0.72, 0.24, 0.1); wheel(b, 0, 0.6, 0.24, 0.12); lamp(b, 0, 0.92, -0.7, 0.16, 0.14, false); lamp(b, 0, 0.62, 0.86, 0.16, 0.1, true);
  const shirt = rgb(0xc9d3d8), cloth = rgb(0x39424f);
  limb(b, [0, 0.82, 0.32], [0, 1.32, 0.2], 0.17, 0.2, shirt); ball(b, [0, 1.52, 0.16], 0.135, 0.155, rgb(0x23262a));
  for (const s of [-1, 1]) {
    limb(b, [s * 0.1, 0.86, 0.28], [s * 0.17, 0.82, -0.14], 0.085, 0.07, cloth); limb(b, [s * 0.17, 0.82, -0.14], [s * 0.15, 0.36, -0.2], 0.065, 0.05, cloth);
    limb(b, [s * 0.19, 1.28, 0.18], [s * 0.27, 1.05, -0.12], 0.055, 0.045, shirt); limb(b, [s * 0.27, 1.05, -0.12], [s * 0.27, 1.04, -0.5], 0.04, 0.035, SKIN);
  }
});
const van = make(b => {
  extrude(b, [[-2, 0.4], [-2.05, 0.95], [-1.72, 1.72], [-0.75, 1.76], [-0.72, 0.4]], () => 0.76, PAINT);
  extrude(b, [[-2.04, 1], [-1.77, 1.62], [-0.95, 1.62], [-0.95, 1]], () => 0.765, GLASS);
  extrude(b, [[-0.62, 0.62], [-0.62, 1.95], [2.05, 1.95], [2.05, 0.62]], () => 0.82, rgb(0xd9d4c6));
  box(b, 0, 0.45, 0.62, 0.7, 1.2, 2.7, TRIM);
  for (const s of [-1, 1]) { for (const z of [-1.35, 1.35]) wheel(b, s * 0.68, z, 0.28, 0.17); lamp(b, s * 0.55, 0.72, -2.04, 0.22, 0.16, false); lamp(b, s * 0.6, 0.55, 2.06, 0.18, 0.12, true); }
});
export const VEHICLE_SHAPES = { car, auto, bus, scooter, van };

/** Walkers face -z. style.x: 1/2 legs, 3/4 arms. style.y: 1 dyed top, 2 dyed lower garment. */
export const PEOPLE = [make(b => {
  for (const s of [-1, 1]) {
    const leg = [s < 0 ? 1 : 2, 2];
    limb(b, [s * 0.09, 0.88, 0], [s * 0.09, 0.08, 0], 0.085, 0.055, PAINT, 6, leg); box(b, s * 0.09, 0, 0.07, -0.05, 0.09, 0.24, TRIM);
    limb(b, [s * 0.21, 1.42, 0], [s * 0.25, 1.14, 0.01], 0.055, 0.045, PAINT, 5, [s < 0 ? 4 : 3, 1]); limb(b, [s * 0.25, 1.14, 0.01], [s * 0.25, 0.86, -0.04], 0.036, 0.03, SKIN, 5, [s < 0 ? 4 : 3, 0]);
  }
  limb(b, [0, 0.84, 0], [0, 1.2, 0], 0.145, 0.165, PAINT, 8, [0, 1]); limb(b, [0, 1.2, 0], [0, 1.47, 0], 0.18, 0.12, PAINT, 8, [0, 1]);
  limb(b, [0, 1.45, 0], [0, 1.56, 0], 0.05, 0.05, SKIN); ball(b, [0, 1.64, -0.01], 0.095, 0.12, SKIN); ball(b, [0, 1.685, 0.02], 0.1, 0.1, rgb(0x15110f));
}), make(b => {
  // Sari: pleated skirt that sways with the stride, blouse and a draped pallu.
  limb(b, [0, 0.95, 0], [0, 0.05, 0], 0.15, 0.23, PAINT, 9, [0, 2]);
  limb(b, [0, 0.92, 0], [0, 1.42, 0], 0.14, 0.14, PAINT, 8, [0, 1]);
  b.face([[-0.17, 1.44, 0.1], [0.05, 1.44, 0.14], [0.02, 0.55, 0.24], [-0.2, 0.55, 0.2]], [0, 0.15, 0.98], PAINT, undefined, [0, 2]);
  b.face([[-0.17, 1.44, -0.08], [0, 1.42, -0.15], [0.17, 0.98, -0.16], [0.02, 0.96, -0.17]], [0, 0.15, -0.98], PAINT, undefined, [0, 2]);
  for (const s of [-1, 1]) { limb(b, [s * 0.18, 1.4, 0], [s * 0.21, 1.22, 0], 0.05, 0.045, PAINT, 5, [s < 0 ? 4 : 3, 1]); limb(b, [s * 0.21, 1.22, 0], [s * 0.22, 0.86, -0.05], 0.036, 0.028, SKIN, 5, [s < 0 ? 4 : 3, 0]); }
  limb(b, [0, 1.4, 0], [0, 1.5, 0], 0.045, 0.045, SKIN); ball(b, [0, 1.57, -0.01], 0.088, 0.112, SKIN); ball(b, [0, 1.6, 0.025], 0.094, 0.1, rgb(0x15110f)); ball(b, [0, 1.56, 0.12], 0.05, 0.05, rgb(0x15110f));
})];
