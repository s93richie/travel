import { z } from "zod";
import { tripSchema } from "@/lib/trip";
import { claimProjectInvites } from "@/lib/project-access";
import { body, db, json, sameOrigin, siteIdentity, visitor } from "@/lib/trip-server";

export const dynamic = "force-dynamic";
const createProject = z.object({title:z.string(),destination:z.string(),startDate:z.string(),endDate:z.string(),currency:z.string()});

export async function GET() {
  const user=await siteIdentity();
  if (!user) return json({error:"請使用 ChatGPT 登入。"},401);
  try {
    if (!user.owner) await claimProjectInvites(user);
    const {results} = await (user.owner
      ? db().prepare("SELECT id,title,start_date AS startDate,end_date AS endDate,'owner' AS role,'' AS nickname FROM projects ORDER BY updated_at DESC")
      : db().prepare("SELECT p.id,p.title,p.start_date AS startDate,p.end_date AS endDate,m.role,m.nickname FROM project_members m JOIN projects p ON p.id=m.project_id WHERE m.user_id=? ORDER BY p.updated_at DESC").bind(user.userId)
    ).all();
    return json({projects:results});
  } catch {
    return json({error:"暫時無法讀取旅程專案。"},503);
  }
}

export async function POST(req:Request) {
  if (!await visitor() || !sameOrigin(req)) return json({error:"請使用管理員帳號建立旅程。"},403);
  const input = createProject.safeParse(await body(req,10000).catch(()=>null));
  if (!input.success) return json({error:"請填寫名稱、目的地及旅程日期。"},400);
  const parsed = tripSchema.safeParse({...input.data,budget:0,items:[],checklist:[]});
  if (!parsed.success) return json({error:parsed.error.issues[0]?.message},400);
  const trip = parsed.data;
  const id = crypto.randomUUID();
  const updatedAt = Date.now();
  try {
    await db().prepare("INSERT INTO projects (id, title, start_date, end_date, revision, data, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)").bind(id,trip.title,trip.startDate,trip.endDate,JSON.stringify(trip),updatedAt).run();
    return json({id},201);
  } catch {
    return json({error:"暫時無法建立旅程專案。"},503);
  }
}
