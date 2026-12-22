"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { Observation } from "../game/live-traffic";
import { CATEGORIES, type Atlas, type Place } from "../world/atlas";
import type { City, Point } from "../world/chennai";
import type { Route } from "../world/navigation";
import { drawArrow, drawBlip, drawPin, MAP, roadCells, strokeRoads, useBase } from "./map-base";

export type Pick = { name: string; tamil: string; point: Point };
type Props = {
  city: City; atlas?: Atlas; coverage: Observation[]; status: string; position: Position; target?: Point; route?: Route; busy: boolean;
  travel: (pick: Pick) => void; navigate: (pick: Pick) => void; close: () => void;
};
type Position = { x: number; z: number; heading: number };
type View = { x: number; z: number; scale: number };
const MAX_SCALE = 1.6;

const distance = (place: Place, at: Position) => { const m = Math.hypot(place[4] - at.x, place[5] - at.z); return m < 950 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 9500 ? 1 : 0)} km`; };
const toPick = (place: Place): Pick => ({ name: place[0], tamil: place[1], point: [place[4], place[5]] });

export function CityMap({ city, atlas, coverage, status, position, target, route, busy, travel, navigate, close }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), dialog = useRef<HTMLDivElement>(null), search = useRef<HTMLInputElement>(null);
  const base = useBase(), cells = useMemo(() => atlas && roadCells(atlas), [atlas]);
  const [mode, setMode] = useState<"travel" | "route">("travel");
  const [query, setQuery] = useState(""), typed = useDeferredValue(query);
  const [category, setCategory] = useState(-1);
  const [hover, setHover] = useState<{ x: number; y: number; text: string }>();
  const [size, setSize] = useState({ width: 1, height: 1 });
  const [view, setView] = useState<View>({ x: position.x, z: position.z, scale: 0.16 });
  const gesture = useRef<{ x: number; y: number; view: View; drag: boolean }>(undefined);
  const spots = useRef<{ x: number; y: number; place: Place }[]>([]);
  const [left, top, right, bottom] = city.bounds, least = Math.min(size.width / (right - left), size.height / (bottom - top)) * 0.95;

  const results = useMemo(() => {
    if (!atlas) return [];
    const at = { x: position.x, z: position.z };
    if (typed.trim()) return atlas.search(typed, at.x, at.z, 60).filter(p => category < 0 || p[2] === category);
    if (category < 0) return atlas.places.filter(p => p[3] === 0 || (p[2] === 1 && p[3] === 1)).sort((a, b) => a[3] * 4000 + Math.hypot(a[4] - at.x, a[5] - at.z) - b[3] * 4000 - Math.hypot(b[4] - at.x, b[5] - at.z)).slice(0, 140);
    return atlas.places.filter(p => p[2] === category).sort((a, b) => a[3] * 2500 + Math.hypot(a[4] - at.x, a[5] - at.z) - b[3] * 2500 - Math.hypot(b[4] - at.x, b[5] - at.z)).slice(0, 80);
  }, [atlas, typed, category, position.x, position.z]);

  useEffect(() => {
    search.current?.focus();
    const element = canvas.current!;
    const observer = new ResizeObserver(() => setSize({ width: Math.max(1, element.clientWidth), height: Math.max(1, element.clientHeight) }));
    observer.observe(element);
    // React attaches wheel listeners passively, which would let the page scroll.
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = element.getBoundingClientRect(), dx = event.clientX - box.left - box.width / 2, dz = event.clientY - box.top - box.height / 2;
      setView(v => { const scale = Math.max(0.018, Math.min(MAX_SCALE, v.scale * Math.exp(-event.deltaY * 0.0016))); return { x: v.x + dx / v.scale - dx / scale, z: v.z + dz / v.scale - dz / scale, scale }; });
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => { observer.disconnect(); element.removeEventListener("wheel", wheel); };
  }, []);

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d", { alpha: false });
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), { width, height } = size, { x, z, scale } = view;
    if (ctx.canvas.width !== Math.round(width * dpr) || ctx.canvas.height !== Math.round(height * dpr)) { ctx.canvas.width = Math.round(width * dpr); ctx.canvas.height = Math.round(height * dpr); }
    const pixel = (px: number, pz: number): Point => [(px - x) * scale + width / 2, (pz - z) * scale + height / 2];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#1b1f23"; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, (width / 2 - x * scale) * dpr, (height / 2 - z * scale) * dpr);
    if (base) ctx.drawImage(base, left, top, right - left, bottom - top);
    if (cells) strokeRoads(ctx, cells, [x - width / 2 / scale, z - height / 2 / scale, x + width / 2 / scale, z + height / 2 / scale], scale);
    for (const { kph, coords } of coverage) {
      ctx.beginPath(); coords.forEach(([px, pz], i) => i ? ctx.lineTo(px, pz) : ctx.moveTo(px, pz));
      ctx.lineWidth = 2.4 / scale; ctx.strokeStyle = kph < 13 ? "#ff5d4d" : kph < 23 ? "#ffb347" : "#55d08a"; ctx.stroke();
    }
    if (route) for (const [w, color] of [[8, "#2a0d45"], [5, MAP.route]] as const) { ctx.beginPath(); route.points.forEach(([px, pz], i) => i ? ctx.lineTo(px, pz) : ctx.moveTo(px, pz)); ctx.lineWidth = w / scale; ctx.strokeStyle = color; ctx.stroke(); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // More places appear with zoom. A coarse grid keeps blips and labels from piling up.
    const limit = scale < 0.03 ? 0 : scale < 0.075 ? 1 : scale < 0.14 ? 2 : scale < 0.28 ? 3 : scale < 0.5 ? 4 : 5;
    const drawn: { x: number; y: number; place: Place }[] = [], dots = new Set<number>(), labels: [number, number, number, string, string, boolean][] = [];
    const wanted = category >= 0 ? atlas?.places.filter(p => p[2] === category) : atlas?.places;
    for (const place of wanted ?? []) {
      if (place[3] > limit + (category >= 0 ? 2 : 0)) { if (category < 0) break; continue; }
      const [px, py] = pixel(place[4], place[5]);
      if (px < -20 || py < -10 || px > width + 20 || py > height + 10) continue;
      const area = place[2] === 0;
      if (!area) {
        const cell = Math.floor(px / 20) * 4096 + Math.floor(py / 20);
        if (dots.has(cell) || dots.has(cell + 1) || dots.has(cell + 4096)) continue;
        dots.add(cell);
        const kind = CATEGORIES[place[2]];
        ctx.save(); ctx.translate(px, py); drawBlip(ctx, kind.color, kind.mark, place[3] <= 1 ? 8 : 6.5); ctx.restore();
      }
      drawn.push({ x: px, y: py, place });
      if (!area && place[3] > 1 && scale < 0.32) continue;
      ctx.font = area ? `800 ${place[3] === 0 ? 14 : 12}px Arial` : "600 11px Arial";
      const text = area ? place[0].toUpperCase() : place[0], w = ctx.measureText(text).width, bx = area ? px - w / 2 : px + 11, by = py - 7;
      if (labels.some(l => bx < l[0] + l[2] + 6 && bx + w + 6 > l[0] && by < l[1] + 17 && by + 17 > l[1])) { if (area) drawn.pop(); continue; }
      labels.push([bx, by, w, text, ctx.font, area]);
    }
    for (const [bx, by, , text, font, area] of labels) {
      ctx.font = font;
      ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.lineWidth = 3.5; ctx.lineJoin = "round"; ctx.strokeStyle = "#0f1315e6"; ctx.strokeText(text, bx, by);
      ctx.fillStyle = area ? "#f4e7cf" : "#e9edf0"; ctx.fillText(text, bx, by);
    }
    spots.current = drawn;
    if (target) { ctx.save(); ctx.translate(...pixel(...target)); drawPin(ctx, 15); ctx.restore(); }
    ctx.save(); ctx.translate(...pixel(position.x, position.z)); ctx.rotate(position.heading * Math.PI / 180); drawArrow(ctx, 13); ctx.restore();
  }, [atlas, base, cells, category, coverage, view, size, left, top, right, bottom, position, route, target]);

  const choose = (pick: Pick) => { if (!busy) (mode === "travel" ? travel : navigate)(pick); };
  const spotAt = (px: number, py: number) => {
    let best = 15, found: Place | undefined;
    for (const spot of spots.current) { const d = Math.hypot(spot.x - px, spot.y - py); if (d < best) { best = d; found = spot.place; } }
    return found;
  };
  const world = (px: number, py: number): Point => [view.x + (px - size.width / 2) / view.scale, view.z + (py - size.height / 2) / view.scale];
  const zoom = (factor: number) => setView(v => ({ ...v, scale: Math.max(least, Math.min(MAX_SCALE, v.scale * factor)) }));
  const title = (place: Place) => place[2] < 0 ? "Street" : CATEGORIES[place[2]].label;

  return <div className="map-backdrop" role="presentation">
    <section className="city-map" ref={dialog} role="dialog" aria-modal="true" aria-labelledby="city-map-title" tabIndex={-1}
      onKeyDown={event => {
        const typing = event.target instanceof HTMLInputElement;
        if (event.key === "Escape" || (event.code === "KeyM" && !typing)) { event.preventDefault(); close(); }
        if (event.key !== "Tab") return;
        const controls = event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), input, a"), first = controls[0], last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }}>
      <aside className="map-side">
        <header><h2 id="city-map-title">Chennai</h2><button className="quiet-button" onClick={close}>Close <span aria-hidden="true">×</span></button></header>
        <div className="map-mode" role="group" aria-label="When you pick a place">
          <button aria-pressed={mode === "travel"} onClick={() => setMode("travel")}>Go there now</button>
          <button aria-pressed={mode === "route"} onClick={() => setMode("route")}>Set a route</button>
        </div>
        <input ref={search} type="search" aria-label="Search places and streets" placeholder={atlas ? `Search ${atlas.places.length.toLocaleString("en-IN")} places and streets` : "Loading places…"} value={query}
          onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === "Enter" && results[0]) choose(toPick(results[0])); }} />
        <div className="map-chips" role="group" aria-label="Place type">
          <button aria-pressed={category < 0} onClick={() => setCategory(-1)}>All</button>
          {CATEGORIES.map((item, i) => <button key={item.label} aria-pressed={category === i} onClick={() => setCategory(category === i ? -1 : i)}><i style={{ background: item.color }} />{item.label}</button>)}
        </div>
        <ul className="map-results" aria-label="Places">
          {results.map(place => <li key={`${place[0]}${place[4]}_${place[5]}_${place[2]}`}>
            <button disabled={busy} onClick={() => { setView(v => ({ x: place[4], z: place[5], scale: Math.max(v.scale, 0.3) })); choose(toPick(place)); }}>
              <i style={{ background: place[2] < 0 ? "#8f989f" : CATEGORIES[place[2]].color }} /><span><strong>{place[0]}</strong><small>{place[1] && <span lang="ta">{place[1]} · </span>}{title(place)}</small></span><em>{distance(place, position)}</em>
            </button></li>)}
          {atlas && !results.length && <li className="map-empty">No match. Try a shorter name, or click the map.</li>}
        </ul>
        <footer>
          <span className="map-route-summary" role="status">{status || (route ? `Route · ${(route.metres / 1000).toFixed(1)} km` : "")}</span>
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
        </footer>
      </aside>
      <div className="city-map-view">
        <canvas ref={canvas} data-over={Boolean(hover)} aria-label={mode === "travel" ? "Chennai map. Click anywhere to go there." : "Chennai map. Click anywhere to set a route."}
          onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); gesture.current = { x: event.clientX, y: event.clientY, view, drag: false }; }}
          onPointerMove={event => {
            const box = event.currentTarget.getBoundingClientRect(), g = gesture.current;
            if (!g) { const px = event.clientX - box.left, py = event.clientY - box.top, place = spotAt(px, py); setHover(place && { x: px, y: py, text: place[0] }); return; }
            const dx = event.clientX - g.x, dy = event.clientY - g.y;
            if (Math.hypot(dx, dy) > 5) g.drag = true;
            if (g.drag) { setHover(undefined); setView({ x: g.view.x - dx / g.view.scale, z: g.view.z - dy / g.view.scale, scale: g.view.scale }); }
          }}
          onPointerLeave={() => setHover(undefined)} onPointerCancel={() => { gesture.current = undefined; }}
          onPointerUp={event => {
            const g = gesture.current; gesture.current = undefined;
            if (!g || g.drag) return;
            const box = event.currentTarget.getBoundingClientRect(), px = event.clientX - box.left, py = event.clientY - box.top, place = spotAt(px, py);
            if (place) { choose(toPick(place)); return; }
            const point = world(px, py), here = atlas?.locate(...point);
            choose({ name: here?.street || here?.area || "Chennai", tamil: "", point });
          }} />
        {hover && <span className="map-tip" style={{ left: hover.x, top: hover.y }}>{hover.text}</span>}
        <div className="map-controls">
          <button className="quiet-button" aria-label="Zoom in" onClick={() => zoom(1.6)}>+</button>
          <button className="quiet-button" aria-label="Zoom out" onClick={() => zoom(1 / 1.6)}>−</button>
          <button className="quiet-button" onClick={() => setView({ x: position.x, z: position.z, scale: 0.4 })}>My location</button>
          <button className="quiet-button" onClick={() => setView({ x: (left + right) / 2, z: (top + bottom) / 2, scale: least })}>Entire city</button>
        </div>
        {busy && <div className="map-busy" role="status">Travelling…</div>}
      </div>
    </section>
  </div>;
}
