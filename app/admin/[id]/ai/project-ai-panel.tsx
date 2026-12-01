"use client";

import { ArrowLeft,Copy,KeyRound,Sparkles } from "lucide-react";
import { useCallback,useEffect,useRef,useState } from "react";
import { roleLabels } from "@/lib/project-roles";
import type { ProjectRole } from "@/lib/project-roles";
import type { Activity } from "@/lib/trip";

type Draft={id:string;title:string;items:Activity[];revision:number;createdAt:number};
type Panel={expiresAt:number|null;drafts:Draft[];revision:number;role:ProjectRole};
type Action={action:"issue"|"revoke"}|{action:"apply"|"discard";draftId:string;createdAt:number};

const formatDate=(timestamp:number)=>new Intl.DateTimeFormat("zh-TW",{
  dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Taipei",
}).format(timestamp);

export default function AiProjectPanel({id,title,currency}:{id:string;title:string;currency:string}) {
  const api="/api/projects/"+id+"/ai";
  const tripUrl="/admin/"+id;
  const [data,setData]=useState<Panel|null>(null);
  const [endpoint,setEndpoint]=useState("");
  const [token,setToken]=useState("");
  const [busy,setBusy]=useState(false);
  const [selected,setSelected]=useState<string|null>(null);
  const [error,setError]=useState("");
  const [status,setStatus]=useState("");
  const [pending,setPending]=useState<"issue"|"revoke"|"apply"|"discard"|null>(null);
  const modal=useRef<HTMLDialogElement>(null);

  const refresh=useCallback(async (signal?:AbortSignal)=>{
    const r=await fetch(api,{cache:"no-store",signal});
    const result=await r.json() as Panel & {error?:string};
    if(!r.ok)throw new Error(result.error??"無法讀取 AI 連線。");
    if(!signal?.aborted)setData(result);
  },[api]);

  useEffect(()=>{
    const controller=new AbortController();
    setEndpoint(location.origin+"/api/ai/mcp");
    if(location.hash.startsWith("#draft-"))setSelected(location.hash.slice(7));
    void refresh(controller.signal).catch((e:Error)=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[refresh]);

  const draft=data?.drafts.find(item=>item.id===selected);
  const stale=draft&&data&&draft.revision!==data.revision;
  const canDraft=data&&data.role!=="view";

  function confirm(action:NonNullable<typeof pending>) {
    setPending(action);
    setError("");
    modal.current?.showModal();
  }

  async function change(action:Action) {
    if(busy)return;
    setBusy(true);
    setStatus("");
    setError("");
    try{
      const r=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(action)});
      const result=await r.json() as {token?:string;error?:string};
      if(!r.ok)throw new Error(result.error??"操作失敗。");
      modal.current?.close();
      if(action.action==="issue")setToken(result.token??"");
      if(action.action==="revoke")setToken("");
      if(action.action==="apply"||action.action==="discard")setSelected(null);
      setStatus({issue:"金鑰已產生，請立即複製。",revoke:"連線金鑰已撤銷。",apply:"草稿已加入正式行程。",discard:"草稿已捨棄。"}[action.action]);
      await refresh();
    }catch(e){
      setError(e instanceof Error?e.message:"操作失敗。");
    }finally{setBusy(false);}
  }

  async function copy(value:string,label:string) {
    try{await navigator.clipboard.writeText(value);setStatus("已複製"+label+"。");}
    catch{setStatus("請選取欄位內容後手動複製。");}
  }

  function reload() {
    setError("");
    void refresh().catch((e:Error)=>setError(e.message));
  }

  return <main className="admin-shell">
    <div className="admin-top"><a className="btn" href={tripUrl}><ArrowLeft size={16}/> 返回旅程</a>{data&&<span className="badge">{roleLabels[data.role]}</span>}</div>
    <section className="admin-hero"><div><p>{title}</p><h1>MCP &amp; 草稿</h1></div></section>
    <section className="panel">
      <header className="panel-head"><div className="head-label"><span className="head-icon green"><KeyRound size={18}/></span><h2>MCP 連線</h2></div></header>
      <div className="form">
        <p>支援自訂 Bearer 金鑰的 AI 工具可用此網址連線。金鑰只適用於這趟旅程，30 天後失效。具有編輯權限的連線可直接修改或刪除既有行程，並新增支出與待辦事項。</p>
        <label htmlFor="project-mcp-url">MCP 網址</label>
        <div className="share-copy"><input id="project-mcp-url" readOnly value={endpoint} onFocus={e=>e.currentTarget.select()}/><button className="btn" onClick={()=>void copy(endpoint,"網址")}><Copy size={16}/> 複製</button></div>
        {data&&<div className="share-actions">
          <button className="btn primary" disabled={busy} onClick={()=>data.expiresAt?confirm("issue"):void change({action:"issue"})}>{data.expiresAt?"重新產生金鑰":"產生連線金鑰"}</button>
          {data.expiresAt&&<><button className="btn danger" disabled={busy} onClick={()=>confirm("revoke")}>撤銷金鑰</button><span>{formatDate(data.expiresAt)}（台灣時間）到期</span></>}
        </div>}
        {token&&<><p>金鑰只顯示這一次。請填入 AI 工具的 Bearer Token 設定。</p><div className="share-copy"><input aria-label="連線金鑰" readOnly value={token} onFocus={e=>e.currentTarget.select()}/><button className="btn" onClick={()=>void copy(token,"金鑰")}><Copy size={16}/> 複製</button></div></>}
      </div>
    </section>
    <section className="panel ai-drafts">
      <header className="panel-head"><div className="head-label"><span className="head-icon gold"><Sparkles size={18}/></span><h2>待確認草稿</h2></div><button className="btn" onClick={reload}>重新整理</button></header>
      <div className="form">
        {status&&<p role="status">{status}</p>}
        {error&&<p className="error" role="alert">{error}</p>}
        {!data&&!error&&<p>讀取中…</p>}
        {data&&(canDraft?(data.drafts.length===0&&<p>目前沒有待確認草稿。</p>):<p>此角色可透過 MCP 查看正式行程。</p>)}
        {data?.drafts.map(item=><div className="ai-draft" key={item.id} id={"draft-"+item.id}>
          <button type="button" className="btn" aria-expanded={draft?.id===item.id} onClick={()=>setSelected(selected===item.id?null:item.id)}>{item.title} · {item.items.length} 筆</button>
          {draft?.id===item.id&&<>
            <ol>{item.items.map(activity=><li key={activity.id}>
              <small>{activity.date} · {activity.time}–{activity.end} · {activity.type}</small>
              <strong>{activity.title}</strong>
              {activity.place&&<span>{activity.place}</span>}
              {activity.note&&<span>{activity.note}</span>}
              {activity.cost>0&&<span>預估費用 {currency} {activity.cost.toLocaleString("zh-TW")}</span>}
              {activity.legs?.length?<span>{activity.legs.map(leg=>leg.mode+" "+leg.minutes+" 分鐘").join(" · ")}</span>:null}
              {activity.googleMapsUrl&&<a className="text-link" href={activity.googleMapsUrl} target="_blank" rel="noreferrer">Google Maps</a>}
            </li>)}</ol>
            {stale&&<p className="error">正式行程已有更新，請讓 AI 讀取新版後重新建立草稿。</p>}
            <div className="form-actions"><button className="btn danger" disabled={busy} onClick={()=>confirm("discard")}>捨棄草稿</button><button className="btn primary" disabled={busy||Boolean(stale)} onClick={()=>confirm("apply")}>加入正式行程</button></div>
          </>}
        </div>)}
      </div>
    </section>
    <dialog ref={modal} aria-label="確認操作" onCancel={e=>{if(busy)e.preventDefault();}}>
      <header className="panel-head"><h2>確認操作</h2></header>
      <div className="form">
        <p>{pending==="apply"?"將「"+draft?.title+"」的 "+draft?.items.length+" 筆活動新增到正式行程。":pending==="discard"?"捨棄「"+draft?.title+"」？":pending==="revoke"?"撤銷後，使用這把金鑰的 AI 工具會失去連線。":"重新產生後，舊金鑰會立即失效。"}</p>
        {error&&<p className="error" role="alert">{error}</p>}
        <div className="form-actions"><button className="btn" autoFocus disabled={busy} onClick={()=>modal.current?.close()}>取消</button><button className="btn primary" disabled={busy} onClick={()=>{
          if(pending==="issue"||pending==="revoke")void change({action:pending});
          else if(pending&&draft)void change({action:pending,draftId:draft.id,createdAt:draft.createdAt});
        }}>{busy?"處理中…":"確認"}</button></div>
      </div>
    </dialog>
  </main>;
}
