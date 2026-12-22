"use client";

import type { PointerEvent } from "react";
import type { GameEngine } from "../game/engine";
import type { Action, Touch } from "../game/input";

const ACTIONS: [Action, string][] = [["camera", "View"], ["horn", "Horn"], ["lights", "Lights"], ["autopilot", "Auto"], ["map", "Map"]];

/** Shown on touch screens only. Steering is analogue across the pad's width. */
export function TouchControls({ engine, press }: { engine: GameEngine; press: (action: Action) => void }) {
  const hold = (on: Partial<Touch>, off: Partial<Touch>) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); engine.setTouch(on); },
    onPointerUp: () => { engine.setTouch(off); }, onPointerCancel: () => { engine.setTouch(off); },
  });
  const steer = (event: PointerEvent<HTMLElement>) => {
    if (event.type === "pointerdown") event.currentTarget.setPointerCapture(event.pointerId);
    else if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const box = event.currentTarget.getBoundingClientRect();
    engine.setTouch({ steer: Math.max(-1, Math.min(1, -((event.clientX - box.left) / box.width * 2 - 1) * 1.25)) });
  };
  const center = () => { engine.setTouch({ steer: 0 }); };
  return <div className="touch-controls" aria-label="Touch controls">
    <div className="touch-actions">{ACTIONS.map(([action, label]) => <button key={action} onClick={() => press(action)}>{label}</button>)}</div>
    <div className="touch-steer" role="slider" aria-label="Steer" aria-valuenow={0} aria-valuemin={-1} aria-valuemax={1} tabIndex={-1} onPointerDown={steer} onPointerMove={steer} onPointerUp={center} onPointerCancel={center}>◀ Steer ▶</div>
    <div className="touch-pedals">
      <button {...hold({ boost: true, throttle: 1 }, { boost: false, throttle: 0 })}>Boost</button>
      <button {...hold({ brake: true }, { brake: false })}>Brake</button>
      <button {...hold({ throttle: -1 }, { throttle: 0 })}>Rev</button>
      <button className="touch-go" {...hold({ throttle: 1 }, { throttle: 0 })}>Go</button>
    </div>
  </div>;
}
