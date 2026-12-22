import type { TileMesh } from "./tile-mesh";

export const CITY_URL = "/world/generated/";
export type Point = [x: number, z: number];
export type Road = [x: number, z: number, nextX: number, nextZ: number, width: number, kind: number, oneWay: number, overpass: number, startY: number, endY: number];
export type Building = [height: number, palette: number, outline: Point[], sourceId?:string, usage?:string, heightSource?:string, confidence?:number|null];
export type Ground = [style: number, outline: Point[]];
export type Tile = [roads: Road[], buildings: Building[], ground: Ground[], curbs?:[number,number,number,number,number][], planting?:Point[], towers?:[number,Point[]][], features?: Feature[]];
/** Street features: 0 signal, 1 crossing, 2 bus stop, 3 stall, 4 boat, 5 cart. */
export type Feature = [type: number, x: number, z: number, heading: number];
export type Spawn = { id: string; name: string; tamil: string; street: string; x: number; z: number; heading: number };
export type City = {
  version: 1;
  origin: Point;
  bounds: [number, number, number, number];
  tileSize: number;
  tiles: string[];
  spawns: Spawn[];
};
export type TileRequest = { kind: "tile"; id: string } | { kind: "cancel"; id: string };
export type TileResponse = { id: string; tile: Tile; mesh: TileMesh } | { id: string; error: string };

export async function readPacked<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok || !response.body) throw new Error(`City data not available (${response.status})`);
  // Hosts that set Content-Encoding may already have decompressed the response.
  const stream = response.headers.get("Content-Encoding") === "gzip"
    ? response.body : response.body.pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).json() as Promise<T>;
}

export function tileId(x: number, z: number, size: number) {
  return `${Math.floor(x / size)}_${Math.floor(z / size)}`;
}
