"use client";

import { Copy, Eye, Pencil } from "lucide-react";
import { useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";

type Role = "view"|"edit";
type Tokens = {view:string|null;edit:string|null};
type Action = "enable"|"rotate"|"disable";
const roles = [
  {role:"view" as const,icon:Eye,title:"查看連結",description:"有連結即可查看行程、清單和旅費。"},
  {role:"edit" as const,icon:Pencil,title:"共編連結",description:"有連結即可編輯行程與清單，以及新增支出。"},
];

export default function ProjectSharing({id,tokens,setTokens}:{id:string;tokens:Tokens;setTokens:Dispatch<SetStateAction<Tokens>>}) {
  const [pending,setPending]=useState<{role:Role;action:Action}|null>(null);
  const [status,setStatus]=useState("");
  const [error,setError]=useState("");
  const busy=useRef(false);
  const [saving,setSaving]=useState(false);

  async function change(role:Role,action:Action) {
    if(busy.current)return;
    busy.current=true;
    setSaving(true);
    setStatus("");
    setError("");
    try {
      const r=await fetch("/api/projects/"+id,{
        method:"PATCH",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({role,action,current:tokens[role]}),
      });
      const data=await r.json() as {token:string|null;error?:string};
      if(!r.ok)throw new Error(data.error??"更新連結失敗。");
      setTokens(old=>({...old,[role]:data.token}));
      setPending(null);
      setStatus(action==="disable"?"連結已停用。":action==="rotate"?"已產生新連結，舊連結已失效。":"連結已啟用。");
    }catch(e){setError(e instanceof Error?e.message:"更新連結失敗。");}
    finally {busy.current=false;setSaving(false);}
  }

  return <div className="form share-form">
    <p className="form-intro">團員可免登入使用連結。轉傳連結也會轉交對應權限，請只將共編連結給需要編輯的人。</p>
    {roles.map(({role,icon:Icon,title,description})=>{
      const token=tokens[role];
      const url=token?location.origin+"/share#"+token:"";
      return <section className="share-option" key={role}>
        <div className="head-label"><span className={"head-icon "+(role==="edit"?"gold":"green")}><Icon size={17}/></span><h3>{title}</h3><span className="link-state">{token?"已啟用":"已停用"}</span></div>
        <p>{description}</p>
        {token ? <>
          <div className="share-copy"><input readOnly aria-label={title} value={url} onFocus={e=>e.target.select()}/><button className="btn primary" onClick={async()=>{
            setError("");setStatus("");
            try{await navigator.clipboard.writeText(url);setStatus("已複製"+title+"。");}
            catch{setStatus("請選取欄位中的網址並手動複製。");}
          }}><Copy size={15}/> 複製</button></div>
          {pending?.role===role ? <div className="share-actions"><span>舊連結將失效。</span><button className="btn" disabled={saving} onClick={()=>setPending(null)}>取消</button><button className="btn danger" disabled={saving} onClick={()=>void change(role,pending.action)}>{pending.action==="disable"?"確認停用":"確認換新"}</button></div> : <div className="share-actions"><button className="text-link" disabled={saving} onClick={()=>setPending({role,action:"rotate"})}>換新連結</button><button className="text-link" disabled={saving} onClick={()=>setPending({role,action:"disable"})}>停用</button></div>}
        </> : <button className="btn" disabled={saving} onClick={()=>void change(role,"enable")}>啟用{title}</button>}
      </section>;
    })}
    {status&&<p className="form-intro" role="status">{status}</p>}
    {error&&<p className="error" role="alert">{error}</p>}
  </div>;
}
