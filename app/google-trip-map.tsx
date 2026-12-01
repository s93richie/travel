"use client";

import { useEffect, useRef, useState } from "react";

export type MapPoint = {id:string;label:string;lat:number;lon:number;number:number};
type Position = {lat:number;lng:number};
type Listener = {remove():void};
type Feature = {getId():string|number|undefined};
type DataLayer = {
  add(input:{id:string;geometry:Position}):Feature;
  forEach(fn:(feature:Feature)=>void):void;
  remove(feature:Feature):void;
  setStyle(fn:(feature:Feature)=>{title?:string;icon?:{url:string;anchor:unknown};zIndex:number}):void;
  addListener(name:"click",fn:(event:{feature:Feature})=>void):Listener;
};
type Bounds = {extend(position:Position):Bounds};
type MapInstance = {
  data:DataLayer;
  setCenter(position:Position):void;
  setZoom(zoom:number):void;
  fitBounds(bounds:Bounds,padding:number):void;
};
type GoogleMaps = {
  Map:new (element:HTMLElement,options:{center:Position;zoom:number;mapTypeControl:boolean;streetViewControl:boolean;gestureHandling:"cooperative";fullscreenControl:boolean})=>MapInstance;
  LatLngBounds:new ()=>Bounds;
  Point:new (x:number,y:number)=>unknown;
};
type GoogleWindow = Window & {
  google?:{maps:GoogleMaps};
  tabiGoogleMapsReady?:()=>void;
  gm_authFailure?:()=>void;
};

const authFailureEvent="tabi:google-maps-auth-failure";
let googleMapsLoad:Promise<GoogleMaps>|null=null;
let authFailed=false;

function loadGoogleMaps(key:string) {
  if(googleMapsLoad)return googleMapsLoad;
  googleMapsLoad=new Promise<GoogleMaps>((resolve,reject)=>{
    const host=window as GoogleWindow;
    const script=document.createElement("script");
    const timeout=window.setTimeout(fail,15000);

    function fail(){
      clearTimeout(timeout);
      delete host.tabiGoogleMapsReady;
      reject(new Error("Google Maps 無法載入"));
    }

    host.gm_authFailure=()=>{
      authFailed=true;
      fail();
      window.dispatchEvent(new Event(authFailureEvent));
    };
    host.tabiGoogleMapsReady=()=>{
      clearTimeout(timeout);
      delete host.tabiGoogleMapsReady;
      const maps=host.google?.maps;
      if(maps?.Map)resolve(maps);
      else fail();
    };
    const params=new URLSearchParams({key,v:"quarterly",loading:"async",callback:"tabiGoogleMapsReady",language:"zh-TW",auth_referrer_policy:"origin"});
    script.src="https://maps.googleapis.com/maps/api/js?"+params.toString();
    script.async=true;
    script.referrerPolicy="strict-origin-when-cross-origin";
    script.onerror=fail;
    document.querySelector("head")?.appendChild(script);
  });
  return googleMapsLoad;
}

const position=(point:MapPoint):Position=>({lat:point.lat,lng:point.lon});

function pinImage(point:MapPoint,active:boolean) {
  const canvas=document.createElement("canvas");
  canvas.width=28;canvas.height=28;
  const ctx=canvas.getContext("2d");
  if(!ctx)return undefined;
  ctx.beginPath();ctx.arc(14,14,12,0,Math.PI*2);
  ctx.fillStyle=active?"#994632":"#466441";
  ctx.fill();
  ctx.strokeStyle="#ffffff";ctx.lineWidth=2;ctx.stroke();
  ctx.fillStyle="#ffffff";ctx.font="bold 12px system-ui";
  ctx.textAlign="center";ctx.textBaseline="middle";
  ctx.fillText(String(point.number),14,14);
  return canvas.toDataURL("image/png");
}

export default function GoogleTripMap({browserKey,points,selected,focus,onSelect,onFailure}:{
  browserKey:string;points:MapPoint[];selected:string;focus:boolean;onSelect:(id:string)=>void;onFailure:()=>void;
}) {
  const element=useRef<HTMLDivElement>(null);
  const current=useRef({points,onSelect,onFailure});
  current.current={points,onSelect,onFailure};
  const [instance,setInstance]=useState<{map:MapInstance;maps:GoogleMaps}|null>(null);

  useEffect(()=>{
    let live=true;
    let listener:Listener|undefined;
    let map:MapInstance|undefined;
    const failure=()=>{if(live)current.current.onFailure();};
    window.addEventListener(authFailureEvent,failure);
    loadGoogleMaps(browserKey).then(maps=>{
      const first=current.current.points[0];
      if(!live||!element.current||!first)return;
      if(authFailed){failure();return;}
      map=new maps.Map(element.current,{center:position(first),zoom:14,mapTypeControl:false,streetViewControl:false,gestureHandling:"cooperative",fullscreenControl:true});
      listener=map.data.addListener("click",event=>{
        const id=event.feature.getId();
        if(typeof id==="string")current.current.onSelect(id);
      });
      setInstance({map,maps});
    }).catch(failure);
    return ()=>{
      live=false;
      window.removeEventListener(authFailureEvent,failure);
      listener?.remove();
      if(map)map.data.forEach(feature=>map?.data.remove(feature));
    };
  },[browserKey]);

  useEffect(()=>{
    if(!instance||!points.length)return;
    const {map,maps}=instance;
    map.data.forEach(feature=>map.data.remove(feature));
    const icons=new Map(points.map(point=>[point.id,pinImage(point,point.id===selected)]));
    map.data.setStyle(feature=>{
      const id=String(feature.getId());
      const point=points.find(item=>item.id===id);
      const url=icons.get(id);
      return {title:point?.label,icon:url?{url,anchor:new maps.Point(14,14)}:undefined,zIndex:id===selected?2:1};
    });
    const bounds=new maps.LatLngBounds();
    for(const point of points) {
      const geometry=position(point);
      map.data.add({id:point.id,geometry});
      bounds.extend(geometry);
    }
    const active=points.find(point=>point.id===selected)??points[0];
    if(focus||points.every(point=>point.lat===active.lat&&point.lon===active.lon)){
      map.setCenter(position(active));
      map.setZoom(focus?16:14);
    }else map.fitBounds(bounds,22);
  },[instance,points,selected,focus]);

  return <div className="google-trip-frame">
    <div ref={element} className="raster-map google-trip-map" role="region" aria-label="Google Maps 行程地圖"/>
    {!instance&&<span className="map-loading" role="status">載入 Google Maps…</span>}
  </div>;
}
