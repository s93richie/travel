import { z } from "zod";
import type { ExpenseReport } from "@/lib/expense-workbook";
import { findProject, projectData } from "@/lib/projects";
import { ledgerAccess, ledgerWriteGuard, readLedger } from "@/lib/split-server";
import { db, json, loadTrip, sameOrigin, siteIdentity } from "@/lib/trip-server";

export const dynamic = "force-dynamic";

const denied = () => json({error:"請以旅程管理員帳號登入後使用帳務匯出。"},403);
const unavailable = () => json({error:"暫時無法使用帳務匯出，請稍後重試。"},503);

const historyPageSize = 50;
const historyCursor = z.string().regex(/^\d{1,13}:[a-f0-9-]{36}$/i);

export async function GET(req: Request) {
  try {
    const access = await ledgerAccess(req);
    if (access?.role !== "admin" || access.token) return denied();

    const cursor = new URL(req.url).searchParams.get("before");
    if (cursor !== null && !historyCursor.safeParse(cursor).success) {
      return json({error:"匯出紀錄頁碼已失效，請重新開啟。"},400);
    }
    const [timestamp,id] = cursor?.split(":") ?? [];
    const before = cursor === null ? "" : " AND (created_at,id)<(?,?)";
    const boundary = cursor === null ? [] : [Number(timestamp),id];
    const guard = ledgerWriteGuard(access,true);
    const result = await db().prepare(
      "SELECT id,actor_name AS actorName,created_at AS createdAt,expense_count AS expenseCount,total_twd AS totalTwd " +
      "FROM expense_exports WHERE scope=?" + before + guard.sql + " ORDER BY created_at DESC,id DESC LIMIT ?"
    ).bind(access.scope,...boundary,...guard.args,historyPageSize+1).all<{id:string;createdAt:number}>();
    const records = result.results.slice(0,historyPageSize);
    const last = records.at(-1);
    const nextCursor = result.results.length > historyPageSize && last ? last.createdAt+":"+last.id : null;
    return json({records,nextCursor});
  } catch {
    return unavailable();
  }
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return denied();
  try {
    const access = await ledgerAccess(req);
    if (access?.role !== "admin" || access.token) return denied();
    const actor = await siteIdentity();
    if (!actor) return denied();

    const project = access.id ? await findProject(access.id) : null;
    if (access.id && !project) return denied();
    const trip = project ? projectData(project).trip : (await loadTrip(actor.userId)).trip;
    const {members,expenses} = await readLedger(access.scope);
    const createdAt = Date.now();
    const report: ExpenseReport = {
      title:trip.title,startDate:trip.startDate,endDate:trip.endDate,budget:trip.budget,
      currency:trip.currency,estimate:trip.items.reduce((total,item)=>total+item.cost,0),
    };
    const response = json({report,members,expenses,createdAt});

    const guard = ledgerWriteGuard(access,true);
    const result = await db().prepare(
      "INSERT INTO expense_exports (id,scope,project_id,actor_id,actor_name,created_at,expense_count,total_twd) " +
      "SELECT ?,?,?,?,?,?,?,? WHERE 1=1" + guard.sql
    ).bind(
      crypto.randomUUID(),access.scope,access.id,actor.userId,
      access.member?.nickname || actor.displayName || actor.email,
      createdAt,expenses.length,expenses.reduce((total,expense)=>total+expense.amountTwd,0),...guard.args
    ).run();
    return result.meta.changes ? response : denied();
  } catch {
    return unavailable();
  }
}
