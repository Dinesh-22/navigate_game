/** Installed in the page. Steers through the game's analogue touch input, so physics, traffic and cameras stay the game's own. */
export function installDriver() {
  const e = window.chennaiDrive;
  let plan, roads = [], stamp = 0, raf = 0, lateral = 0;
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  function near(x, z, fx, fz) {
    let best, score = 1e9;
    for (const r of roads) {
      if (r[7] && !plan.overpass) continue;
      const dx = r[2] - r[0], dz = r[3] - r[1], l = Math.hypot(dx, dz); if (l < 0.6) continue;
      let tx = dx / l, tz = dz / l; const dot = tx * fx + tz * fz;
      if (Math.abs(dot) < 0.7 || (r[6] && dot < 0)) continue;
      if (dot < 0) { tx = -tx; tz = -tz; }
      const t = Math.max(0, Math.min(l, (x - r[0]) * dx / l + (z - r[1]) * dz / l)), px = r[0] + dx / l * t, pz = r[1] + dz / l * t;
      const s = Math.hypot(px - x, pz - z) + (1 - Math.abs(dot)) * 25 - r[4] * 0.12;
      if (s < score) { score = s; best = { px, pz, tx, tz, road: r }; }
    }
    return score < 25 ? best : undefined;
  }
  function tick(now) {
    if (!plan) return;
    raf = requestAnimationFrame(tick);
    const p = e.pose(), age = (now - plan.start) / 1000;
    if (now - stamp > 250) { stamp = now; roads = e.mapRoads().filter(r => Math.min(Math.hypot(r[0] - p.x, r[1] - p.z), Math.hypot(r[2] - p.x, r[3] - p.z)) < 260); }
    const step = plan.steps.findLast(s => age >= s.at) ?? plan.steps[0];
    lateral += (step.lane - lateral) * 0.012;
    const fx = -Math.sin(p.heading), fz = -Math.cos(p.heading), ahead = 9 + Math.abs(p.speed) * 0.62;
    let steer = 0;
    const hit = step.steer === undefined && near(p.x + fx * ahead, p.z + fz * ahead, fx, fz);
    if (hit) {
      // Left of travel is (tz, -tx). Lane is a signed share of the half width, positive to the left.
      const o = lateral * hit.road[4] / 2, x = hit.px + hit.tz * o, z = hit.pz - hit.tx * o;
      steer = Math.max(-1, Math.min(1, wrap(Math.atan2(p.x - x, p.z - z) - p.heading) * 1.9));
    } else if (step.steer !== undefined) steer = step.steer;
    if (plan.orbit) {
      // Same event a mouse drag sends. The real button is already held by the capture script.
      const dt = Math.min(0.05, (now - (plan.last ?? now)) / 1000); plan.last = now;
      document.querySelector("canvas[aria-label='Driving canvas']").dispatchEvent(new PointerEvent("pointermove", { movementX: plan.orbit[0] * dt, movementY: plan.orbit[1] * dt }));
    }
    const gap = step.kmh / 3.6 - p.speed;
    e.setTouch({ steer, throttle: gap > 0 ? Math.min(1, 0.22 + gap * 0.5) : 0, brake: gap < -2.5, boost: Boolean(step.boost) });
  }
  window.trailerDrive = (steps, options = {}) => { plan = { steps, start: performance.now(), ...options }; lateral = steps[0].lane; cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); };
  window.trailerStop = () => { plan = undefined; e.setTouch({ steer: 0, throttle: 0, brake: false, boost: false }); };
}
