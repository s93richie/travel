"use client";

import { ArrowRight, ChevronRight, Pencil, Plus, RefreshCw, Trash2, UsersRound, Wallet, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { digitsFor, expenseCategories, originalAmount, splitCurrencies, summarize, taipeiToday, twd } from "@/lib/split";
import type { SplitCurrency, SplitData, SplitExpense } from "@/lib/split";

import { ExpenseExport } from "./expense-export";

type SplitContext = {projectId?:string;shared?:boolean};

class SplitRequestError extends Error {
  constructor(message:string,readonly code?:string) {super(message);}
}

async function splitRequest<T>(context:SplitContext,method="GET",payload?:unknown,signal?:AbortSignal,summary=false):Promise<T> {
  const params=new URLSearchParams();
  if(context.projectId)params.set("project",context.projectId);
  if(summary)params.set("summary","1");
  const endpoint="/api/split"+(params.size?"?"+params:"");
  const headers:Record<string,string>={};
  if(context.shared)headers.Authorization="Bearer "+location.hash.slice(1);
  if(payload!==undefined)headers["Content-Type"]="application/json";
  const response=await fetch(endpoint,{method,headers,body:payload===undefined?undefined:JSON.stringify(payload),cache:"no-store",signal});
  const data=await response.json() as T & {error?:string;code?:string};
  if(!response.ok)throw new SplitRequestError(data.error??"分帳暫時無法存取。",data.code);
  return data;
}

function useSplitData({projectId,shared}:SplitContext,refreshWhileVisible=false) {
  const [data,setData]=useState<SplitData|null>(null);
  const [loadError,setLoadError]=useState("");
  const request=useRef(0);

  async function refresh(signal?:AbortSignal,quiet=false) {
    const version=++request.current;
    try {
      const next=await splitRequest<SplitData>({projectId,shared},"GET",undefined,signal);
      if(version===request.current&&!signal?.aborted){setData(next);setLoadError("");}
    } catch(e) {
      if(version!==request.current||signal?.aborted||quiet)return;
      setLoadError(e instanceof Error?e.message:"無法讀取分帳資料。");
    }
  }

  useEffect(()=>{
    const controller=new AbortController();
    void refresh(controller.signal);
    const timer=refreshWhileVisible?setInterval(()=>{
      if(document.visibilityState==="visible")void refresh(controller.signal,true);
    },15000):undefined;
    return ()=>{controller.abort();clearInterval(timer);};
  },[projectId,shared,refreshWhileVisible]);

  return {data,loadError,refresh};
}

export function SplitMembers({projectId}:Pick<SplitContext,"projectId">) {
  const {data,loadError,refresh}=useSplitData({projectId});
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const form=useRef<HTMLFormElement>(null);
  const busy=useRef(false);

  async function change(payload:{action:"add";name:string}|{action:"archive"|"restore";id:string}) {
    if(busy.current)return;
    busy.current=true;setPending(true);setError("");
    try {
      await splitRequest({projectId},"PATCH",payload);
      if(payload.action==="add")form.current?.reset();
      await refresh();
    }catch(e){setError(e instanceof Error?e.message:"無法更新人員。");}
    finally {busy.current=false;setPending(false);}
  }

  return <section className="split-members" aria-label="分帳人員清單">
    <h3><UsersRound size={16}/> 分帳人員</h3>
    <p className="form-intro">加入可選的付款人與分帳人。停用成員會保留既有的分帳紀錄。</p>
    {data?.members.length===0&&<p className="form-intro">尚未加入人員。</p>}
    {data?.members.map(person=><div className="member-row" key={person.id}>
      <span>{person.name}{!person.active&&<small>已停用</small>}</span>
      <button type="button" className="text-link" disabled={pending} onClick={()=>void change({action:person.active?"archive":"restore",id:person.id})}>{person.active?"停用":"恢復"}</button>
    </div>)}
    <form ref={form} className="member-add" onSubmit={e=>{e.preventDefault();void change({action:"add",name:String(new FormData(e.currentTarget).get("member")??"")});}}>
      <input name="member" aria-label="人員名稱" placeholder="輸入人員名稱" maxLength={50} required/>
      <button type="submit" className="btn" disabled={pending||data===null}><Plus size={15}/> 新增人員</button>
    </form>
    {loadError&&<p className="error" role="alert">{loadError} <button type="button" className="text-link" onClick={()=>void refresh()}>重試</button></p>}
    {error&&<p className="error" role="alert">{error}</p>}
  </section>;
}

const captured = new Intl.DateTimeFormat("zh-TW",{timeZone:"Asia/Taipei",dateStyle:"short",timeStyle:"short"});
const rateLabel=(expense:SplitExpense)=>expense.rateSource==="manual"?"手動輸入":expense.rateSource==="frankfurter"?"Frankfurter":"台幣";

const budgetDisplay=(amount:number,currency:SplitCurrency)=>currency==="TWD"?twd(Math.round(amount)):originalAmount(Math.round(amount*10**digitsFor(currency)),currency);

export function ExpenseOverview({projectId,shared,currency,budget,onOpen}:SplitContext & {currency:SplitCurrency;budget:number;onOpen:()=>void}) {
  const [spent,setSpent]=useState<number|null>(null);
  useEffect(()=>{
    const controller=new AbortController();
    const refresh=()=>void splitRequest<{total:number}>({projectId,shared},"GET",undefined,controller.signal,true)
      .then(data=>{if(!controller.signal.aborted)setSpent(data.total);}).catch(()=>{});
    refresh();
    const timer=setInterval(()=>{if(document.visibilityState==="visible")refresh();},15000);
    return ()=>{controller.abort();clearInterval(timer);};
  },[projectId,shared]);

  return <section className="panel summary">
    <header className="panel-head"><div className="head-label"><span className="head-icon peach"><Wallet size={18}/></span><h2>旅費概覽</h2></div>
      <button className="text-link" onClick={onOpen}>查看預算與分帳 <ChevronRight size={14}/></button></header>
    <div className="summary-body"><div className="summary-row"><strong>{spent===null?"—":twd(spent)}</strong><span>預算 {budgetDisplay(budget,currency)}</span></div>
      {currency==="TWD"&&budget>0&&spent!==null&&<progress aria-label="預算使用比例" value={Math.min(100,spent*100/budget)} max={100}/>}
    </div>
  </section>;
}

function BudgetSummary({budget,currency,estimate,spent,onEdit}:{budget:number;currency:SplitCurrency;estimate:number;spent:number;onEdit?:()=>void}) {
  const [quote,setQuote]=useState<{currency:SplitCurrency;rate:string;rateDate:string}|null>(null);
  const [error,setError]=useState(false);
  useEffect(()=>{
    if(currency==="TWD"||!budget)return;
    const controller=new AbortController();
    setError(false);
    fetch("/api/split/rate?currency="+currency,{signal:controller.signal}).then(async response=>{
      if(!response.ok)throw new Error();
      const fx=await response.json() as {rate:string;rateDate:string};
      if(!controller.signal.aborted)setQuote({...fx,currency});
    }).catch(()=>{if(!controller.signal.aborted)setError(true);});
    return ()=>controller.abort();
  },[currency,budget]);
  const foreign=currency!=="TWD";
  const activeQuote=quote?.currency===currency?quote:null;
  const comparable=budget===0||!foreign?Math.round(budget):activeQuote?Math.round(budget*Number(activeQuote.rate)):null;
  const remaining=comparable===null?null:comparable-spent;
  const prefix=foreign&&budget>0?"約 ":"";
  return <section className="split-section">
    <h3>預算總覽</h3>
    <div className="split-totals budget-totals">
      <div><span>旅程預算</span><strong>{budgetDisplay(budget,currency)}</strong>{foreign&&budget>0&&comparable!==null&&<small>約 {twd(comparable)}</small>}{onEdit&&<button type="button" className="text-link" onClick={onEdit}>編輯預算 <Pencil size={13}/></button>}</div>
      <div><span>已記帳支出</span><strong>{twd(spent)}</strong></div>
      <div><span>剩餘預算</span><strong className={remaining!==null&&remaining<0?"negative":""}>{remaining===null?"—":prefix+twd(remaining)}</strong></div>
      <div><span>行程預估</span><strong>{budgetDisplay(estimate,currency)}</strong></div>
    </div>
    {comparable!==null&&comparable>0&&<progress aria-label="預算使用比例" value={Math.min(100,spent*100/comparable)} max={100}/>}
    {foreign&&budget>0&&<p className="form-intro budget-note">{activeQuote?"預算依 "+activeQuote.rateDate+" 參考匯率換算，支出依各筆入帳匯率加總。":error?"暫時無法換算外幣預算。":"正在讀取預算換算匯率…"}</p>}
  </section>;
}

export default function SplitExpenses({projectId,shared,currency,budget,estimate,onManageMembers,onEditBudget}:SplitContext & {
  currency:SplitCurrency;budget:number;estimate:number;onManageMembers?:()=>void;onEditBudget?:()=>void;
}) {
  const context={projectId,shared};
  const {data,loadError,refresh}=useSplitData(context,true);
  const [formError,setFormError]=useState("");
  const [deleteError,setDeleteError]=useState("");
  const [pending,setPending]=useState(false);
  const [manual,setManual]=useState(false);
  const [split,setSplit]=useState(false);
  const [quote,setQuote]=useState<{currency:SplitCurrency;rate:string;rateDate:string}|null>(null);
  const [quotePending,setQuotePending]=useState(false);
  const [quoteError,setQuoteError]=useState("");
  const [selectedCurrency,setSelectedCurrency]=useState(currency);
  const [participants,setParticipants]=useState<string[]>([]);
  const [deleting,setDeleting]=useState<SplitExpense|null>(null);
  const form=useRef<HTMLFormElement>(null);
  const addDialog=useRef<HTMLDialogElement>(null);
  const deleteDialog=useRef<HTMLDialogElement>(null);
  const operation=useRef(false);
  const newId=useRef("");
  const active=data?.members.filter(person=>person.active)??[];
  const names=new Map(data?.members.map(person=>[person.id,person.name]));
  const name=(id:string)=>names.get(id)??"成員";
  const summary=data?summarize(data.members,data.expenses):null;
  const canAdd=data?.role==="admin"||data?.role==="edit";

  function openAdd() {
    form.current?.reset();
    setSelectedCurrency(currency);setSplit(active.length>0);setManual(false);setParticipants([]);setFormError("");setQuote(null);setQuoteError("");
    newId.current=crypto.randomUUID();
    addDialog.current?.showModal();
  }

  async function previewRate() {
    setQuotePending(true);setQuoteError("");
    try {
      const response=await fetch("/api/split/rate?currency="+selectedCurrency);
      if(!response.ok)throw new Error("目前無法取得參考匯率，可以手動輸入。");
      const result=await response.json() as {rate:string;rateDate:string};
      setQuote({...result,currency:selectedCurrency});
    }catch(e){setQuoteError(e instanceof Error?e.message:"無法讀取匯率。");}
    finally{setQuotePending(false);}
  }

  async function add(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(operation.current)return;
    const activeParticipants=active.filter(person=>participants.includes(person.id)).map(person=>person.id);
    if(split&&activeParticipants.length===0){setFormError("請選擇至少一位分帳人。");return;}
    const fields=new FormData(event.currentTarget);
    operation.current=true;setPending(true);setFormError("");
    try {
      await splitRequest(context,"POST",{
        id:newId.current,title:fields.get("title"),spentOn:fields.get("spentOn"),
        currency:selectedCurrency,amount:fields.get("amount"),category:fields.get("category"),payerId:split?fields.get("payerId"):null,
        participants:split?activeParticipants:[],manualRate:selectedCurrency!=="TWD"&&manual?fields.get("manualRate"):undefined,
      });
      addDialog.current?.close();
      await refresh();
    } catch(e) {
      setFormError(e instanceof Error?e.message:"無法新增支出。");
      if(e instanceof SplitRequestError&&e.code==="RATE_UNAVAILABLE")setManual(true);
    } finally {operation.current=false;setPending(false);}
  }

  function openDelete(expense:SplitExpense) {
    setDeleting(expense);setDeleteError("");
    deleteDialog.current?.showModal();
  }

  async function remove() {
    if(!deleting||operation.current)return;
    operation.current=true;setPending(true);setDeleteError("");
    try {
      await splitRequest(context,"DELETE",{id:deleting.id});
      deleteDialog.current?.close();
      setDeleting(null);
      await refresh();
    }catch(e){setDeleteError(e instanceof Error?e.message:"無法刪除消費。");}
    finally {operation.current=false;setPending(false);}
  }

  return <section className="panel secondary-panel split-panel" aria-label="預算與分帳">
    <header className="panel-head"><div className="head-label"><span className="head-icon green"><Wallet size={18}/></span><h2>預算與分帳</h2></div>
      <div className="topbar-actions"><button type="button" className="icon-btn" aria-label="更新支出" onClick={()=>void refresh()}><RefreshCw size={17}/></button>{canAdd&&<button type="button" className="btn primary" onClick={openAdd}><Plus size={16}/> 新增支出</button>}</div>
    </header>
    {loadError&&<p className="empty error" role="alert">{loadError}</p>}
    {data&&summary?<div className="section-body split-content">
      {!active.length&&<div className="split-empty">需要分帳時，請由管理員加入人員。{data.role==="admin"&&onManageMembers&&<button type="button" className="text-link" onClick={onManageMembers}>開啟設定</button>}</div>}
      <BudgetSummary budget={budget} currency={currency} estimate={estimate} spent={summary.total} onEdit={onEditBudget}/>
      {data.role==="admin"&&!shared&&<ExpenseExport key={projectId??"personal"} projectId={projectId}/>}
      <section className="split-section"><h3>每人分帳狀況</h3>
      {summary.balances.length===0?<p className="empty">加入人員後會顯示代墊與應分攤金額。</p>:<div className="split-table-wrap"><table className="split-table"><thead><tr><th scope="col">人員</th><th scope="col">已代墊</th><th scope="col">應分攤</th><th scope="col">結算</th></tr></thead><tbody>
        {summary.balances.map(person=><tr key={person.id}><th scope="row">{person.name}{!person.active&&<small>已停用</small>}</th><td>{twd(person.paid)}</td><td>{twd(person.share)}</td><td className={person.balance<0?"negative":""}>{person.balance<0?"應付 "+twd(-person.balance):person.balance>0?"應收 "+twd(person.balance):"已平衡"}</td></tr>)}
      </tbody></table></div>}</section>
      <section className="split-section"><h3>建議轉帳</h3>
        {summary.transfers.length===0?<p className="empty">{data.expenses.some(expense=>expense.shares.length)?"目前分帳金額已平衡。":"加入需要分帳的支出後會計算應付與應收金額。"}</p>:<ul className="split-transfers">
          {summary.transfers.map(transfer=><li key={transfer.from+":"+transfer.to}><span>{name(transfer.from)} <ArrowRight size={14}/> {name(transfer.to)}</span><strong>{twd(transfer.amount)}</strong></li>)}
        </ul>}
      </section>
      <section className="split-section"><h3>支出明細</h3>
        {data.expenses.length===0?<p className="empty">尚未記錄支出。</p>:data.expenses.map(expense=><article className="split-record" key={expense.id}>
          <div className="split-record-head"><div><h4>{expense.title}</h4><small>{expense.spentOn} · {expense.category} · {expense.payerId?name(expense.payerId)+" 付款":"單筆支出"}</small></div>
            <div className="split-record-amount"><strong>{twd(expense.amountTwd)}</strong><small>{originalAmount(expense.amountMinor,expense.currency)}</small></div>
            {data.role==="admin"&&<button type="button" className="icon-btn" aria-label={"刪除 "+expense.title} onClick={()=>openDelete(expense)}><Trash2 size={16}/></button>}
          </div>
          <details><summary>{expense.shares.length?"分攤與匯率":"匯率明細"}</summary>
            <p>1 {expense.currency} = {expense.rate} TWD · {rateLabel(expense)}</p>
            <p>報價日 {expense.rateDate} · 入帳時間 {captured.format(expense.capturedAt)}（台灣時間）</p>
            <ul className="split-shares">{expense.shares.map(share=><li key={share.id}>{name(share.id)} {twd(share.amount)}</li>)}</ul>
          </details>
        </article>)}
        <p className="form-intro"><small>每個旅程最多可保留 1,000 筆未刪除的支出。</small></p>
      </section>
    </div>:!loadError&&<p className="empty">讀取分帳資料中…</p>}
    <dialog ref={addDialog} aria-label="新增支出" onCancel={e=>{if(pending||quotePending)e.preventDefault();}}>
      <div className="dialog-inner"><header className="panel-head"><h2>新增支出</h2><button className="icon-btn" type="button" aria-label="關閉" disabled={pending||quotePending} onClick={()=>addDialog.current?.close()}><X size={18}/></button></header>
        <form className="form" ref={form} onSubmit={add}>
          <label>消費名稱<input name="title" required maxLength={120} placeholder="例如：第一天晚餐"/></label>
          <div className="form-grid"><label>消費日期<input name="spentOn" type="date" required defaultValue={taipeiToday()} max={taipeiToday()}/></label><label>分類<select name="category" defaultValue="其他">{expenseCategories.map(category=><option key={category}>{category}</option>)}</select></label></div>
          <div className="form-grid"><label>幣別<select value={selectedCurrency} disabled={quotePending||pending} onChange={e=>{setSelectedCurrency(e.target.value as SplitCurrency);setManual(false);setQuote(null);setQuoteError("");}}>{splitCurrencies.map(code=><option key={code}>{code}</option>)}</select></label><label>原幣金額<input name="amount" type="number" min={digitsFor(selectedCurrency)?0.01:1} max={1000000000} step={digitsFor(selectedCurrency)?0.01:1} required/></label></div>
          {active.length>0&&<label className="manual-rate"><input type="checkbox" checked={split} onChange={e=>setSplit(e.target.checked)}/> 這筆支出需要分帳</label>}
          {split&&<><label>付款人<select name="payerId" required defaultValue=""><option value="" disabled>選擇付款人</option>{active.map(person=><option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
          <fieldset className="split-participants"><legend>分帳人員</legend>
            <div className="participant-actions"><span>已選 {participants.length} 人</span><button className="text-link" type="button" onClick={()=>setParticipants(active.map(person=>person.id))}>全選</button><button className="text-link" type="button" onClick={()=>setParticipants([])}>清空</button></div>
            <div className="participants">{active.map(person=><label key={person.id}><input type="checkbox" checked={participants.includes(person.id)} onChange={e=>setParticipants(old=>e.target.checked?[...old,person.id]:old.filter(id=>id!==person.id))}/>{person.name}</label>)}</div>
          </fieldset></>}
          {selectedCurrency!=="TWD"&&<><label className="manual-rate"><input type="checkbox" checked={manual} onChange={e=>setManual(e.target.checked)}/> 手動輸入匯率</label>
          {manual?<label>1 {selectedCurrency} 等於多少台幣<input name="manualRate" inputMode="decimal" placeholder="例如：0.215" maxLength={18} required/></label>:<div className="form-intro">
            <p>儲存時取最新參考匯率，並保留本筆使用的匯率。</p>
            <button type="button" className="text-link" disabled={quotePending||pending} onClick={()=>void previewRate()}>{quotePending?"查詢中…":"查看目前匯率"}</button>
            {quote?.currency===selectedCurrency&&<p role="status">1 {selectedCurrency} = {quote.rate} TWD（報價日 {quote.rateDate}）</p>}
            {quoteError&&<p className="error" role="alert">{quoteError}</p>}
          </div>}</>}
          {split&&<p className="form-intro">換算後以台幣整元均分，尾差依人員清單順序分配。</p>}
          {formError&&<p className="error" role="alert">{formError}</p>}
          <div className="form-actions"><button type="submit" className="btn primary" disabled={pending||quotePending}>{pending?"儲存中…":"儲存支出"}</button></div>
        </form>
      </div>
    </dialog>
    <dialog ref={deleteDialog} aria-label="刪除消費" onCancel={e=>{if(pending)e.preventDefault();}}>
      <div className="dialog-inner"><header className="panel-head"><h2>刪除消費</h2></header>
        <div className="form"><p>移除「{deleting?.title}」並更新預算與分帳。</p>
          {deleteError&&<p className="error" role="alert">{deleteError}</p>}
          <div className="form-actions"><button type="button" className="btn" disabled={pending} onClick={()=>deleteDialog.current?.close()}>取消</button><button type="button" className="btn danger" disabled={pending} onClick={()=>void remove()}>確認刪除</button></div>
        </div>
      </div>
    </dialog>
  </section>;
}
