/**
 * Fixed-step clock, installed before the game loads. While on, the game advances exactly 1/60 s per rendered frame and frames are held
 * on screen for `hold` ms, so OBS sees every one. Nothing in the simulation or renderer changes, only how fast wall time passes.
 */
export function installClock() {
  const now = performance.now.bind(performance), raf = window.requestAnimationFrame.bind(window), later = window.setTimeout.bind(window);
  let on = false, offset = 0, virtual = 0, last = 0, hold = 50, steps = 0, limit = 0, queue = new Map(), id = 1, armed = false;
  const time = () => on ? virtual : now() - offset;
  performance.now = time;
  function pump(real) {
    armed = false;
    if (on) { if (steps >= limit || now() - last < hold - 4) { arm(); return; } last = now(); virtual += 1000 / 60; steps++; }
    const t = on ? virtual : real - offset, calls = queue; queue = new Map();
    for (const f of calls.values()) { try { f(t); } catch (e) { console.error(e); } }
    // Per-frame speed and contact count, used to cut only from clean driving.
    if (on) { const i = window.chennaiDriveDiagnostics?.(); if (i) window.trailerClock.log.push([+(i.speed * 3.6).toFixed(1), i.collisions]); }
  }
  function arm() { if (!armed) { armed = true; raf(pump); } }
  window.requestAnimationFrame = f => { const n = id++; queue.set(n, f); arm(); return n; };
  window.cancelAnimationFrame = n => { queue.delete(n); };
  window.setTimeout = (f, ms = 0, ...rest) => later(f, on && ms > 100 ? ms * hold * 0.06 : ms, ...rest);
  window.trailerClock = {
    log: [],
    /** Freezes the game. `run` then plays an exact number of frames and freezes again. */
    freeze(ms = 50) { if (on) return; hold = ms; virtual = time(); last = now(); steps = limit = 0; this.log = []; on = true; },
    run(frames) { limit = steps + frames; return new Promise(done => { const t = setInterval(() => { if (steps >= limit) { clearInterval(t); done(steps); } }, 30); }); },
    stop() { offset = now() - virtual; on = false; return steps; },
    steps: () => steps,
    /** Resolves after this many seconds of game time. */
    wait: s => new Promise(done => { const end = time() + s * 1000; (function f() { if (time() >= end) done(); else window.requestAnimationFrame(f); })(); }),
  };
}
