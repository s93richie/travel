"use client";

import { BusFront, CarFront, Footprints, Plane, Plus, Ship, TrainFront, Trash2 } from "lucide-react";
import { useState } from "react";
import { transportModes } from "@/lib/trip";
import type { Activity } from "@/lib/trip";

type Leg = NonNullable<Activity["legs"]>[number];
const icons = {步行:Footprints,電車:TrainFront,公車:BusFront,自駕:CarFront,計程車:CarFront,飛機:Plane,船:Ship,其他:null};
const minutesOf = (time:string)=>Number(time.slice(0,2))*60+Number(time.slice(3));
const clock = (minutes:number)=>String(Math.floor(minutes/60)).padStart(2,"0")+":"+String(minutes%60).padStart(2,"0");

export function durationLabel(start:string,end:string) {
  const minutes=minutesOf(end)-minutesOf(start);
  const hours=Math.floor(minutes/60), rest=minutes%60;
  return (hours?hours+" 小時":"")+(rest?(hours?" ":"")+rest+" 分鐘":"");
}

export function TravelLegs({legs,compact=false}:{legs:Leg[];compact?:boolean}) {
  return <span className={"travel-legs"+(compact?" compact":"")} aria-label={legs.map(leg=>leg.mode+" "+leg.minutes+" 分鐘").join("，")}>
    {legs.map((leg,i)=>{
      const Icon=icons[leg.mode];
      return <span key={i} className="travel-leg" title={leg.mode}>
        {i>0&&<span className="leg-arrow" aria-hidden="true">→</span>}
        {Icon&&<Icon size={compact?11:15} aria-hidden="true"/>}
        {!compact||!Icon?leg.mode+" ":""}{leg.minutes}{compact?" 分":" 分鐘"}
      </span>;
    })}
  </span>;
}

export function LegFields({initial}:{initial:Leg[]}) {
  const [keys,setKeys] = useState(()=>initial.map((_,i)=>i));
  const [nextKey,setNextKey] = useState(initial.length);
  return <details open={initial.length>0} className="leg-fields">
    <summary>交通分段（選填）</summary>
    <p className="form-intro">可依序記錄步行、搭車等各段所需時間。</p>
    {keys.map((key,i)=><div className="leg-field" key={key}>
      <label>第 {i+1} 段方式<select name="legMode" defaultValue={initial[key]?.mode??"步行"}>{transportModes.map(mode=><option key={mode}>{mode}</option>)}</select></label>
      <label>分鐘<input type="number" name="legMinutes" min={1} max={1440} step={1} required defaultValue={initial[key]?.minutes??5}/></label>
      <button className="icon-btn" type="button" aria-label={"移除第 "+(i+1)+" 段"} onClick={()=>setKeys(keys.filter(x=>x!==key))}><Trash2 size={15}/></button>
    </div>)}
    {keys.length<12&&<button className="btn" type="button" onClick={()=>{setKeys([...keys,nextKey]);setNextKey(nextKey+1);}}><Plus size={14}/> 新增交通分段</button>}
  </details>;
}

export function DayScale({items,selected,onSelect,colorFor}:{items:Activity[];selected:string|null;onSelect:(id:string)=>void;colorFor:(item:Activity)=>string}) {
  const first=Math.floor(Math.min(...items.map(item=>minutesOf(item.time)))/60)*60;
  const last=Math.min(1440,Math.ceil(Math.max(...items.map(item=>minutesOf(item.end)))/60)*60);
  const span=Math.max(60,last-first);
  const step=span>720?120:60;
  const marks=Array.from({length:Math.floor(span/step)+1},(_,i)=>first+i*step);
  return <aside className="day-scale" aria-label="單日時段總覽" style={{height:Math.min(490,Math.max(208,span/2.35))}}>
    <div className="scale-track">
      {marks.map(time=><span className="scale-hour" key={time} style={{top:(time-first)*100/span+"%"}}>{clock(time)}</span>)}
      {items.map(item=><button key={item.id} className={"scale-block "+colorFor(item)} style={{top:(minutesOf(item.time)-first)*100/span+"%",height:(minutesOf(item.end)-minutesOf(item.time))*100/span+"%"}} aria-label={item.time+" "+item.title} aria-pressed={selected===item.id} title={item.title} onClick={()=>onSelect(item.id)}/>)}
    </div>
  </aside>;
}
