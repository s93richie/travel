"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { CSSProperties, FormEvent, ReactNode } from "react";
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpRight, CalendarDays, Check, ChevronLeft, ChevronRight,
  ClipboardList, Clock3, Compass, Footprints, Globe2, Hotel, Map, MapPin, Pencil,
  Plane, Plug, Plus, Settings, Share2, ShoppingBag, TrainFront, Trash2, Upload, Users, Utensils, Wallet, X,
} from "lucide-react";
import { addDays, dayCount, ordered, seed, tripSchema, types } from "@/lib/trip";
import type { Activity, Trip } from "@/lib/trip";
import EmbeddedTripMap from "./embedded-trip-map";
import { googleMapsCoordinates } from "@/lib/google-maps-links";
import ProjectSharing from "./project-sharing";
import ProjectMembers from "./project-members";
import { FlightSettings,FlightSummary } from "./flight-settings";
import { roleLabels } from "@/lib/project-roles";
import type { ProjectRole } from "@/lib/project-roles";
import MapSettings from "./admin/map-settings";
import SplitExpenses, { ExpenseOverview, SplitMembers } from "./split-expenses";
import AppearancePicker, { useAppearance } from "./appearance";
import { DayScale, LegFields, TravelLegs, durationLabel } from "./itinerary-details";

const nav = [
  {id:"timeline",title:"行程時間軸",icon:CalendarDays},
  {id:"week",title:"旅程行事曆",icon:Clock3},
  {id:"map",title:"地圖",icon:Map},
  {id:"check",title:"Checklist",icon:ClipboardList},
  {id:"budget",title:"預算與分帳",icon:Wallet},
] as const;
const kind = {交通:{icon:TrainFront,color:"blue"},美食:{icon:Utensils,color:"peach"},景點:{icon:Compass,color:"green"},購物:{icon:ShoppingBag,color:"purple"},住宿:{icon:Hotel,color:"purple"},其他:{icon:Footprints,color:"gray"}};
const weekDays = ["日","一","二","三","四","五","六"];
const fmtDay = (d: string) => d.slice(5).replace("-","/");
const weekDay = (d: string) => new Date(d+"T00:00:00Z").getUTCDay();
const money = (n: number, c: string) => new Intl.NumberFormat("zh-TW",{style:"currency",currency:c,maximumFractionDigits:c==="JPY"||c==="KRW"?0:2}).format(n);
const google = (p: string) => "https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(p);
const placeQuery = (x: Activity) => x.lat !== null && x.lon !== null ? x.lat+","+x.lon : x.place;
const mapLink = (x: Activity) => x.googleMapsUrl ?? (placeQuery(x)?google(placeQuery(x)):null);
const hasLocation = (x: Activity) => Boolean(x.googleMapsUrl||placeQuery(x));
const mins = (t: string) => Number(t.slice(0,2))*60+Number(t.slice(3));
const uid = () => crypto.randomUUID();
type SavedTrip = {trip:Trip;revision:number};
type TripResponse = SavedTrip & {canWrite?:boolean;role?:ProjectRole;nickname?:string;viewToken?:string|null;editToken?:string|null;memberProjectId?:string};
async function responseData<T>(r:Response):Promise<T> {
  const payload = await r.json();
  if (!r.ok) throw new Error((payload as {error?:string})?.error ?? "請求失敗，請再試一次。");
  return payload as T;
}
const download = (name: string, content: string, type: string) => {
  const url = URL.createObjectURL(new Blob([content],{type}));
  const a = document.createElement("a"); a.href=url; a.download=name; a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
};
function calendarExport(trip: Trip) {
  const esc = (s: string) => s.replaceAll("\\","\\\\").replaceAll("\n","\\n").replaceAll(",","\\,").replaceAll(";","\\;");
  const stamp = new Date().toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");
  const local = (d: string,t: string) => d.replaceAll("-","")+"T"+t.replace(":","")+"00";
  const fold = (line: string) => {
    const encoder = new TextEncoder();
    let out = "", bytes = 0;
    for (const char of line) {
      const size = encoder.encode(char).length;
      if (bytes + size > 75) { out += "\r\n "; bytes = 1; }
      out += char;
      bytes += size;
    }
    return out;
  };
  const lines = ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Tabi//Travel Planner//ZH",...ordered(trip.items).flatMap(x=>[
    "BEGIN:VEVENT","UID:"+encodeURIComponent(x.id)+"@tabi","DTSTAMP:"+stamp,"DTSTART:"+local(x.date,x.time),"DTEND:"+local(x.date,x.end),"SUMMARY:"+esc(x.title),"LOCATION:"+esc(x.place),"DESCRIPTION:"+esc(x.note),...(x.googleMapsUrl?["URL:"+x.googleMapsUrl]:[]),"END:VEVENT",
  ]),"END:VCALENDAR",""];
  download("itinerary.ics",lines.map(fold).join("\r\n"),"text/calendar;charset=utf-8");
}
type Tab = typeof nav[number]["id"];
type Edit = {kind:"activity"; value?: Activity; date?: string; time?:string} | {kind:"check";value?:Trip["checklist"][number]} | {kind:"trip"} | {kind:"flights"} | {kind:"import"} | {kind:"share"} | {kind:"settings"} | {kind:"members"};
const shareResumeKey="tabi.share-resume";
const shareTokenPattern=/^[a-f0-9]{64}$/;

function Modal({title,children,onClose}:{title:string;children:ReactNode;onClose:()=>void}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(()=>{ ref.current?.showModal(); },[]);
  return <dialog ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
    <div className="dialog-inner"><header className="panel-head"><h2>{title}</h2><button className="icon-btn" aria-label="關閉" onClick={onClose}><X size={19}/></button></header>{children}</div>
  </dialog>;
}

function RouteMap({day,items,large=false,preview,onEdit}:{day:string;items:Activity[];large?:boolean;preview:{id:string}|null;onEdit?:(item:Activity)=>void}) {
  const [active,setActive] = useState<string|null>(preview?.id??null);
  const [mode,setMode] = useState<"day"|"spot">(preview?"spot":"day");
  const places = useMemo(()=>items.filter(hasLocation),[items]);
  const selected = items.find(x=>x.id===active) ?? places.find(x=>x.lat!==null) ?? places[0];
  const points=useMemo(()=>places.flatMap((x,i)=>x.lat===null||x.lon===null?[]:[{id:x.id,label:x.place||x.title,lat:x.lat,lon:x.lon,number:i+1}]),[places]);
  const selectedLink=selected?mapLink(selected):null;

  useEffect(()=>{
    setActive(preview?.id??null);
    setMode(preview?"spot":"day");
  },[day,preview]);

  const stops = places.map(placeQuery).filter(Boolean);
  const route = stops.length > 1 ? "https://www.google.com/maps/dir/?"+new URLSearchParams({
    api:"1",origin:stops[0],destination:stops[stops.length-1],...(stops.length>2?{waypoints:stops.slice(1,-1).join("|")}:{}),
  }) : null;
  const focus=mode==="spot";
  function select(id:string) {setActive(id);setMode("spot");}
  return <section className={"panel map-panel"+(large?" large":"")} aria-label="景點地圖">
    <header className="panel-head"><div className="head-label"><span className="head-icon blue"><Map size={18}/></span><h2>景點地圖</h2></div>{route&&<a className="text-link" href={route} target="_blank" rel="noreferrer">查看路線 <ArrowUpRight size={14}/></a>}</header>
    {selected&&<div className="map-toolbar"><div className="small-segments" role="group" aria-label="地圖檢視">
      <button type="button" aria-pressed={!focus} onClick={()=>setMode("day")}>全天總覽</button>
      <button type="button" aria-pressed={focus} onClick={()=>setMode("spot")}>地標預覽</button>
    </div>{focus&&<div className="map-location"><strong>{selected.place||selected.title}</strong>{selectedLink&&<a className="text-link" href={selectedLink} target="_blank" rel="noreferrer">Google Maps <ArrowUpRight size={13}/></a>}{onEdit&&<button type="button" className="icon-btn" aria-label="編輯選取的行程" onClick={()=>onEdit(selected)}><Pencil size={15}/></button>}</div>}</div>}
    {points.length>0&&(!focus||selected?.lat!=null) ? <EmbeddedTripMap day={day} points={points} selected={selected?.id??""} focus={focus} onSelect={select} onOverview={()=>setMode("day")}/> : <div className="map-empty"><MapPin size={22}/>{selected&&hasLocation(selected)?"可在 Google Maps 開啟。站內地圖定位需填寫經緯度。":focus?"這個行程尚未填寫地點。":"當日沒有已設定地點的活動。"}</div>}
    {places.length>0&&<div className="places">{places.map((x,i)=><div className={"place-row"+(focus&&selected?.id===x.id?" active":"")} key={x.id}>
      <button onClick={()=>select(x.id)} title="在地圖選取"><span className="pin-number">{i+1}</span><span>{x.place||x.title}</span></button>
      <a className="icon-btn" href={mapLink(x)??undefined} target="_blank" rel="noreferrer" aria-label={"在 Google Maps 開啟 "+(x.place||x.title)}><ArrowUpRight size={15}/></a>
    </div>)}</div>}
  </section>;
}

function TripCalendar({days,items,selected,canEdit,onSelect,onEdit,onAdd,onPreview,previewId}:{days:string[];items:Activity[];selected:string;canEdit:boolean;onSelect:(d:string)=>void;onEdit:(x:Activity)=>void;onAdd:(d:string)=>void;onPreview?:(x:Activity)=>void;previewId?:string}) {
  const calendarId = useId();
  const scrollArea = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const timeHead = useRef<HTMLDivElement>(null);
  const firstDay = useRef<HTMLButtonElement>(null);
  const [scrollEdges, setScrollEdges] = useState({atStart:true,atEnd:true});
  const firstDate = days[0];
  const lastDate = days[days.length-1];

  useEffect(()=>{
    const area = scrollArea.current;
    const columns = grid.current;
    if (!area || !columns) return;
    const update = ()=>{
      const atStart = area.scrollLeft < 1;
      const atEnd = area.scrollWidth-area.clientWidth-area.scrollLeft < 1;
      setScrollEdges(previous=>previous.atStart===atStart&&previous.atEnd===atEnd?previous:{atStart,atEnd});
    };
    const resize = new ResizeObserver(()=>{
      const width = area.clientWidth+"px";
      if (columns.style.getPropertyValue("--calendar-visible-width")!==width) {
        columns.style.setProperty("--calendar-visible-width",width);
      }
      update();
    });
    resize.observe(area);
    resize.observe(columns);
    area.addEventListener("scroll",update,{passive:true});
    update();
    return ()=>{
      area.removeEventListener("scroll",update);
      resize.disconnect();
    };
  },[]);

  function moveCalendar(direction: -1|1) {
    const area = scrollArea.current;
    const dayWidth = firstDay.current?.offsetWidth;
    if (!area || !dayWidth || !timeHead.current) return;
    const visibleDays = Math.max(1,Math.floor((area.clientWidth-timeHead.current.offsetWidth+1)/dayWidth));
    area.scrollBy({left:direction*visibleDays*dayWidth});
  }

  const firstHour = Math.min(8,...items.map(x=>Math.floor(mins(x.time)/60)));
  const lastHour = Math.max(19,...items.map(x=>Math.ceil(mins(x.end)/60)));
  const height = (lastHour-firstHour)*54;
  return <>
    <div className="week-controls">
      <button className="icon-btn" aria-label="往前看旅程日期" aria-controls={calendarId} disabled={scrollEdges.atStart} onClick={()=>moveCalendar(-1)}><ChevronLeft size={19}/></button>
      <strong>{fmtDay(firstDate)}{firstDate!==lastDate&&" – "+fmtDay(lastDate)}</strong>
      <button className="icon-btn" aria-label="往後看旅程日期" aria-controls={calendarId} disabled={scrollEdges.atEnd} onClick={()=>moveCalendar(1)}><ChevronRight size={19}/></button>
    </div>
    <div className="week-scroll" ref={scrollArea} id={calendarId} role="region" aria-label="旅程行事曆，可橫向捲動檢視日期" tabIndex={0}>
      <div className="week-grid" ref={grid} style={{"--calendar-days":days.length} as CSSProperties}>
        <div className="week-head week-time-head" ref={timeHead}>時間</div>
        {days.map((d,index)=><button key={d} ref={index===0?firstDay:undefined} className={"week-head week-date-head"+(selected===d?" chosen":"")} aria-pressed={selected===d} onClick={()=>onSelect(d)}>週{weekDays[weekDay(d)]} <strong>{fmtDay(d)}</strong></button>)}
        <div className="week-clock" style={{height}}>{Array.from({length:lastHour-firstHour},(_,i)=><span key={i} style={{top:i*54}}>{String(i+firstHour).padStart(2,"0")}:00</span>)}</div>
        {days.map(d=>{
          const list=ordered(items.filter(x=>x.date===d));
          const lanes: string[]=[];
          const grouped=list.map(x=>{
            let lane=lanes.findIndex(end=>end<=x.time);
            if(lane<0)lane=lanes.length;
            lanes[lane]=x.end;
            return {x,lane};
          });
          return <div key={d} className={"week-column"+(selected===d?" chosen":"")} style={{height}}>
            {grouped.map(({x,lane})=>{
              const width=100/lanes.length;
              return <button key={x.id} disabled={!canEdit&&!onPreview} onClick={()=>onPreview?onPreview(x):onEdit(x)} onDoubleClick={onPreview&&canEdit?()=>onEdit(x):undefined} aria-pressed={onPreview?previewId===x.id:undefined} title={x.time+" "+x.title} className={"week-item "+kind[x.type].color} style={{top:(mins(x.time)-firstHour*60)*.9,height:Math.max(23,(mins(x.end)-mins(x.time))*.9-2),left:`calc(${lane*width}% + 2px)`,width:`calc(${width}% - 4px)`}}><small>{x.time}</small> <strong>{x.title}</strong>{onPreview&&<small className="week-duration">{durationLabel(x.time,x.end)}</small>}{x.legs?.length&&onPreview?<TravelLegs legs={x.legs} compact/>:null}</button>;
            })}
            {canEdit&&<button className="week-add" aria-label={fmtDay(d)+" 新增行程"} onClick={()=>onAdd(d)}><Plus size={13}/></button>}
          </div>;
        })}
      </div>
    </div>
  </>;
}

export default function Planner({projectId,shared=false,initialRole="owner",initialNickname="",shareSignInUrl}:{
  projectId?:string;shared?:boolean;initialRole?:ProjectRole;initialNickname?:string;shareSignInUrl?:string;
}) {
  const endpoint=shared?"/api/share":projectId?"/api/projects/"+projectId:"/api/trip";
  const isProject=shared||Boolean(projectId);
  const notebook=useAppearance()==="notebook";
  const [canWrite,setCanWrite]=useState(!shared&&initialRole!=="view");
  const [role,setRole]=useState(initialRole);
  const [nickname,setNickname]=useState(initialNickname);
  const [memberProjectId,setMemberProjectId]=useState<string>();
  const [accessLost,setAccessLost]=useState(false);
  const [tokens,setTokens]=useState<{view:string|null;edit:string|null}>({view:null,edit:null});
  const readHeaders=useRef<Record<string,string>>({});
  const revisionSeen=useRef<number|null>(null);
  const editing=useRef(false);
  const [trip,setTrip] = useState(seed);
  const [date,setDate] = useState(seed.startDate);
  const [tab,setTab] = useState<Tab>("timeline");
  const [revision,setRevision] = useState<number|null>(null);
  const [loadError,setLoadError] = useState("");
  const [notice,setNotice] = useState("");
  const [saving,setSaving] = useState(false);
  const [edit,setEdit] = useState<Edit|null>(null);
  const [formError,setFormError] = useState("");
  const [confirmDelete,setConfirmDelete] = useState(false);
  const [filter,setFilter] = useState("all");
  const [search,setSearch] = useState("");
  const [checkGroup,setCheckGroup] = useState("");
  const [mapFocus,setMapFocus] = useState<{id:string}|null>(null);
  const [scaleFocus,setScaleFocus] = useState<string|null>(null);
  const [importData,setImportData] = useState<Trip|null>(null);
  const mutation = useRef(false);

  editing.current=edit!==null||saving;
  useEffect(()=>{
    const controller=new AbortController();
    if(shared) {
      let token=location.hash.slice(1);
      if(new URLSearchParams(location.search).has("resume")) {
        try {
          if(!shareTokenPattern.test(token))token=sessionStorage.getItem(shareResumeKey)??"";
          sessionStorage.removeItem(shareResumeKey);
        }catch{}
        if(shareTokenPattern.test(token))history.replaceState(null,"","/share#"+token);
      }
      readHeaders.current=shareTokenPattern.test(token)?{Authorization:"Bearer "+token}:{};
    }
    let reading=false;
    async function refresh(initial=false) {
      if(reading||editing.current||mutation.current)return;
      reading=true;
      try {
        const r=await fetch(endpoint,{cache:"no-store",headers:readHeaders.current,signal:controller.signal});
        if(isProject&&[401,403,404].includes(r.status)&&!controller.signal.aborted) {
          setAccessLost(true);
          setCanWrite(false);
          setEdit(null);
        }
        const data=await responseData<TripResponse>(r);
        if(controller.signal.aborted||editing.current||mutation.current)return;
        const previous=revisionSeen.current;
        if(previous!==null&&data.revision<previous)return;
        setLoadError("");
        setAccessLost(false);
        if(projectId) setTokens({view:data.viewToken??null,edit:data.editToken??null});
        if(data.role)setRole(data.role);
        setNickname(data.nickname??"");
        setMemberProjectId(data.memberProjectId);
        setCanWrite(data.canWrite??!shared);
        if(previous===data.revision)return;
        revisionSeen.current=data.revision;
        setTrip(data.trip);
        setRevision(data.revision);
        setDate(old=>previous===null||old<data.trip.startDate||old>data.trip.endDate?data.trip.startDate:old);
        if(previous!==null)setNotice("已更新至最新版");
      }catch(e) {
        if(controller.signal.aborted||editing.current||mutation.current)return;
        const message=e instanceof Error?e.message:"無法讀取旅程。";
        if(initial||isProject)setLoadError(message);
      }finally {reading=false;}
    }
    const onHash=()=>location.reload();
    const onVisible=()=>{if(document.visibilityState==="visible")void refresh();};
    if(shared)window.addEventListener("hashchange",onHash);
    void refresh(true);
    const timer=isProject?setInterval(onVisible,15000):undefined;
    if(isProject)document.addEventListener("visibilitychange",onVisible);
    return ()=>{
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange",onVisible);
      window.removeEventListener("hashchange",onHash);
    };
  },[endpoint,isProject,projectId,shared]);

  const count = dayCount(trip.startDate,trip.endDate);
  const dates = Array.from({length:count},(_,i)=>addDays(trip.startDate,i));
  const index = dates.indexOf(date);
  const itinerary = useMemo(()=>ordered(trip.items.filter(x=>x.date===date)),[trip.items,date]);
  const complete = trip.checklist.filter(x=>x.done).length;
  const estimate = trip.items.reduce((a,x)=>a+x.cost,0);
  const cost = (n:number)=>money(n,trip.currency);
  const progress = (n:number,d:number)=>d>0?Math.min(100,Math.round(n*100/d)):0;
  const checkPercent = progress(complete,trip.checklist.length);
  const groups=[...new Set(trip.checklist.map(x=>x.group))];
  const query=search.trim().toLocaleLowerCase();
  const checkItems = trip.checklist.filter(x=>(!checkGroup||checkGroup===x.group)&&(filter==="all"||(filter==="done"?x.done:!x.done))&&
    [x.text,x.group,x.quantity,x.packing,x.note].join(" ").toLocaleLowerCase().includes(query));
  const tabTitle = nav.find(x=>x.id===tab)?.title;
  const canEdit = canWrite&&revision!==null&&!saving;
  const owner=!shared&&role==="owner";
  const canManage=!shared&&(owner||role==="admin");
  const directoryLabel=owner?"旅程管理":"我的旅程";

  function rememberSharedTrip() {
    const token=location.hash.slice(1);
    if(shareTokenPattern.test(token))try{sessionStorage.setItem(shareResumeKey,token);}catch{}
  }

  function open(target: Edit) {
    if((target.kind==="trip"||target.kind==="import"||target.kind==="flights")&&(!canManage||!canEdit))return;
    if((target.kind==="share"||target.kind==="members")&&!owner)return;
    if((target.kind==="activity"||target.kind==="check")&&!canEdit)return;
    setFormError("");setConfirmDelete(false);setEdit(target);
    if(target.kind==="import")setImportData(null);
  }

  async function save(next:Trip, close=true) {
    if(!canWrite||revision===null||mutation.current)return false;
    const checked=tripSchema.safeParse(next);
    if(!checked.success){
      setFormError(checked.error.issues[0]?.message ?? "資料格式有誤。");
      return false;
    }
    mutation.current=true;setSaving(true);setFormError("");setNotice("");
    try {
      const r=await fetch(endpoint,{method:"PUT",headers:{"Content-Type":"application/json",...readHeaders.current},body:JSON.stringify({trip:checked.data,revision})});
      const d=await responseData<SavedTrip>(r);
      revisionSeen.current=d.revision;
      setTrip(d.trip);setRevision(d.revision);
      if(date<d.trip.startDate||date>d.trip.endDate)setDate(d.trip.startDate);
      if(close)setEdit(null);
      setNotice("已儲存");
      return true;
    } catch(e) {
      const message=e instanceof Error?e.message:"儲存失敗。";
      setFormError(message);setNotice(message);
      return false;
    } finally {mutation.current=false;setSaving(false);}
  }

  function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if(!edit)return;
    const form=new FormData(e.currentTarget);
    const s=(k:string)=>String(form.get(k)??"").trim();
    const n=(k:string)=>Number(s(k));
    const next=structuredClone(trip);
    if(edit.kind==="activity"){
      const x:Activity={id:edit.value?.id??uid(),date:s("date"),time:s("time"),end:s("end"),title:s("title"),type:s("type") as Activity["type"],place:s("place"),note:s("note"),cost:n("cost"),lat:s("lat")?n("lat"):null,lon:s("lon")?n("lon"):null};
      const link=s("googleMapsUrl");
      if(link) {
        x.googleMapsUrl=link;
        if(x.lat===null&&x.lon===null) {
          const coordinates=googleMapsCoordinates(link);
          if(coordinates)Object.assign(x,coordinates);
        }
      }
      const modes=form.getAll("legMode");
      const minutes=form.getAll("legMinutes");
      if(modes.length)x.legs=modes.map((mode,i)=>({mode:String(mode) as NonNullable<Activity["legs"]>[number]["mode"],minutes:Number(minutes[i])}));
      next.items=[...next.items.filter(i=>i.id!==x.id),x];
      void save(next).then(ok=>{if(ok)setDate(x.date);});
      return;
    }
    if(edit.kind==="check"){
      const x={id:edit.value?.id??uid(),text:s("text"),group:s("group"),done:edit.value?.done??false,quantity:s("quantity")||undefined,packing:s("packing")||undefined,note:s("note")||undefined};
      next.checklist=edit.value?next.checklist.map(i=>i.id===x.id?x:i):[...next.checklist,x];
    }
    if(edit.kind==="trip"){
      Object.assign(next,{title:s("title"),destination:s("destination"),startDate:s("startDate"),endDate:s("endDate"),currency:s("currency"),budget:n("budget")});
      if (form.has("clear")) {
        next.items=[];next.checklist=[];
      }
    }
    void save(next);
  }

  function remove() {
    if(!edit||!confirmDelete){setConfirmDelete(true);return;}
    if(edit.kind==="activity")void save({...trip,items:trip.items.filter(x=>x.id!==edit.value?.id)});
    if(edit.kind==="check")void save({...trip,checklist:trip.checklist.filter(x=>x.id!==edit.value?.id)});
  }

  if(isProject&&(loadError||revision===null))return <main className="gate"><section className="panel gate-card">
    <h1>{shared?"共用旅程":"旅程專案"}</h1>
    <p role={loadError?"alert":"status"}>{loadError||"讀取旅程中…"}</p>
    {loadError&&(shared?<button className="btn" onClick={()=>location.reload()}>重新讀取</button>:<a className="btn" href="/admin">返回旅程管理</a>)}
  </section></main>;

  const useWeekPreview=notebook||!canWrite;
  function previewActivity(item:Activity) {
    setDate(item.date);
    setScaleFocus(item.id);
    setMapFocus({id:item.id});
  }
  function jumpToActivity(id:string) {
    setScaleFocus(id);
    const card=document.getElementById("event-"+id);
    card?.scrollIntoView({block:"nearest"});
    card?.focus({preventScroll:true});
  }
  const mapPreview=itinerary.some(x=>x.id===mapFocus?.id)?mapFocus:null;
  const editFromMap=canEdit?(x:Activity)=>open({kind:"activity",value:x}):undefined;
  const weekSelection=itinerary.find(x=>x.id===mapPreview?.id);

  if(accessLost)return <main className="gate"><section className="panel gate-card">
    <h1>無法開啟旅程</h1><p role="alert">{loadError||"請確認旅程連結或帳號權限。"}</p>
    <a className="btn" href="/admin">我的旅程</a>
  </section></main>;

  return <div className="app-shell">
    <aside className="sidebar">
      {shared?<div className="brand"><span className="brand-mark"><Plane size={21}/></span><div><strong>旅途手帳</strong><small>TABI TRAVEL PLANNER</small></div></div>:<a href="/admin" className="brand"><span className="brand-mark"><Plane size={21}/></span><div><strong>旅途手帳</strong><small>TABI TRAVEL PLANNER</small></div></a>}
      <div className="nav-group"><p>旅程工作區</p>{nav.map(({id,title,icon:Icon})=><button key={id} className={tab===id?"nav active":"nav"} aria-current={tab===id?"page":undefined} onClick={()=>setTab(id)}><Icon size={18}/><span>{title}</span>{tab===id&&<ChevronRight size={15} className="nav-arrow"/>}</button>)}</div>
      {!shared&&<div className="nav-group second"><a className="nav" href="/admin"><ArrowLeft size={18}/><span>{directoryLabel}</span></a></div>}
    </aside>
    <main className="workspace">
      <div className="topbar">
        <div className="breadcrumb"><Globe2 size={16}/>{shared?<span>共用旅程</span>:<a href="/admin">{directoryLabel}</a>}<ChevronRight size={13}/><strong>{tabTitle}</strong></div>
        <div className="topbar-actions">
          {projectId&&owner&&<button className="btn primary" onClick={()=>open({kind:"share"})}><Share2 size={16}/> 分享旅程</button>}
          {shared&&shareSignInUrl&&<a className="btn" href={shareSignInUrl} onClick={rememberSharedTrip} target="_top">使用 ChatGPT 登入</a>}
          {shared&&memberProjectId&&<a className="btn" href={"/admin/"+memberProjectId}>以帳號開啟</a>}
          {shared&&!shareSignInUrl&&!memberProjectId&&<a className="btn" href="/admin">我的旅程</a>}
          <button type="button" className="btn" onClick={()=>open({kind:"settings"})}><Settings size={16}/> 設定</button>
          {shared&&<span className="badge">{canWrite?"共編模式":"查看模式"}</span>}
          {projectId&&!owner&&<span className="badge">{nickname&&nickname+" · "}{roleLabels[role]}</span>}
        </div>
      </div>
      <section className="hero">
        <div className="hero-content">
          <span className="destination"><MapPin size={15}/> {trip.destination}</span>
          <h1>{trip.title}</h1>
          <div className="hero-date"><CalendarDays size={16}/><span>{trip.startDate.replaceAll("-",".")} – {trip.endDate.replaceAll("-",".")}</span><i/> <span>{count} 天</span></div>
          <FlightSummary flights={trip.flights??[]}/>
        </div>
        {notebook&&<div className="notebook-tally"><strong>{trip.items.length}</strong><span>已排行程</span></div>}
      </section>
      {loadError&&<div className="error banner" role="alert">{loadError} {loadError.includes("登入")?<a href="/signin-with-chatgpt?return_to=%2F" target="_top">使用 ChatGPT 登入</a>:<button className="text-link" onClick={()=>location.reload()}>重新整理</button>}</div>}
      <div className="section-bar">
        <div className="section-tabs">{nav.map(({id,title,icon:Icon})=><button key={id} className={tab===id?"active":""} aria-current={tab===id?"page":undefined} onClick={()=>setTab(id)}><Icon size={16}/>{title}</button>)}</div>
        <span className={"save-state"+(notice&&notice!=="已儲存"&&notice!=="已更新至最新版"?" failed":"")} role="status">{saving?"儲存中…":revision===null?(loadError?"讀取失敗":"讀取中…"):notice?notice:canWrite?<><Check size={14}/> 自動儲存</>:null}</span>
      </div>
      <div className={tab==="timeline"?"content-grid":"content-grid wide"}>
      {(tab==="timeline"||tab==="week"||tab==="map")&&<div className="itinerary-area">
        <section className="panel timeline-panel">
          <header className="panel-head"><div className="head-label"><span className="head-icon gold">{tab==="map"?<Map size={18}/>:<CalendarDays size={18}/>}</span><div><h2>{notebook&&tab!=="map"?"行事曆":tab==="timeline"?"每日行程":tab==="week"?"旅程行事曆":"地圖與路線"}</h2>{notebook&&tab==="timeline"&&<span className="calendar-month">{date.slice(0,4)} 年 {Number(date.slice(5,7))} 月</span>}</div></div>
            {notebook&&tab!=="map"&&<div className="small-segments calendar-toggle" role="group" aria-label="切換行事曆"><button aria-pressed={tab==="week"} onClick={()=>setTab("week")}>全程行事曆</button><button aria-pressed={tab==="timeline"} onClick={()=>setTab("timeline")}>單日時段軸</button></div>}
            {canWrite&&<button className="btn primary" disabled={!canEdit} onClick={()=>open({kind:"activity"})}><Plus size={17}/> 新增行程</button>}
          </header>
          {tab==="week"?<>
            <TripCalendar days={dates} items={trip.items} selected={date} canEdit={canEdit} onPreview={useWeekPreview?previewActivity:undefined} previewId={mapPreview?.id} onSelect={setDate} onEdit={x=>open({kind:"activity",value:x})} onAdd={d=>{if(canEdit)open({kind:"activity",date:d});}}/>
            {useWeekPreview&&weekSelection&&<div className="week-selection"><strong>{weekSelection.title}</strong>{editFromMap&&<button className="text-link" onClick={()=>editFromMap(weekSelection)}><Pencil size={13}/> 編輯選取行程</button>}</div>}
          </>:<>
            <div className="date-strip">{dates.map((d,i)=><button className={d===date?"date-card selected":"date-card"} aria-pressed={d===date} key={d} onClick={()=>setDate(d)}>{notebook?<><span>週{weekDays[weekDay(d)]}</span><strong>{Number(d.slice(8))}</strong></>:<><small>DAY {i+1}</small><strong>{fmtDay(d)}</strong><span>週{weekDays[weekDay(d)]}</span></>}</button>)}</div>
            {tab==="timeline"&&<><div className="day-label"><div><h3>{notebook&&<span className="notebook-day-icon"><Compass size={17}/><TrainFront size={16}/></span>}第 {index+1} 天 <span>・</span> {fmtDay(date)} 週{weekDays[weekDay(date)]}</h3><p>{itinerary.length} 個行程{itinerary.length>0&&` · ${itinerary[0].time} 起`}</p></div><div className="day-arrows"><button className="icon-btn" aria-label="前一天" disabled={index<=0} onClick={()=>setDate(dates[index-1])}><ArrowLeft size={16}/></button><button className="icon-btn" aria-label="後一天" disabled={index>=dates.length-1} onClick={()=>setDate(dates[index+1])}><ArrowRight size={16}/></button></div></div>
              <div className="daily-view">{notebook&&itinerary.length>0&&<DayScale items={itinerary} selected={scaleFocus} onSelect={jumpToActivity} colorFor={item=>kind[item.type].color}/>}<div className="timeline">{itinerary.length===0&&<p className="empty">這天還沒有行程。</p>}{itinerary.map(x=>{
                const {icon:Icon,color}=kind[x.type];
                return <article className={"event "+color+(scaleFocus===x.id?" event-focused":"")} key={x.id} id={"event-"+x.id} tabIndex={-1}><div className="event-time"><strong>{x.time}</strong><span>{x.end}</span></div><span className="time-dot"/><div className="event-card"><div className="event-icon"><Icon size={20}/></div><div className="event-details"><span className="badge">{x.type}</span><h4>{x.title}</h4>{notebook&&<p className="event-duration">{x.time}–{x.end} · {durationLabel(x.time,x.end)}</p>}{hasLocation(x)&&<a href={mapLink(x)??undefined} target="_blank" rel="noreferrer"><MapPin size={13}/>{x.place||"在 Google Maps 開啟"}</a>}{x.note&&<p>{x.note}</p>}{x.legs?.length?<TravelLegs legs={x.legs}/>:null}</div><div className="event-action">{x.cost>0&&<span>{cost(x.cost)}</span>}{hasLocation(x)&&<button className="icon-btn" aria-label={"預覽地圖 "+x.title} onClick={()=>{previewActivity(x);if(window.matchMedia("(max-width: 620px)").matches)setTab("map");}}><MapPin size={15}/></button>}{canWrite&&<button className="icon-btn" aria-label={"編輯 "+x.title} disabled={!canEdit} onClick={()=>open({kind:"activity",value:x})}><Pencil size={15}/></button>}</div></div></article>;
              })}</div></div></>}
          </>}
          {notebook&&tab!=="map"&&<footer className="calendar-legend">{types.map(type=><span key={type} className={kind[type].color}>{type}</span>)}</footer>}
        </section>
        {(tab==="map"||(tab==="week"&&useWeekPreview))&&<RouteMap day={date} items={itinerary} preview={mapPreview} onEdit={editFromMap} large/>}
      </div>}
      {tab==="timeline"&&<aside className="side-cards">
        <RouteMap day={date} items={itinerary} preview={mapPreview} onEdit={editFromMap}/>
        <section className="panel summary"><header className="panel-head"><div className="head-label"><span className="head-icon green"><ClipboardList size={18}/></span><h2>行前清單</h2></div><button className="text-link" onClick={()=>setTab("check")}>查看全部 <ChevronRight size={14}/></button></header><div className="summary-body"><div className="summary-row"><strong>{complete} / {trip.checklist.length} 項完成</strong><span>{checkPercent}%</span></div><progress value={checkPercent} max={100}/></div></section>
        <ExpenseOverview projectId={projectId} shared={shared} currency={trip.currency} budget={trip.budget} onOpen={()=>setTab("budget")}/>
      </aside>}
      {tab==="check"&&<section className="panel secondary-panel">
        <header className="panel-head"><div className="head-label"><span className="head-icon green"><ClipboardList size={18}/></span><h2>攜帶用品與行前準備</h2></div>{canWrite&&<button className="btn primary" disabled={!canEdit} onClick={()=>open({kind:"check"})}><Plus size={17}/> 新增項目</button>}</header>
        <div className="section-body"><div className="summary-row"><strong>已準備 {complete} / {trip.checklist.length} 項</strong><span>{checkPercent}%</span></div><progress value={checkPercent} max={100}/>
        <div className="filters"><input type="search" placeholder="搜尋用品、分類或備註" aria-label="搜尋清單" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="完成狀態" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">全部用品</option><option value="todo">待準備</option><option value="done">已完成</option></select><select aria-label="用品分類" value={checkGroup} onChange={e=>setCheckGroup(e.target.value)}><option value="">全部分類</option>{groups.map(group=><option key={group}>{group}</option>)}</select></div>
        {checkItems.length===0&&<p className="empty">沒有符合條件的項目。</p>}{[...new Set(checkItems.map(x=>x.group))].map(group=><div className="check-group" key={group}><h3>{group}<span>{trip.checklist.filter(x=>x.group===group&&x.done).length} / {trip.checklist.filter(x=>x.group===group).length}</span></h3>{checkItems.filter(x=>x.group===group).map(x=><div className="list-row" key={x.id}><label className={x.done?"checked":""}><input type="checkbox" checked={x.done} disabled={!canEdit} onChange={()=>void save({...trip,checklist:trip.checklist.map(i=>i.id===x.id?{...i,done:!i.done}:i)},false)}/><span className="check-copy"><span>{x.text}</span>{(x.quantity||x.packing)&&<small>{[x.quantity,x.packing].filter(Boolean).join(" · ")}</small>}{x.note&&<small className="check-note">{x.note}</small>}</span></label>{canWrite&&<button className="icon-btn" aria-label={"編輯 "+x.text} disabled={!canEdit} onClick={()=>open({kind:"check",value:x})}><Pencil size={16}/></button>}</div>)}</div>)}</div>
      </section>}
      {tab==="budget"&&<SplitExpenses projectId={projectId} shared={shared} currency={trip.currency} budget={trip.budget} estimate={estimate}
        onManageMembers={()=>open({kind:"settings"})} onEditBudget={canManage&&canEdit?()=>open({kind:"trip"}):undefined}/>}
      </div>
    </main>
    {edit&&<Modal title={edit.kind==="settings"?"設定":edit.kind==="share"?"分享旅程":edit.kind==="members"?"成員與權限":edit.kind==="flights"?"航班設定":edit.kind==="trip"?"旅程設定":edit.kind==="import"?"匯入行程":((edit.value?"編輯":"新增")+(edit.kind==="activity"?"行程":"清單項目"))} onClose={()=>{if(!saving)setEdit(null);}}>
      {edit.kind==="settings"?<div className="form settings-panel">
        <div className="settings-actions">
          <AppearancePicker/>
          {projectId&&<a className="btn" href={"/admin/"+projectId+"/ai"}><Plug size={16}/> MCP &amp; 草稿</a>}
          <button type="button" className="btn" onClick={()=>calendarExport(trip)} disabled={revision===null}><CalendarDays size={16}/> 匯出行事曆</button>
          {canManage&&<>
            <button type="button" className="btn" onClick={()=>open({kind:"trip"})} disabled={!canEdit}><Settings size={16}/> 旅程設定</button>
            <button type="button" className="btn" onClick={()=>open({kind:"flights"})} disabled={!canEdit}><Plane size={16}/> 航班設定</button>
            <button type="button" className="btn" onClick={()=>download("itinerary.json",JSON.stringify(trip,null,2),"application/json")} disabled={revision===null}><ArrowDownToLine size={16}/> 下載 JSON 備份</button>
            <button type="button" className="btn" onClick={()=>open({kind:"import"})} disabled={!canEdit}><Upload size={16}/> 匯入行程</button>
          </>}
          {owner&&<>
            {projectId&&<button type="button" className="btn" onClick={()=>open({kind:"members"})}><Users size={16}/> 成員與權限</button>}
            <MapSettings/>
          </>}
        </div>
        {canManage&&<SplitMembers projectId={projectId}/>}
      </div>:edit.kind==="share"?(projectId&&<ProjectSharing id={projectId} tokens={tokens} setTokens={setTokens}/>):edit.kind==="members"?(projectId&&<ProjectMembers projectId={projectId}/>):edit.kind==="flights"?<FlightSettings initial={trip.flights??[]} startDate={trip.startDate} saving={saving} error={formError} onSave={flights=>void save({...trip,flights})}/>:edit.kind==="import"?<div className="form">
        <p className="form-intro">選擇匯出的 JSON。確認後會以匯入資料取代目前的行程與清單。</p>
        <label>旅程備份<input type="file" accept=".json,application/json" onChange={async e=>{
          const file=e.target.files?.[0];setFormError("");setImportData(null);
          if(!file)return;
          try {
            if(file.size>1_000_000)throw new Error("檔案大小超過 1 MB。");
            const data=tripSchema.safeParse(JSON.parse(await file.text()));
            if(!data.success)throw new Error(data.error.issues[0]?.message||"旅程資料格式有誤。");
            setImportData(data.data);
          }catch(err){setFormError(err instanceof Error?err.message:"無法讀取備份。");}
        }}/></label>{importData&&<p>{importData.title} · {importData.items.length} 個行程</p>}
        {formError&&<p className="error" role="alert">{formError}</p>}<div className="form-actions"><button className="btn primary" disabled={!importData||!canEdit} onClick={()=>{if(importData)void save(importData);}}>取代並儲存</button></div>
      </div>:<form className="form" onSubmit={submit}>
        {edit.kind==="activity"&&<>
          <label>行程名稱<input name="title" required maxLength={120} defaultValue={edit.value?.title}/></label>
          <div className="form-grid"><label>日期<input type="date" name="date" required min={trip.startDate} max={trip.endDate} defaultValue={edit.value?.date??edit.date??date}/></label><label>分類<select name="type" defaultValue={edit.value?.type??"景點"}>{types.map(x=><option key={x}>{x}</option>)}</select></label></div>
          <div className="form-grid"><label>開始時間<input type="time" name="time" required defaultValue={edit.value?.time??edit.time??"09:00"}/></label><label>結束時間<input type="time" name="end" required defaultValue={edit.value?.end??"10:00"}/></label></div>
          <div className="form-grid"><label>地點<input name="place" maxLength={200} defaultValue={edit.value?.place}/></label><label>預估費用（{trip.currency}）<input type="number" name="cost" min={0} step="any" defaultValue={edit.value?.cost??0}/></label></div>
          <label>Google Maps 分享連結<input type="url" name="googleMapsUrl" maxLength={2000} placeholder="https://maps.app.goo.gl/…" defaultValue={edit.value?.googleMapsUrl}/></label>
          <p className="form-intro">短網址可直接開啟地點。網址若含明確座標，儲存時會填入空白的地圖座標欄位。</p>
          <label>備註<textarea rows={2} name="note" maxLength={1000} defaultValue={edit.value?.note}/></label>
          <LegFields initial={edit.value?.legs??[]}/>
          <details><summary>地圖座標（選填）</summary><div className="form-grid"><label>緯度<input type="number" step="any" min={-85} max={85} name="lat" defaultValue={edit.value?.lat??undefined}/></label><label>經度<input type="number" step="any" min={-180} max={180} name="lon" defaultValue={edit.value?.lon??undefined}/></label></div></details>
        </>}
        {edit.kind==="check"&&<><label>項目名稱<input name="text" required maxLength={200} defaultValue={edit.value?.text}/></label><label>分類<input name="group" list="check-groups" required maxLength={50} defaultValue={edit.value?.group??"行前準備"}/><datalist id="check-groups">{[...new Set(trip.checklist.map(x=>x.group))].map(x=><option key={x} value={x}/>)}</datalist></label><div className="form-grid"><label>數量<input name="quantity" maxLength={50} placeholder="例如：每人 1 份" defaultValue={edit.value?.quantity}/></label><label>攜帶方式<input name="packing" maxLength={50} placeholder="例如：隨身、托運" defaultValue={edit.value?.packing}/></label></div><label>備註<textarea name="note" rows={2} maxLength={500} defaultValue={edit.value?.note}/></label></>}
        {edit.kind==="trip"&&<><label>旅程名稱<input name="title" required maxLength={80} defaultValue={trip.title}/></label><label>目的地<input name="destination" required maxLength={100} defaultValue={trip.destination}/></label><div className="form-grid"><label>出發日期<input name="startDate" type="date" required defaultValue={trip.startDate}/></label><label>回程日期<input name="endDate" type="date" required defaultValue={trip.endDate}/></label></div><div className="form-grid"><label>旅程預算<input name="budget" type="number" min={0} step="any" required defaultValue={trip.budget}/></label><label>幣別<select name="currency" defaultValue={trip.currency}>{["JPY","TWD","HKD","KRW","USD","EUR"].map(x=><option key={x}>{x}</option>)}</select></label></div><p className="form-intro">調整幣別會更新金額顯示，數值維持原樣。</p>{!projectId&&<label className="clear-trip"><input type="checkbox" name="clear"/> 清空目前的行程與清單</label>}</>}
        {formError&&<p className="error" role="alert">{formError}</p>}
        <div className="form-actions">{edit.kind!=="trip"&&edit.value&&<button className="btn danger" type="button" disabled={!canEdit} onClick={remove}><Trash2 size={16}/>{confirmDelete?"確認刪除":"刪除"}</button>}<button className="btn primary" type="submit" disabled={!canEdit}>{saving?"儲存中…":"儲存"}</button></div>
      </form>}
    </Modal>}
  </div>;
}
