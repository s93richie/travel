"use client";

import { useEffect, useRef, useState } from "react";
import { LocateFixed, Minus, Plus } from "lucide-react";

type Point = {id:string;label:string;lat:number;lon:number;number:number};
const tileSize = 256;
const project = (lat:number,lon:number) => {
  const rad = lat*Math.PI/180;
  return {x:(lon+180)/360,y:(1-Math.asinh(Math.tan(rad))/Math.PI)/2};
};

export default function TripMap({points,selected,onSelect,focus=false,onOverview}:{points:Point[];selected:string;onSelect:(id:string)=>void;focus?:boolean;onOverview?:()=>void}) {
  const ref = useRef<HTMLDivElement>(null);
  const [size,setSize] = useState({w:0,h:0});
  const [camera,setCamera] = useState<{x:number;y:number;z:number}|null>(null);
  const drag = useRef<{x:number;y:number;cx:number;cy:number}|null>(null);
  const [unavailable,setUnavailable] = useState(false);

  useEffect(()=>{
    const element=ref.current;
    if(!element)return;
    const observer=new ResizeObserver(([entry])=>setSize({w:entry.contentRect.width,h:entry.contentRect.height}));
    observer.observe(element);
    return ()=>observer.disconnect();
  },[]);

  const markers=points.map(p=>({...p,...project(p.lat,p.lon)}));
  const active=markers.find(p=>p.id===selected)??markers[0];
  const xValues=markers.map(p=>p.x), yValues=markers.map(p=>p.y);
  const minX=Math.min(...xValues),maxX=Math.max(...xValues),minY=Math.min(...yValues),maxY=Math.max(...yValues);
  const fit=Math.min((size.w-54)/(Math.max(1e-8,maxX-minX)*tileSize),(size.h-45)/(Math.max(1e-8,maxY-minY)*tileSize));
  const overview={x:(minX+maxX)/2,y:(minY+maxY)/2,z:Math.min(14,Math.max(2,Math.floor(Math.log2(Math.max(4,fit)))))};
  const frame=camera??(focus&&active?{x:active.x,y:active.y,z:16}:overview);
  const edge=2**frame.z;
  const scale=edge*tileSize;
  const left=frame.x*scale-size.w/2,top=frame.y*scale-size.h/2;
  const tiles:{x:number;y:number;wrap:number}[]=[];
  if(size.w&&size.h) {
    for(let y=Math.max(0,Math.floor(top/tileSize));y<Math.min(edge,Math.ceil((top+size.h)/tileSize));y++){
      for(let x=Math.floor(left/tileSize);x<Math.ceil((left+size.w)/tileSize);x++){
        tiles.push({x,y,wrap:((x%edge)+edge)%edge});
      }
    }
  }
  const zoom=(delta:number)=>setCamera({...frame,z:Math.min(18,Math.max(2,frame.z+delta))});
  return <div ref={ref} className="raster-map" role="region" aria-label="行程地圖" onPointerDown={e=>{
    if(e.button!==0||(e.target as Element).closest("button,a"))return;
    drag.current={x:e.clientX,y:e.clientY,cx:frame.x,cy:frame.y};
    e.currentTarget.setPointerCapture(e.pointerId);
  }} onPointerMove={e=>{
    const d=drag.current;
    if(d)setCamera({...frame,x:((d.cx-(e.clientX-d.x)/scale)%1+1)%1,y:Math.min(1,Math.max(0,d.cy-(e.clientY-d.y)/scale))});
  }} onLostPointerCapture={()=>{drag.current=null;}}>
    {tiles.map(t=><img key={frame.z+"/"+t.x+"/"+t.y} alt="" draggable={false} width={tileSize} height={tileSize}
      style={{left:t.x*tileSize-left,top:t.y*tileSize-top}}
      onError={()=>setUnavailable(true)} onLoad={()=>setUnavailable(false)}
      src={"https://tile.openstreetmap.org/"+frame.z+"/"+t.wrap+"/"+t.y+".png"}/>)}
    {markers.map(p=>{
      const x=(p.x+Math.round(frame.x-p.x))*scale-left, y=p.y*scale-top;
      if(x<0||x>size.w||y<0||y>size.h)return null;
      return <button key={p.id} className={"map-marker"+(p.id===active?.id?" selected":"")} style={{left:x,top:y}} onClick={()=>onSelect(p.id)} aria-label={p.label} aria-pressed={p.id===active?.id} title={p.label}>{p.number}</button>;
    })}
    <div className="map-controls"><button onClick={()=>zoom(1)} disabled={frame.z>=18} aria-label="放大地圖"><Plus size={15}/></button><button onClick={()=>zoom(-1)} disabled={frame.z<=2} aria-label="縮小地圖"><Minus size={15}/></button><button onClick={()=>{setCamera(null);onOverview?.();}} aria-label="顯示所有景點"><LocateFixed size={15}/></button></div>
    {unavailable&&<span className="tile-error">部分地圖圖層載入失敗</span>}
    <a className="map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
  </div>;
}
