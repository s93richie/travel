"use client";

import { Plane,Plus,Trash2 } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import type { Flight } from "@/lib/trip";

const shortDate=(value:string)=>value.slice(5).replace("-","/");

export function FlightSummary({flights}:{flights:Flight[]}) {
  if(!flights.length)return null;
  const ordered=[...flights].sort((a,b)=>(a.departureDate+a.departureTime).localeCompare(b.departureDate+b.departureTime));
  return <ul className="flight-summary" aria-label="航班起降時間（各地當地時間）">
    {ordered.map(flight=><li key={flight.id}>
      <Plane size={14} aria-hidden="true"/>
      {flight.number&&<strong>{flight.number}</strong>}
      <span>{shortDate(flight.departureDate)} {flight.origin} {flight.departureTime} → {flight.arrivalDate!==flight.departureDate&&shortDate(flight.arrivalDate)+" "}{flight.destination} {flight.arrivalTime}</span>
    </li>)}
  </ul>;
}

export function FlightSettings({initial,startDate,saving,error,onSave}:{
  initial:Flight[];startDate:string;saving:boolean;error:string;onSave:(flights:Flight[])=>void;
}) {
  const [flights,setFlights]=useState(initial);
  const [dirty,setDirty]=useState(false);

  function add() {
    setFlights(current=>[...current,{
      id:crypto.randomUUID(),number:"",origin:"",destination:"",
      departureDate:startDate,departureTime:"",arrivalDate:startDate,arrivalTime:"",
    }]);
    setDirty(true);
  }

  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    onSave(flights.map(({id})=>{
      const value=(field:string)=>String(form.get(id+"-"+field)??"");
      return {
        id,number:value("number"),origin:value("origin"),destination:value("destination"),
        departureDate:value("departureDate"),departureTime:value("departureTime"),
        arrivalDate:value("arrivalDate"),arrivalTime:value("arrivalTime"),
      };
    }));
  }

  return <form className="form" onSubmit={submit} onChange={()=>setDirty(true)}>
    <p className="form-intro">依機票填寫出發與抵達地的當地時間。跨日請填寫實際抵達日期。</p>
    {flights.map((flight,index)=><fieldset className="flight-fields" key={flight.id} disabled={saving}>
      <legend>第 {index+1} 段</legend>
      <div className="flight-form-top">
        <label>航班編號<input name={flight.id+"-number"} maxLength={12} placeholder="例如 BR132" defaultValue={flight.number}/></label>
        <button type="button" className="btn danger" aria-label={"移除第 "+(index+1)+" 段航班"} onClick={()=>{
          setFlights(current=>current.filter(item=>item.id!==flight.id));
          setDirty(true);
        }}><Trash2 size={16}/> 移除</button>
      </div>
      <div className="form-grid">
        <label>出發機場<input name={flight.id+"-origin"} required pattern="[A-Za-z]{3}" maxLength={3} placeholder="TPE" autoCapitalize="characters" defaultValue={flight.origin}/></label>
        <label>抵達機場<input name={flight.id+"-destination"} required pattern="[A-Za-z]{3}" maxLength={3} placeholder="KIX" autoCapitalize="characters" defaultValue={flight.destination}/></label>
        <label>起飛日期<input type="date" name={flight.id+"-departureDate"} required defaultValue={flight.departureDate}/></label>
        <label>起飛時間<input type="time" name={flight.id+"-departureTime"} required defaultValue={flight.departureTime}/></label>
        <label>抵達日期<input type="date" name={flight.id+"-arrivalDate"} required defaultValue={flight.arrivalDate}/></label>
        <label>抵達時間<input type="time" name={flight.id+"-arrivalTime"} required defaultValue={flight.arrivalTime}/></label>
      </div>
    </fieldset>)}
    {error&&<p className="error" role="alert">{error}</p>}
    <div className="form-actions">
      <button type="button" className="btn" disabled={saving||flights.length>=20} onClick={add}><Plus size={16}/> 新增航班</button>
      <button type="submit" className="btn primary" disabled={saving||!dirty}>{saving?"儲存中…":"儲存航班"}</button>
    </div>
  </form>;
}
