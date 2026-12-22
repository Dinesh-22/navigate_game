import { SPAWN } from "./fixture";

export const VEHICLES = {
  car: { topSpeed: 31, acceleration: 8.2, brake: 20, steer: 1.62, radius: 1.15 },
  motorcycle: { topSpeed: 36, acceleration: 11, brake: 17, steer: 2.3, radius: 0.68 },
};

export type VehicleKind = keyof typeof VEHICLES;
export type Handling = (typeof VEHICLES)[VehicleKind];
export type DriverInput = { throttle: number; steer: number; brake: boolean; boost?: boolean };

export function createDriver() {
  return { ...SPAWN, speed: 0, heading: 0, elevation: 0, steering: 0, lean: 0, distance: 0, wheelTravel: 0 };
}

export type Driver = ReturnType<typeof createDriver>;

export function stepControls(
  driver: Driver,
  input: DriverInput,
  vehicle: Handling,
  dt: number,
) {
  const reversing = input.throttle < 0 && driver.speed > 0.25;
  if (input.brake || reversing) {
    driver.speed = Math.sign(driver.speed) * Math.max(0, Math.abs(driver.speed) - vehicle.brake * dt);
  } else {
    const boost = input.boost && input.throttle > 0;
    driver.speed += input.throttle * vehicle.acceleration * (boost ? 1.55 : 1) * dt;
    driver.speed -= driver.speed * (input.throttle === 0 ? 0.78 : 0.24) * dt;
    // Releasing boost bleeds the extra speed off instead of clipping it.
    const limit = vehicle.topSpeed * (boost ? 1.22 : 1);
    if (driver.speed > limit) driver.speed = Math.max(limit, driver.speed - 9 * dt);
    driver.speed = Math.max(-6, driver.speed);
  }

  driver.steering += (input.steer - driver.steering) * (1 - Math.exp(-12 * dt));
  const speed = Math.abs(driver.speed);
  const steerAuthority = Math.min(speed / 4, 1) / (1 + speed * 0.04);
  driver.heading += driver.steering * vehicle.steer * steerAuthority * Math.sign(driver.speed) * dt;
  driver.lean += (driver.steering * Math.min(speed / 10, 1) - driver.lean) * (1 - Math.exp(-8 * dt));
}
