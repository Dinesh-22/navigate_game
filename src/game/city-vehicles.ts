import { Box3, BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, Quaternion, Vector3, type Material, type WebGPURenderer } from "three/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { CITY_URL } from "../world/chennai";
import type { Machine } from "./garage";
import { floats, type PeopleSource } from "./people";
import { createRider } from "./rider";

const axle = new Vector3(1, 0, 0), upright = new Vector3(0, 1, 0), column = new Vector3(0, 0, 1);
const RAKE = new Vector3(0, Math.cos(0.42), -Math.sin(0.42));

export type ModelLoader = ReturnType<typeof createModelLoader>;
/** One loader for every vehicle of a renderer, so all of them share a single texture decoder and worker. */
export function createModelLoader(renderer: WebGPURenderer) {
  let ktx: KTX2Loader | undefined, loader: GLTFLoader | undefined, loading = 0, closed = false;
  // Stopping the worker mid-decode would leave that load waiting forever, so the last one to finish does it.
  const release = () => { if (closed && !loading) { ktx?.dispose(); ktx = loader = undefined; } };
  return {
    async load(id: string, lod: 0 | 1 | 2) {
      if (closed) throw new Error("The vehicle loader is closed.");
      ktx ??= new KTX2Loader().setTranscoderPath(`${CITY_URL}basis/`).setWorkerLimit(1).detectSupport(renderer);
      loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(ktx);
      loading++;
      try { return await loader.loadAsync(`${CITY_URL}${id}-${lod}.glb`); }
      finally { loading--; release(); }
    },
    dispose() { if (!closed) { closed = true; release(); } },
  };
}
const materialsOf = (mesh: Mesh) => (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as Material[];

/** Loads a single-file street model as plain float geometry facing -z. */
export async function loadStreetParts(name: string) {
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${CITY_URL}${name}.glb`);
  scene.updateMatrixWorld(true);
  const parts: { geometry: BufferGeometry; material: MeshStandardMaterial }[] = [];
  scene.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const geometry = new BufferGeometry(), source = node.geometry as BufferGeometry, material = materialsOf(node)[0] as MeshStandardMaterial;
    geometry.setAttribute("position", floats(source.getAttribute("position") as BufferAttribute, 3).applyMatrix4(node.matrixWorld));
    geometry.setAttribute("normal", floats(source.getAttribute("normal") as BufferAttribute, 3).transformDirection(node.matrixWorld));
    if (source.getAttribute("uv")) geometry.setAttribute("uv", floats(source.getAttribute("uv") as BufferAttribute, 2));
    geometry.setIndex(source.index);
    source.dispose();
    if (material.transparent) { material.depthWrite = false; material.opacity = Math.min(material.opacity, 0.5); }
    parts.push({ geometry, material });
  });
  return parts;
}
/** Rebuilds a street model with separate wheels, turned to +z like the other garage sources. */
async function assemble(spec: Machine) {
  const root = new Group();
  const wheels = spec.wheels!.map(([x, z, radius, half, name]) => { const node = new Group(); node.name = name; node.position.set(-x, radius, -z); root.add(node); return { x, z, radius, half, node }; });
  for (const { geometry, material } of await loadStreetParts(spec.model!)) {
    const p = geometry.getAttribute("position"), index = geometry.index!, rolling = /tyre|metal|caucho|alum/i.test(material.name), lists: number[][] = [[], ...wheels.map(() => [])];
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      const x = (p.getX(a) + p.getX(b) + p.getX(c)) / 3, y = (p.getY(a) + p.getY(b) + p.getY(c)) / 3, z = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3;
      const at = rolling ? wheels.findIndex(w => Math.abs(x - w.x) < w.half && Math.hypot(y - w.radius, z - w.z) < w.radius + 0.015) : -1;
      lists[at + 1].push(a, b, c);
    }
    geometry.rotateY(Math.PI);
    lists.forEach((list, i) => {
      if (!list.length) return;
      const part = geometry.clone();
      part.setIndex(list);
      if (i) { const w = wheels[i - 1]; part.translate(w.x, -w.radius, w.z); }
      (i ? wheels[i - 1].node : root).add(new Mesh(part, material));
    });
    geometry.dispose();
  }
  return root;
}

export type VehicleModel = Awaited<ReturnType<typeof loadCityVehicle>>;
export async function loadCityVehicle(spec: Machine, loader: ModelLoader, people?: PeopleSource) {
  const scene = spec.model ? await assemble(spec) : (await loader.load(spec.id, 0)).scene;
  const car = spec.kind === "car", mirrored = car && !spec.model, group = new Group(), shell = new Group();
  // Sources face +z. Cars are also mirrored, which turns their left-hand-drive cabins into Indian right-hand drive.
  scene.rotation.y = Math.PI;
  if (mirrored) scene.scale.x = -1;
  scene.updateMatrixWorld(true);
  scene.position.y = -new Box3().setFromObject(scene).min.y;
  shell.add(scene);
  group.add(shell);
  const glass = new Set<MeshPhysicalMaterial>(), paints = new Set<MeshStandardMaterial>();
  const turning: { node: Object3D; base: Quaternion; radius: number; front: boolean }[] = [];
  scene.traverse(node => {
    if (/^wheel_(FL|FR|RL|RR|F|R)$/.test(node.name)) {
      const size = new Box3().setFromObject(node).getSize(new Vector3());
      turning.push({ node, base: node.quaternion.clone(), radius: Math.max(0.15, size.y / 2), front: node.name.startsWith("wheel_F") });
    }
    if (/^kickstand/.test(node.name)) node.visible = false;
    if (!(node instanceof Mesh)) return;
    node.castShadow = node.receiveShadow = true;
    for (const material of materialsOf(node)) {
      if (/^paint/.test(material.name) && material instanceof MeshStandardMaterial) paints.add(material);
      if (!(material instanceof MeshPhysicalMaterial) || !material.transmission) continue;
      // Real transmission needs a second scene pass. Tinted alpha glass is far cheaper and keeps the cabin visible.
      material.transmission = 0;
      material.transparent = true;
      material.opacity = 0.42;
      material.depthWrite = false;
      material.color.setHex(0x1a2226);
      material.roughness = 0.06;
      glass.add(material);
    }
  });
  const find = (name: string) => { const node = scene.getObjectByName(name); return node && { node, base: node.quaternion.clone() }; };
  const fork = find("fork") ?? find("handlebar"), cranks = find("cranks"), wheel = find("steering_wheel"), pedals = [find("pedal_L"), find("pedal_R")];
  shell.updateMatrixWorld(true);
  const seat = wheel && new Box3().setFromObject(wheel.node), hub = seat?.getCenter(new Vector3()), roof = new Box3().setFromObject(scene).max.y;
  // Seat the driver from the steering wheel, low enough to clear the roof lining.
  const low = hub ? Math.min(hub.y - 0.34, roof - 0.98) : 0;
  const seated = hub && { x: hub.x, hip: [low, hub.z + 0.6] as [number, number], shoulder: [low + 0.44, hub.z + 0.76] as [number, number], hand: [0.17, hub.y, hub.z] as [number, number, number], foot: [0.13, 0.2, hub.z - 0.3] as [number, number, number], knees: 0.3, shirt: 0xb9c6cf, trousers: 0x272d38 };
  const pose = spec.rider ?? seated;
  const rider = people && pose ? createRider(people, pose, hub && !spec.rider ? { x: hub.x, y: hub.y, z: hub.z, radius: seat!.getSize(new Vector3()).x / 2 - 0.015 } : undefined) : undefined;
  if (rider) { rider.update(0, cranks ? 0 : undefined); shell.add(rider.group); }
  const eye: [number, number, number] = rider?.eye ?? (hub ? [hub.x, hub.y + 0.24, hub.z + 0.5] : [0, 1.5, 0.1]);
  const spin = new Quaternion(), turn = new Quaternion();
  return {
    group, eye, licensed: true,
    size: new Box3().setFromObject(scene).getSize(new Vector3()),
    firstPerson(value: boolean) {
      rider?.firstPerson(value);
      for (const material of glass) material.opacity = value ? 0.1 : 0.42;
    },
    animate(lean: number, wheelAngle: number, steer = 0, pitch = 0, bounce = 0) {
      // Two-wheelers lean into a turn. Car bodies roll away from it.
      shell.rotation.z = lean * (car ? -0.038 : 0.5 * Math.min(1, 0.55 + Math.abs(lean) * 0.45));
      shell.rotation.x = pitch * (car ? 1 : 0.7);
      shell.position.y = bounce;
      // Mirroring reverses yaw inside the car model.
      const yaw = steer * (mirrored ? -1 : 0.45), travel = -wheelAngle * 0.35;
      turn.setFromAxisAngle(upright, yaw);
      for (const { node, base, front, radius } of turning) {
        node.quaternion.copy(base).multiply(spin.setFromAxisAngle(axle, travel / radius));
        if (front && !fork) node.quaternion.premultiply(turn);
      }
      if (fork) fork.node.quaternion.copy(fork.base).premultiply(turn.setFromAxisAngle(RAKE, yaw));
      if (wheel) wheel.node.quaternion.copy(wheel.base).multiply(turn.setFromAxisAngle(column, steer * 3.2));
      let pedal: number | undefined;
      if (cranks) {
        pedal = travel / 0.35 * 0.42;
        cranks.node.quaternion.copy(cranks.base).multiply(spin.setFromAxisAngle(axle, pedal));
        for (const item of pedals) item?.node.quaternion.copy(item.base).multiply(spin.setFromAxisAngle(axle, -pedal));
      }
      rider?.update(hub && !spec.rider ? steer : steer * 0.45, pedal);
    },
    setPaint(hex: number) { for (const material of paints) if (!material.map) material.color.setHex(hex); },
    dispose() {
      group.removeFromParent();
      scene.traverse(node => { if (node instanceof Mesh) { node.geometry.dispose(); for (const m of materialsOf(node)) { for (const value of Object.values(m)) if (value?.isTexture) value.dispose(); m.dispose(); } } });
      rider?.dispose();
    },
  };
}

const SKIP = /interior|leather|seat|floor|belt|screen|caliper|disc/;
/** Flattens a low-detail model into one vertex-tinted geometry for instanced traffic. Faces -z. */
export async function bakeTraffic(id: string, loader: ModelLoader) {
  const { scene } = await loader.load(id, id === "kei-van" || id === "hatchback" ? 1 : 2);
  scene.updateMatrixWorld(true);
  const box = new Box3().setFromObject(scene), center = box.getCenter(new Vector3());
  const place = new Matrix4().makeRotationY(Math.PI).multiply(new Matrix4().makeTranslation(-center.x, -box.min.y, -center.z));
  const position: number[] = [], normal: number[] = [], tint: number[] = [], style: number[] = [], index: number[] = [];
  const matrix = new Matrix4(), p = new Vector3(), n = new Vector3();
  scene.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const material = materialsOf(node)[0] as MeshStandardMaterial, source = node.geometry as BufferGeometry;
    if (SKIP.test(material.name)) return;
    const first = position.length / 3, at = source.getAttribute("position"), up = source.getAttribute("normal");
    matrix.multiplyMatrices(place, node.matrixWorld);
    const glass = /glass|lens/.test(material.name), lamp = /light_|lamp_red/.test(material.name), paint = /^paint/.test(material.name);
    const c = glass ? [0.012, 0.018, 0.022] : [material.color.r, material.color.g, material.color.b];
    const rgb = c.map(v => Math.round(Math.max(0, Math.min(1, v)) ** (1 / 2.2) * 255));
    for (let i = 0; i < at.count; i++) {
      p.fromBufferAttribute(at, i).applyMatrix4(matrix);
      n.fromBufferAttribute(up, i).transformDirection(matrix);
      position.push(p.x, p.y, p.z); normal.push(n.x * 127, n.y * 127, n.z * 127, 0);
      tint.push(...rgb, 255); style.push(lamp ? 255 : 0, paint ? 255 : 0, 0, 0);
    }
    const order = source.index;
    for (let i = 0; i < (order?.count ?? at.count); i++) index.push(first + (order ? order.getX(i) : i));
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Int8Array(normal), 4, true));
  geometry.setAttribute("tint", new BufferAttribute(new Uint8Array(tint), 4, true));
  geometry.setAttribute("style", new BufferAttribute(new Uint8Array(style), 4, true));
  geometry.setIndex(index);
  scene.traverse(node => { if (node instanceof Mesh) { node.geometry.dispose(); for (const m of materialsOf(node)) m.dispose(); } });
  return { geometry, length: box.max.z - box.min.z };
}
/** Low-detail garage model with its own materials, for instanced two-wheelers. */
export async function loadTrafficParts(id: string, loader: ModelLoader) {
  const { scene } = await loader.load(id, 2);
  scene.updateMatrixWorld(true);
  const box = new Box3().setFromObject(scene), turn = new Matrix4().makeRotationY(Math.PI).multiply(new Matrix4().makeTranslation(0, -box.min.y, -(box.min.z + box.max.z) / 2));
  const parts: { geometry: BufferGeometry; material: MeshStandardMaterial }[] = [];
  scene.traverse(node => {
    if (!(node instanceof Mesh) || /kickstand/.test(node.name)) return;
    const matrix = new Matrix4().multiplyMatrices(turn, node.matrixWorld), source = node.geometry as BufferGeometry, geometry = new BufferGeometry();
    geometry.setAttribute("position", floats(source.getAttribute("position") as BufferAttribute, 3).applyMatrix4(matrix));
    geometry.setAttribute("normal", floats(source.getAttribute("normal") as BufferAttribute, 3).transformDirection(matrix));
    if (source.getAttribute("uv")) geometry.setAttribute("uv", floats(source.getAttribute("uv") as BufferAttribute, 2));
    geometry.setIndex(source.index);
    parts.push({ geometry, material: materialsOf(node)[0] as MeshStandardMaterial });
  });
  return { parts, length: box.max.z - box.min.z };
}
