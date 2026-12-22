import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, type Object3D } from "three/webgpu";
import type { Road } from "../world/chennai";
import { seededRandom } from "./fixture";

type TrafficEdge = { road: Road; ax:number;az:number;bx:number;bz:number;length:number;angle:number;next:TrafficEdge[] };
type Actor = { group:Group; edge?:TrafficEdge; along:number; speed:number; yaw:number; length:number; offset:number };

function node(x:number,z:number) {return `${x},${z}`;}

export function createCityTraffic(parent:Object3D, getSpeed:(road:Road)=>number) {
  const random=seededRandom(73038);
  const geometry=new BoxGeometry();
  const glass=new MeshStandardMaterial({color:0x283b42,metalness:0.12,roughness:0.29});
  const tires=new MeshStandardMaterial({color:0x202322,roughness:0.92});
  const head=new MeshStandardMaterial({color:0xfff2d0,emissive:0xffce80,emissiveIntensity:0.8});
  const tail=new MeshStandardMaterial({color:0xc32a29,emissive:0xd93224,emissiveIntensity:0.65});
  const white=new MeshStandardMaterial({color:0xe5dbc0});
  const sign=new MeshStandardMaterial({color:0xfbc978,emissive:0xf3a321,emissiveIntensity:1.9});
  const wheelGeometry=new BoxGeometry();
  const actors:Actor[]=[];
  const root=new Group();
  parent.add(root);
  const vehicles=[0xe0e1d9,0x405460,0x597d75,0x78382b,0xada6a4];
  const paints=vehicles.map(color=>new MeshStandardMaterial({color,metalness:0.16,roughness:0.41}));
  const bus=new MeshStandardMaterial({color:0x66b3c5,roughness:0.55});
  const auto=new MeshStandardMaterial({color:0xe4aa25,roughness:0.61});
  const accent=new MeshStandardMaterial({color:0x4f51a7});
  const LED=new Color(0xffb677);
  const materials=[glass,tires,head,tail,...paints,bus,auto,accent,white,sign];

  for(let i=0;i<22;i++) {
    const group=new Group();
    const type=i%8;
    const isBus=type===1, isAuto=type===2||type===5, isBike=type===3||type===6;
    const paint=isBus?bus:isAuto?auto:paints[i%paints.length];
    const length=isBus?9.3:isAuto?2.62:isBike?1.8:4.05;
    const width=isBus?2.45:isAuto?1.28:isBike?0.52:1.73;
    const add=(material:MeshStandardMaterial,x:number,y:number,z:number,w:number,h:number,d:number, wheel=false)=>{
      const piece=new Mesh(wheel?wheelGeometry:geometry,material);
      piece.position.set(x,y,z);
      piece.scale.set(w,h,d);
      group.add(piece);
    };
    add(paint,0,isBus?1.08:0.55,0,width,isBus?1.22:0.65,length);
    if(isBike) {
      add(tires,0,0.94,0.24,0.42,0.31,0.62);
      add(paints[(i+2)%paints.length],0,1.29,0.1,0.52,0.57,0.37);
      add(tires,0,1.68,-0.03,0.33,0.32,0.32);
    } else {
      const upper=isBus?2.23:isAuto?1.29:1.08;
      const cabin=isBus?9:isAuto?1.67:2.05;
      add(glass,0,upper,0,width*0.91,isBus?1.16:0.51,cabin);
      add(isAuto?tires:paint,0,upper+(isBus?0.62:0.28),0,width*0.94,0.12,cabin);
      if(isBus) {
        add(accent,0,0.62,0,width+0.015,0.22,length);
        add(white,0,1.63,0,width+0.02,0.08,length);
        add(sign,0,2.52,-length/2-0.011,1.18,0.15,0.055);
        for(let part=-3;part<=3;part++) {
          add(tires,0,2.23,part*1.16,width*0.92+0.03,1.13,0.045);
        }
      }
    }
    for(const side of [-1,1]) {
      if(!isBike) add(head,side*width*0.34,0.58,-length/2,0.26,0.12,0.09);
      add(tail,side*width*0.37,0.57,length/2,0.21,0.14,0.1);
      if (!isBike && !isAuto) {
        for(const end of [-1,1]) add(tires,side*width*0.44,0.31,end*length*0.31,0.24,0.61,isBus?0.91:0.62,true);
      }
    }
    if(isBike||isAuto) add(tires,0,0.29,-length*0.35,0.15,0.57,0.55,true);
    if(isBike) {
      add(tires,0,0.29,length*0.35,0.16,0.57,0.55,true);
      add(head,0,0.79,-length/2,0.25,0.16,0.09);
    }
    if(isAuto) for(const side of [-1,1]) add(tires,side*width*0.42,0.27,length*0.3,0.19,0.54,0.56,true);
    group.visible=false;
    root.add(group);
    actors.push({group,along:0,speed:0,yaw:0,length,offset:isBike?0.82:1});
  }
  let edges:TrafficEdge[]=[];
  let byRoad=new Map<Road,TrafficEdge[]>();
  let revision=0;
  let recent:TrafficEdge[]=[];

  function rebuild(roads:Road[]) {
    byRoad=new Map();
    edges=[];
    const starts=new Map<string,TrafficEdge[]>();
    function add(road:Road,ax:number,az:number,bx:number,bz:number) {
      const length=Math.hypot(bx-ax,bz-az);
      if(length<0.6) return;
      const edge={road,ax,az,bx,bz,length,angle:Math.atan2(-(bx-ax),-(bz-az)),next:[]};
      edges.push(edge);
      const key=node(ax,az);
      const group=starts.get(key)??[];
      group.push(edge);
      starts.set(key,group);
      const variants=byRoad.get(road)??[];
      variants.push(edge);
      byRoad.set(road,variants);
    }
    for(const road of roads) {
      if(road[7] || road[5]>5 || road[4]<4.7) continue;
      add(road,road[0],road[1],road[2],road[3]);
      if(!road[6]) add(road,road[2],road[3],road[0],road[1]);
    }
    for(const edge of edges) edge.next=(starts.get(node(edge.bx,edge.bz))??[])
      .filter(next=>next.road!==edge.road && Math.cos(next.angle-edge.angle)>-0.58 && next.road[5]<6);
    for(const actor of actors) {
      actor.edge=(actor.edge && byRoad.get(actor.edge.road)?.find(edge=>edge.ax===actor.edge?.ax&&edge.az===actor.edge?.az));
    }
    revision++;
    recent=[];
  }
  function seed(x:number,z:number) {
    recent=edges.filter(edge=>{
      const distance=Math.hypot((edge.ax+edge.bx)/2-x,(edge.az+edge.bz)/2-z);
      return distance>24&&distance<125;
    });
  }
  function place(actor:Actor,x:number,z:number) {
    if(!recent.length) return false;
    for(let attempt=0;attempt<6;attempt++) {
      const edge=recent[Math.floor(random()*recent.length)];
      if(!edge || (actor.length>7 && edge.road[5]>4)) continue;
      const along=edge.length*(0.12+random()*0.76);
      if(actors.some(other=>other!==actor&&other.edge===edge&&Math.abs(other.along-along)<9)) continue;
      actor.edge=edge;
      actor.along=along;
      actor.speed=getSpeed(edge.road)/3.6*0.7;
      actor.yaw=edge.angle;
      transform(actor,1);
      if(Math.hypot(actor.group.position.x-x,actor.group.position.z-z)<17) {
        actor.edge=undefined;
        continue;
      }
      return true;
    }
    return false;
  }
  function transform(actor:Actor,amount:number) {
    const edge=actor.edge!;
    const lane=edge.road[4]*(edge.road[6]?0.18:0.25)*actor.offset;
    const dx=(edge.bx-edge.ax)/edge.length,dz=(edge.bz-edge.az)/edge.length;
    const x=edge.ax+dx*actor.along+dz*lane,z=edge.az+dz*actor.along-dx*lane;
    actor.group.position.x+=(x-actor.group.position.x)*amount;
    actor.group.position.z+=(z-actor.group.position.z)*amount;
    const turn=Math.atan2(Math.sin(edge.angle-actor.yaw),Math.cos(edge.angle-actor.yaw));
    actor.yaw+=turn*amount;
    actor.group.rotation.y=actor.yaw;
  }
  let frame=0;
  return {
    rebuild, get revision(){return revision;},
    update(x:number,z:number,dt:number) {
      if(++frame%45===1 || !recent.length) seed(x,z);
      actors.forEach((actor,index)=>{
        if(actor.edge && Math.hypot(actor.group.position.x-x,actor.group.position.z-z)>185) actor.edge=undefined;
        if(!actor.edge) {
          if(frame%22!==index%22 || !place(actor,x,z)) {actor.group.visible=false;return;}
        }
        const edge=actor.edge!;
        let speed=getSpeed(edge.road)/3.6 * (actor.length>7?0.86:1);
        for(const other of actors) if(other!==actor&&other.edge===edge&&other.along>actor.along) {
          speed=Math.min(speed,Math.max(0,(other.along-actor.along-actor.length-2)*1.15));
        }
        if(Math.hypot(actor.group.position.x-x,actor.group.position.z-z)<6) speed=Math.min(speed,1.6);
        actor.speed+=(speed-actor.speed)*Math.min(1,dt*2.8);
        actor.along+=actor.speed*dt;
        if(actor.along>=edge.length) {
          const next=edge.next.toSorted((a,b)=>Math.cos(b.angle-edge.angle)-Math.cos(a.angle-edge.angle));
          actor.edge=next[0] && (next.length>1&&random()<0.19?next[1]:next[0]);
          actor.along-=edge.length;
        }
        if(!actor.edge) {actor.group.visible=false;return;}
        transform(actor,1-Math.exp(-dt*15));
        actor.group.visible=true;
      });
      head.emissive.copy(LED);
    },
    obstructs(x:number,z:number) {
      return actors.some(actor=>actor.group.visible && Math.hypot(actor.group.position.x-x,actor.group.position.z-z)<(actor.length>7?2.6:1.45));
    },
    get count() {return actors.filter(actor=>actor.group.visible).length;},
    dispose() {
      root.removeFromParent();
      geometry.dispose();
      wheelGeometry.dispose();
      for(const material of materials) material.dispose();
    },
  };
}
