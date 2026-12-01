"use client";

import { CalendarDays, ChevronRight, Compass, FolderOpen, MapPin, Plus, Settings, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { roleLabels } from "@/lib/project-roles";
import type { ProjectRole } from "@/lib/project-roles";
import AppearancePicker from "../appearance";
import MapSettings from "./map-settings";

type ProjectSummary = {id:string;title:string;startDate:string;endDate:string;role:ProjectRole;nickname:string};

export default function ProjectDirectory({owner,signOutUrl}:{owner:boolean;signOutUrl:string}) {
  const [projects,setProjects] = useState<ProjectSummary[]|null>(null);
  const [loadError,setLoadError] = useState("");
  const [createError,setCreateError] = useState("");
  const [creating,setCreating] = useState(false);
  const [selectedProject,setSelectedProject] = useState<ProjectSummary|null>(null);
  const [deleteError,setDeleteError] = useState("");
  const [deleting,setDeleting] = useState(false);
  const [notice,setNotice] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const settings = useRef<HTMLDialogElement>(null);
  const busy = useRef(false);

  useEffect(()=>{
    const controller = new AbortController();
    fetch("/api/projects",{signal:controller.signal,cache:"no-store"}).then(async r=>{
      const d = await r.json() as {projects?:ProjectSummary[];error?:string};
      if(!r.ok || !d.projects) throw new Error(d.error??"無法讀取專案。");
      setProjects(d.projects);
    }).catch(e=>{if(!controller.signal.aborted)setLoadError(e instanceof Error?e.message:"無法讀取專案。");});
    return ()=>controller.abort();
  },[]);

  async function create(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if(busy.current)return;
    busy.current=true;
    setCreating(true);
    setCreateError("");
    try {
      const data=Object.fromEntries(new FormData(e.currentTarget));
      const r=await fetch("/api/projects",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
      const d=await r.json() as {id?:string;error?:string};
      if(!r.ok||!d.id)throw new Error(d.error??"建立專案失敗。");
      location.assign("/admin/"+encodeURIComponent(d.id));
    }catch(e){
      setCreateError(e instanceof Error?e.message:"建立專案失敗。");
      busy.current=false;
      setCreating(false);
    }
  }

  async function removeProject() {
    if(!selectedProject||deleting)return;
    setDeleting(true);
    setDeleteError("");
    try {
      const r=await fetch("/api/projects/"+encodeURIComponent(selectedProject.id),{method:"DELETE"});
      const d=await r.json() as {deleted?:boolean;error?:string};
      if(!r.ok||!d.deleted)throw new Error(d.error??"刪除專案失敗。");
      setProjects(current=>current?.filter(project=>project.id!==selectedProject.id)??null);
      setNotice("已刪除「"+selectedProject.title+"」。");
      deleteDialog.current?.close();
    }catch(e){
      setDeleteError(e instanceof Error?e.message:"刪除專案失敗。");
    }finally{
      setDeleting(false);
    }
  }

  return <main className="admin-shell">
    <div className="admin-top"><a href="/admin" className="brand"><span className="brand-mark"><Compass size={21}/></span><div><strong>旅途手帳</strong><small>TABI TRAVEL PLANNER</small></div></a><div className="topbar-actions">{owner&&<a className="btn" href="/personal">我的私人旅程 <ChevronRight size={15}/></a>}<button type="button" className="btn" onClick={()=>settings.current?.showModal()}><Settings size={16}/> 設定</button></div></div>
    <section className="admin-hero"><div><p>旅途手帳</p><h1>{owner?"旅程管理":"我的旅程"}</h1></div>{owner&&<button className="btn primary" onClick={()=>{setCreateError("");dialog.current?.showModal();}}><Plus size={18}/> 建立旅程</button>}</section>
    <section className="panel directory">
      <header className="panel-head"><div className="head-label"><span className="head-icon green"><FolderOpen size={19}/></span><h2>旅程專案</h2></div>{projects&&<span>{projects.length} 個專案</span>}</header>
      {notice&&<p className="empty" role="status">{notice}</p>}
      {loadError ? <p className="empty error" role="alert">{loadError} <button className="text-link" onClick={()=>location.reload()}>重新整理</button></p> : projects===null ? <p className="empty">讀取旅程中…</p> : projects.length===0 ? <p className="empty">{owner?"建立第一個旅程後，就能在專案內管理分享連結。":"目前還沒有受邀旅程。有團主提供的免登入連結時，可直接開啟。"}</p> : projects.map(x=><div className="project-entry" key={x.id}>
        <a className="project-row" href={"/admin/"+x.id}><span className="head-icon gold"><MapPin size={17}/></span><div><strong>{x.title}</strong><small><CalendarDays size={13}/> {x.startDate} ～ {x.endDate}</small>{!owner&&<small>{x.nickname&&x.nickname+" · "}{roleLabels[x.role]}</small>}</div><ChevronRight size={17}/></a>
        {owner&&<button type="button" className="icon-btn project-delete" aria-label={"刪除 "+x.title} title="刪除旅程" onClick={()=>{
          setSelectedProject(x);
          setDeleteError("");
          deleteDialog.current?.showModal();
        }}><Trash2 size={17}/></button>}
      </div>)}
    </section>
    <dialog ref={settings} aria-label="設定"><div className="dialog-inner">
      <header className="panel-head"><h2>設定</h2><button type="button" className="icon-btn" aria-label="關閉" onClick={()=>settings.current?.close()}><X size={19}/></button></header>
      <div className="form"><div className="settings-actions"><AppearancePicker/>{owner&&<MapSettings/>}<a className="btn" href={signOutUrl} target="_top">登出</a></div></div>
    </div></dialog>
    {owner&&<><dialog ref={dialog} aria-label="建立旅程" onCancel={e=>{if(creating)e.preventDefault();}}>
      <div className="dialog-inner"><header className="panel-head"><h2>建立旅程</h2><button className="icon-btn" aria-label="關閉" disabled={creating} onClick={()=>dialog.current?.close()}><X size={19}/></button></header>
      <form className="form" onSubmit={create}>
        <label>旅程名稱<input name="title" required maxLength={80} placeholder="例如：大阪五日遊"/></label>
        <label>目的地<input name="destination" required maxLength={100} placeholder="例如：日本・大阪"/></label>
        <div className="form-grid"><label>出發日期<input name="startDate" type="date" required/></label><label>回程日期<input name="endDate" type="date" required/></label></div>
        <label>幣別<select name="currency" defaultValue="TWD">{["TWD","JPY","HKD","KRW","USD","EUR"].map(x=><option key={x}>{x}</option>)}</select></label>
        {createError&&<p className="error" role="alert">{createError}</p>}
        <div className="form-actions"><button className="btn primary" type="submit" disabled={creating}>{creating?"建立中…":"建立旅程"}</button></div>
      </form></div>
    </dialog>
    <dialog ref={deleteDialog} aria-labelledby="delete-project-title" aria-describedby="delete-project-detail" onCancel={e=>{if(deleting)e.preventDefault();}}>
      <div className="dialog-inner">
        <header className="panel-head"><h2 id="delete-project-title">刪除旅程</h2></header>
        <div className="form">
          <p id="delete-project-detail">「{selectedProject?.title}」的行程、清單、預算、支出、分帳人員與成員權限將永久刪除，分享與共編連結也會失效。</p>
          {deleteError&&<p className="error" role="alert">{deleteError}</p>}
          <div className="form-actions">
            <button type="button" className="btn" autoFocus disabled={deleting} onClick={()=>deleteDialog.current?.close()}>取消</button>
            <button type="button" className="btn danger" disabled={deleting} onClick={()=>void removeProject()}>{deleting?"刪除中…":"永久刪除"}</button>
          </div>
        </div>
      </div>
    </dialog></>}
  </main>;
}
