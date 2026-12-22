import { beforeAll, describe, expect, it } from "vitest";
import { createDriver, stepControls, VEHICLES } from "../src/game/driving";
import { buildFixture, NORTH, SPAWN } from "../src/game/fixture";
import { createPhysics, initializePhysics } from "../src/game/physics";

const straight = { throttle: 1, brake: false, steer: 0 };
const dt = 1 / 60;

describe("arcade driving", () => {
  it("accelerates the motorcycle faster and brakes without crossing zero", () => {
    const car = createDriver();
    const motorcycle = createDriver();
    for (let step = 0; step < 120; step++) {
      stepControls(car, straight, VEHICLES.car, dt);
      stepControls(motorcycle, straight, VEHICLES.motorcycle, dt);
    }
    expect(motorcycle.speed).toBeGreaterThan(car.speed);
    for (let step = 0; step < 100; step++) {
      stepControls(car, { ...straight, brake: true }, VEHICLES.car, dt);
    }
    expect(car.speed).toBe(0);
  });

  it("turns at speed and holds heading at rest", () => {
    const driver = createDriver();
    stepControls(driver, { throttle: 0, brake: false, steer: 1 }, VEHICLES.motorcycle, dt);
    expect(driver.heading).toBe(0);
    for (let step = 0; step < 60; step++) {
      stepControls(driver, { ...straight, steer: 1 }, VEHICLES.motorcycle, dt);
    }
    expect(driver.heading).toBeGreaterThan(0);
    expect(driver.lean).toBeGreaterThan(0);
  });

  it("produces the same layout each time", () => {
    expect(buildFixture()).toEqual(buildFixture());
  });
});

describe("fixture collision", () => {
  beforeAll(initializePhysics);

  it.each(["car", "motorcycle"] as const)("blocks the %s at the north boundary and supports reset", (kind) => {
    const fixture = buildFixture();
    const physics = createPhysics([...fixture.buildings, ...fixture.walls]);
    try {
      physics.reset(VEHICLES[kind].radius);
      const driver = createDriver();
      let hits = 0;
      for (let step = 0; step < 960; step++) {
        stepControls(driver, straight, VEHICLES[kind], dt);
        if (physics.step(driver, dt)) hits++;
      }
      expect(hits).toBeGreaterThan(0);
      expect(driver.z).toBeGreaterThanOrEqual(NORTH + VEHICLES[kind].radius);
      expect(driver.z).toBeLessThan(NORTH + 3);

      physics.reset(VEHICLES[kind].radius);
      Object.assign(driver, createDriver());
      stepControls(driver, straight, VEHICLES[kind], dt);
      physics.step(driver, dt);
      expect(driver.z).toBeLessThan(SPAWN.z);
    } finally {
      physics.dispose();
    }
  });
});
