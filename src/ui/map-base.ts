import { useEffect, useState } from "react";
import { CITY_URL } from "../world/chennai";
import type { Atlas } from "../world/atlas";

export const MAP = { land: "#23282d", water: "#2f5f80", park: "#33492f", sand: "#4a4434", block: "#343a40", route: "#b45cff", target: "#ffd23f" };
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

let cached: Promise<HTMLCanvasElement> | undefined;
/** Repaints the generated land-cover map as flat water, park and land. Vector roads go on top. */
function loadBase() {
  return cached ??= (async () => {
    const image = new Image();
    image.src = `${CITY_URL}map.webp`;
    await image.decode();
    const canvas = document.createElement("canvas"), w = canvas.width = image.width, h = canvas.height = image.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(image, 0, 0);
    const frame = ctx.getImageData(0, 0, w, h), d = frame.data, land = rgb(MAP.land), water = rgb(MAP.water), park = rgb(MAP.park);
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const color = b > r + 32 && b - g > 6 ? water : g > r + 14 && g > b + 4 ? park : land;
      d[i] = color[0]; d[i + 1] = color[1]; d[i + 2] = color[2];
    }
    ctx.putImageData(frame, 0, 0);
    return canvas;
  })().catch(error => { cached = undefined; throw error; });
}
export function useBase() {
  const [base, setBase] = useState<HTMLCanvasElement>();
  useEffect(() => { let live = true; loadBase().then(value => { if (live) setBase(value); }, () => {}); return () => { live = false; }; }, []);
  return base;
}

const CELL = 2000;
export type RoadCells = Map<string, { i: number; j: number; paths: (Path2D | undefined)[] }>;
/** Groups streets into 2 km cells by class so only visible ones are stroked. 0 arterial, 1 main, 2 collector, 3 local. */
export function roadCells(atlas: Atlas): RoadCells {
  const cells: RoadCells = new Map();
  for (const { kind, points } of atlas.paths) {
    const group = kind <= 1 ? 0 : kind <= 2 ? 1 : kind <= 4 ? 2 : 3;
    let path: Path2D | undefined, last = "";
    for (let n = 1; n < points.length; n++) {
      const [ax, az] = points[n - 1], [bx, bz] = points[n], i = Math.floor(ax / CELL), j = Math.floor(az / CELL), key = `${i}_${j}`;
      if (key !== last) {
        let cell = cells.get(key);
        if (!cell) cells.set(key, cell = { i, j, paths: [] });
        path = cell.paths[group] ??= new Path2D();
        path.moveTo(ax, az);
        last = key;
      }
      path!.lineTo(bx, bz);
    }
  }
  return cells;
}
export function strokeRoads(ctx: CanvasRenderingContext2D, cells: RoadCells, box: [number, number, number, number], scale: number) {
  const visible = [...cells.values()].filter(c => (c.i + 2) * CELL > box[0] && (c.i - 1) * CELL < box[2] && (c.j + 2) * CELL > box[1] && (c.j - 1) * CELL < box[3]);
  ctx.lineCap = ctx.lineJoin = "round";
  const real = [22, 17, 11, 7], least = [2.4, 1.7, 1, 0.7], color = ["#f0b95a", "#dfe3e6", "#8f989f", "#5b646b"];
  for (const group of [3, 2, 1, 0]) {
    if (group === 3 && scale < 0.07) continue;
    const width = Math.max(real[group], least[group] / scale);
    for (const pass of [0, 1]) {
      if (!pass && group === 3) continue;
      ctx.lineWidth = pass ? width : width + 2.4 / scale;
      ctx.strokeStyle = pass ? color[group] : "#14181b";
      for (const cell of visible) { const path = cell.paths[group]; if (path) ctx.stroke(path); }
    }
  }
}
export function drawArrow(ctx: CanvasRenderingContext2D, size: number) {
  ctx.beginPath();
  ctx.moveTo(0, -size); ctx.lineTo(size * 0.72, size * 0.8); ctx.lineTo(0, size * 0.42); ctx.lineTo(-size * 0.72, size * 0.8);
  ctx.closePath();
  ctx.lineWidth = 3.5; ctx.lineJoin = "round"; ctx.strokeStyle = "#0b0e10"; ctx.stroke();
  ctx.fillStyle = "#fff"; ctx.fill();
}
export function drawBlip(ctx: CanvasRenderingContext2D, color: string, mark: string, size: number) {
  ctx.beginPath(); ctx.arc(0, 0, size, 0, 7);
  ctx.fillStyle = color; ctx.fill();
  ctx.lineWidth = 1.8; ctx.strokeStyle = "#0b0e10"; ctx.stroke();
  if (!mark) return;
  ctx.font = `800 ${Math.round(size * 1.35)}px Arial`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = "#0b0e10"; ctx.fillText(mark, 0, size * 0.08);
}
export function drawPin(ctx: CanvasRenderingContext2D, size: number) {
  ctx.save(); ctx.rotate(Math.PI / 4); ctx.fillStyle = MAP.target; ctx.strokeStyle = "#0b0e10"; ctx.lineWidth = 2;
  ctx.fillRect(-size / 2, -size / 2, size, size); ctx.strokeRect(-size / 2, -size / 2, size, size); ctx.restore();
}
