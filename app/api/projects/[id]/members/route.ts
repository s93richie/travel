import { z } from "zod";
import { projectInvite,projectMemberFields } from "@/lib/project-access";
import { projectId } from "@/lib/projects";
import { body,db,isSiteOwnerEmail,json,sameOrigin,siteIdentity } from "@/lib/trip-server";
import type { SiteAccount } from "@/lib/project-roles";

export const dynamic="force-dynamic";
type Context={params:Promise<{id:string}>};
const denied=()=>json({error:"只有站長可以管理旅程成員。"},403);
const unavailable=()=>json({error:"暫時無法管理旅程成員，請再試一次。"},503);

export async function GET(req:Request,{params}:Context) {
  const owner=await siteIdentity();
  if (!owner?.owner) return denied();
  const {id}=await params;
  if (!projectId.safeParse(id).success) return json({error:"找不到旅程。"},404);
  try {
    const search=new URL(req.url).searchParams.get("accounts");
    if(search!==null) {
      const query=search.trim().slice(0,254).toLowerCase();
      const {results}=await db().prepare(
        "SELECT a.user_id AS userId,a.email,a.display_name AS displayName FROM site_accounts a "+
        "WHERE a.user_id<>? AND a.email<>? AND (instr(a.email,?)>0 OR instr(lower(a.display_name),?)>0) "+
        "AND NOT EXISTS (SELECT 1 FROM project_members m WHERE m.project_id=? AND (m.user_id=a.user_id OR m.email=a.email)) "+
        "ORDER BY a.last_seen_at DESC,a.user_id LIMIT 30"
      ).bind(owner.userId,owner.email,query,query,id).all<SiteAccount>();
      return json({accounts:results});
    }
    const {results}=await db().prepare(
      "SELECT id,email,nickname,role,user_id IS NOT NULL AS joined FROM project_members WHERE project_id=? ORDER BY nickname COLLATE NOCASE,email"
    ).bind(id).all<{id:string;email:string;nickname:string;role:string;joined:number}>();
    return json({members:results.map(row=>({...row,joined:Boolean(row.joined)}))});
  } catch {
    return unavailable();
  }
}

export async function POST(req:Request,{params}:Context) {
  if (!sameOrigin(req)) return denied();
  const user=await siteIdentity();
  if (!user?.owner) return denied();
  const {id}=await params;
  if (!projectId.safeParse(id).success) return json({error:"找不到旅程。"},404);
  const parsed=z.union([
    projectMemberFields.extend({accountId:z.string().min(1).max(256)}).strict(),
    projectInvite.strict(),
  ]).safeParse(await body(req,4000).catch(()=>null));
  if (!parsed.success) return json({error:"請輸入有效的 ChatGPT 帳號 Email、角色與暱稱。"},400);
  const {nickname,role}=parsed.data;
  try {
    const database=db();
    const memberId=crypto.randomUUID();
    let result;
    if("accountId" in parsed.data) {
      const {accountId}=parsed.data;
      const account=await database.prepare("SELECT email FROM site_accounts WHERE user_id=?").bind(accountId).first<{email:string}>();
      if(!account)return json({error:"找不到已登入的帳號，請重新整理名單。"},404);
      if(accountId===user.userId||isSiteOwnerEmail(account.email))return json({error:"站長已可管理這趟旅程。"},409);
      result=await database.prepare(
        "INSERT INTO project_members (id,project_id,email,user_id,nickname,role) "+
        "SELECT ?,?,a.email,a.user_id,?,? FROM site_accounts a WHERE a.user_id=? AND a.email=? "+
        "AND EXISTS (SELECT 1 FROM projects WHERE id=?) ON CONFLICT DO NOTHING"
      ).bind(memberId,id,nickname,role,accountId,account.email,id).run();
    } else {
      const {email}=parsed.data;
      if(email===user.email)return json({error:"站長已可管理這趟旅程。"},409);
      result=await database.prepare(
        "INSERT INTO project_members (id,project_id,email,nickname,role) SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM projects WHERE id=?) ON CONFLICT(project_id,email) DO NOTHING"
      ).bind(memberId,id,email,nickname,role,id).run();
    }
    if (!result.meta.changes) {
      const exists=await db().prepare("SELECT id FROM projects WHERE id=?").bind(id).first();
      return exists?json({error:"此帳號已在成員清單中。"},409):json({error:"找不到旅程。"},404);
    }
    return json({saved:true},201);
  } catch {
    return unavailable();
  }
}

export async function PATCH(req:Request,{params}:Context) {
  if (!sameOrigin(req) || !(await siteIdentity())?.owner) return denied();
  const {id}=await params;
  if (!projectId.safeParse(id).success) return json({error:"找不到旅程。"},404);
  const parsed=projectMemberFields.extend({id:projectId}).safeParse(await body(req,4000).catch(()=>null));
  if (!parsed.success) return json({error:"請輸入有效的角色與暱稱。"},400);
  const member=parsed.data;
  try {
    const result=await db().prepare("UPDATE project_members SET nickname=?,role=? WHERE project_id=? AND id=?")
      .bind(member.nickname,member.role,id,member.id).run();
    return result.meta.changes?json({saved:true}):json({error:"找不到這位成員。"},404);
  } catch {
    return unavailable();
  }
}

export async function DELETE(req:Request,{params}:Context) {
  if (!sameOrigin(req) || !(await siteIdentity())?.owner) return denied();
  const {id}=await params;
  if (!projectId.safeParse(id).success) return json({error:"找不到旅程。"},404);
  const input=await body(req,4000).catch(()=>null);
  const memberId=projectId.safeParse(input?.id);
  if (!memberId.success) return json({error:"找不到這位成員。"},404);
  try {
    await db().prepare("DELETE FROM project_members WHERE project_id=? AND id=?").bind(id,memberId.data).run();
    return json({saved:true});
  } catch {
    return unavailable();
  }
}
