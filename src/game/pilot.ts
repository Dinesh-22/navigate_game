import type { Driver, DriverInput } from "./driving";
import { laneOffset, type Edge } from "./street-graph";

/** Deterministic lane-following test driver. Produces ordinary control input, so physics stays in charge. */
export function createPilot(cruise = 13) {
  let edge: Edge | undefined, clear = 0;
  return {
    drive(driver: Driver, edges: Edge[], blocked: (x: number, z: number) => boolean, input: DriverInput) {
      const along = (e: Edge) => (driver.x - e.ax) * e.tx + (driver.z - e.az) * e.tz;
      // Edges are rebuilt as tiles stream, so match by geometry instead of identity.
      if (edge) edge = edges.includes(edge) ? edge : edges.find(e => e.ax === edge!.ax && e.az === edge!.az && e.bx === edge!.bx && e.bz === edge!.bz);
      if (!edge) {
        let best = 25;
        for (const e of edges) {
          const t = Math.max(0, Math.min(e.length, along(e)));
          const d = Math.hypot(driver.x - e.ax - e.tx * t, driver.z - e.az - e.tz * t) + (1 - Math.cos(e.angle - driver.heading)) * 12;
          if (d < best) { best = d; edge = e; }
        }
      }
      while (edge && along(edge) > edge.length && edge.next.length) edge = edge.next[0];
      input.brake = true; input.throttle = 0; input.steer = 0;
      if (!edge) return;
      let ahead = 7 + Math.abs(driver.speed) * 0.55 + Math.max(0, along(edge)), target = edge;
      while (ahead > target.length && target.next.length) { ahead -= target.length; target = target.next[0]; }
      const lane = laneOffset(target.road, 1);
      const x = target.ax + target.tx * Math.min(ahead, target.length) + target.tz * lane, z = target.az + target.tz * Math.min(ahead, target.length) - target.tx * lane;
      const aim = Math.atan2(driver.x - x, driver.z - z), error = Math.atan2(Math.sin(aim - driver.heading), Math.cos(aim - driver.heading));
      input.steer = Math.max(-1, Math.min(1, error * 2.4));
      const fx = -Math.sin(driver.heading), fz = -Math.cos(driver.heading);
      const stop = [4.5, 7, 10, 13].some(d => blocked(driver.x + fx * d, driver.z + fz * d));
      clear = stop ? 0 : clear + 1;
      const goal = stop ? 0 : cruise * Math.max(0.3, 1 - Math.abs(error) * 1.5);
      input.brake = driver.speed > goal + 1.5 || stop;
      input.throttle = !input.brake && clear > 6 && driver.speed < goal ? 1 : 0;
    },
    reset() { edge = undefined; },
  };
}
