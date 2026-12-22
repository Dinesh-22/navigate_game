import { BufferAttribute, BufferGeometry, CanvasTexture, SRGBColorSpace } from "three/webgpu";
import { LANDMARKS } from "../world/landmarks";
import { Builder, SIGN_COLUMNS, SHOP_SIGNS, SIGN_ROWS, type Surface, type Vec } from "../world/tile-mesh";
import { seededRandom } from "./fixture";

type Rgb = readonly [number, number, number];
const rgb = (hex: number): Rgb => [hex >> 16 & 255, hex >> 8 & 255, hex & 255];
const up: Vec = [0, 1, 0];

export function surfaceGeometry(data: Surface, attributes: ("extra" | "style" | "uv" | "sway")[]) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(data.position, 3));
  geometry.setAttribute("normal", new BufferAttribute(data.normal, 4, true));
  geometry.setAttribute("tint", new BufferAttribute(data.tint, 4, true));
  if (attributes.includes("extra")) geometry.setAttribute("extra", new BufferAttribute(data.extra, 4));
  if (attributes.includes("style")) geometry.setAttribute("style", new BufferAttribute(data.style, 4, true));
  const count = data.position.length / 3;
  if (attributes.includes("uv")) geometry.setAttribute("uv", new BufferAttribute(Float32Array.from({ length: count * 2 }, (_, i) => data.extra[(i >> 1) * 4 + (i & 1)]), 2));
  if (attributes.includes("sway")) geometry.setAttribute("sway", new BufferAttribute(Float32Array.from({ length: count }, (_, i) => data.extra[i * 4 + 2]), 1));
  geometry.setIndex(new BufferAttribute(data.index, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

function canvas(width: number, height: number) {
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  const ink = element.getContext("2d");
  if (!ink) throw new Error("Canvas 2D is unavailable.");
  const finish = () => {
    const map = new CanvasTexture(element);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 8;
    return map;
  };
  return { ink, finish };
}

/** Left half: palm frond, base to tip downward. Right half: broadleaf spray. */
export function leafTexture() {
  const { ink, finish } = canvas(1024, 512), random = seededRandom(88);
  ink.lineCap = "round";
  for (let i = 0; i < 74; i++) {
    const y = 14 + i * 6.6, t = i / 74, reach = 236 * Math.sin(Math.PI * Math.min(0.97, 0.13 + t * 0.86)) ** 0.65;
    for (const side of [-1, 1]) {
      const green = 92 + random() * 46;
      ink.strokeStyle = `rgb(${green * (0.72 + random() * 0.22)},${green},${32 + random() * 20})`;
      ink.lineWidth = 5.4 - t * 1.6;
      ink.beginPath();
      ink.moveTo(256, y);
      ink.quadraticCurveTo(256 + side * reach * 0.55, y + 6, 256 + side * reach, Math.min(508, y + 34 + random() * 12));
      ink.stroke();
    }
  }
  ink.strokeStyle = "rgb(150,142,74)";
  ink.lineWidth = 8;
  ink.beginPath(); ink.moveTo(256, 0); ink.lineTo(256, 500); ink.stroke();
  for (let i = 0; i < 330; i++) {
    const a = random() * Math.PI * 2, r = Math.sqrt(random()) * 214, x = 768 + Math.cos(a) * r, y = 256 + Math.sin(a) * r;
    const g = 74 + random() * 74;
    ink.fillStyle = `rgb(${g * (0.6 + random() * 0.28)},${g},${g * 0.34})`;
    ink.beginPath();
    ink.ellipse(x, y, 19 + random() * 11, 8 + random() * 5, random() * Math.PI, 0, Math.PI * 2);
    ink.fill();
  }
  return finish();
}

// Generic trade names only. No real business or brand appears here.
const SIGNS: [string, string, string, string][] = [
  ["டீ கடை", "TEA STALL", "#b3261e", "#fff3d2"], ["மருந்தகம்", "PHARMACY", "#0b6b3a", "#ffffff"], ["பேக்கரி", "BAKERY", "#f2b632", "#5a1f10"], ["மளிகை", "PROVISIONS", "#174a8b", "#fff27a"],
  ["தையலகம்", "TAILORS", "#5d2a6b", "#ffe9f5"], ["புத்தகம்", "BOOK HOUSE", "#f5efdd", "#8b1a1a"], ["உணவகம்", "MEALS READY", "#c8401c", "#fff6c9"], ["இனிப்பகம்", "SWEETS", "#e9d24a", "#8a1538"],
  ["ஜவுளி", "TEXTILES", "#8e1840", "#ffe28a"], ["முடி திருத்தகம்", "SALOON", "#1d2b3a", "#8fe0ff"], ["மின் பொருட்கள்", "ELECTRICALS", "#ffd21f", "#1b2a6b"], ["பழச்சாறு", "FRESH JUICE", "#3f8f2f", "#fff8d8"],
  ["கண்ணாடியகம்", "OPTICALS", "#f7f7f2", "#0d4f8b"], ["காபி", "FILTER COFFEE", "#4a2413", "#f7ddb0"], ["நகைக்கடை", "JEWELLERS", "#6b0f1a", "#ffd76a"], ["இரும்பு கடை", "HARDWARE", "#e4e6e1", "#a01c1c"],
  ["பூக்கடை", "FLOWERS", "#d94f7a", "#fff7d6"], ["அச்சகம்", "XEROX · PRINT", "#fff3b0", "#14467a"], ["காலணியகம்", "FOOTWEAR", "#1f5f6b", "#fff1cf"], ["மருத்துவமனை", "CLINIC", "#f4faf8", "#c01f2e"],
  ["பழக்கடை", "FRUITS", "#f08a24", "#3c2108"], ["அரிசி மண்டி", "RICE MANDI", "#2f6b2c", "#fbe9a2"], ["கைபேசி", "MOBILE CARE", "#14213d", "#fca311"], ["சைக்கிள் கடை", "CYCLE WORKS", "#d8dcd6", "#1d4b8f"],
  ["தங்குமிடம்", "LODGING", "#274060", "#ffe8b8"], ["பிரியாணி", "BIRYANI", "#7a1712", "#ffcf5c"], ["ஸ்டுடியோ", "PHOTO STUDIO", "#202024", "#ff6f59"], ["பாத்திரக்கடை", "VESSELS", "#c9cfd2", "#7a1f1f"],
  ["வங்கி", "CO-OP BANK", "#0c3d6e", "#ffffff"], ["எழுதுபொருள்", "STATIONERY", "#eaf2ff", "#a3195b"], ["மீன் வறுவல்", "FISH FRY", "#0f5a78", "#ffe27a"], ["பல்பொருள்", "GENERAL STORE", "#cc2f26", "#ffffff"],
];
export function signTexture() {
  const width = 512, height = 128, { ink, finish } = canvas(width * SIGN_COLUMNS, height * SIGN_ROWS);
  ink.textAlign = "center";
  const names = LANDMARKS.map(l => [l.tamil, l.name.toUpperCase(), l.kind === "station" || l.kind === "terminal" ? "#f2c230" : l.kind === "gopuram" ? "#7c1f1a" : "#17384a", l.kind === "station" || l.kind === "terminal" ? "#17181a" : "#f6e7bd"] as const);
  [...SIGNS.slice(0, SHOP_SIGNS), ...names].forEach(([tamil, english, back, front], i) => {
    // Atlas v grows upward while canvas rows grow downward.
    const x = i % SIGN_COLUMNS * width, y = (SIGN_ROWS - 1 - Math.floor(i / SIGN_COLUMNS)) * height;
    ink.fillStyle = back; ink.fillRect(x, y, width, height);
    ink.strokeStyle = front; ink.globalAlpha = 0.65; ink.lineWidth = 4; ink.strokeRect(x + 7, y + 7, width - 14, height - 14); ink.globalAlpha = 1;
    ink.fillStyle = front;
    ink.font = '600 50px "Noto Sans Tamil",sans-serif'; ink.fillText(tamil, x + width / 2, y + 62, width - 50);
    ink.font = '600 34px "Barlow Condensed",sans-serif'; ink.fillText(english, x + width / 2, y + 106, width - 60);
  });
  return finish();
}

function tube(b: Builder, path: Vec[], radius: number[], sides: number, c: (i: number) => Rgb, sway = false) {
  for (let i = 0; i < path.length - 1; i++) for (let k = 0; k < sides; k++) {
    const p = (j: number, q: number): Vec => {
      const a = q / sides * Math.PI * 2;
      return [path[j][0] + Math.cos(a) * radius[j], path[j][1], path[j][2] + Math.sin(a) * radius[j]];
    };
    const a = (k + 0.5) / sides * Math.PI * 2;
    const w = (j: number) => sway ? (j / (path.length - 1)) ** 2 * 0.35 : 0;
    b.face([p(i, k), p(i, k + 1), p(i + 1, k + 1), p(i + 1, k)], [Math.cos(a), 0, Math.sin(a)], c(i),
      [[0, 0, w(i)], [0, 0, w(i)], [0, 0, w(i + 1)], [0, 0, w(i + 1)]]);
  }
}

/** Unit-scale trees around 9 m and 8 m tall. Woody and leafy parts use different materials. */
export function palmGeometry(light: boolean) {
  const wood = new Builder(), leaves = new Builder(), random = seededRandom(12);
  const n = light ? 4 : 9, path: Vec[] = [], radius: number[] = [];
  for (let i = 0; i <= n; i++) { const t = i / n; path.push([t * t * 0.95, t * 8.6, Math.sin(t * 2) * 0.22]); radius.push(0.24 - t * 0.12 + (i === 0 ? 0.09 : 0)); }
  tube(wood, path, radius, light ? 4 : 7, i => i % 2 ? rgb(0x8d8069) : rgb(0x9b8f78), true);
  const top = path[n], fronds = light ? 13 : 26, steps = light ? 3 : 6;
  for (let f = 0; f < fronds; f++) {
    const turn = f * 2.39996, tier = f / fronds, lift = 1.12 - tier * 1.75, long = 3.5 + random() * 0.8 - tier * 0.4;
    const dx = Math.cos(turn), dz = Math.sin(turn), spine: Vec[] = [];
    let x = 0, y = 0, pitch = lift;
    for (let i = 0; i <= steps; i++) {
      spine.push([top[0] + dx * x, top[1] + y, top[2] + dz * x]);
      x += Math.cos(pitch) * long / steps; y += Math.sin(pitch) * long / steps;
      pitch -= (1.55 + tier * 0.25) / steps;
    }
    for (let i = 0; i < steps; i++) for (const side of [-1, 1]) {
      const edge = (j: number): Vec => {
        const half = 0.6 * Math.sin(Math.PI * Math.min(0.94, 0.2 + j / steps * 0.74)) ** 0.5, p = spine[j];
        return [p[0] - dz * side * half, p[1] - half * 0.55, p[2] + dx * side * half];
      };
      const v = (j: number) => 1 - j / steps, w = (j: number) => 0.35 + j / steps * 0.9;
      const shade = rgb(tier > 0.88 ? 0xc7a567 : tier > 0.5 ? 0xd8dcc4 : 0xf2f7e4);
      leaves.face([spine[i], spine[i + 1], edge(i + 1), edge(i)], [dx * 0.25, 0.94, dz * 0.25], shade,
        [[0.25, v(i), w(i)], [0.25, v(i + 1), w(i + 1)], [0.25 + side * 0.245, v(i + 1), w(i + 1)], [0.25 + side * 0.245, v(i), w(i)]]);
    }
  }
  if (!light) for (let i = 0; i < 6; i++) {
    const a = i * 1.05, x = top[0] + Math.cos(a) * 0.24, z = top[2] + Math.sin(a) * 0.24, y = top[1] - 0.18;
    tube(wood, [[x, y - 0.17, z], [x, y - 0.05, z], [x, y + 0.13, z]], [0.05, 0.14, 0.05], 5, () => rgb(0x6f7f35), true);
  }
  return { wood: surfaceGeometry(wood.finish(), ["style", "sway"]), leaves: surfaceGeometry(leaves.finish(), ["uv", "sway"]) };
}

export function broadleafGeometry(light: boolean) {
  const wood = new Builder(), leaves = new Builder(), random = seededRandom(31), bark = rgb(0x6d5c48);
  tube(wood, [[0, 0, 0], [0.05, 1.3, 0.04], [0.02, 2.7, 0.1]], [0.3, 0.2, 0.17], light ? 4 : 7, () => bark);
  for (let i = 0; i < (light ? 2 : 5); i++) {
    const a = i * 1.257 + 0.4;
    tube(wood, [[0.02, 2.5, 0.1], [Math.cos(a) * 0.9, 3.7, Math.sin(a) * 0.9], [Math.cos(a) * 2, 5, Math.sin(a) * 2]], [0.14, 0.09, 0.03], 4, () => bark);
  }
  const cards = light ? 20 : 64;
  for (let i = 0; i < cards; i++) {
    const y = 1 - (i + 0.5) / cards * 1.5, a = i * 2.39996, ring = Math.sqrt(Math.max(0, 1 - y * y)), depth = 0.72 + random() * 0.3;
    const n: Vec = [Math.cos(a) * ring, y, Math.sin(a) * ring];
    const lobes = 1 + 0.18 * Math.sin(a * 3 + 1);
    const c: Vec = [n[0] * 2.7 * depth * lobes, 5.2 + n[1] * 1.95 * depth, n[2] * 2.7 * depth * lobes];
    const size = light ? 1.75 : 1.08 + random() * 0.35, roll = random() * Math.PI, tilt = random() * 2.2 - 1.1;
    const r: Vec = [-Math.sin(a + tilt), 0, Math.cos(a + tilt)], u: Vec = [n[1] * r[2], n[2] * r[0] - n[0] * r[2], -n[1] * r[0]];
    const p = (s: number, t: number): Vec => {
      const q = Math.cos(roll) * s - Math.sin(roll) * t, w = Math.sin(roll) * s + Math.cos(roll) * t;
      return [c[0] + (r[0] * q + u[0] * w) * size, c[1] + (r[1] * q + u[1] * w) * size, c[2] + (r[2] * q + u[2] * w) * size];
    };
    // Interior cards are darker, which reads as self-shadowing without extra lights.
    const k = Math.min(1, 0.52 + 0.34 * (y + 0.5) + (depth - 0.72) * 0.8), shade: Rgb = [255 * k, 255 * k, 240 * k];
    const w = 0.45 + depth * 0.4;
    leaves.face([p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)], [n[0] * 0.8, 0.35 + n[1] * 0.65, n[2] * 0.8], shade,
      [[0.53, 0.02, w], [0.97, 0.02, w], [0.97, 0.98, w], [0.53, 0.98, w]]);
  }
  return { wood: surfaceGeometry(wood.finish(), ["style", "sway"]), leaves: surfaceGeometry(leaves.finish(), ["uv", "sway"]) };
}

const props = (build: (b: Builder) => void) => {
  const b = new Builder();
  build(b);
  return surfaceGeometry(b.finish(), ["style"]);
};
const STEEL = rgb(0x6f787b);
const block = (b: Builder, x: number, y0: number, y1: number, z: number, w: number, d: number, c: Rgb) => b.block(x, z, w, d, y0, y1, 1, 0, c);

/** Arm reaches along +z, over the carriageway. */
export const lampGeometry = () => props(b => {
  tube(b, [[0, 0, 0], [0, 0.9, 0], [0, 0.92, 0], [0, 7.6, 0]], [0.13, 0.12, 0.085, 0.05], 7, () => STEEL);
  for (let i = 0; i < 4; i++) {
    const y = 7.5 + i * 0.13, z = i * 0.5;
    b.face([[-0.035, y, z], [0.035, y, z], [0.035, y + 0.13, z + 0.5], [-0.035, y + 0.13, z + 0.5]], up, STEEL);
    b.face([[-0.035, y - 0.07, z], [0.035, y - 0.07, z], [0.035, y + 0.06, z + 0.5], [-0.035, y + 0.06, z + 0.5]], [0, -1, 0], STEEL);
    for (const s of [-0.035, 0.035]) b.face([[s, y - 0.07, z], [s, y, z], [s, y + 0.13, z + 0.5], [s, y + 0.06, z + 0.5]], [Math.sign(s), 0, 0], STEEL);
  }
  block(b, 0, 7.94, 8.05, 2.2, 0.28, 0.72, STEEL);
  b.face([[-0.12, 7.935, 1.9], [0.12, 7.935, 1.9], [0.12, 7.935, 2.5], [-0.12, 7.935, 2.5]], [0, -1, 0], rgb(0xfff0cf), undefined, [255]);
});
export const poleGeometry = () => props(b => {
  tube(b, [[0, 0, 0], [0, 7.6, 0]], [0.15, 0.1], 6, () => rgb(0x97928a));
  block(b, 0, 6.88, 7, 0, 1.4, 0.1, rgb(0x5d5148));
  for (const x of [-0.55, 0, 0.55]) block(b, x, 7, 7.12, 0, 0.07, 0.07, rgb(0xcfd3cf));
});
export const shelterGeometry = () => props(b => {
  for (const x of [-1.9, 1.9]) block(b, x, 0, 2.5, -0.55, 0.09, 0.09, STEEL);
  block(b, 0, 2.5, 2.62, -0.1, 4.4, 1.6, rgb(0x2a6a9c));
  block(b, 0, 2.62, 3.05, 0.64, 4.4, 0.08, rgb(0xe8c33c));
  block(b, 0, 0.5, 2.1, -0.6, 3.7, 0.04, rgb(0x9db3b8));
  block(b, 0, 0.42, 0.48, -0.3, 3.2, 0.4, rgb(0xb8bcba));
  for (const x of [-1.3, 1.3]) block(b, x, 0, 0.42, -0.3, 0.07, 0.3, STEEL);
});
/** Lamps carry style.x 1 red, 2 amber, 3 green and face -z, toward approaching traffic. */
export const signalGeometry = () => ({
  body: props(b => {
    tube(b, [[0, 0, 0], [0, 3.9, 0]], [0.075, 0.06], 7, i => i ? STEEL : rgb(0x3b4245));
    for (let i = 0; i < 6; i++) tube(b, [[0, i * 0.3, 0], [0, i * 0.3 + 0.3, 0]], [0.08, 0.08], 7, () => i % 2 ? rgb(0xe4ded0) : rgb(0x25282a));
    block(b, 0, 2.85, 3.95, 0, 0.36, 0.26, rgb(0x202426));
  }),
  lights: props(b => [0xff3b2c, 0xffb020, 0x35e07a].forEach((hex, i) => {
    const y = 3.76 - i * 0.34, ring: Vec[] = [];
    for (let k = 0; k < 10; k++) ring.push([Math.cos(k * Math.PI / 5) * 0.115, y + Math.sin(k * Math.PI / 5) * 0.115, -0.137]);
    b.face(ring, [0, 0, -1], rgb(hex), undefined, [i + 1]);
  })),
});
export const stallGeometry = () => props(b => {
  const wood = rgb(0x8a6541), tarp = rgb(0xffffff);
  for (const x of [-1.35, 1.35]) for (const z of [-0.95, 0.95]) block(b, x, 0, z > 0 ? 2.35 : 2, z, 0.07, 0.07, wood);
  block(b, 0, 0, 0.92, 0.8, 2.7, 0.5, rgb(0x4f86a5));
  block(b, 0, 0.92, 0.97, 0.8, 2.85, 0.62, wood);
  block(b, 0, 0, 1.9, -0.95, 2.7, 0.05, rgb(0x6a8a72));
  const roof: Vec[] = [[-1.75, 2.02, -1.4], [1.75, 2.02, -1.4], [1.75, 2.5, 1.7], [-1.75, 2.5, 1.7]];
  b.face(roof, [0, 0.99, -0.15], tarp);
  b.face(roof.map(([x, y, z]): Vec => [x, y - 0.03, z]), [0, -1, 0], rgb(0xb0aaa0));
  b.face([[-1.75, 2.24, 1.71], [1.75, 2.24, 1.71], [1.75, 2.5, 1.7], [-1.75, 2.5, 1.7]], [0, 0, 1], tarp);
  [0xe2622a, 0xf2c230, 0x3f9a48, 0xc7342c, 0xf3efe2, 0x7a4b9a].forEach((hex, i) => block(b, -1.1 + i * 0.44, 0.97, 1.16 + i % 3 * 0.08, 0.8, 0.3, 0.3, rgb(hex)));
  b.face([[-0.2, 2.1, 0.7], [0.2, 2.1, 0.7], [0.2, 2.1, 1], [-0.2, 2.1, 1]], [0, -1, 0], rgb(0xffe2ae), undefined, [255]);
});
export const boatGeometry = () => props(b => {
  const rows: Vec[][] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10, z = -3.9 + t * 7.8, w = 0.92 * (1 - Math.max(0, t - 0.45) ** 2 * 3.1), rise = 0.75 + Math.max(0, t - 0.5) ** 2 * 2.7;
    rows.push([[-w, rise, z], [-w * 0.7, 0.28 + (rise - 0.75) * 0.5, z], [0, 0.04 + (rise - 0.75) * 0.75, z], [w * 0.7, 0.28 + (rise - 0.75) * 0.5, z], [w, rise, z]]);
  }
  for (let i = 0; i < 10; i++) for (let k = 0; k < 4; k++) {
    const side = k < 2 ? -1 : 1, outer = k === 0 || k === 3;
    const n: Vec = outer ? [side * 0.9, -0.42, 0.05] : [side * 0.42, -0.9, 0.05], q = [rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]];
    b.face(q, n, outer ? rgb(0xffffff) : rgb(0x2b5f8c));
    b.face(q.map(([x, y, z]): Vec => [x * 0.94, y + 0.05, z]), [-n[0], -n[1], 0], rgb(0xb9c3bd));
  }
  for (const z of [-2.4, -0.6, 1.2]) block(b, 0, 0.56, 0.62, z, 1.4, 0.26, rgb(0x9a7a50));
  block(b, 0, 0.6, 1.15, -4, 0.3, 0.3, rgb(0x2e3336));
});
export const cartGeometry = () => props(b => {
  block(b, 0, 0.72, 0.82, 0, 1.9, 1.05, rgb(0x9a6d3c));
  block(b, 0, 0.82, 1.3, 0, 1.6, 0.8, rgb(0xa9c0c4));
  for (const x of [-0.6, 0.6]) for (const z of [-0.56, 0.56]) block(b, x, 0.02, 0.66, z, 0.62, 0.05, rgb(0x2b2a28));
  tube(b, [[0, 0.8, 0], [0, 2.4, 0]], [0.03, 0.03], 5, () => STEEL);
  for (let i = 0; i < 8; i++) {
    const p = (k: number): Vec => [Math.cos(k * Math.PI / 4) * 1.35, 2.15, Math.sin(k * Math.PI / 4) * 1.35], a = (i + 0.5) * Math.PI / 4;
    b.face([p(i), p(i + 1), [0, 2.62, 0]], [Math.cos(a) * 0.33, 0.94, Math.sin(a) * 0.33], i % 2 ? rgb(0xf4ead2) : rgb(0xffffff));
    b.face([p(i), p(i + 1), [0, 2.6, 0]], [0, -1, 0], rgb(0xb7a88c));
  }
});
