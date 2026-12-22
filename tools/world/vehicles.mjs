// Fetches the CC0 vehicle models from tevy.dev once, then places them beside the generated city.
// Usage: node tools/world/vehicles.mjs
import { existsSync } from "node:fs";
import { copyFile, mkdir, writeFile } from "node:fs/promises";

const cache = "data/raw/chennai/assets/vehicles", out = "public/world/generated";
const garage = ["electric-gt", "muscle-car", "family-sedan", "hatchback", "sport-motorcycle", "cruiser-motorcycle", "motor-scooter", "city-bicycle"];
const files = [...garage.map(id => [id, 0]), ["hatchback", 1], ["family-sedan", 2], ["kei-van", 1], ["city-bus", 2], ["motor-scooter", 2]];
await mkdir(out, { recursive: true });
await Promise.all(files.map(async ([id, lod]) => {
  const source = `${cache}/${id}/lod${lod}.glb`;
  if (!existsSync(source)) {
    const response = await fetch(`https://tevy.dev/models/${id}/v1/lod${lod}.glb`);
    if (!response.ok) throw new Error(`${id} LOD${lod}: HTTP ${response.status}`);
    await mkdir(`${cache}/${id}`, { recursive: true });
    await writeFile(source, Buffer.from(await response.arrayBuffer()));
  }
  await copyFile(source, `${out}/${id}-${lod}.glb`);
}));
console.log(`${files.length} vehicle files ready in ${out}`);
