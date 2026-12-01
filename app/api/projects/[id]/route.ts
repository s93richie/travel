import { accessChange, createToken, findProject, projectId, saveProject, signedInProjectData } from "@/lib/projects";
import { resolveProjectAccess } from "@/lib/project-access";
import { body, db, json, sameOrigin, siteIdentity, visitor } from "@/lib/trip-server";

export const dynamic = "force-dynamic";
type Context = {params:Promise<{id:string}>};

export async function GET(_:Request,{params}:Context) {
  const user=await siteIdentity();
  if (!user) return json({error:"請使用 ChatGPT 登入。"},401);
  const {id} = await params;
  if (!projectId.safeParse(id).success) return json({error:"找不到旅程。"},404);
  try {
    const access=await resolveProjectAccess(user,id);
    if (!access) return json({error:"此帳號沒有這趟旅程的存取權限。"},403);
    const row = await findProject(id);
    return row ? json(signedInProjectData(row,access)) : json({error:"找不到旅程。"},404);
  } catch {
    return json({error:"暫時無法讀取旅程。"},503);
  }
}

export async function PUT(req:Request,{params}:Context) {
  if (!sameOrigin(req)) return json({error:"請從旅途手帳內儲存。"},403);
  const user=await siteIdentity();
  if (!user) return json({error:"請使用 ChatGPT 登入。"},401);
  const {id} = await params;
  if (!projectId.safeParse(id).success) return json({error:"找不到旅程。"},404);
  try {
    const access=await resolveProjectAccess(user,id);
    if (!access) return json({error:"此帳號沒有這趟旅程的存取權限。"},403);
    return await saveProject(req,{id,access});
  } catch {
    return json({error:"暫時無法儲存旅程。"},503);
  }
}

export async function PATCH(req:Request,{params}:Context) {
  if (!await visitor() || !sameOrigin(req)) return json({error:"請使用管理員帳號管理連結。"},403);
  const {id} = await params;
  if (!projectId.safeParse(id).success) return json({error:"找不到旅程。"},404);
  const input = accessChange.safeParse(await body(req,10000).catch(()=>null));
  if (!input.success) return json({error:"連結設定有誤。"},400);
  const {role,action,current} = input.data;
  if ((action==="enable") !== (current===null)) return json({error:"請重新整理連結狀態。"},409);
  const column = role==="view"?"view_token":"edit_token";
  const token = action==="disable"?null:createToken();
  try {
    const result = await db().prepare("UPDATE projects SET "+column+" = ? WHERE id = ? AND "+column+" IS ?").bind(token,id,current).run();
    if (!result.meta.changes) return json({error:"連結設定已更新，請重新整理後再試。"},409);
    return json({role,token});
  } catch {
    return json({error:"暫時無法更新連結。"},503);
  }
}

export async function DELETE(req:Request,{params}:Context) {
  if (!sameOrigin(req) || req.headers.has("authorization") || !await visitor()) {
    return json({error:"請使用管理員帳號刪除旅程。"},403);
  }
  const {id} = await params;
  if (!projectId.safeParse(id).success) return json({error:"找不到旅程。"},404);
  try {
    const database = db();
    const scope = "project:"+id;
    await database.batch([
      database.prepare("DELETE FROM expense_entries WHERE scope = ?").bind(scope),
      database.prepare("DELETE FROM split_members WHERE scope = ?").bind(scope),
      database.prepare("DELETE FROM projects WHERE id = ?").bind(id),
    ]);
    return json({deleted:true});
  } catch {
    return json({error:"暫時無法刪除旅程，請再試一次。"},503);
  }
}
