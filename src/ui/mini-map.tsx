"use client";

import { useEffect, useMemo, useRef } from "react";
import type { GameEngine } from "../game/engine";
import { CATEGORIES, type Atlas, type Place } from "../world/atlas";
import type { City, Point, Tile } from "../world/chennai";
import type { Route } from "../world/navigation";
import { drawArrow, drawBlip, drawPin, MAP, roadCells, strokeRoads, useBase } from "./map-base";

// The ground is a flat canvas tilted by CSS. Markers use the same projection, so they stay upright.
const WIDTH = 300, HEIGHT = 188, PLANE_W = 560, PLANE_H = 470, TILT = 0.86, DEPTH = 430, ANCHOR: Point = [WIDTH / 2, HEIGHT * 0.7];
type Shapes = { blocks: Path2D; parks: Path2D; sand: Path2D; major: Path2D; minor: Path2D; lanes: Path2D };

function shapes(tile: Tile): Shapes {
  const s: Shapes = { blocks: new Path2D(), parks: new Path2D(), sand: new Path2D(), major: new Path2D(), minor: new Path2D(), lanes: new Path2D() };
  const ring = (path: Path2D, points: Point[]) => { points.forEach(([x, z], i) => i ? path.lineTo(x, z) : path.moveTo(x, z)); path.closePath(); };
  for (const [, , outline] of tile[1]) ring(s.blocks, outline);
  for (const [style, outline] of tile[2]) ring(style === 1 ? s.sand : s.parks, outline);
  for (const [x, z, nx, nz, , kind] of tile[0]) { const path = kind <= 3 ? s.major : kind <= 5 ? s.minor : s.lanes; path.moveTo(x, z); path.lineTo(nx, nz); }
  return s;
}

export function MiniMap({ city, engine, atlas, route, target, open }: { city: City; engine: GameEngine; atlas?: Atlas; route?: Route; target?: Point; open: () => void }) {
  const ground = useRef<HTMLCanvasElement>(null), overlay = useRef<HTMLCanvasElement>(null), bar = useRef<HTMLSpanElement>(null), trip = useRef<HTMLSpanElement>(null);
  const base = useBase(), cells = useMemo(() => atlas && roadCells(atlas), [atlas]);
  const line = useMemo(() => { const path = new Path2D(); route?.points.forEach(([x, z], i) => i ? path.lineTo(x, z) : path.moveTo(x, z)); return path; }, [route]);
  const cache = useRef(new WeakMap<Tile, Shapes>());

  useEffect(() => {
    const g = ground.current?.getContext("2d", { alpha: false }), o = overlay.current?.getContext("2d");
    if (!g || !o) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    o.canvas.width = WIDTH * dpr; o.canvas.height = HEIGHT * dpr; g.canvas.width = PLANE_W * dpr; g.canvas.height = PLANE_H * dpr;
    let frame = 0, last = 0, scale = 0.8, nearby: Place[] = [], scanned = -1e9;
    const cosT = Math.cos(TILT), sinT = Math.sin(TILT);
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      // Thirty updates a second reads as smooth at this size and leaves the main thread to the game.
      if (now - last < 30) return;
      const dt = Math.min(0.1, (now - last) / 1000), pose = engine.pose(), v = Math.abs(pose.speed);
      last = now;
      scale += ((0.95 - Math.min(v / 45, 1) * 0.5) - scale) * (1 - Math.exp(-1.6 * dt));
      const c = Math.cos(pose.heading), s = Math.sin(pose.heading), k = scale * dpr;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = MAP.water;
      g.fillRect(0, 0, g.canvas.width, g.canvas.height);
      // World to plane: rotate by the heading so travel is always up the map.
      g.setTransform(k * c, k * s, -k * s, k * c, PLANE_W / 2 * dpr - k * (pose.x * c - pose.z * s), PLANE_H / 2 * dpr - k * (pose.x * s + pose.z * c));
      const [left, top, right, bottom] = city.bounds, reach = 380 / scale;
      if (base) {
        const px = base.width / (right - left), pz = base.height / (bottom - top), x0 = Math.max(left, pose.x - reach), z0 = Math.max(top, pose.z - reach), x1 = Math.min(right, pose.x + reach), z1 = Math.min(bottom, pose.z + reach);
        if (x1 > x0 && z1 > z0) g.drawImage(base, (x0 - left) * px, (z0 - top) * pz, (x1 - x0) * px, (z1 - z0) * pz, x0, z0, x1 - x0, z1 - z0);
      }
      const near = engine.mapTiles().map(tile => { let made = cache.current.get(tile); if (!made) cache.current.set(tile, made = shapes(tile)); return made; });
      g.fillStyle = MAP.park; for (const t of near) g.fill(t.parks);
      g.fillStyle = MAP.sand; for (const t of near) g.fill(t.sand);
      g.fillStyle = MAP.block; for (const t of near) g.fill(t.blocks);
      g.lineCap = g.lineJoin = "round";
      if (cells) strokeRoads(g, cells, [pose.x - reach, pose.z - reach, pose.x + reach, pose.z + reach], scale);
      g.strokeStyle = "#50585f"; g.lineWidth = 4; for (const t of near) g.stroke(t.lanes);
      g.strokeStyle = "#7b848b"; g.lineWidth = 8; for (const t of near) g.stroke(t.minor);
      g.strokeStyle = "#e3e6e8"; g.lineWidth = 13; for (const t of near) g.stroke(t.major);
      if (route) { g.strokeStyle = "#3b1460"; g.lineWidth = 15; g.stroke(line); g.strokeStyle = MAP.route; g.lineWidth = 10; g.stroke(line); }

      const project = (x: number, z: number): [number, number, number] => {
        const dx = x - pose.x, dz = z - pose.z, u = (dx * c - dz * s) * scale, w = (dx * s + dz * c) * scale;
        const zoom = DEPTH / Math.max(60, DEPTH - w * sinT);
        return [ANCHOR[0] + u * zoom, ANCHOR[1] + w * cosT * zoom, zoom];
      };
      o.setTransform(dpr, 0, 0, dpr, 0, 0);
      o.clearRect(0, 0, WIDTH, HEIGHT);
      if (atlas && now - scanned > 700) {
        scanned = now;
        nearby = atlas.places.filter(p => p[2] !== 0 && p[2] < 11 && p[3] <= 4 && Math.abs(p[4] - pose.x) < 420 && Math.abs(p[5] - pose.z) < 420).slice(0, 22);
      }
      const placed: Point[] = [];
      for (const p of nearby) {
        const [x, y, zoom] = project(p[4], p[5]);
        if (x < 10 || x > WIDTH - 10 || y < 10 || y > HEIGHT - 10 || placed.some(q => Math.hypot(q[0] - x, q[1] - y) < 17)) continue;
        placed.push([x, y]);
        o.save(); o.translate(x, y); drawBlip(o, CATEGORIES[p[2]].color, CATEGORIES[p[2]].mark, Math.min(8, 6.4 * zoom + 0.6)); o.restore();
      }
      const pin = (x: number, y: number, margin: number): Point => {
        const dx = x - ANCHOR[0], dy = y - ANCHOR[1];
        const t = Math.min(1, dx > 0 ? (WIDTH - margin - ANCHOR[0]) / dx : dx < 0 ? (margin - ANCHOR[0]) / dx : 1, dy > 0 ? (HEIGHT - margin - ANCHOR[1]) / dy : dy < 0 ? (margin - ANCHOR[1]) / dy : 1);
        return [ANCHOR[0] + dx * t, ANCHOR[1] + dy * t];
      };
      if (target) {
        // Far targets are pinned by bearing. The projection is not meaningful behind the camera.
        const dx = target[0] - pose.x, dz = target[1] - pose.z, far = Math.hypot(dx, dz) * scale > 190;
        const [x, y] = far ? [ANCHOR[0] + (dx * c - dz * s), ANCHOR[1] + (dx * s + dz * c)] : project(...target);
        o.save(); o.translate(...pin(x, y, 13)); drawPin(o, 12); o.restore();
      }
      const [nx, ny] = pin(ANCHOR[0] + s * 900, ANCHOR[1] - c * 900, 12);
      o.beginPath(); o.arc(nx, ny, 9, 0, 7); o.fillStyle = "#0b0e10d9"; o.fill();
      o.font = "800 11px Arial"; o.textAlign = "center"; o.textBaseline = "middle"; o.fillStyle = "#fff"; o.fillText("N", nx, ny + 0.5);
      o.save(); o.translate(...ANCHOR); drawArrow(o, 11); o.restore();
      if (bar.current) { bar.current.style.transform = `scaleX(${Math.min(1, v / pose.top / 1.22).toFixed(3)})`; bar.current.dataset.boost = String(v > pose.top * 0.99); }
      if (trip.current && target && route) trip.current.style.transform = `scaleX(${Math.max(0, Math.min(1, 1 - Math.hypot(target[0] - pose.x, target[1] - pose.z) / Math.max(1, Math.hypot(target[0] - route.points[0][0], target[1] - route.points[0][1])))).toFixed(3)})`;
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [atlas, base, cells, city, engine, line, route, target]);

  return <button className="mini-map" onClick={open} aria-label="Open Chennai city map">
    <span className="mini-stage" style={{ width: WIDTH, height: HEIGHT, perspective: DEPTH, perspectiveOrigin: `${ANCHOR[0]}px ${ANCHOR[1]}px` }} aria-hidden="true">
      <canvas ref={ground} style={{ width: PLANE_W, height: PLANE_H, left: ANCHOR[0] - PLANE_W / 2, top: ANCHOR[1] - PLANE_H / 2, transform: `rotateX(${TILT}rad)` }} />
      <canvas ref={overlay} style={{ width: WIDTH, height: HEIGHT, left: 0, top: 0 }} />
    </span>
    <span className="mini-bars" aria-hidden="true"><i><span ref={bar} className="bar-speed" /></i><i><span ref={trip} className="bar-trip" /></i></span>
  </button>;
}
