import { z } from "zod";
import { findProject, findShared, projectId, shareToken } from "./projects";
import { membershipWriteGuard,resolveProjectAccess } from "./project-access";
import type { ProjectAccess } from "./project-access";
import { db, siteIdentity } from "./trip-server";
import { amountMinor, apportion, convertToTwd, expenseCategories, splitCurrencies, taipeiToday } from "./split";
import type { SplitCurrency, SplitExpense, SplitMember } from "./split";

type LedgerAccess={scope:string;role:"admin"|"edit"|"view";token:string|null;id:string|null;member:ProjectAccess|null};

export async function ledgerAccess(req:Request):Promise<LedgerAccess|null> {
  if(req.headers.has("authorization")) {
    const token=shareToken(req);
    const project=token?await findShared(token):null;
    if(!token||!project)return null;
    const role=project.edit_token===token?"edit" as const:"view" as const;
    return {scope:"project:"+project.id,role,token,id:project.id,member:null};
  }
  const user=await siteIdentity();
  if(!user)return null;
  const id=new URL(req.url).searchParams.get("project");
  if(!id)return user.owner?{scope:"personal:"+user.userId,role:"admin",token:null,id:null,member:null}:null;
  if(!projectId.safeParse(id).success)return null;
  const member=await resolveProjectAccess(user,id);
  if(!member||!await findProject(id))return null;
  return {scope:"project:"+id,role:member.role==="owner"?"admin":member.role,token:null,id,member};
}

export function ledgerWriteGuard(access:LedgerAccess,adminOnly=false) {
  if(!access.id)return {sql:"",args:[]};
  if(access.token)return {sql:" AND EXISTS (SELECT 1 FROM projects WHERE id=? AND edit_token=?)",args:[access.id,access.token]};
  const project={sql:" AND EXISTS (SELECT 1 FROM projects WHERE id=?)",args:[access.id]};
  if(!access.member)return project;
  const member=membershipWriteGuard(access.id,access.member,adminOnly);
  return {sql:project.sql+member.sql,args:[...project.args,...member.args]};
}

type ExpenseRow = Omit<SplitExpense,"shares"> & {shares:string};
const memberQuery="SELECT id,name,active FROM split_members WHERE scope=? ORDER BY created_at,id";
const expenseQuery="SELECT id,title,category,spent_on AS spentOn,currency,amount_minor AS amountMinor,amount_twd AS amountTwd,rate,rate_date AS rateDate,rate_source AS rateSource,payer_id AS payerId,created_at AS capturedAt,shares FROM expense_entries WHERE scope=? AND deleted_at IS NULL";
const expenseOrder=" ORDER BY spent_on DESC,created_at DESC,id DESC";
const unpackExpense=(expense:ExpenseRow)=>({...expense,shares:JSON.parse(expense.shares) as SplitExpense["shares"]});

export async function readLedger(scope:string) {
  const [members,expenses]=await db().batch([
    db().prepare(memberQuery).bind(scope),
    db().prepare(expenseQuery+" ORDER BY spent_on DESC,created_at DESC,id").bind(scope),
  ]);
  return {members:members.results as SplitMember[],expenses:(expenses.results as ExpenseRow[]).map(unpackExpense)};
}

export async function listSplitMembers(scope:string) {
  const result=await db().prepare(memberQuery).bind(scope).all<SplitMember>();
  return result.results;
}

export async function readExpenses(scope:string,limit:number,beforeId?:string) {
  const before=beforeId?" AND (spent_on,created_at,id)<(SELECT spent_on,created_at,id FROM expense_entries WHERE scope=? AND id=?)":"";
  const result=await db().prepare(expenseQuery+before+expenseOrder+" LIMIT ?")
    .bind(scope,...(beforeId?[scope,beforeId]:[]),limit).all<ExpenseRow>();
  return result.results.map(unpackExpense);
}

const rateResponse = z.object({date:z.string().date(),base:z.string(),quote:z.literal("TWD"),rate:z.number().finite().positive()});
export async function expenseRate(currency:SplitCurrency,manualRate?:string) {
  const today=taipeiToday();
  if(currency==="TWD")return {rate:"1",rateDate:today,rateSource:"twd" as const};
  if(manualRate)return {rate:manualRate,rateDate:today,rateSource:"manual" as const};
  const response=await fetch("https://api.frankfurter.dev/v2/rate/"+currency+"/TWD",{
    cache:"no-store",signal:AbortSignal.timeout(6500),
  });
  if(!response.ok)throw new Error("匯率來源暫時無法查詢。");
  const latest=rateResponse.parse(await response.json());
  if(latest.base!==currency||latest.date>today)throw new Error("匯率回應格式有誤。");
  return {rate:latest.rate.toFixed(10).replace(/\.?0+$/,""),rateDate:latest.date,rateSource:"frankfurter" as const};
}

const id=z.string().uuid();
export const expenseRequest=z.object({
  id,title:z.string().trim().min(1).max(120),
  spentOn:z.string().date().refine(value=>value>="1999-01-01"&&value<=taipeiToday(),{message:"消費日期須為今天或過去。"}),
  currency:z.enum(splitCurrencies),amount:z.string().trim().max(15),
  category:z.enum(expenseCategories).default("其他"),
  payerId:id.nullable(),participants:z.array(id).max(100).refine(ids=>new Set(ids).size===ids.length),
  manualRate:z.string().trim().regex(/^\d{1,7}(?:\.\d{1,10})?$/).optional(),
}).refine(expense=>Boolean(expense.payerId)===Boolean(expense.participants.length));

export class ExpenseWriteError extends Error {
  constructor(message:string,readonly status:number,readonly code?:string){super(message);}
}

export async function saveExpense(scope:string,expense:z.output<typeof expenseRequest>,guard:ReturnType<typeof ledgerWriteGuard>) {
  const minor=amountMinor(expense.amount,expense.currency);
  if(minor===null)throw new ExpenseWriteError("金額有誤，請確認該幣別可用的小數位數。",400);
  const already=()=>db().prepare(
    "SELECT title,category,spent_on AS spentOn,currency,amount_minor AS amountMinor,payer_id AS payerId,shares,rate,rate_source AS rateSource,deleted_at AS deletedAt FROM expense_entries WHERE scope=? AND id=?"
  ).bind(scope,expense.id).first<ExpenseRow & {deletedAt:number|null}>();
  const checkExisting=(row:ExpenseRow & {deletedAt:number|null})=>{
    if(row.deletedAt!==null)throw new ExpenseWriteError("這筆消費已由管理員刪除。",409);
    const ids=(JSON.parse(row.shares) as SplitExpense["shares"]).map(share=>share.id);
    const manualRate=expense.currency==="TWD"?undefined:expense.manualRate;
    if(row.title!==expense.title||row.category!==expense.category||row.spentOn!==expense.spentOn||
      row.currency!==expense.currency||row.amountMinor!==minor||row.payerId!==expense.payerId||
      JSON.stringify(ids)!==JSON.stringify(expense.participants)||
      (row.rateSource==="manual"?row.rate:undefined)!==manualRate) {
      throw new ExpenseWriteError("此請求 ID 已用於其他支出，請使用新的 UUID。",409);
    }
    return {created:false};
  };
  const existing=await already();
  if(existing)return checkExisting(existing);

  const fx=await expenseRate(expense.currency,expense.manualRate).catch(()=>null);
  if(!fx)throw new ExpenseWriteError("查不到目前的參考匯率，可改用手動輸入匯率。",503,"RATE_UNAVAILABLE");
  const twd=convertToTwd(minor,expense.currency,fx.rate);
  if(twd===null)throw new ExpenseWriteError("換算後須介於 NT$1 與 NT$1,000,000,000。請確認金額及匯率。",400);
  const shares=expense.payerId?apportion(twd,expense.participants):[];
  const required=expense.payerId?[...new Set([expense.payerId,...expense.participants])]:[];
  const result=await db().prepare(
    "INSERT INTO expense_entries (id,scope,title,category,spent_on,currency,amount_minor,amount_twd,rate,rate_date,rate_source,payer_id,shares,created_at) "+
    "SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM split_members WHERE scope=? AND active=1 AND id IN (SELECT value FROM json_each(?)))=? "+
    "AND (SELECT COUNT(*) FROM expense_entries WHERE scope=? AND deleted_at IS NULL)<1000"+guard.sql+" ON CONFLICT(id) DO NOTHING"
  ).bind(expense.id,scope,expense.title,expense.category,expense.spentOn,expense.currency,minor,twd,fx.rate,fx.rateDate,fx.rateSource,expense.payerId,
    JSON.stringify(shares),Date.now(),scope,JSON.stringify(required),required.length,scope,...guard.args).run();
  if(!result.meta.changes) {
    const saved=await already();
    if(saved)return checkExisting(saved);
    throw new ExpenseWriteError("人員名單、共編權限或消費筆數已變更，請確認有效成員與 1,000 筆支出上限。",409);
  }
  return {created:true};
}
