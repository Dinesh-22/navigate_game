import { expect, test } from "vitest";
import type { Tile } from "../src/world/chennai";
import { buildTileMesh, KERB, roadIndex, type Surface } from "../src/world/tile-mesh";

const tile: Tile = [
  [[0, 0, 100, 0, 6.4, 4, 0, 0, 0, 0], [50, -40, 50, 40, 6.4, 4, 0, 0, 0, 0]],
  [[9.3, 3, [[10, 8], [24, 8], [24, 20], [10, 20]], "w1", "commercial"], [6.2, 5, [[70, 20], [70, 8], [84, 8], [84, 20]], "w2", "yes"]],
  [],
];

/** Every triangle must wind toward its stored normal, or it disappears under back-face culling. */
function agrees({ position: p, normal, index }: Surface) {
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]].map(k => k * 3);
    const u = [0, 1, 2].map(k => p[b + k] - p[a + k]), v = [0, 1, 2].map(k => p[c + k] - p[a + k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const at = index[i] * 4;
    if (n[0] * normal[at] + n[1] * normal[at + 1] + n[2] * normal[at + 2] < -1e-3) return false;
  }
  return true;
}

test("tile geometry is deterministic, finite and wound outward", () => {
  const mesh = buildTileMesh(tile);
  expect(buildTileMesh(tile)).toEqual(mesh);
  for (const surface of [mesh.road, mesh.paint, mesh.walls, mesh.trim, mesh.signs]) {
    expect(surface.index.length).toBeGreaterThan(0);
    expect(surface.position.every(Number.isFinite)).toBe(true);
    expect(agrees(surface)).toBe(true);
  }
});

test("walls face away from the footprint for either source winding", () => {
  const { walls } = buildTileMesh(tile);
  for (let v = 0; v < walls.position.length / 3; v++) {
    const left = walls.position[v * 3] < 50;
    const dx = walls.position[v * 3] - (left ? 17 : 77), dz = walls.position[v * 3 + 2] - 14;
    expect(dx * walls.normal[v * 4] + dz * walls.normal[v * 4 + 2]).toBeGreaterThan(0);
  }
});

test("footways and trees stay off the carriageway", () => {
  const mesh = buildTileMesh(tile), roads = roadIndex(tile[0]);
  for (let i = 0; i < mesh.paint.position.length; i += 3) {
    if (Math.abs(mesh.paint.position[i + 1] - KERB) > 1e-4) continue;
    expect(roads.nearest(mesh.paint.position[i], mesh.paint.position[i + 2])[0]).toBeGreaterThan(-0.05);
  }
  for (let i = 0; i < mesh.trees.length; i += 4) expect(roads.nearest(mesh.trees[i], mesh.trees[i + 1])[0]).toBeGreaterThan(1.5);
});
