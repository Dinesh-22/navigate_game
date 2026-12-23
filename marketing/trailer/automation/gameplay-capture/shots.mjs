const RED = 0x8e0f12, PEARL = 0xe4e2da, GOLD = 0xd98a06, BLUE = 0x0b4a7a;
const go = (kmh, lane = 0, extra = {}) => [{ at: 0, lane, kmh, ...extra }];
/**
 * place: spawn id or [x, z] as picked on the city map. warm: seconds driven before recording. secs: recorded game time.
 * drag: starting mouse orbit in pixels. orbit: mouse drift in pixels per second. zoom: wheel ticks. keys: [second, key] pressed during the take.
 */
export const SHOTS = {
  hook:        { place: "marina", vehicle: "electric-gt", paint: RED, time: "golden", camera: "Low", steps: go(125, -0.64, { boost: true }), warm: 4.5, secs: 6 },
  hookOrbit:   { place: "marina", vehicle: "electric-gt", paint: RED, time: "golden", camera: "Cinematic", steps: go(95, -0.64), warm: 2.6, secs: 4.5 },
  hookChase:   { place: "marina", vehicle: "electric-gt", paint: RED, time: "golden", camera: "Chase", steps: go(120, -0.64, { boost: true }), warm: 2.6, secs: 4.5 },
  egmore:      { place: [-2520, -12208], vehicle: "family-sedan", paint: PEARL, time: "midday", camera: "Wide", drag: [-60, 0], orbit: [-22, 0], steps: go(40, 0), warm: 1, secs: 7 },
  cockpit:     { place: "marina", vehicle: "electric-gt", paint: RED, time: "morning", camera: "First person", steps: go(85, -0.64), warm: 3.5, secs: 7, hud: true },
  weave:       { place: "marina", vehicle: "muscle-car", paint: GOLD, time: "morning", camera: "Chase", steps: [{ at: 0, lane: -0.64, kmh: 95 }, { at: 3, lane: 0.1, kmh: 100 }, { at: 4.8, lane: -0.64, kmh: 100 }], warm: 2.6, secs: 5, hud: true },
  bikeLow:     { place: "marina", vehicle: "sport-motorcycle", time: "golden", camera: "Low", steps: [{ at: 0, lane: -0.64, kmh: 100 }, { at: 2.9, lane: 0.3, kmh: 105 }, { at: 4.7, lane: -0.64, kmh: 105 }], warm: 2.6, secs: 5 },
  bikeRider:   { place: "marina", vehicle: "sport-motorcycle", time: "morning", camera: "First person", steps: [{ at: 0, lane: -0.4, kmh: 100 }, { at: 4.5, lane: 0.4, kmh: 110 }, { at: 7, lane: -0.4, kmh: 110 }], warm: 3.5, secs: 7 },
  brake:       { place: "marina", vehicle: "electric-gt", paint: RED, time: "morning", camera: "Low", steps: [{ at: 0, lane: -0.64, kmh: 105 }, { at: 3.6, lane: -0.64, kmh: 0 }], warm: 2.6, secs: 4, hud: true },
  garage:      { place: "marina", vehicle: "electric-gt", paint: RED, time: "golden", camera: "Chase", steps: go(42, -0.64), warm: 2.2, secs: 9, keys: [[0.6, "2"], [1.4, "5"], [2.2, "6"], [3, "7"], [3.8, "8"], [4.6, "9"], [5.4, "0"], [6.2, "3"], [7, "4"], [7.8, "1"]] },
  cameras:     { place: "marina", vehicle: "electric-gt", paint: RED, time: "golden", camera: "Chase", steps: go(70, -0.64), warm: 2.4, secs: 9, keys: [[0.8, "c"], [2.2, "c"], [3.6, "c"], [5, "c"], [6.6, "c"], [8, "c"]] },
  daynight:    { place: "marina", vehicle: "family-sedan", paint: PEARL, time: "morning", camera: "Wide", steps: go(60, 0), warm: 2.4, secs: 6, keys: [[1.4, "t"], [2.9, "t"], [4.4, "t"]] },
  nightRide:   { place: "marina", vehicle: "muscle-car", paint: GOLD, time: "night", camera: "Low", steps: go(90, -0.64), warm: 2.6, secs: 5 },
  scooter:     { place: "marina", vehicle: "motor-scooter", time: "golden", camera: "Cinematic", steps: go(48, 0.3), warm: 2.6, secs: 5 },
  overhead:    { place: "marina", vehicle: "electric-gt", paint: RED, time: "morning", camera: "Overhead", steps: [{ at: 0, lane: -0.64, kmh: 90 }], warm: 2.6, secs: 5 },
  hero:        { place: "marina", vehicle: "electric-gt", paint: RED, time: "golden", camera: "Cinematic", drag: [330, 0], steps: go(62, -0.64), warm: 2.8, secs: 6 },
  // Landmarks: a slow roll towards the facade while the mouse eases the camera down and around.
  central:     { place: [-946, -12754], vehicle: "auto-rickshaw", time: "golden", camera: "Wide", drag: [25, 6], orbit: [-10, -9], steps: go(9, 0, { steer: 0 }), warm: 0.4, secs: 5 },
  centralNight:{ place: [-946, -12754], vehicle: "electric-gt", paint: RED, time: "night", camera: "Wide", drag: [-25, -6], orbit: [10, -5], steps: go(9, 0, { steer: 0 }), warm: 0.4, secs: 5 },
  highcourt:   { place: [473, -13348], vehicle: "family-sedan", time: "golden", camera: "Wide", drag: [40, 6], orbit: [-14, -8], steps: go(12, 0, { steer: 0 }), warm: 0.4, secs: 5 },
  ripon:       { place: [-1367, -12703], vehicle: "electric-gt", paint: RED, time: "morning", camera: "Wide", drag: [30, 0], orbit: [-12, -9], steps: go(14, 0, { steer: 0 }), warm: 0.4, secs: 5 },
  temple:      { place: [-846, -9615], vehicle: "auto-rickshaw", time: "golden", camera: "Wide", drag: [-30, -12], orbit: [12, -7], steps: go(16, 0, { steer: 0 }), warm: 0.4, secs: 5 },
  templeDay:   { place: [-7664, -9526], vehicle: "motor-scooter", time: "morning", camera: "Wide", drag: [30, -12], orbit: [-12, -6], steps: go(18, 0, { steer: 0 }), warm: 0.4, secs: 5 },
  coffee:      { place: [-1566, -7374], vehicle: "commuter-bike", time: "morning", camera: "Wide", drag: [0, -10], orbit: [-6, -7], steps: go(16, 0, { steer: 0 }), warm: 0.3, secs: 5 },
  senate:      { place: [-142, -10844], vehicle: "electric-gt", paint: RED, time: "golden", camera: "Wide", drag: [30, 0], orbit: [-12, -9], steps: go(16, 0, { steer: 0 }), warm: 0.4, secs: 5 },
  // Interface: real menus, driven by real input.
  start:       { scene: "garage", time: "golden", secs: 6.5, keys: [[2.5, "click:Start driving"]] },
  map:         { scene: "map", place: "marina", vehicle: "electric-gt", paint: RED, time: "golden", camera: "Chase", hud: true, steps: go(0, 0, { steer: 0 }), warm: 0.5, secs: 5.5,
                 keys: [[0.5, "m"], [1.6, "type:M"], [1.75, "type:y"], [1.9, "type:l"], [2.05, "type:a"], [2.2, "type:p"], [2.35, "type:o"], [2.5, "type:r"], [2.65, "type:e"]] },
  // Longer holds for the slower cut, so neighbouring looks can blend into each other.
  vehiclesSlow: { place: "marina", vehicle: "muscle-car", paint: GOLD, time: "golden", camera: "Chase", steps: go(34, -0.64), warm: 2.4, secs: 12, keys: [[2.4, "5"], [4.8, "8"], [7.2, "9"], [9.6, "0"]] },
  daynightSlow: { place: "marina", vehicle: "electric-gt", paint: RED, time: "morning", camera: "Chase", steps: go(33, -0.64), warm: 2.4, secs: 9.6, keys: [[2.4, "t"], [4.8, "t"], [7.2, "t"]] },
  mapSlow:     { scene: "map", place: "marina", vehicle: "electric-gt", paint: RED, time: "golden", camera: "Chase", hud: true, steps: go(0, 0, { steer: 0 }), warm: 0.5, secs: 9,
                 keys: [[0.5, "m"], [2.2, "type:M"], [2.5, "type:y"], [2.8, "type:l"], [3.1, "type:a"], [3.4, "type:p"], [3.7, "type:o"], [4, "type:r"], [4.3, "type:e"]] },
};
