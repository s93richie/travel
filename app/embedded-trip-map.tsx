"use client";

import { useEffect, useState } from "react";
import GoogleTripMap from "./google-trip-map";
import type { MapPoint } from "./google-trip-map";
import TripMap from "./trip-map";

let configRequest:Promise<string|null>|null=null;

function browserMapKey() {
  if(!configRequest)configRequest=fetch("/api/map-config",{cache:"no-store"}).then(async response=>{
    if(!response.ok){configRequest=null;return null;}
    const config=await response.json() as {key?:string|null};
    return config.key??null;
  }).catch(()=>{configRequest=null;return null;});
  return configRequest;
}

export default function EmbeddedTripMap({points,selected,focus,onSelect,onOverview,day}:{
  points:MapPoint[];selected:string;focus:boolean;day:string;onSelect:(id:string)=>void;onOverview:()=>void;
}) {
  const [key,setKey]=useState<string|null|undefined>(undefined);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    let live=true;
    void browserMapKey().then(value=>{if(live)setKey(value);});
    return ()=>{live=false;};
  },[]);
  if(key===undefined)return <div className="map-empty" role="status">載入地圖…</div>;
  if(key&&!failed)return <GoogleTripMap browserKey={key} points={points} selected={selected} focus={focus} onSelect={onSelect} onFailure={()=>setFailed(true)}/>;
  return <>
    {failed&&<p className="map-fallback">Google Maps 暫時無法載入，已切回 OpenStreetMap。</p>}
    <TripMap key={day+":"+(focus?selected:"day")} points={points} selected={selected} focus={focus} onSelect={onSelect} onOverview={onOverview}/>
  </>;
}
