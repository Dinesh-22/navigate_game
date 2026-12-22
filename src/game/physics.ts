import Rapier from "@dimforge/rapier3d-compat";
import { type Driver, VEHICLES, type VehicleKind } from "./driving";
import { type Footprint, SPAWN } from "./fixture";

let physicsReady: Promise<void> | undefined;

export function initializePhysics() {
  physicsReady ??= Rapier.init().catch((error: unknown) => {
    physicsReady = undefined;
    throw error;
  });
  return physicsReady;
}

export function createPhysics(obstacles: Footprint[]) {
  const world = new Rapier.World({ x: 0, y: 0, z: 0 });
  for (const box of obstacles) {
    world.createCollider(
      Rapier.ColliderDesc.cuboid(box.width / 2, box.height / 2, box.depth / 2)
        .setTranslation(box.x, box.height / 2, box.z),
    );
  }

  const body = world.createRigidBody(
    Rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(SPAWN.x, 1, SPAWN.z),
  );
  const controller = world.createCharacterController(0.03);
  world.timestep = 1 / 60;
  const displacement = { x: 0, y: 0, z: 0 };
  const movement = { x: 0, y: 0, z: 0 };
  const location = { x: SPAWN.x, y: 1, z: SPAWN.z };
  const cameraRay = new Rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
  let collider: Rapier.Collider | undefined;

  return {
    addWalls(vertices: Float32Array, indices: Uint32Array) {
      if (!indices.length) return () => {};
      const wall = world.createCollider(Rapier.ColliderDesc.trimesh(vertices, indices));
      return () => world.removeCollider(wall, false);
    },
    reset(kind: VehicleKind, spawn = SPAWN) {
      if (collider) world.removeCollider(collider, false);
      collider = world.createCollider(Rapier.ColliderDesc.ball(VEHICLES[kind].radius), body);
      location.x = spawn.x;
      location.z = spawn.z;
      location.y = 1;
      body.setTranslation(location, true);
      body.setNextKinematicTranslation(location);
      world.step();
    },
    step(driver: Driver, dt: number, allows?: (x: number, z: number) => boolean, ground?: (x: number, z: number, height: number) => number) {
      if (!collider) return;
      const travel = driver.speed * dt;
      displacement.x = -Math.sin(driver.heading) * travel;
      displacement.z = -Math.cos(driver.heading) * travel;
      if (allows && !allows(driver.x + displacement.x, driver.z + displacement.z)) {
        driver.speed *= 0.55;
        return true;
      }
      controller.computeColliderMovement(collider, displacement);
      const move = controller.computedMovement(movement);
      driver.x += move.x;
      driver.z += move.z;
      const distance = Math.hypot(move.x, move.z);
      driver.distance += distance;
      driver.wheelTravel += Math.sign(travel) * distance;
      const collided = controller.numComputedCollisions() > 0;
      if (collided && distance < Math.abs(travel) * 0.75) driver.speed *= 0.6;
      location.x = driver.x;
      location.z = driver.z;
      if (ground) {
        const target = ground(driver.x,driver.z,driver.elevation);
        driver.elevation += Math.max(-0.09,Math.min(0.13,target-driver.elevation));
      }
      location.y = 1 + driver.elevation;
      body.setNextKinematicTranslation(location);
      world.step();
      return collided;
    },
    cameraFraction(
      x: number, y: number, z: number,
      targetX: number, targetY: number, targetZ: number,
    ) {
      cameraRay.origin.x = x;
      cameraRay.origin.y = y;
      cameraRay.origin.z = z;
      cameraRay.dir.x = targetX - x;
      cameraRay.dir.y = targetY - y;
      cameraRay.dir.z = targetZ - z;
      const hit = world.castRay(cameraRay, 1, true, undefined, undefined, collider, body);
      return hit ? Math.max(0.05, hit.timeOfImpact - 0.045) : 1;
    },
    dispose() {
      world.removeCharacterController(controller);
      world.free();
    },
  };
}
