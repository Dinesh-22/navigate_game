import { expect, test } from "vitest";
import { spring } from "../src/game/camera-rig";
import { signalGreen, SIGNAL_CYCLE } from "../src/game/city-materials";
import { createDriver, stepControls, VEHICLES } from "../src/game/driving";
import { createPilot } from "../src/game/pilot";
import { buildEdges, laneOffset } from "../src/game/street-graph";
import type { Road } from "../src/world/chennai";

const road = (ax: number, az: number, bx: number, bz: number, oneWay = 0): Road => [ax, az, bx, bz, 6.4, 4, oneWay, 0, 0, 0];

test("camera spring settles without overshoot and ignores frame rate", () => {
  const slow = { value: 0, velocity: 0 }, fast = { value: 0, velocity: 0 };
  for (let i = 0; i < 30; i++) spring(slow, 1, 6, 1 / 30);
  for (let i = 0; i < 144; i++) expect(spring(fast, 1, 6, 1 / 144)).toBeLessThanOrEqual(1);
  expect(slow.value).toBeCloseTo(fast.value, 6);
});

test("driving graph respects one-way streets, continuations and left-hand lanes", () => {
  const edges = buildEdges([road(0, 0, 50, 0), road(50, 0, 100, 0, 1)]);
  expect(edges).toHaveLength(3);
  expect(edges[0].next).toEqual([edges[2]]);
  expect(edges[2].next).toHaveLength(0);
  expect(laneOffset(road(0, 0, 1, 0), 0)).toBeCloseTo(1.6);
});

test("opposing signal axes are never green together", () => {
  for (let t = 0; t < SIGNAL_CYCLE; t += 0.25) expect(signalGreen(t, 0) && signalGreen(t, 1)).toBe(false);
});

test("pilot follows a bend in its lane and stops for obstacles", () => {
  const edges = buildEdges([road(0, 0, 0, -120), road(0, -120, 90, -210)]), pilot = createPilot(), driver = { ...createDriver(), x: -1.6, z: -2 };
  const input = { throttle: 0, steer: 0, brake: false };
  const step = (blocked: boolean) => {
    pilot.drive(driver, edges, () => blocked, input);
    stepControls(driver, input, VEHICLES.car, 1 / 60);
    driver.x -= Math.sin(driver.heading) * driver.speed / 60; driver.z -= Math.cos(driver.heading) * driver.speed / 60;
  };
  for (let i = 0; i < 60 * 14; i++) step(false);
  expect(driver.x).toBeGreaterThan(20);
  const off = Math.abs((driver.x - 0) * Math.SQRT1_2 + (driver.z + 120) * Math.SQRT1_2);
  expect(off).toBeLessThan(3.2);
  for (let i = 0; i < 120; i++) step(true);
  expect(driver.speed).toBe(0);
});
