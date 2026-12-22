import {
  AnimationMixer, Bone, BufferAttribute, BufferGeometry, DataTexture, DoubleSide, FloatType, Group, Matrix4, type Mesh, MeshStandardNodeMaterial, NearestFilter,
  type Node, type Object3D, Quaternion, RGBAFormat, SkinnedMesh, type Texture, Vector3, type AnimationClip, type MeshStandardMaterial,
} from "three/webgpu";
import { attribute, cameraViewMatrix, Fn, mix, textureLoad, texture, uniform, uv, vec3, ivec2 } from "three/tsl";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone as cloneRig } from "three/addons/utils/SkeletonUtils.js";
import { CITY_URL } from "../world/chennai";

/** Cloth tags carried per vertex. 0 leaves the choice to the wardrobe atlas, 1 skin or hair, 2 upper garment, 3 lower garment, 4 zari border. */
const PLAIN = 1, UPPER = 2, LOWER = 3, ZARI = 4;
const FRAMES = 24, WIDTH = 1024, HEIGHT = 0.9;

const loader = () => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
export type PeopleSource = Awaited<ReturnType<typeof loadPeople>>;
export async function loadPeople() {
  const [man, woman] = await Promise.all([loader().loadAsync(`${CITY_URL}person-man.glb`), loader().loadAsync(`${CITY_URL}person-woman.glb`)]);
  let skin: SkinnedMesh | undefined;
  man.scene.traverse(node => { if (node instanceof SkinnedMesh) skin = node; });
  if (!skin) throw new Error("Person model has no skeleton.");
  const map = (skin.material as MeshStandardMaterial).map!;
  map.anisotropy = 4;
  return { man: man.scene, clips: man.animations, map, woman: woman.scene };
}

/** Wardrobe colouring shared by crowds, traffic riders and the player. */
function dress(material: MeshStandardNodeMaterial, map: Texture | undefined, upper: Node<"vec3">, lower: Node<"vec3">, tone: Node<"float">, tag?: Node<"float">) {
  const sample = map ? texture(map, uv()) : undefined;
  const base = sample ? sample.rgb : attribute<"vec4">("tint", "vec4").rgb.pow(2.2);
  const cloth = tag ?? vec3(0).x;
  const auto = cloth.lessThan(0.5).toFloat();
  const shirt = (sample ? auto.mul(sample.a.greaterThan(0.5).toFloat()).mul(sample.a.lessThan(0.83).toFloat()) : vec3(0).x).add(cloth.sub(UPPER).abs().lessThan(0.5).toFloat());
  const legs = (sample ? auto.mul(sample.a.lessThan(0.5).toFloat()) : vec3(0).x).add(cloth.sub(LOWER).abs().lessThan(0.5).toFloat());
  // Tagged cloth has no texture of its own.
  const ground = mix(base, vec3(0.8), cloth.greaterThan(1.5).toFloat());
  const dyed = ground.mul(mix(mix(vec3(tone), upper, shirt), lower, legs));
  material.colorNode = mix(dyed, vec3(0.62, 0.4, 0.09), cloth.greaterThan(ZARI - 0.5).toFloat());
  material.roughness = 0.82;
  return material;
}

// ---------------------------------------------------------------- Posable figure

export type Stance = {
  hip: [number, number, number]; chest: [number, number, number]; hands: [Vector3, Vector3]; feet: [Vector3, Vector3];
  /** Forward tilt of the head in radians. */
  nod?: number; knees?: number;
};
const SIDES = ["L", "R"] as const;

/** A skinned figure driven by reach targets in its own space: x right, y up, facing -z. */
export function createFigure(source: PeopleSource) {
  const group = new Group(), model = cloneRig(source.man) as Object3D, bones = new Map<string, Bone>();
  model.rotation.y = Math.PI;
  model.scale.multiplyScalar(HEIGHT);
  group.add(model);
  let mesh!: SkinnedMesh;
  model.traverse(node => { if (node instanceof SkinnedMesh) mesh = node; if (node instanceof Bone) bones.set(node.name.replace(/_\d+$/, "").toLowerCase(), node); });
  const bone = (name: string) => { const found = bones.get(name.toLowerCase()); if (!found) throw new Error(`Missing bone ${name}`); return found; };
  const rest = [...bones.values()].map(node => ({ node, position: node.position.clone(), quaternion: node.quaternion.clone() }));
  const upper = uniform(new Vector3(0.4, 0.4, 0.4)), lower = uniform(new Vector3(0.1, 0.12, 0.17));
  const material = dress(new MeshStandardNodeMaterial(), source.map, upper as unknown as Node<"vec3">, lower as unknown as Node<"vec3">, uniform(1) as unknown as Node<"float">);
  mesh.frustumCulled = false;

  // The rider's own eyes should not see their head and chest, so those triangles live in a second mesh.
  const geometry = mesh.geometry, index = geometry.index!, skinIndex = geometry.getAttribute("skinIndex"), skinWeight = geometry.getAttribute("skinWeight");
  const limb = mesh.skeleton.bones.map(b => /arm|hand|index|middle|ring|pinky|thumb|leg|foot|toe/i.test(b.name));
  const inner: number[] = [], outer: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    let weight = 0;
    for (let k = 0; k < 3; k++) for (let c = 0; c < 4; c++) if (limb[skinIndex.getComponent(index.getX(i + k), c)]) weight += skinWeight.getComponent(index.getX(i + k), c);
    (weight > 0.8 ? outer : inner).push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
  }
  const part = (list: number[]) => {
    const g = new BufferGeometry();
    for (const [name, value] of Object.entries(geometry.attributes)) g.setAttribute(name, value);
    g.setIndex(list);
    const m = new SkinnedMesh(g, material);
    m.bind(mesh.skeleton, mesh.bindMatrix);
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = true;
    m.position.copy(mesh.position); m.quaternion.copy(mesh.quaternion); m.scale.copy(mesh.scale);
    mesh.parent!.add(m);
    return m;
  };
  const torso = part(inner), limbs = part(outer);
  mesh.visible = false;

  const at = new Vector3(), to = new Vector3(), want = new Vector3(), pole = new Vector3(), joint = new Vector3(), world = new Quaternion(), parentWorld = new Quaternion(), swing = new Quaternion();
  const place = (node: Object3D, out: Vector3) => out.setFromMatrixPosition(node.matrixWorld);
  /** Rotates a bone in figure space by the shortest arc that points its child along `direction`. */
  function aim(node: Bone, child: Object3D, direction: Vector3) {
    place(node, at); place(child, to).sub(at).normalize();
    spin(node, swing.setFromUnitVectors(to, want.copy(direction).normalize()));
  }
  function spin(node: Bone, turn: Quaternion) {
    node.getWorldQuaternion(world); node.parent!.getWorldQuaternion(parentWorld);
    node.quaternion.copy(parentWorld.invert().multiply(turn.clone().multiply(world)));
    node.updateMatrixWorld(true);
  }
  function reach(first: Bone, second: Bone, end: Bone, target: Vector3, hint: Vector3) {
    const a = place(first, new Vector3()), b = place(second, new Vector3()), c = place(end, new Vector3()), l1 = a.distanceTo(b), l2 = b.distanceTo(c);
    const line = target.clone().sub(a), d = Math.min(l1 + l2 - 0.004, Math.max(0.08, line.length()));
    line.normalize();
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    pole.copy(hint).addScaledVector(line, -line.dot(hint)).normalize();
    joint.copy(a).addScaledVector(line, along).addScaledVector(pole, out);
    aim(first, second, joint.clone().sub(a));
    aim(second, end, target.clone().sub(place(second, at)));
  }
  const axisX = new Vector3(1, 0, 0);
  return {
    group, torso, limbs, material, mesh, bone,
    wear(shirt: number, trousers: number) {
      const set = (target: typeof upper, hex: number) => { target.value.set(((hex >> 16 & 255) / 255) ** 2.2, ((hex >> 8 & 255) / 255) ** 2.2, ((hex & 255) / 255) ** 2.2); };
      set(upper, shirt); set(lower, trousers);
    },
    pose(stance: Stance) {
      // Solve detached from the vehicle, so lean and heading never enter the maths.
      const parent = group.parent;
      group.parent = null;
      const { x, y, z } = group.position;
      group.position.set(0, 0, 0);
      for (const item of rest) { item.node.position.copy(item.position); item.node.quaternion.copy(item.quaternion); }
      group.updateMatrixWorld(true);
      const hips = bone("Hips"), spine = bone("Spine"), chest = bone("Chest"), neck = bone("Neck"), head = bone("Head");
      const upright = head.getWorldQuaternion(new Quaternion());
      place(hips, at);
      const shift = new Vector3(...stance.hip).sub(at);
      hips.parent!.updateWorldMatrix(true, false);
      hips.position.applyMatrix4(hips.parent!.matrixWorld).add(shift).applyMatrix4(new Matrix4().copy(hips.parent!.matrixWorld).invert());
      hips.updateMatrixWorld(true);
      const line = new Vector3(...stance.chest).sub(new Vector3(...stance.hip)), half = line.clone().normalize().add(new Vector3(0, 1, 0)).normalize();
      aim(hips, spine, half);
      aim(spine, chest, line);
      aim(chest, neck, line.clone().normalize().multiplyScalar(0.8).add(new Vector3(0, 0.35, 0)));
      aim(neck, head, new Vector3(0, 1, -0.28));
      head.getWorldQuaternion(world);
      spin(head, new Quaternion().setFromAxisAngle(axisX, -(stance.nod ?? 0)).multiply(upright).multiply(world.invert()));
      SIDES.forEach((side, i) => {
        // The mesh is turned to face -z, so its left is at -x like the vehicle's.
        const sign = i ? 1 : -1;
        const hand = bone(`hand_${side}`), foot = bone(`Foot_${side}`);
        reach(bone(`Upper_Arm_${side}`), bone(`Lower_Arm_${side}`), hand, stance.hands[i], new Vector3(sign * 0.75, -0.8, 0.25));
        aim(hand, bone(`Middle_${side}`), new Vector3(-sign * 0.08, -0.1, -1));
        for (const finger of ["Index", "Middle", "Ring", "Pinky"]) for (const [suffix, bend] of [["", 0.75], ["_1", 0.95], ["_2", 0.7]] as const) spin(bone(`${finger}${suffix}_${side}`), new Quaternion().setFromAxisAngle(axisX, -bend));
        reach(bone(`Upper_Leg_${side}`), bone(`Lower_Leg_${side}`), foot, stance.feet[i], new Vector3(sign * (stance.knees ?? 0.16), 0.45, -1));
        aim(foot, bone(`Toes_${side}`), new Vector3(sign * 0.1, -0.35, -1));
      });
      group.position.set(x, y, z);
      group.parent = parent;
      group.updateMatrixWorld(true);
    },
    /** Head position and orientation in figure space after the last pose. */
    head(position: Vector3, quaternion: Quaternion) {
      const inverse = new Matrix4().copy(group.matrixWorld).invert(), local = new Matrix4().multiplyMatrices(inverse, bone("Head").matrixWorld);
      position.setFromMatrixPosition(local);
      return quaternion.setFromRotationMatrix(local);
    },
    dispose() { torso.geometry.dispose(); limbs.geometry.dispose(); material.dispose(); },
  };
}
export type Figure = ReturnType<typeof createFigure>;

/** Skinned vertex positions and normals in figure space. The normal comes from skinning a nearby offset point. */
function skin(mesh: SkinnedMesh, inverse: Matrix4, position: Float32Array, normal: Float32Array, offset = 0) {
  const p = mesh.geometry.getAttribute("position"), n = mesh.geometry.getAttribute("normal"), a = new Vector3(), b = new Vector3();
  const matrix = new Matrix4().multiplyMatrices(inverse, mesh.matrixWorld);
  for (let i = 0; i < p.count; i++) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(n, i).multiplyScalar(0.01).add(a);
    mesh.applyBoneTransform(i, a); mesh.applyBoneTransform(i, b);
    a.applyMatrix4(matrix); b.applyMatrix4(matrix).sub(a).normalize();
    a.toArray(position, (offset + i) * 3); b.toArray(normal, (offset + i) * 3);
  }
}

/** Freezes a posed figure into plain geometry for instanced traffic. */
export function bakeFigure(figure: Figure) {
  const { mesh } = figure, count = mesh.geometry.getAttribute("position").count, position = new Float32Array(count * 3), normal = new Float32Array(count * 3);
  figure.group.updateMatrixWorld(true);
  mesh.skeleton.update();
  skin(mesh, new Matrix4().copy(figure.group.matrixWorld).invert(), position, normal);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(position, 3));
  geometry.setAttribute("normal", new BufferAttribute(normal, 3));
  geometry.setAttribute("uv", floats(mesh.geometry.getAttribute("uv") as BufferAttribute, 2));
  geometry.setIndex(mesh.geometry.index!.clone());
  return geometry;
}
/** Meshopt stores quantised integers. Traffic and crowds need plain floats. */
export function floats(source: BufferAttribute, size: number) {
  const out = new Float32Array(source.count * size);
  for (let i = 0; i < source.count; i++) for (let c = 0; c < size; c++) out[i * size + c] = source.getComponent(i, c);
  return new BufferAttribute(out, size);
}
export function riderMaterial(map: Texture) {
  return dress(new MeshStandardNodeMaterial(), map, attribute<"vec3">("upper", "vec3"), attribute<"vec3">("lower", "vec3"), vec3(1).x);
}

// ---------------------------------------------------------------- Crowds

type Walk = { geometry: BufferGeometry; positions: DataTexture; normals: DataTexture; rows: number; map?: Texture };
type Sheet = { positions: Float32Array; normals: Float32Array; rows: number };

function sheet(count: number): Sheet {
  const rows = Math.ceil(count / WIDTH);
  return { rows, positions: new Float32Array(WIDTH * rows * (FRAMES + 1) * 4), normals: new Float32Array(WIDTH * rows * (FRAMES + 1) * 4) };
}
function write(target: Sheet, frame: number, position: Float32Array, normal: Float32Array) {
  const start = frame * target.rows * WIDTH * 4;
  for (let i = 0; i < position.length / 3; i++) for (let c = 0; c < 3; c++) { target.positions[start + i * 4 + c] = position[i * 3 + c]; target.normals[start + i * 4 + c] = normal[i * 3 + c]; }
}
function finish(geometry: BufferGeometry, data: Sheet, map?: Texture): Walk {
  const [positions, normals] = [data.positions, data.normals].map(values => {
    const t = new DataTexture(values, WIDTH, data.rows * (FRAMES + 1), RGBAFormat, FloatType);
    t.minFilter = t.magFilter = NearestFilter;
    t.needsUpdate = true;
    return t;
  });
  const count = geometry.getAttribute("position").count;
  geometry.setAttribute("slot", new BufferAttribute(Float32Array.from({ length: count }, (_, i) => i), 1));
  return { geometry, positions, normals, rows: data.rows, map };
}

/** Men in trousers, and men in a veshti lofted around the legs of every frame. */
function menWalk(source: PeopleSource): Walk[] {
  const model = cloneRig(source.man) as Object3D, group = new Group();
  model.rotation.y = Math.PI; model.scale.multiplyScalar(HEIGHT); group.add(model);
  let mesh!: SkinnedMesh;
  model.traverse(node => { if (node instanceof SkinnedMesh) mesh = node; });
  const mixer = new AnimationMixer(model), clip = (name: RegExp) => source.clips.find(c => name.test(c.name)) as AnimationClip;
  const walk = clip(/walk/i), idle = clip(/idle/i), base = mesh.geometry, count = base.getAttribute("position").count;
  const RINGS = 14, SEGMENTS = 22, cloth = (RINGS + 1) * SEGMENTS, plain = sheet(count), draped = sheet(count + cloth);
  const joints = base.getAttribute("skinIndex"), weights = base.getAttribute("skinWeight"), legBone = mesh.skeleton.bones.map(b => /leg|hips/i.test(b.name));
  const legs: number[] = [];
  for (let i = 0; i < count; i++) { let w = 0; for (let c = 0; c < 4; c++) if (legBone[joints.getComponent(i, c)]) w += weights.getComponent(i, c); if (w > 0.6) legs.push(i); }
  const position = new Float32Array((count + cloth) * 3), normal = new Float32Array((count + cloth) * 3);
  for (let frame = 0; frame <= FRAMES; frame++) {
    const action = mixer.clipAction(frame < FRAMES ? walk : idle);
    mixer.stopAllAction(); action.reset().play();
    mixer.setTime(frame < FRAMES ? frame / FRAMES * walk.duration : 0.4);
    group.updateMatrixWorld(true); mesh.skeleton.update();
    skin(mesh, new Matrix4(), position, normal);
    write(plain, frame, position.subarray(0, count * 3), normal.subarray(0, count * 3));
    const radii = new Float32Array(SEGMENTS).fill(0.14);
    let cx = 0, cz = 0;
    for (let ring = 0; ring <= RINGS; ring++) {
      const y = 0.97 - ring / RINGS * 0.86, near = legs.filter(i => Math.abs(position[i * 3 + 1] - y) < 0.06);
      if (near.length > 6) {
        let x0 = 9, x1 = -9, z0 = 9, z1 = -9;
        for (const i of near) { x0 = Math.min(x0, position[i * 3]); x1 = Math.max(x1, position[i * 3]); z0 = Math.min(z0, position[i * 3 + 2]); z1 = Math.max(z1, position[i * 3 + 2]); }
        cx = (x0 + x1) / 2; cz = (z0 + z1) / 2;
      }
      for (let s = 0; s < SEGMENTS; s++) {
        const a = s / SEGMENTS * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
        let far = 0.09;
        for (const i of near) far = Math.max(far, (position[i * 3] - cx) * dx + (position[i * 3 + 2] - cz) * dz);
        // Cloth hangs from above, so it narrows slowly and pleats a little toward the hem.
        radii[s] = Math.max(far + 0.012, radii[s] * 0.965);
        const r = radii[s] * (1 + Math.sin(s * 2.86) * 0.05 * ring / RINGS), at = (count + ring * SEGMENTS + s) * 3;
        position[at] = cx + dx * r; position[at + 1] = y; position[at + 2] = cz + dz * r;
        normal[at] = dx; normal[at + 1] = 0.05; normal[at + 2] = dz;
      }
    }
    write(draped, frame, position, normal);
  }
  const shape = (extra: boolean) => {
    const g = new BufferGeometry(), total = count + (extra ? cloth : 0), uvs = new Float32Array(total * 2), tags = new Float32Array(total);
    uvs.set(floats(base.getAttribute("uv") as BufferAttribute, 2).array as Float32Array);
    const order = Array.from(base.index!.array);
    if (extra) {
      for (let i = count; i < total; i++) tags[i] = Math.floor((i - count) / SEGMENTS) === RINGS ? ZARI : LOWER;
      for (let ring = 0; ring < RINGS; ring++) for (let s = 0; s < SEGMENTS; s++) {
        const a = count + ring * SEGMENTS + s, b = count + ring * SEGMENTS + (s + 1) % SEGMENTS, c = a + SEGMENTS, d = b + SEGMENTS;
        order.push(a, b, c, b, d, c);
      }
    }
    g.setAttribute("position", new BufferAttribute(new Float32Array(total * 3), 3));
    g.setAttribute("uv", new BufferAttribute(uvs, 2));
    g.setAttribute("tag", new BufferAttribute(tags, 1));
    g.setIndex(order);
    return g;
  };
  return [finish(shape(false), plain, source.map), finish(shape(true), draped, source.map)];
}

/** The sari model is a T-pose sculpt without bones. Arms are lowered and swung, and the drape follows the stride. */
function womanWalk(source: PeopleSource): Walk {
  source.woman.updateMatrixWorld(true);
  const rest: number[] = [], tint: number[] = [], tags: number[] = [], arm: number[] = [], foot: number[] = [], order: number[] = [], v = new Vector3();
  source.woman.traverse(node => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) return;
    const name = (mesh.material as MeshStandardMaterial).name, p = mesh.geometry.getAttribute("position"), c = mesh.geometry.getAttribute("color"), first = rest.length / 3;
    const plainGeometry = new BufferGeometry();
    plainGeometry.setAttribute("position", floats(p as BufferAttribute, 3).applyMatrix4(mesh.matrixWorld)); plainGeometry.setIndex(mesh.geometry.index!.clone()); plainGeometry.computeVertexNormals();
    const n = plainGeometry.getAttribute("normal"), flat = plainGeometry.getAttribute("position");
    const isSkin = name === "FACE", blouse = /blouse/.test(name), sari = /SAREE/.test(name);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(flat, i);
      // Coarse blouse triangles would let skin show through, so cloth sits slightly proud of the body.
      if (blouse || sari) v.addScaledVector(new Vector3().fromBufferAttribute(n, i), blouse ? 0.011 : 0.006);
      v.toArray(rest, rest.length);
      tint.push(...(c ? [c.getX(i), c.getY(i), c.getZ(i)].map(q => q * 255) : [20, 16, 14]), 255);
      const midriff = isSkin && Math.abs(v.x) < 0.2 && v.y > 0.8 && v.y < 1.24 && !(v.y > 1.17 && v.z < -0.03);
      tags.push(sari ? v.y < 0.2 ? ZARI : LOWER : blouse || midriff ? UPPER : PLAIN);
      arm.push((isSkin || blouse) && v.y > 1.1 ? Math.min(1, Math.max(0, (Math.abs(v.x) - 0.13) / 0.08)) : 0);
      foot.push(isSkin && v.y < 0.16 ? 1 : 0);
    }
    for (let i = 0; i < mesh.geometry.index!.count; i++) order.push(first + mesh.geometry.index!.getX(i));
  });
  const count = rest.length / 3, data = sheet(count), geometry = new BufferGeometry();
  const work = new BufferAttribute(new Float32Array(count * 3), 3);
  geometry.setAttribute("position", work); geometry.setIndex(order);
  for (let frame = 0; frame <= FRAMES; frame++) {
    const phase = frame / FRAMES * Math.PI * 2, moving = frame < FRAMES ? 1 : 0;
    for (let i = 0; i < count; i++) {
      let x = rest[i * 3], y = rest[i * 3 + 1], z = rest[i * 3 + 2];
      const side = Math.sign(x) || 1, swing = Math.sin(phase) * side * moving;
      if (arm[i] > 0) {
        const w = arm[i], smooth = w * w * (3 - 2 * w), out = Math.max(0, Math.abs(x) - 0.43);
        // Elbow first, then the shoulder drops the arm to the side and swings it against the legs.
        const bend = 0.3 + 0.14 * swing;
        const lx = Math.abs(x) - 0.15 - out * (1 - Math.cos(bend)), lz = z - out * Math.sin(bend) - 0.02;
        const drop = 1.3 * smooth, dy = y - 1.27, px = lx * Math.cos(drop) + dy * Math.sin(drop), py = -lx * Math.sin(drop) + dy * Math.cos(drop);
        const turn = 0.36 * swing * smooth;
        x = side * (0.15 + px); y = 1.27 + py * Math.cos(turn) - lz * Math.sin(turn); z = 0.02 + lz * Math.cos(turn) + py * Math.sin(turn);
      } else if (y < 0.86) {
        const depth = (0.86 - y) / 0.86, step = -swing * depth;
        z += step * (foot[i] ? 0.27 : 0.17 * Math.min(1, Math.abs(rest[i * 3]) / 0.08));
        if (foot[i]) y += Math.max(0, Math.cos(phase + (side > 0 ? 0 : Math.PI))) * 0.045 * moving;
      }
      y += Math.cos(phase * 2) * 0.012 * moving;
      work.setXYZ(i, x, y, z);
    }
    geometry.computeVertexNormals();
    write(data, frame, work.array as Float32Array, geometry.getAttribute("normal").array as Float32Array);
  }
  geometry.deleteAttribute("normal");
  geometry.setAttribute("tint", new BufferAttribute(new Uint8Array(tint), 4, true));
  geometry.setAttribute("tag", new BufferAttribute(new Float32Array(tags), 1));
  return finish(geometry, data);
}

/** Order: trousers, veshti, sari. */
export const walkers = (source: PeopleSource) => [...menWalk(source), womanWalk(source)];

/** Vertex-animated crowd material. pose: x, y, z, yaw. gait: phase, walk blend, scale, skin tone. */
export function crowdMaterial(walk: Walk) {
  const material = new MeshStandardNodeMaterial({ side: DoubleSide });
  const pose = attribute<"vec4">("pose", "vec4"), gait = attribute<"vec4">("gait", "vec4"), slot = attribute<"float">("slot", "float").add(0.5).toInt();
  const column = slot.mod(WIDTH), row = slot.div(WIDTH);
  const turns = gait.x.div(Math.PI * 2).fract().mul(FRAMES), first = turns.floor().toInt().mod(FRAMES), next = first.add(1).mod(FRAMES), blend = turns.fract();
  const read = (map: DataTexture) => {
    const frame = (f: typeof first) => textureLoad(map, ivec2(column, row.add(f.mul(walk.rows)))).xyz;
    return mix(textureLoad(map, ivec2(column, row.add(FRAMES * walk.rows))).xyz, mix(frame(first), frame(next), blend), gait.y);
  };
  const spun = (v: Node<"vec3">) => { const c = pose.w.cos(), s = pose.w.sin(); return vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))); };
  material.positionNode = Fn(() => spun(read(walk.positions).mul(gait.z)).add(pose.xyz))();
  material.normalNode = cameraViewMatrix.transformDirection(spun(read(walk.normals))).toVarying().normalize();
  return dress(material, walk.map, attribute<"vec3">("top", "vec3"), attribute<"vec3">("lower", "vec3"), gait.w, attribute<"float">("tag", "float"));
}
