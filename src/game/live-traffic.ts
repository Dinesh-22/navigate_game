import proj4 from "proj4";
import type { City, Point, Road } from "../world/chennai";

const UTM = "+proj=utm +zone=44 +ellps=WGS84 +units=m +no_defs";
const projection = proj4("WGS84",UTM);
const REFRESH = 90_000;
const MAX_AGE = 45*60_000;
type Feed = {updated: number;segments: {kph:number;coordinates:Point[]}[]};
export type Observation = {kph:number;coords:Point[]};

function relayUrl(x:number,z:number,city:City) {
  const configured = process.env.NEXT_PUBLIC_CHENNAI_TRAFFIC_URL;
  const localhost = ["localhost","127.0.0.1"].includes(window.location.hostname);
  if (!configured && !localhost) return;
  const url = new URL(configured ?? "http://127.0.0.1:4317/traffic");
  const [lon,lat] = projection.inverse([city.origin[0]+x,city.origin[1]-z]);
  url.searchParams.set("lat",lat.toFixed(5));
  url.searchParams.set("lon",lon.toFixed(5));
  return url;
}

export function createLiveTraffic(city:City, signal:AbortSignal) {
  let requested = 0;
  let updated = 0;
  let observations: Observation[] = [];
  let speeds = new WeakMap<Road,number>();
  let version = 0;
  let status: "simulated"|"live"|"unavailable" = "simulated";

  async function refresh(x:number,z:number) {
    if(signal.aborted || Date.now()-requested<REFRESH) return;
    const url=relayUrl(x,z,city);
    if(!url) return;
    requested=Date.now();
    try {
      const response=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(9000)])});
      if(!response.ok) throw new Error("Traffic feed unavailable");
      const data=await response.json() as Feed;
      const at=data.updated*1000;
      if(!Number.isFinite(at) || Date.now()-at>MAX_AGE || !Array.isArray(data.segments)) throw new Error("Traffic observations are stale");
      observations=data.segments.filter(row=>row.kph>0 && Array.isArray(row.coordinates)).map(row=>({
        kph:row.kph,
        coords:row.coordinates.filter(([lon,lat])=>Number.isFinite(lon)&&Number.isFinite(lat)).map(([lon,lat])=>{
          const [e,n]=projection.forward([lon,lat]);
          return [e-city.origin[0],city.origin[1]-n];
        }),
      }));
      updated=at;
      speeds=new WeakMap();
      version++;
      status=observations.length ? "live" : "unavailable";
    } catch {
      if(!signal.aborted && (!updated||Date.now()-updated>MAX_AGE)) status="unavailable";
    }
  }

  function speed(road:Road) {
    const fallback=road[5]<=2 ? 39 : road[5]<=4 ? 30 : 22;
    if(!updated||Date.now()-updated>MAX_AGE) return fallback;
    const cached=speeds.get(road);
    if(cached!==undefined) return cached;
    const [x,z,nx,nz]=road;
    const mx=(x+nx)/2,mz=(z+nz)/2,dx=nx-x,dz=nz-z,length=Math.hypot(dx,dz);
    let closest=28**2;
    let kph=fallback;
    for(const {coords,kph:observed} of observations) {
      for(let i=1;i<coords.length;i++) {
        const [ax,az]=coords[i-1], [bx,bz]=coords[i];
        if(mx<Math.min(ax,bx)-28||mx>Math.max(ax,bx)+28||mz<Math.min(az,bz)-28||mz>Math.max(az,bz)+28) continue;
        const vx=bx-ax,vz=bz-az, squared=vx*vx+vz*vz;
        if(!squared || Math.abs(vx*dx+vz*dz)<Math.sqrt(squared)*length*0.74) continue;
        const fraction=Math.max(0,Math.min(1,((mx-ax)*vx+(mz-az)*vz)/squared));
        const distance=(ax+vx*fraction-mx)**2+(az+vz*fraction-mz)**2;
        if(distance<closest) {closest=distance;kph=observed;}
      }
    }
    speeds.set(road,kph);
    return kph;
  }
  return {
    refresh, speed,
    get version() {return version;},
    coverage() { return updated && Date.now()-updated<=MAX_AGE ? observations : []; },
    label() {return updated && Date.now()-updated<=MAX_AGE ? status : status==="live" ? "unavailable" : status;},
  };
}
