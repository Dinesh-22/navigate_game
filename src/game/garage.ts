import type { Handling, VehicleKind } from "./driving";

export type Rider = {
  /** Metres in vehicle space: x right, y up, z back. */
  hip: [number, number]; shoulder: [number, number]; hand: [number, number, number]; foot: [number, number, number];
  /** Shell colour. Omit for a bare head. */
  helmet?: number; eye?: [number, number, number]; x?: number; nod?: number; knees?: number; shirt?: number; trousers?: number;
};
export type Machine = {
  id: string; name: string; detail: string; kind: VehicleKind; sound: "petrol" | "twin" | "electric" | "pedal";
  handling: Handling; rider?: Rider;
  /** Single-file model without wheel nodes. Wheels are cut out by position: [x, z, radius, half width, name], facing -z. */
  model?: string; wheels?: [number, number, number, number, string][];
};

// Sources and licences for every model: docs/ASSET_LICENSES.md.
export const GARAGE: Machine[] = [
  { id: "electric-gt", name: "Electric GT", detail: "Silent, very quick", kind: "car", sound: "electric", handling: { topSpeed: 50, acceleration: 13.5, brake: 23, steer: 1.72, radius: 1.15 } },
  { id: "muscle-car", name: "Muscle Car", detail: "V8, loose and loud", kind: "car", sound: "twin", handling: { topSpeed: 47, acceleration: 11.5, brake: 19, steer: 1.5, radius: 1.15 } },
  { id: "family-sedan", name: "Sedan", detail: "Smooth cruiser", kind: "car", sound: "petrol", handling: { topSpeed: 40, acceleration: 8.6, brake: 21, steer: 1.6, radius: 1.15 } },
  { id: "hatchback", name: "Hatchback", detail: "Nimble city car", kind: "car", sound: "petrol", handling: { topSpeed: 34, acceleration: 8.2, brake: 20, steer: 1.75, radius: 1.1 } },
  { id: "sport-motorcycle", name: "Superbike", detail: "Fastest in the garage", kind: "motorcycle", sound: "petrol", handling: { topSpeed: 56, acceleration: 15, brake: 19, steer: 2.2, radius: 0.68 }, rider: { hip: [0.86, 0.3], shoulder: [1.24, -0.12], hand: [0.3, 0.93, -0.5], foot: [0.2, 0.4, 0.34], helmet: 0xe9e6dd, nod: -0.25, shirt: 0x3a4149, trousers: 0x20242a } },
  { id: "commuter-bike", name: "Commuter 135", detail: "Every signal's front row", kind: "motorcycle", sound: "petrol", model: "street-bike", wheels: [[0, -0.7, 0.31, 0.07, "wheel_F"], [0, 0.69, 0.31, 0.075, "wheel_R"]], handling: { topSpeed: 32, acceleration: 9, brake: 16, steer: 2.25, radius: 0.64 }, rider: { hip: [0.9, 0.24], shoulder: [1.36, 0.08], hand: [0.31, 1.03, -0.33], foot: [0.2, 0.36, 0.16], helmet: 0x20252b, shirt: 0x7fa0b8, trousers: 0x2a3444 } },
  { id: "cruiser-motorcycle", name: "Cruiser", detail: "Low, easy, thumping", kind: "motorcycle", sound: "twin", handling: { topSpeed: 38, acceleration: 9.5, brake: 16, steer: 1.9, radius: 0.7 }, rider: { hip: [0.76, 0.32], shoulder: [1.26, 0.24], hand: [0.4, 1.02, -0.3], foot: [0.26, 0.34, -0.42], helmet: 0x1a1c1f, shirt: 0x5b4636, trousers: 0x2c3a4e } },
  { id: "motor-scooter", name: "Scooter", detail: "Chennai's default", kind: "motorcycle", sound: "petrol", handling: { topSpeed: 25, acceleration: 7, brake: 15, steer: 2.35, radius: 0.62 }, rider: { hip: [0.82, 0.32], shoulder: [1.32, 0.22], hand: [0.32, 1.0, -0.34], foot: [0.13, 0.32, -0.14], helmet: 0xa32a22, shirt: 0xd9d3c2, trousers: 0x3a3a40 } },
  { id: "city-bicycle", name: "Bicycle", detail: "Pedal the promenade", kind: "motorcycle", sound: "pedal", handling: { topSpeed: 10.5, acceleration: 3.2, brake: 9, steer: 2.5, radius: 0.55 }, rider: { hip: [0.97, 0.26], shoulder: [1.42, 0.02], hand: [0.27, 1.04, -0.4], foot: [0.1, 0.3, 0], shirt: 0xc9d9d2, trousers: 0x3d4a5a } },
  { id: "auto-rickshaw", name: "Auto", detail: "Meter potta polaama?", kind: "car", sound: "petrol", model: "street-auto", wheels: [[0, -1.08, 0.21, 0.09, "wheel_F"], [-0.7, 0.88, 0.17, 0.08, "wheel_RL"], [0.7, 0.88, 0.17, 0.08, "wheel_RR"]], handling: { topSpeed: 19, acceleration: 5.6, brake: 14, steer: 2.1, radius: 0.85 }, rider: { hip: [0.83, -0.02], shoulder: [1.27, 0.04], hand: [0.27, 1.0, -0.45], foot: [0.15, 0.4, -0.42], eye: [0, 1.36, -0.12], shirt: 0xb99a62, trousers: 0x6b6250 } },
];
export const machine = (id: string) => GARAGE.find(item => item.id === id) ?? GARAGE[0];
