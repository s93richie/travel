"use client";

import { Copy } from "lucide-react";
import { useCallback,useEffect,useState } from "react";
import type { FormEvent } from "react";
import { memberRoles,roleLabels } from "@/lib/project-roles";
import type { MemberRole,ProjectMember,SiteAccount } from "@/lib/project-roles";

function RoleSelect({initial="view"}:{initial?:MemberRole}) {
  return <label>角色<select name="role" defaultValue={initial}>{memberRoles.map(role=><option key={role} value={role}>{roleLabels[role]}</option>)}</select></label>;
}

export default function ProjectMembers({projectId}:{projectId:string}) {
  const endpoint="/api/projects/"+projectId+"/members";
  const [members,setMembers]=useState<ProjectMember[]|null>(null);
  const [active,setActive]=useState<ProjectMember|null>(null);
  const [revoking,setRevoking]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [loadError,setLoadError]=useState("");
  const [status,setStatus]=useState("");
  const [accountQuery,setAccountQuery]=useState("");
  const [accounts,setAccounts]=useState<SiteAccount[]|null>(null);
  const [accountError,setAccountError]=useState("");
  const [accountRefresh,setAccountRefresh]=useState(0);
  const link=new URL("/admin/"+projectId,location.origin).href;

  const load=useCallback(async (signal?:AbortSignal)=>{
    try {
      setLoadError("");
      const r=await fetch(endpoint,{cache:"no-store",signal});
      const data=await r.json() as {members?:ProjectMember[];error?:string};
      if(!r.ok||!data.members)throw new Error(data.error??"無法讀取成員。");
      if(!signal?.aborted)setMembers(data.members);
    }catch(e) {
      if(!signal?.aborted)setLoadError(e instanceof Error?e.message:"無法讀取成員。");
    }
  },[endpoint]);

  useEffect(()=>{
    const controller=new AbortController();
    void load(controller.signal);
    return ()=>controller.abort();
  },[load]);

  useEffect(()=>{
    const controller=new AbortController();
    setAccounts(null);
    setAccountError("");
    const timer=setTimeout(async ()=>{
      try {
        const query=new URLSearchParams({accounts:accountQuery});
        const r=await fetch(endpoint+"?"+query,{cache:"no-store",signal:controller.signal});
        const data=await r.json() as {accounts?:SiteAccount[];error?:string};
        if(!r.ok||!data.accounts)throw new Error(data.error??"無法讀取登入帳號。");
        if(!controller.signal.aborted)setAccounts(data.accounts);
      } catch(e) {
        if(!controller.signal.aborted)setAccountError(e instanceof Error?e.message:"無法讀取登入帳號。");
      }
    },200);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[accountQuery,accountRefresh,endpoint]);

  async function change(method:"POST"|"PATCH"|"DELETE",data:Record<string,FormDataEntryValue>,form?:HTMLFormElement) {
    if(busy)return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const r=await fetch(endpoint,{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
      const result=await r.json() as {saved?:boolean;error?:string};
      if(!r.ok||!result.saved)throw new Error(result.error??"無法儲存成員。");
      form?.reset();
      setActive(null);
      setRevoking(false);
      setStatus(method==="POST"?"accountId" in data?"已授予旅程權限。請對方重新整理「我的旅程」。":"邀請已建立，可以把登入連結傳給對方。":method==="PATCH"?"成員設定已更新。":"已撤銷帳號權限。");
      setAccountRefresh(value=>value+1);
      await load();
    }catch(e){
      setError(e instanceof Error?e.message:"無法儲存成員。");
    }finally{
      setBusy(false);
    }
  }

  function submit(e:FormEvent<HTMLFormElement>,member?:ProjectMember) {
    e.preventDefault();
    const form=e.currentTarget;
    const data=Object.fromEntries(new FormData(form));
    void change(member?"PATCH":"POST",member?{...data,id:member.id}:data,member?undefined:form);
  }

  return <div className="form project-members">
    <form className="project-member-form" onSubmit={e=>{
      e.preventDefault();
      const form=e.currentTarget;
      void change("POST",Object.fromEntries(new FormData(form)),form);
    }}>
      <h3>已登入帳號</h3>
      <p className="form-intro">選擇已登入旅途手帳、尚未加入本旅程的帳號。已受邀的帳號可在下方修改角色。</p>
      <div className="form-grid">
        <label>搜尋姓名或 Email<input type="search" value={accountQuery} maxLength={254} onChange={e=>setAccountQuery(e.target.value)}/></label>
        <div className="form-actions"><button type="button" className="btn" onClick={()=>setAccountRefresh(value=>value+1)}>更新帳號清單</button></div>
      </div>
      {accountError&&<p className="error" role="alert">{accountError}</p>}
      <label>選擇帳號<select name="accountId" required defaultValue="" disabled={!accounts?.length||busy}>
        <option value="" disabled>{accountError?"帳號讀取失敗":accounts===null?"讀取帳號中…":accounts.length?"請選擇帳號":"沒有符合條件的帳號"}</option>
        {accounts?.map(account=><option key={account.userId} value={account.userId}>{account.displayName?account.displayName+" · ":""}{account.email}</option>)}
      </select></label>
      <div className="form-grid"><label>暱稱<input name="nickname" maxLength={40} placeholder="選填"/></label><RoleSelect initial="edit"/></div>
      <div className="form-actions"><button className="btn primary" type="submit" disabled={busy||!accounts?.length}>授予權限</button></div>
    </form>
    <form className="project-member-form" onSubmit={submit}>
      <h3>以 Email 邀請</h3>
      <label>ChatGPT 帳號 Email<input name="email" type="email" maxLength={254} placeholder="name@example.com" required/></label>
      <div className="form-grid"><label>暱稱<input name="nickname" maxLength={40} placeholder="例如：小陳"/></label><RoleSelect/></div>
      <div className="form-actions"><button className="btn primary" type="submit" disabled={busy}>新增邀請</button></div>
    </form>
    <label className="project-member-link">旅程登入連結
      <span className="share-copy"><input aria-label="旅程登入連結" readOnly value={link} onFocus={e=>e.currentTarget.select()}/><button type="button" className="btn" onClick={async()=>{
        try{await navigator.clipboard.writeText(link);setStatus("已複製旅程登入連結。");}
        catch{setStatus("請選取欄位中的網址並手動複製。");}
      }}><Copy size={15}/> 複製</button></span>
    </label>
    <section className="project-member-list" aria-label="受邀成員">
      <h3>受邀成員</h3>
      {loadError?<p className="error" role="alert">{loadError} <button className="text-link" onClick={()=>void load()}>重試</button></p>:members===null?<p>讀取成員中…</p>:members.length===0?<p>尚未邀請成員。</p>:members.map(member=><div className="project-member-row" key={member.id}>
        <div><strong>{member.nickname||"未設定暱稱"}</strong><small>{member.email}</small><small>{roleLabels[member.role]} · {member.joined?"已加入":"待登入"}</small></div>
        <button className="btn" disabled={busy} onClick={()=>{setActive(member);setRevoking(false);setError("");}} aria-label={"編輯 "+(member.nickname||member.email)}>編輯</button>
        {active?.id===member.id&&<form className="project-member-form" onSubmit={e=>submit(e,member)}>
          <div className="form-grid"><label>暱稱<input name="nickname" maxLength={40} defaultValue={member.nickname}/></label><RoleSelect initial={member.role}/></div>
          {revoking&&<p>撤銷後，此帳號會失去專案角色。仍啟用的免登入連結可繼續使用。</p>}
          <div className="form-actions">
            <button type="button" className="btn" disabled={busy} onClick={()=>{setActive(null);setRevoking(false);}}>取消</button>
            <button type="button" className="btn danger" disabled={busy} onClick={()=>revoking?void change("DELETE",{id:member.id}):setRevoking(true)}>{revoking?"確認撤銷":"撤銷權限"}</button>
            {!revoking&&<button type="submit" className="btn primary" disabled={busy}>儲存</button>}
          </div>
        </form>}
      </div>)}
    </section>
    {error&&<p className="error" role="alert">{error}</p>}
    {status&&<p className="form-intro" role="status">{status}</p>}
  </div>;
}
