"use client";

import { Map, X } from "lucide-react";
import { useRef, useState } from "react";
import type { FormEvent } from "react";

export default function MapSettings() {
  const dialog=useRef<HTMLDialogElement>(null);
  const input=useRef<HTMLInputElement>(null);
  const busy=useRef(false);
  const [origin,setOrigin]=useState("");
  const [status,setStatus]=useState<boolean|null>(null);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");

  async function open() {
    setOrigin(window.location.origin+"/*");
    setStatus(null);setError("");setMessage("");
    dialog.current?.showModal();
    try {
      const r=await fetch("/api/map-config",{cache:"no-store"});
      if(!r.ok)throw new Error();
      const data=await r.json() as {key?:string|null};
      setStatus(Boolean(data.key));
    } catch {setError("無法讀取地圖設定，請關閉後重試。");}
  }

  async function save(key:string|null) {
    if(busy.current)return;
    busy.current=true;setSaving(true);setError("");setMessage("");
    try {
      const r=await fetch("/api/map-config",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({key})});
      const data=await r.json() as {configured:boolean;error?:string};
      if(!r.ok)throw new Error(data.error??"無法儲存地圖設定。");
      setStatus(data.configured);
      if(input.current)input.current.value="";
      setMessage(data.configured?"已儲存。開啟旅程即可載入 Google Maps。":"已改回 OpenStreetMap。");
    } catch(e) {setError(e instanceof Error?e.message:"無法儲存地圖設定。");}
    finally {busy.current=false;setSaving(false);}
  }

  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(input.current)void save(input.current.value.trim());
  }

  return <>
    <button type="button" className="btn" onClick={()=>void open()}><Map size={16}/> 地圖設定</button>
    <dialog ref={dialog} aria-label="地圖設定" onCancel={e=>{if(saving)e.preventDefault();}}>
      <div className="dialog-inner">
        <header className="panel-head"><h2>地圖設定</h2><button className="icon-btn" aria-label="關閉" disabled={saving} onClick={()=>dialog.current?.close()}><X size={19}/></button></header>
        <form className="form" onSubmit={submit}>
          <p className="form-intro">啟用 Google Maps 後，私人旅程及共用旅程都會使用這個地圖來源。</p>
          <p className="form-intro">請啟用 Google Cloud 的 Maps JavaScript API，將瀏覽器金鑰的網站限制設為 <code>{origin}</code>，API 限制選 Maps JavaScript API。</p>
          <label>Google Maps 瀏覽器 API 金鑰<input ref={input} type="password" autoComplete="off" maxLength={39} required placeholder={status?"已設定，可輸入新金鑰替換":"輸入瀏覽器金鑰"}/></label>
          {message&&<p role="status">{message}</p>}{error&&<p role="alert" className="error">{error}</p>}
          <div className="form-actions">
            {status&&<button className="btn" type="button" disabled={saving} onClick={()=>void save(null)}>改回 OpenStreetMap</button>}
            <button className="btn primary" type="submit" disabled={saving||status===null}>儲存設定</button>
          </div>
        </form>
      </div>
    </dialog>
  </>;
}
