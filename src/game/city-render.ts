import {
  AdditiveBlending, CanvasTexture, CircleGeometry, Color, CylinderGeometry, DataTexture, Group, InstancedBufferAttribute, InstancedMesh, LinearFilter, Matrix4, Mesh,
  MeshBasicMaterial, MeshBasicNodeMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, RGBAFormat, SphereGeometry, SRGBColorSpace, TextureLoader, Vector3,
  type BufferGeometry, type Material, type Scene,
} from "three/webgpu";
import { uv, vec2, vec3 } from "three/tsl";
import { CITY_URL, type City } from "../world/chennai";
import { KERB, type Surface, type TileMesh } from "../world/tile-mesh";
import {
  atmosphere, facadeMaterial, foliageMaterial, groundMaterial, noiseTexture, paintMaterial, propMaterial, roadMaterial, signalClock, signalMaterial, skyDome,
} from "./city-materials";
import {
  boatGeometry, broadleafGeometry, cartGeometry, lampGeometry, leafTexture, palmGeometry, poleGeometry, shelterGeometry, signalGeometry, signTexture, stallGeometry, surfaceGeometry,
} from "./city-props";
import { coastalLight, type TimeOfDay } from "./coastal-light";

const UP = new Vector3(0, 1, 0);
const TARPS = [0x2f6fb0, 0xd8a62c, 0xc4462f, 0x3d8a5a, 0xe8e2d2];

/** Red holds blurred water cover and green holds blurred sand, so both edges resolve smoothly between 19 m samples. */
function shoreTexture(cover: Uint8ClampedArray, width: number, height: number) {
  const read = (x: number, y: number) => cover[(Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))) * 4];
  const pixels = new Uint8Array(width * height * 4);
  const kernel = [1, 2, 1];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let water = 0, sand = 0;
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
      const c = read(x + i - 1, y + j - 1), k = kernel[i] * kernel[j];
      if (c === 80 || c === 0) water += k;
      else if (c === 60) sand += k;
    }
    // The bottom row uploads first because the ground plane samples v upward.
    const at = ((height - 1 - y) * width + x) * 4;
    pixels[at] = water * 255 / 16;
    pixels[at + 1] = Math.min(255, (sand + water * 0.7) * 255 / 16);
    pixels[at + 3] = 255;
  }
  const map = new DataTexture(pixels, width, height, RGBAFormat);
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

export async function createCityView(scene: Scene, city: City) {
  const [left, top, right, bottom] = city.bounds;
  const mask = new Image();
  mask.src = `${CITY_URL}cover.png`;
  const [terrain] = await Promise.all([new TextureLoader().loadAsync(`${CITY_URL}terrain.webp`), mask.decode().catch(() => undefined)]);
  terrain.colorSpace = SRGBColorSpace;
  terrain.anisotropy = 4;
  const sheet = document.createElement("canvas");
  const maskWidth = sheet.width = mask.naturalWidth || 1, maskHeight = sheet.height = mask.naturalHeight || 1;
  const context = sheet.getContext("2d", { willReadFrequently: true });
  let cover = new Uint8ClampedArray([50, 0, 0, 255]);
  if (mask.naturalWidth && context) {
    context.drawImage(mask, 0, 0);
    cover = new Uint8ClampedArray(context.getImageData(0, 0, maskWidth, maskHeight).data);
  }
  function coverAt(x: number, z: number) {
    const px = Math.floor((x - left) / (right - left) * maskWidth), pz = Math.floor((z - top) / (bottom - top) * maskHeight);
    if (px < 0 || pz < 0 || px >= maskWidth || pz >= maskHeight) return 0;
    return cover[(pz * maskWidth + px) * 4];
  }

  const noise = noiseTexture(), shore = shoreTexture(cover, maskWidth, maskHeight), leafMap = leafTexture(), signMap = signTexture();
  const materials = {
    road: roadMaterial(noise), paint: paintMaterial(noise, true), trim: paintMaterial(noise), walls: facadeMaterial(noise),
    ground: groundMaterial(noise, terrain, shore), leaves: foliageMaterial(leafMap), props: propMaterial(), signal: signalMaterial(), sky: skyDome(noise),
    signs: new MeshStandardMaterial({ map: signMap, roughness: 0.55, emissive: 0xffffff, emissiveMap: signMap, emissiveIntensity: 0 }),
    pool: new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false }),
  };
  materials.pool.colorNode = vec3(1, 0.72, 0.4).mul(uv().sub(vec2(0.5)).length().smoothstep(0.02, 0.5).oneMinus().pow(1.7)).mul(atmosphere.night).mul(0.95);
  const signal = signalGeometry(), palm = palmGeometry(false), palmLight = palmGeometry(true), broad = broadleafGeometry(false), broadLight = broadleafGeometry(true);
  const shapes = {
    lamp: lampGeometry(), pole: poleGeometry(), shelter: shelterGeometry(), stall: stallGeometry(), boat: boatGeometry(), cart: cartGeometry(),
    pool: new CircleGeometry(8.5, 24).rotateX(-Math.PI / 2),
  };
  const shared: BufferGeometry[] = [...Object.values(shapes), ...Object.values(signal), ...[palm, palmLight, broad, broadLight].flatMap(t => [t.wood, t.leaves])];

  const plane = new PlaneGeometry(right - left, bottom - top).rotateX(-Math.PI / 2);
  const ground = new Mesh(plane, materials.ground);
  ground.position.set((left + right) / 2, -0.1, (top + bottom) / 2);
  ground.receiveShadow = true;
  const sky = new Mesh(new SphereGeometry(1400, 48, 24), materials.sky);
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(ground, sky);
  const lighting = coastalLight(scene);

  const matrix = new Matrix4(), position = new Vector3(), rotation = new Quaternion(), scale = new Vector3(), tone = new Color();
  function instances(geometry: BufferGeometry, material: Material, list: { x: number; y?: number; z: number; turn: number; size?: number; tall?: number; hex?: number }[], shadow = true) {
    const mesh = new InstancedMesh(geometry, material, list.length);
    list.forEach((item, i) => {
      const size = item.size ?? 1;
      matrix.compose(position.set(item.x, item.y ?? 0, item.z), rotation.setFromAxisAngle(UP, item.turn), scale.set(size, size * (item.tall ?? 1), size));
      mesh.setMatrixAt(i, matrix);
      if (item.hex !== undefined) mesh.setColorAt(i, tone.set(item.hex));
    });
    mesh.computeBoundingSphere();
    mesh.castShadow = shadow;
    mesh.receiveShadow = shadow;
    return mesh;
  }
  const poses = (data: Float32Array, y = 0) => Array.from({ length: data.length / 4 }, (_, i) => ({ x: data[i * 4], y, z: data[i * 4 + 1], turn: data[i * 4 + 2] }));

  return {
    sky, coverAt,
    materials,
    get exposure() { return lighting.exposure; },
    setShadows: lighting.setShadows,
    isLand(x: number, z: number) {
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const layer = coverAt(x + dx * 9, z + dz * 9);
        if (layer !== 0 && layer !== 80) return true;
      }
      return false;
    },
    setTime(value: TimeOfDay) {
      lighting.setTime(value);
      materials.signs.emissiveIntensity = value === "night" ? 0.7 : 0;
    },
    animate(x: number, z: number, clock: number) {
      lighting.follow(x, z);
      signalClock.value = clock;
    },
    showSign(label: string, tamil: string, x: number, z: number, heading: number) {
      const canvas = document.createElement("canvas");
      canvas.width = 768; canvas.height = 300;
      const ink = canvas.getContext("2d");
      if (!ink) return;
      ink.fillStyle = "#154c42"; ink.fillRect(0, 0, 768, 300);
      ink.strokeStyle = "#e5dbc0"; ink.lineWidth = 8; ink.strokeRect(12, 12, 744, 276);
      ink.textAlign = "center"; ink.fillStyle = "#f9e9c9";
      ink.font = '600 61px "Noto Sans Tamil",sans-serif'; ink.fillText(tamil, 384, 110, 695);
      ink.font = "bold 64px Arial"; ink.fillText(label.toUpperCase(), 384, 198, 690);
      ink.font = "31px monospace"; ink.fillText("சென்னை  ·  CHENNAI", 384, 255, 670);
      const map = new CanvasTexture(canvas);
      map.colorSpace = SRGBColorSpace;
      const group = new Group(), board = new Mesh(new PlaneGeometry(4.5, 1.76), new MeshStandardMaterial({ map, roughness: 0.6 }));
      board.position.y = 2.8;
      const pole = new CylinderGeometry(0.055, 0.07, 2.85, 8), paint = new MeshStandardMaterial({ color: 0x566161, roughness: 0.82 });
      for (const side of [-1, 1]) {
        const post = new Mesh(pole, paint);
        post.position.set(side * 1.55, 1.4, -0.06);
        post.castShadow = true;
        group.add(post);
      }
      const back = new Mesh(board.geometry, new MeshBasicMaterial({ color: 0x4d5453 }));
      back.rotation.y = Math.PI;
      back.position.set(0, 2.8, -0.03);
      group.add(board, back);
      const distance = 37, shoulder = -9.6;
      group.position.set(x - Math.sin(heading) * distance + Math.cos(heading) * shoulder, 0, z - Math.cos(heading) * distance - Math.sin(heading) * shoulder);
      group.rotation.y = heading;
      scene.add(group);
      return () => {
        group.removeFromParent();
        for (const item of [pole, paint, board.geometry, board.material, back.material, map]) item.dispose();
      };
    },
    /** Uploads worker-built buffers. `setDetail` switches between street-level and skyline representations. */
    makeTile(data: TileMesh) {
      const group = new Group(), near = new Group(), far = new Group();
      const owned: BufferGeometry[] = [], instanced: InstancedMesh[] = [];
      const add = (parent: Group, surface: Surface, material: Material, attributes: ("extra" | "style" | "uv")[], cast: boolean) => {
        if (!surface.index.length) return;
        const geometry = surfaceGeometry(surface, attributes);
        owned.push(geometry);
        const mesh = new Mesh(geometry, material);
        mesh.castShadow = cast;
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        parent.add(mesh);
      };
      add(group, data.road, materials.road, ["extra"], false);
      add(group, data.paint, materials.paint, ["style"], true);
      add(group, data.walls, materials.walls, ["extra", "style"], true);
      add(near, data.trim, materials.trim, ["style"], true);
      add(near, data.signs, materials.signs, ["uv"], false);
      const place = (parent: Group, ...args: Parameters<typeof instances>) => {
        if (!args[2].length) return;
        const mesh = instances(...args);
        mesh.matrixAutoUpdate = false;
        instanced.push(mesh);
        parent.add(mesh);
        return mesh;
      };
      const trees: Parameters<typeof instances>[2][] = [[], []];
      for (let i = 0; i < data.trees.length; i += 4) {
        const [x, z, seed, kind] = data.trees.subarray(i, i + 4);
        if (kind >= 2) {
          const layer = coverAt(x, z);
          if (layer !== 10 && layer !== 30 && layer !== 90 && !(layer === 50 && seed < 0.55)) continue;
        }
        const shade = 0.82 + (seed * 7 % 1) * 0.2;
        trees[kind % 3 === 0 ? 0 : 1].push({
          x, z, turn: seed * 40, size: kind % 3 === 0 ? 0.86 + (seed * 13 % 1) * 0.4 : 0.72 + (seed * 11 % 1) * 0.62, tall: 0.92 + (seed * 5 % 1) * 0.24,
          hex: tone.setRGB(shade, shade * (0.94 + seed * 0.06), shade * 0.86).getHex(),
        });
      }
      for (const [list, full, light] of [[trees[0], palm, palmLight], [trees[1], broad, broadLight]] as const) {
        place(near, full.wood, materials.props, list);
        place(near, full.leaves, materials.leaves, list);
        place(far, light.leaves, materials.leaves, list, false);
      }
      place(near, shapes.lamp, materials.props, poses(data.lamps, KERB));
      place(near, shapes.pole, materials.props, poses(data.poles));
      place(near, shapes.pool, materials.pool, poses(data.lamps, 0.05).map(p => ({ ...p, x: p.x + Math.sin(p.turn) * 2.2, z: p.z + Math.cos(p.turn) * 2.2 })), false);
      const kinds: { x: number; y?: number; z: number; turn: number; hex?: number; axis: number }[][] = [[], [], [], [], [], []];
      for (let i = 0; i < data.features.length; i += 5) {
        const [type, x, z, heading, axis] = data.features.subarray(i, i + 5);
        kinds[type].push({ x, z, turn: type === 2 ? heading - Math.PI / 2 : heading, axis, y: type === 0 || type === 2 ? KERB : -0.08,
          hex: type > 2 ? TARPS[Math.abs(Math.round(x * 3 + z)) % TARPS.length] : undefined });
      }
      place(near, signal.body, materials.props, kinds[0]);
      if (kinds[0].length) {
        // Axis is per instance, so the lamp geometry is cloned for this tile.
        const lights = signal.lights.clone();
        lights.setAttribute("axis", new InstancedBufferAttribute(new Float32Array(kinds[0].map(k => k.axis)), 1));
        owned.push(lights);
        place(near, lights, materials.signal, kinds[0], false);
      }
      place(near, shapes.shelter, materials.props, kinds[2]);
      place(near, shapes.stall, materials.props, kinds[3]);
      place(near, shapes.boat, materials.props, kinds[4]);
      place(near, shapes.cart, materials.props, kinds[5]);
      far.visible = false;
      group.matrixAutoUpdate = near.matrixAutoUpdate = far.matrixAutoUpdate = false;
      group.add(near, far);
      scene.add(group);
      return {
        group,
        setDetail(value: boolean) { near.visible = value; far.visible = !value; },
        dispose() {
          group.removeFromParent();
          for (const mesh of instanced) mesh.dispose();
          for (const geometry of owned) geometry.dispose();
          group.clear();
        },
      };
    },
    dispose() {
      lighting.dispose();
      for (const material of Object.values(materials)) material.dispose();
      for (const geometry of shared) geometry.dispose();
      for (const map of [noise, shore, leafMap, signMap, terrain]) map.dispose();
      plane.dispose();
      sky.geometry.dispose();
    },
  };
}

export type CityView = Awaited<ReturnType<typeof createCityView>>;
