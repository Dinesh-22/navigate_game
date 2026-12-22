"use client";

import { useEffect, useRef, useState } from "react";
import type { Observation } from "../game/live-traffic";
import type { Telemetry } from "../game/engine";
import { CITY_URL, type City, type Point, type Road } from "../world/chennai";
import { routeCue, type Route } from "../world/navigation";

type Position = Pick<Telemetry,"x"|"z"|"heading">;
type View = { x:number;z:number;scale:number };
type MapProps = { coverage?:Observation[]; status?:string; city:City; position:Position; target?:Point; route?:Route; select: (point:Point)=>void; close:()=>void };

function drawRoute(ctx:CanvasRenderingContext2D, points:Point[], project:(x:number,z:number)=>Point, width:number) {
  if(points.length<2) return;
  ctx.beginPath();
  points.forEach(([x,z],i)=>{
    const [px,pz]=project(x,z);
    if(i) ctx.lineTo(px,pz);
    else ctx.moveTo(px,pz);
  });
  ctx.lineJoin="round";
  ctx.lineCap="round";
  ctx.strokeStyle="#141f24";
  ctx.lineWidth=width+2;
  ctx.stroke();
  ctx.lineWidth=width;
  ctx.strokeStyle="#ffbd79";
  ctx.stroke();
}

function player(ctx:CanvasRenderingContext2D, x:number,y:number, heading:number,size:number) {
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(heading*Math.PI/180);
  ctx.beginPath();
  ctx.moveTo(0,-size);
  ctx.lineTo(size*0.65,size*0.72);
  ctx.lineTo(0,size*0.35);
  ctx.lineTo(-size*0.65,size*0.72);
  ctx.closePath();
  ctx.lineWidth=2.5;
  ctx.strokeStyle="#102129";
  ctx.stroke();
  ctx.fillStyle="#fff1d8";
  ctx.fill();
  ctx.restore();
}

function useBasemap() {
  const [image,setImage]=useState<HTMLImageElement>();
  useEffect(()=>{
    const next=new Image();
    let canceled=false;
    next.onload=()=>{if(!canceled)setImage(next);};
    next.src=`${CITY_URL}map.webp`;
    return ()=>{canceled=true;};
  },[]);
  return image;
}

export function MiniMap({city, position, route, target, roads, open}: Omit<MapProps,"select"|"close"> & {roads:()=>Road[];open:()=>void}) {
  const canvas=useRef<HTMLCanvasElement>(null);
  const image=useBasemap();
  useEffect(()=>{
    const display=canvas.current;
    const ctx=display?.getContext("2d");
    if(!ctx||!display) return;
    const w=display.width,h=display.height;
    const scale=0.58;
    const project=(x:number,z:number):Point=>[(x-position.x)*scale+w/2,(z-position.z)*scale+h/2];
    ctx.fillStyle="#24383e";
    ctx.fillRect(0,0,w,h);
    if(image) {
      const [l,t,r,b]=city.bounds;
      const [x,y]=project(l,t);
      ctx.drawImage(image,x,y,(r-l)*scale,(b-t)*scale);
    }
    for(const [x,z,nx,nz,,kind] of roads()) {
      const [px,py]=project(x,z), [qx,qy]=project(nx,nz);
      if((px<0&&qx<0)||(px>w&&qx>w)||(py<0&&qy<0)||(py>h&&qy>h)) continue;
      ctx.strokeStyle=kind<=3?"#9fa79a":"#707d7b";
      ctx.lineWidth=kind<=3?2.3:1.2;
      ctx.beginPath();
      ctx.moveTo(px,py);
      ctx.lineTo(qx,qy);
      ctx.stroke();
    }
    if(route) drawRoute(ctx,route.points,project,4.4);
    if(target) {
      const [x,y]=project(...target);
      ctx.fillStyle="#ffbd79";
      ctx.fillRect(x-3,y-3,6,6);
    }
    player(ctx,w/2,h/2,position.heading,10);
    ctx.font="bold 12px monospace";
    ctx.fillStyle="#f4e4cd";
    ctx.fillText("N",10,17);
  },[city,image,position,route,target,roads]);

  const cue=route && routeCue(route.points,[position.x,position.z]);
  return <button className="mini-map" onClick={open} aria-label="Open Chennai city map">
    <canvas ref={canvas} width={276} height={170} aria-hidden="true"/>
    <span><strong>{cue ? `${cue.symbol} ${cue.text}` : "CHENNAI"}</strong><small>{cue ? (cue.metres>=1000 ? `${(cue.metres/1000).toFixed(1)} km` : `${Math.round(cue.metres/10)*10} m`) : "MAP  M"}</small></span>
  </button>;
}

export function CityMap({city,position,target,route,coverage,status,select,close}: MapProps) {
  const canvas=useRef<HTMLCanvasElement>(null);
  const dialog=useRef<HTMLDivElement>(null);
  const image=useBasemap();
  const [ready,setReady]=useState(false);
  const [showTraffic,setShowTraffic]=useState(true);
  const [size,setSize]=useState({width:1,height:1});
  const [view,setView]=useState<View>({x:0,z:0,scale:0});
  const gesture=useRef<{x:number;y:number;startX:number;startY:number;drag:boolean}|undefined>(undefined);

  const [left,top,right,bottom]=city.bounds;
  const min=Math.min(size.width/(right-left),size.height/(bottom-top))*0.91;
  const scale=view.scale||min;
  const x=view.scale?view.x:(left+right)/2,z=view.scale?view.z:(top+bottom)/2;

  useEffect(()=>{
    dialog.current?.focus();
    const element=canvas.current;
    if(!element) return;
    const observer=new ResizeObserver(()=>{
      const width=Math.max(1,Math.round(element.clientWidth));
      const height=Math.max(1,Math.round(element.clientHeight));
      setSize({width,height});
    });
    observer.observe(element);
    return ()=>observer.disconnect();
  },[]);

  useEffect(()=>{
    const context=canvas.current?.getContext("2d");
    if(!context) return;
    const {width,height}=size;
    const [l,t]=[(left-x)*scale+width/2,(top-z)*scale+height/2];
    context.fillStyle="#15282f";
    context.fillRect(0,0,width,height);
    if(image) {
      context.drawImage(image,l,t,(right-left)*scale,(bottom-top)*scale);
    }
    const toPixel=(px:number,pz:number):Point=>[(px-x)*scale+width/2,(pz-z)*scale+height/2];
    if(showTraffic && coverage?.length) {
      context.lineWidth=1.6;
      for(const {kph,coords} of coverage) {
        context.beginPath();
        coords.forEach(([x,z],i)=>{
          const [px,py]=toPixel(x,z);
          if(i) context.lineTo(px,py);
          else context.moveTo(px,py);
        });
        context.strokeStyle=kph<13?"#dc715e":kph<23?"#dcb379":"#71ac98";
        context.stroke();
      }
    }
    if(route) drawRoute(context,route.points,toPixel,4);
    context.font="600 12px Arial";
    for(const zone of city.spawns) {
      const [px,py]=toPixel(zone.x,zone.z);
      context.fillStyle="#b9d4c8";
      context.strokeStyle="#14262c";
      context.lineWidth=3;
      context.beginPath();
      context.arc(px,py,4,0,Math.PI*2);
      context.stroke();
      context.fill();
      context.strokeText(zone.name,px+7,py-5);
      context.fillText(zone.name,px+7,py-5);
    }
    if(target) {
      const [px,py]=toPixel(...target);
      context.beginPath();
      context.arc(px,py,7,0,Math.PI*2);
      context.fillStyle="#ffbd79";
      context.fill();
    }
    player(context,...toPixel(position.x,position.z),position.heading,12);
  },[image,city.spawns,size,left,top,right,bottom,x,z,position,route,scale,target,coverage,showTraffic]);

  function zoom(factor:number) {
    setView({x,z,scale:Math.min(0.55,Math.max(min,scale*factor))});
  }

  return <div className="map-backdrop" role="presentation">
    <section className="city-map" ref={dialog} role="dialog" aria-modal="true" aria-labelledby="city-map-title" tabIndex={-1}
      onKeyDown={event=>{
        if(event.key==="Escape"||event.code==="KeyM") {event.preventDefault();close();}
        if(event.key!=="Tab") return;
        const controls=event.currentTarget.querySelectorAll<HTMLElement>("button, select, a");
        const first=controls[0],last=controls[controls.length-1];
        if(event.shiftKey&&document.activeElement===first) {event.preventDefault();last.focus();}
        if(!event.shiftKey&&document.activeElement===last) {event.preventDefault();first.focus();}
      }}>
      <header>
        <div><h2 id="city-map-title">Chennai</h2><p>City map and navigation</p></div>
        <button className="quiet-button" onClick={close}>Close <span aria-hidden="true">×</span></button>
      </header>
      <div className="city-map-view">
        <canvas ref={canvas} aria-label="Citywide street map. Click to set a destination." width={size.width} height={size.height}
          onPointerDown={event=>{
            event.currentTarget.setPointerCapture(event.pointerId);
            gesture.current={x:event.clientX,y:event.clientY,startX:x,startY:z,drag:false};
            setReady(true);
          }} onPointerMove={event=>{
            const moving=gesture.current;
            if(!moving) return;
            const dx=event.clientX-moving.x,dz=event.clientY-moving.y;
            if(Math.hypot(dx,dz)>5) moving.drag=true;
            if(moving.drag) setView({x:moving.startX-dx/scale,z:moving.startY-dz/scale,scale});
          }} onPointerCancel={()=>{gesture.current=undefined;setReady(false);}} onPointerUp={event=>{
            const rect=event.currentTarget.getBoundingClientRect();
            if(gesture.current&&!gesture.current.drag) {
              select([x+(event.clientX-rect.left-size.width/2)/scale,z+(event.clientY-rect.top-size.height/2)/scale]);
            }
            gesture.current=undefined;
            setReady(false);
          }} data-dragging={ready}/>
        <aside className="map-controls">
          <button className="quiet-button" aria-label="Zoom in" onClick={()=>zoom(1.5)}>+</button>
          <button className="quiet-button" aria-label="Zoom out" onClick={()=>zoom(1/1.5)}>−</button>
          <button className="quiet-button" onClick={()=>setView({x:position.x,z:position.z,scale:0.31})}>My location</button>
          <button className="quiet-button" onClick={()=>setView({x:0,z:0,scale:0})}>Entire city</button>
          {Boolean(coverage?.length) && <button className="quiet-button" aria-pressed={showTraffic} onClick={()=>setShowTraffic(!showTraffic)}>MTC speeds</button>}
        </aside>
        <div className="map-north" aria-hidden="true">↑ N</div>
      </div>
      <footer>
        <label>Destination <select value="" onChange={event=>{
          const zone=city.spawns.find(entry=>entry.id===event.target.value);
          if(zone) select([zone.x,zone.z]);
        }}>
          <option value="">Choose a neighborhood</option>
          {city.spawns.map(zone=><option key={zone.id} value={zone.id}>{zone.name}</option>)}
        </select></label>
        <span className="map-route-summary" role="status">{status || (route ? `Route · ${(route.metres/1000).toFixed(1)} km` : "")}</span>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
      </footer>
    </section>
  </div>;
}
