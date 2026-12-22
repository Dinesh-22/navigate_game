import { BufferAttribute, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3 } from "three/webgpu";
import type { Rider } from "./garage";
import { createFigure, type PeopleSource, type Stance } from "./people";

/** Full-face shell. The dark visor is painted per vertex, so an instance colour only shows on the shell. */
export function helmetGeometry() {
  const geometry = new SphereGeometry(1, 36, 24), p = geometry.getAttribute("position"), color = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), visor = z < -0.36 && y > -0.3 && y < 0.36, seam = !visor && z < -0.28 && y > -0.38 && y < 0.44;
    color.fill(visor ? 0.012 : seam ? 0.05 : 1, i * 3, i * 3 + 3);
    const chin = z < 0 && y < -0.2 ? 1.06 : 1;
    p.setXYZ(i, x * 0.137, Math.max(-0.112, y * 0.158), z * 0.168 * chin * (visor ? 0.975 : 1));
  }
  geometry.setAttribute("color", new BufferAttribute(color, 3));
  geometry.deleteAttribute("uv");
  geometry.computeVertexNormals();
  return geometry;
}
/** Offset from the head joint to the middle of the skull. */
export const SKULL = new Vector3(0, 0.105, -0.022);

export function stanceOf(pose: Rider): Stance {
  const [hx, hy, hz] = pose.hand, [fx, fy, fz] = pose.foot, x = pose.x ?? 0;
  return {
    hip: [x, ...pose.hip], chest: [x, ...pose.shoulder], nod: pose.nod, knees: pose.knees,
    hands: [new Vector3(x - hx, hy, hz), new Vector3(x + hx, hy, hz)], feet: [new Vector3(x - fx, fy + 0.09, fz), new Vector3(x + fx, fy + 0.09, fz)],
  };
}

/** The player's driver or rider. Hands follow the bars or wheel, and feet follow the pedals. */
export function createRider(source: PeopleSource, pose: Rider, wheel?: { x: number; y: number; z: number; radius: number }) {
  const figure = createFigure(source), stance = stanceOf(pose), hands = stance.hands.map(v => v.clone()), feet = stance.feet.map(v => v.clone());
  figure.wear(pose.shirt ?? 0x8fa9bd, pose.trousers ?? 0x2b3340);
  const shell = pose.helmet ? new Mesh(helmetGeometry(), new MeshStandardMaterial({ color: pose.helmet, vertexColors: true, roughness: 0.22 })) : undefined;
  if (shell) { shell.castShadow = true; figure.group.add(shell); }
  const position = new Vector3(), turn = new Quaternion();
  let last = NaN, lastPedal = NaN, inside = false;
  function update(steer: number, pedal?: number) {
    // Solving the limbs is the costly part, so skip it while nothing has moved.
    if (Math.abs(steer - last) < 0.0015 && (pedal === undefined || Math.abs(pedal - lastPedal) < 0.01)) return;
    last = steer; lastPedal = pedal ?? NaN;
    for (const i of [0, 1]) {
      const side = i ? 1 : -1;
      if (wheel) {
        const a = -steer * 3.2 + side * 1.35;
        stance.hands[i].set(wheel.x + Math.sin(a) * wheel.radius, wheel.y + Math.cos(a) * wheel.radius * 0.88, wheel.z + 0.07 - Math.cos(a) * wheel.radius * 0.35);
      } else {
        const pivot = pose.hand[2] - 0.1, x = hands[i].x, z = hands[i].z - pivot, c = Math.cos(steer), s = Math.sin(steer);
        stance.hands[i].set(x * c + z * s, hands[i].y, pivot + z * c - x * s + 0.07);
      }
      if (pedal !== undefined) { const phase = pedal + (i ? 0 : Math.PI); stance.feet[i].set(feet[i].x, feet[i].y + Math.cos(phase) * 0.17, feet[i].z - Math.sin(phase) * 0.17); }
    }
    figure.pose(stance);
    if (shell) { figure.head(position, turn); shell.position.copy(position).add(SKULL); }
  }
  return {
    group: figure.group, update,
    firstPerson(value: boolean) {
      if (value === inside) return;
      inside = value;
      figure.torso.visible = !value;
      // The shadow should still show a whole rider, but a missing head is less visible than one blocking the view.
      if (shell) shell.visible = !value;
    },
    // Set back from the bars so gloves, grips and front wheel sit in the lower frame.
    eye: (wheel ? [pose.x ?? 0, pose.shoulder[0] + 0.24, pose.shoulder[1] - 0.12] : pose.eye ?? [0, pose.hand[1] + 0.5, pose.hand[2] + 0.44]) as [number, number, number],
    dispose() { figure.dispose(); if (shell) { shell.geometry.dispose(); shell.material.dispose(); } },
  };
}
