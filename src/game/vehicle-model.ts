import {
  BoxGeometry, BufferGeometry, CapsuleGeometry, CylinderGeometry, DoubleSide,
  Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, SphereGeometry, Vector3,
} from "three/webgpu";
import type { VehicleKind } from "./driving";

const AXLE = new Vector3(0, 1, 0);

function bodywork(sections: readonly (readonly [number, number, number, number])[]) {
  const vertices: number[] = [];
  const faces: number[] = [];
  for (const [z, width, floor, belt] of sections) {
    vertices.push(
      -width + 0.11, floor, z, -width, floor + 0.08, z,
      -width, belt - 0.1, z, -width + 0.13, belt, z,
      width - 0.13, belt, z, width, belt - 0.1, z,
      width, floor + 0.08, z, width - 0.11, floor, z,
    );
  }
  for (let ring = 0; ring < sections.length - 1; ring++) {
    for (let point = 0; point < 8; point++) {
      const a = ring * 8 + point;
      const b = ring * 8 + (point + 1) % 8;
      faces.push(a, a + 8, b, b, a + 8, b + 8);
    }
  }
  const last = (sections.length - 1) * 8;
  for (let n = 1; n < 7; n++) faces.push(0, n, n + 1, last, last + n + 1, last + n);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.setIndex(faces);
  const panels = geometry.toNonIndexed();
  panels.computeVertexNormals();
  return panels;
}

function panel(...corners: [number, number, number][]) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(corners.flat(), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.computeVertexNormals();
  return geometry;
}

export function makeVehicle(kind: VehicleKind) {
  const group = new Group();
  const shell = new Group();
  group.add(shell);

  const box = new BoxGeometry();
  const round = new SphereGeometry(1, 20, 10);
  const tire = new CylinderGeometry(1, 1, 1, 24);
  const metal = new MeshStandardMaterial({ color: 0x998d7b, metalness: 0.45, roughness: 0.36 });
  const rubber = new MeshStandardMaterial({ color: 0x171b1e, roughness: 0.97 });
  const dark = new MeshStandardMaterial({ color: 0x202527, roughness: 0.66 });
  const paint = new MeshStandardMaterial({
    color: kind === "car" ? 0xba3a26 : 0x2e7772,
    roughness: 0.29,
    metalness: 0.25,
  });
  const glass = new MeshStandardMaterial({ color: 0x354750, roughness: 0.29, metalness: 0.37, side: DoubleSide });
  const lamp = new MeshStandardMaterial({ color: 0xffe9c7, emissive: 0xffa95e, emissiveIntensity: 0.55 });
  const rearLamp = new MeshStandardMaterial({ color: 0xd13125, emissive: 0xe7321c, emissiveIntensity: 0.65 });

  function piece(
    geometry: BufferGeometry, material: MeshStandardMaterial,
    x: number, y: number, z: number, width: number, height: number, depth: number,
    parent = shell,
  ) {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    parent.add(mesh);
    return mesh;
  }

  const wheels: Group[] = [];
  function wheel(x: number, y: number, z: number, radius: number, width: number) {
    const axle = new Group();
    axle.position.set(x, y, z);
    shell.add(axle);
    wheels.push(axle);
    piece(tire, rubber, 0, 0, 0, radius, width, radius, axle).rotation.z = Math.PI / 2;
    piece(tire, metal, 0, 0, 0, radius * 0.59, width + 0.009, radius * 0.59, axle).rotation.z = Math.PI / 2;
    piece(tire, dark, 0, 0, 0, radius * 0.28, width + 0.023, radius * 0.28, axle).rotation.z = Math.PI / 2;
  }

  if (kind === "car") {
    shell.add(new Mesh(bodywork([
      [-2, 0.78, 0.37, 0.67], [-1.77, 0.92, 0.33, 0.78],
      [-0.72, 0.93, 0.31, 0.91], [0.7, 0.94, 0.31, 0.9],
      [1.8, 0.93, 0.32, 0.86], [2.01, 0.82, 0.4, 0.76],
    ]), paint));
    shell.add(new Mesh(bodywork([
      [-0.39, 0.58, 1.33, 1.415], [-0.27, 0.68, 1.36, 1.462],
      [0.58, 0.69, 1.36, 1.46], [0.73, 0.59, 1.32, 1.4],
    ]), paint));
    shell.add(new Mesh(panel([-0.77, 0.89, -0.9], [0.77, 0.89, -0.9],
      [0.57, 1.39, -0.39], [-0.57, 1.39, -0.39]), glass));
    shell.add(new Mesh(panel([0.78, 0.87, 1.48], [-0.78, 0.87, 1.48],
      [-0.58, 1.38, 0.73], [0.58, 1.38, 0.73]), glass));
    piece(box, dark, 0, 0.46, 2, 1.58, 0.13, 0.11);
    piece(box, dark, 0, 0.49, -1.97, 1.49, 0.16, 0.12);
    piece(box, metal, 0, 0.59, 2.017, 1.52, 0.021, 0.032);
    piece(box, lamp, 0, 0.515, 2.068, 0.39, 0.11, 0.018);

    for (const side of [-1, 1]) {
      const x = side * 0.86;
      shell.add(new Mesh(panel([side * 0.79, 0.89, -0.88], [side * 0.79, 0.88, 1.43],
        [side * 0.595, 1.37, 0.72], [side * 0.585, 1.38, -0.39]), glass));
      piece(box, paint, side * 0.72, 1.13, 0.41, 0.065, 0.51, 0.085).rotation.z = side * 0.34;
      wheel(x, 0.35, -1.25, 0.35, 0.235);
      wheel(x, 0.35, 1.27, 0.35, 0.235);
      piece(box, rearLamp, side * 0.61, 0.695, 2.005, 0.365, 0.112, 0.045);
      piece(box, lamp, side * 0.61, 0.62, -1.99, 0.33, 0.096, 0.065);
      piece(round, paint, side * 0.92, 1.03, -0.55, 0.16, 0.055, 0.083);
      piece(box, metal, side * 0.91, 0.85, 0.34, 0.018, 0.022, 0.15);
      piece(box, dark, side * 0.76, 0.49, 0.12, 0.33, 0.12, 1.84);
    }
    piece(tire, metal, 0.61, 0.365, 1.97, 0.044, 0.23, 0.044).rotation.x = Math.PI / 2;
  } else {
    function tube(
      from: [number, number, number], to: [number, number, number],
      radius: number, material: MeshStandardMaterial,
    ) {
      const start = new Vector3(...from);
      const end = new Vector3(...to);
      const middle = start.clone().lerp(end, 0.5);
      const link = piece(tire, material, middle.x, middle.y, middle.z, radius, start.distanceTo(end), radius);
      link.quaternion.setFromUnitVectors(AXLE, end.sub(start).normalize());
    }

    wheel(0, 0.345, -0.77, 0.345, 0.12);
    wheel(0, 0.35, 0.71, 0.35, 0.17);
    piece(round, paint, 0, 0.87, -0.24, 0.27, 0.235, 0.46);
    piece(round, dark, 0, 0.83, 0.43, 0.225, 0.09, 0.43);
    piece(box, metal, 0, 0.46, 0, 0.33, 0.32, 0.36);
    piece(round, paint, 0, 0.74, 0.67, 0.21, 0.13, 0.39);
    piece(round, lamp, 0, 0.81, -0.68, 0.16, 0.12, 0.12);
    piece(box, rearLamp, 0, 0.74, 1.04, 0.23, 0.082, 0.085);
    tube([-0.45, 1.04, -0.61], [0.45, 1.04, -0.61], 0.032, dark);

    const jacket = new MeshStandardMaterial({ color: 0xb5895b, roughness: 0.85 });
    const denim = new MeshStandardMaterial({ color: 0x354049, roughness: 0.86 });
    const helmet = new MeshStandardMaterial({ color: 0xede0c8, roughness: 0.32 });
    piece(new CapsuleGeometry(0.2, 0.25, 5, 12), jacket, 0, 1.14, 0.22, 1.06, 0.95, 0.82).rotation.x = -0.34;
    piece(round, helmet, 0, 1.58, 0.02, 0.17, 0.19, 0.18);
    piece(round, glass, 0, 1.577, -0.11, 0.154, 0.095, 0.086);
    for (const side of [-1, 1]) {
      tube([side * 0.12, 0.34, -0.77], [side * 0.12, 1, -0.49], 0.044, metal);
      tube([side * 0.14, 0.35, 0.7], [side * 0.14, 0.48, 0.05], 0.039, metal);
      tube([side * 0.18, 1.29, 0.16], [side * 0.32, 1.09, -0.2], 0.075, jacket);
      tube([side * 0.32, 1.09, -0.2], [side * 0.39, 1.045, -0.61], 0.063, jacket);
      tube([side * 0.14, 0.91, 0.38], [side * 0.24, 0.67, -0.12], 0.083, denim);
      tube([side * 0.24, 0.67, -0.12], [side * 0.25, 0.39, 0.26], 0.069, denim);
    }
  }

  return {
    group,
    animate(lean: number, wheelAngle: number, steer = 0, pitch = 0, bounce = 0) {
      shell.rotation.z = lean * (kind === "motorcycle" ? 0.34 : -0.045);
      shell.rotation.x = pitch;
      shell.rotation.y = steer * 0.04;
      shell.position.y = bounce;
      for (const wheel of wheels) wheel.rotation.x = wheelAngle;
    },
  };
}
