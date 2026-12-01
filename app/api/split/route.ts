import { z } from "zod";
import { ExpenseWriteError, expenseRequest, ledgerAccess, ledgerWriteGuard, readLedger, saveExpense } from "@/lib/split-server";
import { body, db, json, sameOrigin } from "@/lib/trip-server";

export const dynamic = "force-dynamic";
const denied = ()=>json({error:"你沒有這個旅程的分帳權限。"},403);
const unavailable = ()=>json({error:"分帳暫時無法存取，請再試一次。"},503);
const id=z.string().uuid();
const membersRequest=z.discriminatedUnion("action",[
  z.object({action:z.literal("add"),name:z.string().trim().min(1).max(50)}),
  z.object({action:z.enum(["archive","restore"]),id}),
]);

export async function GET(req:Request) {
  try {
    const access=await ledgerAccess(req);
    if(!access)return denied();
    if(new URL(req.url).searchParams.has("summary")) {
      const summary=await db().prepare("SELECT COALESCE(SUM(amount_twd),0) AS total FROM expense_entries WHERE scope=? AND deleted_at IS NULL").bind(access.scope).first<{total:number}>();
      return json({total:summary?.total??0});
    }
    return json({...await readLedger(access.scope),role:access.role});
  }catch{return unavailable();}
}

export async function POST(req:Request) {
  if(!sameOrigin(req))return denied();
  try {
    const access=await ledgerAccess(req);
    if(!access||access.role==="view")return denied();
    const parsed=expenseRequest.safeParse(await body(req,12000).catch(()=>null));
    if(!parsed.success)return json({error:parsed.error.issues.find(issue=>issue.path[0]==="spentOn")?.message??"請填寫有效的消費資料。分帳時需選擇付款人與至少一位分帳人。"},400);
    const expense=parsed.data;
    const result=await saveExpense(access.scope,parsed.data,ledgerWriteGuard(access));
    return json({saved:true},result.created?201:200);
  }catch(error){
    return error instanceof ExpenseWriteError?json({error:error.message,code:error.code},error.status):unavailable();
  }
}

export async function PATCH(req:Request) {
  if(!sameOrigin(req))return denied();
  try {
    const access=await ledgerAccess(req);
    if(access?.role!=="admin")return denied();
    const input=membersRequest.safeParse(await body(req,4000).catch(()=>null));
    if(!input.success)return json({error:"請輸入有效的人員名稱。"},400);
    const {scope}=access;
    const guard=ledgerWriteGuard(access,true);
    const data=input.data;
    if(data.action==="add") {
      const name=data.name.normalize("NFKC").trim();
      if(!name||name.length>50)return json({error:"請輸入 1 至 50 字的人員名稱。"},400);
      const key=name.toLocaleLowerCase("zh-TW");
      const result=await db().prepare(
        "INSERT INTO split_members (id,scope,name,name_key,active,created_at) SELECT ?,?,?,?,1,? "+
        "WHERE ((SELECT COUNT(*) FROM split_members WHERE scope=?)<100 OR EXISTS(SELECT 1 FROM split_members WHERE scope=? AND name_key=?)) "+
        guard.sql+" ON CONFLICT(scope,name_key) DO UPDATE SET active=1 WHERE active=0"
      ).bind(crypto.randomUUID(),scope,name,key,Date.now(),scope,scope,key,...guard.args).run();
      if(!result.meta.changes)return json({error:"這個人已在名單中，或名單已達上限。"},409);
    }else {
      const result=await db().prepare("UPDATE split_members SET active=? WHERE id=? AND scope=?"+guard.sql)
        .bind(data.action==="restore"?1:0,data.id,scope,...guard.args).run();
      if(!result.meta.changes)return json({error:"找不到這位成員。"},404);
    }
    return json({saved:true});
  }catch{return unavailable();}
}

export async function DELETE(req:Request) {
  if(!sameOrigin(req))return denied();
  try {
    const access=await ledgerAccess(req);
    if(access?.role!=="admin")return denied();
    const parsed=z.object({id}).safeParse(await body(req,2000).catch(()=>null));
    if(!parsed.success)return json({error:"找不到這筆消費。"},404);
    const guard=ledgerWriteGuard(access,true);
    const result=await db().prepare("UPDATE expense_entries SET deleted_at=? WHERE id=? AND scope=? AND deleted_at IS NULL"+guard.sql)
      .bind(Date.now(),parsed.data.id,access.scope,...guard.args).run();
    return result.meta.changes?json({saved:true}):json({error:"這筆支出已刪除，或你已沒有管理權限。"},409);
  }catch{return unavailable();}
}
