import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute,
  Fog, HemisphereLight, DirectionalLight, InstancedMesh, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, PlaneGeometry, Scene, SphereGeometry, SRGBColorSpace,
  type Material,
} from "three/webgpu";
import { type Footprint, NORTH, seededRandom, SOUTH } from "./fixture";
import { grainMaterial, skyMaterial, SUN_DIRECTION, waterMaterial } from "./surfaces";

type Instance = {
  x: number; y: number; z: number;
  width: number; height: number; depth: number;
  turn?: number; pitch?: number; roll?: number; color?: number;
};

function batch(scene: Scene, geometry: BufferGeometry, material: Material, items: Instance[]) {
  const mesh = new InstancedMesh(geometry, material, items.length);
  const transform = new Object3D();
  const color = new Color();
  items.forEach((item, index) => {
    transform.position.set(item.x, item.y, item.z);
    transform.scale.set(item.width, item.height, item.depth);
    transform.rotation.set(item.pitch ?? 0, item.turn ?? 0, item.roll ?? 0);
    transform.updateMatrix();
    mesh.setMatrixAt(index, transform.matrix);
    if (item.color !== undefined) mesh.setColorAt(index, color.setHex(item.color));
  });
  mesh.computeBoundingSphere();
  scene.add(mesh);
}

function palmLeaf() {
  const points: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const spread = Math.sin(Math.PI * t) * (i % 2 ? 0.12 : 0.075);
    const elevation = Math.sin(t * Math.PI) * 0.27 - t * t * 0.32;
    points.push(-spread, elevation - spread * 0.27, t, 0, elevation, t, spread, elevation - spread * 0.27, t);
    const n = i * 3;
    if (i < 12) indices.push(n, n + 3, n + 1, n + 1, n + 3, n + 4, n + 1, n + 4, n + 2, n + 2, n + 4, n + 5);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function makeSign(scene: Scene, x: number, z: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 320;
  const context = canvas.getContext("2d");
  if (!context) return;

  context.fillStyle = "#204c49";
  context.fillRect(0, 0, 768, 320);
  context.lineWidth = 7;
  context.strokeStyle = "#e8d8af";
  context.strokeRect(12, 12, 744, 296);
  context.textAlign = "center";
  context.fillStyle = "#fff0cd";
  context.font = "600 65px 'Noto Sans Tamil', sans-serif";
  context.fillText("மெரினா கடற்கரை", 384, 124, 700);
  context.font = "bold 68px sans-serif";
  context.fillText("MARINA BEACH", 384, 219, 700);
  context.font = "28px monospace";
  context.fillText("CHENNAI  •  KAMARAJAR SALAI", 384, 277);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const sign = new Mesh(new PlaneGeometry(4.3, 1.8), new MeshBasicMaterial({ map: texture }));
  sign.position.set(x, 2.85, z);
  sign.rotation.y = -0.19;
  scene.add(sign);
}

export function buildEnvironment(scene: Scene, buildings: Footprint[]) {
  scene.fog = new Fog(0xd8ad94, 52, 258);
  const sun = new DirectionalLight(0xffdfbc, 2.25);
  sun.position.copy(SUN_DIRECTION).multiplyScalar(80);
  scene.add(sun, new HemisphereLight(0xc1d6e7, 0xc7a183, 1.65));
  const sky = new Mesh(new SphereGeometry(580, 42, 24), skyMaterial());
  sky.renderOrder = -10;
  scene.add(sky);

  const plane = new PlaneGeometry();
  function surface(material: Material, x: number, y: number, width: number, depth: number) {
    const mesh = new Mesh(plane, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, 0);
    mesh.scale.set(width, depth, 1);
    scene.add(mesh);
  }
  surface(grainMaterial(0xa88566, 0xc1a283), -34, -0.095, 127, 650);
  surface(grainMaterial(0xbfa480, 0xe0bd93), 34, -0.095, 56, 650);
  surface(grainMaterial(0xb09174, 0xc5ad8a), 51, -0.083, 15, 650);
  surface(waterMaterial(), 311, -0.069, 510, 950);
  surface(grainMaterial(0x444846, 0x5b5c59), 0, -0.027, 15.8, 590);
  surface(grainMaterial(0xaaa090, 0xc4b4a0), -10.45, -0.022, 5.6, 590);
  surface(grainMaterial(0x9f7e6a, 0xb4947d), 11.9, -0.016, 8, 590);

  const random = seededRandom(124);
  const blocks: Instance[] = [];
  const glass: Instance[] = [];
  const palmStems: Instance[] = [];
  const palmLeaves: Instance[] = [];
  const lamps: Instance[] = [];
  const roadPaint: Instance[] = [];
  const foam: Instance[] = [];

  for (const building of buildings) {
    const { x, z, width, depth, height } = building;
    const facade = [0xd2aa8b, 0xc08d70, 0x9baca6, 0xddd0b2, 0xaf7868][Math.floor(random() * 5)];
    blocks.push(
      { x, y: height / 2, z, width, depth, height, color: facade },
      { x, y: height + 0.2, z, width: width + 0.23, depth: depth + 0.23, height: 0.4, color: 0xc0a88d },
      { x: x - 1.5, y: height + 0.92, z: z + 1.2, width: 2, depth: 2.3, height: 1.2, color: 0x7d7870 },
    );

    const east = x + width / 2;
    const south = z + depth / 2;
    for (let y = 1.43; y < height - 0.85; y += 2.7) {
      for (let offset = -depth / 2 + 1.2; offset < depth / 2 - 0.6; offset += 2.05) {
        glass.push({ x: east + 0.019, y, z: z + offset, width: 0.06, height: 1.16, depth: 1.23 });
      }
      for (let offset = -width / 2 + 1.2; offset < width / 2 - 0.6; offset += 2.13) {
        glass.push({ x: x + offset, y, z: south + 0.015, width: 1.22, height: 1.16, depth: 0.06 });
      }
      if (y > 2) blocks.push({ x: east + 0.37, y: y - 0.68, z, width: 0.77, height: 0.17, depth: depth + 0.18, color: facade });
    }
    if (x > -29) {
      blocks.push({ x: east + 0.72, y: 2.42, z, width: 1.55, height: 0.19, depth: depth / 2, color: 0x925648 });
    }
  }
  const roadLength = 440;
  roadPaint.push(
    { x: -0.17, y: -0.012, z: 0, width: 0.11, height: 0.003, depth: roadLength, color: 0xdbac62 },
    { x: 0.17, y: -0.012, z: 0, width: 0.11, height: 0.003, depth: roadLength, color: 0xdbac62 },
  );
  for (let z = NORTH + 1; z < SOUTH; z += 4.4) {
    for (const side of [-1, 1]) {
      roadPaint.push({ x: side * 3.92, y: -0.011, z, width: 0.095, height: 0.002, depth: 2.1, color: 0xdad3bc });
      blocks.push({ x: side * 7.96, y: 0.034, z, width: 0.27, height: 0.13, depth: 4.4, color: z % 8.8 < 0 ? 0x716861 : 0xcab59e });
    }
  }

  for (let z = NORTH + 8; z < SOUTH; z += 13) {
    const x = 15.8 + random() * 3;
    const height = 4.3 + random() * 3.2;
    const sway = (random() - 0.45) * 0.16;
    const leafColor = random() > 0.5 ? 0x566245 : 0x667354;
    palmStems.push({ x, y: height / 2, z, width: 0.15, height, depth: 0.15, roll: sway });
    for (let leaf = 0; leaf < 9; leaf++) {
      const length = 1.8 + random() * 1.3;
      palmLeaves.push({
        x: x - Math.sin(sway) * height / 2, y: height, z,
        width: length, depth: length, height: length, color: leafColor,
        turn: leaf * (2 * Math.PI / 9) + random() * 0.42, pitch: (random() - 0.43) * 0.55,
      });
    }
    blocks.push({ x: 18.5, y: 0.21, z: z - 4, width: 0.43, height: 0.49, depth: 0.43, color: 0xc5a88a });
    blocks.push({ x: 18.5, y: 0.16, z: z + 2.5, width: 0.24, height: 0.28, depth: 13, color: 0xb59a80 });
  }

  for (let z = NORTH + 10; z < SOUTH; z += 27) {
    for (const side of [-1, 1]) {
      const x = side * 9.1;
      lamps.push(
        { x, y: 2.65, z, width: 0.11, height: 5.3, depth: 0.11, color: 0x515b55 },
        { x: x - side * 0.56, y: 5.25, z, width: 1.2, height: 0.075, depth: 0.08, color: 0x515b55 },
        { x: x - side * 1.09, y: 5.22, z, width: 0.42, height: 0.11, depth: 0.3, color: 0xbfb4a0 },
      );
    }
  }
  for (const x of [10.8, 14.1]) {
    lamps.push({ x, y: 1.45, z: 40, width: 0.13, height: 2.9, depth: 0.13, color: 0x575c50 });
  }
  makeSign(scene, 12.45, 40.075);
  for (let z = NORTH - 35; z < SOUTH + 35; z += 7) {
    for (let band = 0; band < 3; band++) {
      foam.push({
        x: 57 + band * 3 + Math.sin(z * 0.06 + band) * 1.4, y: -0.065, z,
        width: 0.14 + random() * 0.53, height: 0.002, depth: 2 + random() * 5,
        color: band === 0 ? 0xe7ccab : 0xb1c6b4,
      });
    }
  }
  for (const z of [NORTH - 1, SOUTH + 1]) {
    blocks.push({ x: 0, y: 0.39, z, width: 16, height: 0.8, depth: 0.52, color: 0x978475 });
  }

  const box = new BoxGeometry();
  const matte = new MeshStandardMaterial({ roughness: 0.93 });
  batch(scene, box, matte, blocks);
  batch(scene, box, matte, lamps);
  batch(scene, box, matte, roadPaint);
  batch(scene, box, new MeshBasicMaterial(), foam);
  batch(scene, box, new MeshStandardMaterial({ color: 0x465657, roughness: 0.62, metalness: 0.18 }), glass);
  batch(scene, new CylinderGeometry(0.63, 1, 1, 7), new MeshStandardMaterial({ color: 0x79644d }), palmStems);
  batch(scene, palmLeaf(), new MeshStandardMaterial({ side: DoubleSide, roughness: 0.94 }), palmLeaves);
  return sky;
}
