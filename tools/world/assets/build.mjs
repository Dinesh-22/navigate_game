// Prepares openly licensed street models. Usage: cd tools/world/assets && npm install && node build.mjs [name ...]
// Every source is CC BY 4.0, mirrored by the Objaverse dataset. Credits: docs/ASSET_LICENSES.md.
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { clearNodeTransform, dedup, flatten, getBounds, join, meshopt, prune, simplify, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const cache = `${root}/data/raw/chennai/assets/street`, out = `${root}/public/world/generated`, hub = "https://huggingface.co/datasets/allenai/objaverse/resolve/main/";
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready, mkdir(cache, { recursive: true }), mkdir(out, { recursive: true })]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });

// length: metres along z after orientation. height is used for people. Everything ends up facing -z with its base at y = 0.
const MODELS = {
  "street-auto": { id: "51e82b5a013e4eb182a5ba69cef13b5a", length: 2.72, turn: 0, texture: 512 },
  "street-bus": { id: "a98feaf5731b48feb0434896a94fdc4e", length: 10.8, turn: Math.PI, texture: 1024 },
  "street-bike": { id: "36d04d99171e4d59b540c25d8650dbd5", length: 2.0, turn: 0, texture: 512, ratio: 0.5 },
  "person-man": { id: "caac59c9b30c4c428a3116d3f7ec8748", texture: 1024, man: true },
  "person-woman": { id: "895a6682c82245058f408da36a80cb75", height: 1.58, turn: Math.PI, ratio: 0.06, woman: true },
};
let paths;
async function source(id) {
  const file = `${cache}/${id}.glb`;
  if (!existsSync(file)) {
    paths ??= JSON.parse(gunzipSync(Buffer.from(await (await fetch(`${hub}object-paths.json.gz`)).arrayBuffer())));
    const response = await fetch(hub + paths[id]);
    if (!response.ok) throw new Error(`${id}: HTTP ${response.status}`);
    await writeFile(file, Buffer.from(await response.arrayBuffer()));
  }
  return io.read(file);
}

/** Wardrobe atlas: cloth becomes neutral shading and alpha tags it. 255 skin and hair, 170 shirt, 85 trousers. */
async function wardrobe(texture) {
  const { data, info } = await sharp(texture.getImage()).resize(1024, 1024).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const n = info.width, rgba = Buffer.alloc(n * n * 4);
  const boxes = { shirt: [[0.14, 0, 0.455, 0.255], [0.3, 0.15, 0.5, 0.3], [0.69, 0.15, 1, 0.78], [0, 0, 0.135, 0.41]], legs: [[0.455, 0, 0.69, 0.705], [0.33, 0.29, 0.5, 0.705]] };
  const within = (u, v, list) => list.some(b => u >= b[0] && v >= b[1] && u < b[2] && v < b[3]);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 3, o = (y * n + x) * 4, u = x / n, v = y / n;
    let [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const lum = 0.3 * r + 0.59 * g + 0.11 * b, legs = within(u, v, boxes.legs), shirt = !legs && within(u, v, boxes.shirt);
    let alpha = 255;
    if (legs || shirt) {
      const plain = u < 0.135 && v < 0.41, shade = Math.min(250, plain ? lum * 1.35 : legs ? 95 + lum * 2.4 : 105 + lum * 2.6);
      r = g = b = shade; alpha = legs ? 85 : 170;
    } else if (r > b + 14 && r > 62 && !(v > 0.46 && v < 0.69 && u < 0.24)) { r *= 0.66; g *= 0.6; b *= 0.55; } // South Indian skin tones
    else if (lum < 70 && v > 0.65 && u < 0.5) { r *= 0.5; g *= 0.48; b *= 0.48; }
    rgba[o] = r; rgba[o + 1] = g; rgba[o + 2] = b; rgba[o + 3] = alpha;
  }
  return sharp(rgba, { raw: { width: n, height: n, channels: 4 } }).webp({ quality: 88, alphaQuality: 100, exact: true }).toBuffer();
}

async function sampler(texture) {
  const { data, info } = await sharp(texture.getImage()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return ([u, v]) => { const x = Math.min(info.width - 1, Math.floor((u - Math.floor(u)) * info.width)), y = Math.min(info.height - 1, Math.floor((v - Math.floor(v)) * info.height)), i = (y * info.width + x) * 3; return [data[i], data[i + 1], data[i + 2]]; };
}

async function prepare(name, spec) {
  const doc = await source(spec.id), top = doc.getRoot(), scene = top.listScenes()[0];
  if (spec.man) {
    const keep = /walk_in_place|man_idle|sitting$/;
    for (const clip of top.listAnimations()) if (!keep.test(clip.getName())) clip.dispose();
  } else {
    for (const clip of top.listAnimations()) clip.dispose();
    await doc.transform(flatten());
    const box = getBounds(scene), size = box.max.map((v, i) => v - box.min[i]), k = spec.length ? spec.length / size[2] : spec.height / size[1];
    const c = Math.cos(spec.turn) * k, s = Math.sin(spec.turn) * k, cx = (box.min[0] + box.max[0]) / 2, cz = (box.min[2] + box.max[2]) / 2;
    const place = [c, 0, -s, 0, 0, k, 0, 0, s, 0, c, 0, -(cx * c + cz * s), -box.min[1] * k, cx * s - cz * c, 1];
    const multiply = (a, b) => Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((t, q) => t + a[q * 4 + i % 4] * b[(i >> 2) * 4 + q], 0));
    for (const node of top.listNodes()) if (node.getMesh()) { node.setMatrix(multiply(place, node.getWorldMatrix())); clearNodeTransform(node); }
  }
  if (spec.woman) for (const mesh of top.listMeshes()) for (const prim of mesh.listPrimitives()) {
    // Normals are rebuilt at load, which lets the simplifier merge across hard edges.
    // Bake the face and skin texture into vertex colours. Cloth keeps its material name for tinting.
    const material = prim.getMaterial(), texture = material.getBaseColorTexture(), uv = prim.getAttribute("TEXCOORD_0"), count = prim.getAttribute("POSITION").getCount();
    const read = texture && uv && await sampler(texture), colors = new Uint8Array(count * 4), base = material.getBaseColorFactor();
    for (let i = 0; i < count; i++) {
      let rgb = read ? read(uv.getElement(i, [0, 0])) : base.slice(0, 3).map(v => Math.max(0, v) ** (1 / 2.2) * 255);
      // The source names the skin "FACE" and the eyes "high-poly".
      if (material.getName() === "FACE") rgb = [138, 90, 62];
      colors.set([...rgb, 255], i * 4);
    }
    for (const semantic of prim.listSemantics()) if (semantic !== "POSITION") prim.setAttribute(semantic, null);
    prim.setAttribute("COLOR_0", doc.createAccessor().setType("VEC4").setArray(colors).setNormalized(true));
    material.setBaseColorTexture(null);
  }
  for (const material of top.listMaterials()) {
    if (spec.man) material.getBaseColorTexture().setImage(await wardrobe(material.getBaseColorTexture())).setMimeType("image/webp");
    material.setNormalTexture(null).setOcclusionTexture(null).setEmissiveTexture(null).setEmissiveFactor([0, 0, 0]).setMetallicRoughnessTexture(null).setMetallicFactor(/alum|metal/i.test(material.getName()) ? 0.7 : 0).setRoughnessFactor(spec.man ? 0.85 : 0.45);
    if (!/Windscreen|glass$/i.test(material.getName())) material.setAlphaMode("OPAQUE");
  }
  const steps = [dedup(), prune(), weld()];
  if (!spec.man) steps.splice(1, 0, join());
  if (spec.ratio) steps.push(simplify({ simplifier: MeshoptSimplifier, ratio: spec.ratio, error: spec.woman ? 0.007 : 0.002 }));
  await doc.transform(...steps, prune());
  if (!spec.man) for (const texture of top.listTextures()) texture.setImage(await sharp(texture.getImage()).resize(spec.texture, spec.texture).webp({ quality: 84 }).toBuffer()).setMimeType("image/webp");
  const { EXTTextureWebP } = await import("@gltf-transform/extensions");
  if (top.listTextures().length) doc.createExtension(EXTTextureWebP).setRequired(true);
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  const bytes = await io.writeBinary(doc);
  await writeFile(`${out}/${name}.glb`, bytes);
  const triangles = top.listMeshes().flatMap(m => m.listPrimitives()).reduce((t, p) => t + p.getIndices().getCount() / 3, 0);
  console.log(name, Math.round(bytes.length / 1024), "KB", Math.round(triangles), "triangles", top.listMaterials().length, "materials");
}

const only = process.argv.slice(2);
for (const [name, spec] of Object.entries(MODELS)) if (!only.length || only.includes(name)) await prepare(name, spec);
