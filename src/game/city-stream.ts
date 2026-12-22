import type { Scene } from "three/webgpu";
import { CITY_URL, tileId, type City, type Road, type Tile, type TileResponse } from "../world/chennai";
import { createCityView } from "./city-render";

export async function loadCity(signal: AbortSignal) {
  const response = await fetch(`${CITY_URL}manifest.json`, { signal });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Chennai world manifest could not be loaded.");
  const city = await response.json() as City;
  if (city.version !== 1 || !city.spawns.length) throw new Error("Unsupported city dataset.");
  return city;
}

export async function createCityStream(scene: Scene, city: City,
  attachWalls: (vertices: Float32Array, indices: Uint32Array) => () => void,
  signal: AbortSignal,
) {
  const view = await createCityView(scene, city);
  if (signal.aborted) { view.dispose(); signal.throwIfAborted(); }
  const index = new Set(city.tiles);
  const active = new Map<string, { tile: Tile; mesh: ReturnType<typeof view.makeTile>; removeWalls: () => void }>();
  const worker = new Worker(new URL("../workers/city-tiles.ts", import.meta.url));
  const pending = new Map<string, (value: Tile | null) => void>();
  const retry = new Map<string, number>();
  const queue: { id: string; tile: Tile }[] = [];
  let desired = new Set<string>();
  let center = "";
  let stopped = false;
  let rev = 0;
  let roadsRevision = -1;
  let visibleRoads: Road[] = [];

  function load(id: string) {
    return new Promise<Tile | null>((resolve) => {
      pending.set(id,resolve);
      worker.postMessage({kind:"tile",id});
    });
  }
  worker.onmessage = ({data}: MessageEvent<TileResponse>) => {
    pending.get(data.id)?.("tile" in data ? data.tile : null);
    pending.delete(data.id);
  };
  worker.onerror = () => {
    for (const resolve of pending.values()) resolve(null);
    pending.clear();
  };
  function create(id: string, tile: Tile) {
    if (stopped || active.has(id)) return;
    const mesh = view.makeTile(tile);
    const removeWalls = attachWalls(mesh.walls,mesh.indices);
    active.set(id,{tile,mesh,removeWalls});
    rev++;
  }
  function remove(id: string) {
    const entry=active.get(id);
    if (!entry) return;
    entry.removeWalls();
    entry.mesh.dispose();
    active.delete(id);
    rev++;
  }
  function wanted(x: number,z: number) {
    const size=city.tileSize, ix=Math.floor(x/size), iz=Math.floor(z/size);
    const list=[`${ix}_${iz}`];
    for(let dz=-1;dz<=1;dz++) for(let dx=-1;dx<=1;dx++) {
      if(dx || dz) list.push(`${ix+dx}_${iz+dz}`);
    }
    return list.filter(id=>index.has(id));
  }
  function dispatch() {
    if (stopped || pending.size>=3) return;
    for (const id of desired) {
      if (pending.size>=3) break;
      if (active.has(id)||pending.has(id)||queue.some(item=>item.id===id)||(retry.get(id)??0)>performance.now()) continue;
      void load(id).then(tile=>{
        if (!stopped && desired.has(id)) {
          if(tile) queue.push({id,tile});
          else retry.set(id,performance.now()+3500);
        }
      });
    }
  }

  function dispose() {
    if (stopped) return;
    stopped=true;
    signal.removeEventListener("abort",dispose);
    worker.terminate();
    for(const resolve of pending.values()) resolve(null);
    pending.clear();
    for(const id of [...active.keys()]) remove(id);
    view.dispose();
  }
  signal.addEventListener("abort",dispose,{once:true});

  return {
    view,
    bounds: city.bounds,
    async warm(x:number,z:number) {
      center="";
      desired=new Set(wanted(x,z));
      for (const [id,resolve] of pending) {
        worker.postMessage({kind:"cancel",id});
        resolve(null);
      }
      pending.clear();
      queue.length=0;
      for(const id of active.keys()) if(!desired.has(id)) remove(id);
      const key=tileId(x,z,city.tileSize);
      if (!active.has(key)) {
        const tile=await load(key);
        if(!tile) throw new Error("The selected Chennai neighborhood could not be loaded.");
        create(key,tile);
      }
      dispatch();
    },
    update(x:number,z:number) {
      const key=tileId(x,z,city.tileSize);
      if(key!==center) {
        center=key;
        desired=new Set(wanted(x,z));
        for(const id of active.keys()) if(!desired.has(id)) {
          const [ix,iz]=id.split("_").map(Number);
          const size=city.tileSize;
          if(Math.abs(Math.floor(x/size)-ix)>2||Math.abs(Math.floor(z/size)-iz)>2) remove(id);
        }
        for(const [id,resolve] of pending) if(!desired.has(id)) {
          worker.postMessage({kind:"cancel",id});
          pending.delete(id);
          resolve(null);
        }
      }
      const next=queue.shift();
      if(next && desired.has(next.id)) create(next.id,next.tile);
      dispatch();
    },
    ready(x:number,z:number) {
      const id=tileId(x,z,city.tileSize);
      const [left,top,right,bottom]=city.bounds;
      return x>left && z>top && x<right && z<bottom && (!index.has(id)||active.has(id)) && view.isLand(x,z);
    },
    elevation(x:number,z:number,current:number) {
      const size=city.tileSize;
      const ix=Math.floor(x/size),iz=Math.floor(z/size);
      let best=Infinity, elevation=0;
      for(let rz=iz-1;rz<=iz+1;rz++) for(let rx=ix-1;rx<=ix+1;rx++) {
        const entry=active.get(`${rx}_${rz}`);
        if(!entry) continue;
        for(const [ax,az,bx,bz,width,, ,bridge,ay,by] of entry.tile[0]) {
          if(!bridge||x<Math.min(ax,bx)-width||x>Math.max(ax,bx)+width||z<Math.min(az,bz)-width||z>Math.max(az,bz)+width) continue;
          const dx=bx-ax,dz=bz-az,length=dx*dx+dz*dz;
          if(!length) continue;
          const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/length));
          const candidate=ay+(by-ay)*t;
          const distance=Math.hypot(x-(ax+t*dx),z-(az+t*dz));
          if(distance>width/2+0.8 || Math.abs(candidate-current)>0.9) continue;
          const score=distance+Math.abs(candidate-current)*5;
          if(score<best) {best=score;elevation=candidate;}
        }
      }
      return elevation;
    },
    roads() {
      if(roadsRevision!==rev) {
        roadsRevision=rev;
        visibleRoads=[];
        for(const {tile} of active.values()) visibleRoads.push(...tile[0]);
      }
      return visibleRoads;
    },
    get revision() { return rev; },
    get count() { return active.size; },
    dispose,
  };
}
