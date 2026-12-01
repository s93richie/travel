import { z } from "zod";
import { membershipWriteGuard,resolveProjectAccess } from "./project-access";
import type { ProjectAccess,SiteIdentity } from "./project-access";
import { createToken,findProject,projectData } from "./projects";
import { activity,ordered,tripSchema } from "./trip";
import type { Activity } from "./trip";
import { db,isSiteOwnerEmail } from "./trip-server";

export const tokenPattern=/^Bearer (tabi_[a-f0-9]{64})$/i;
const tokenLifetime=30*24*60*60*1000;
const draftLimit=20;
type Draft={title:string;items:Activity[]};
type KeyRow={project_id:string;user_id:string;member_id:string|null;owner_email:string|null;expires_at:number};
type DraftRow={id:string;user_id:string;revision:number;data:string;created_at:number;applied_at:number|null};
export type AiActor={user:SiteIdentity;key?:never}|{user?:never;key:KeyRow & {hash:string}};
export const canDraft=(access:ProjectAccess)=>access.role!=="view";
export const managesDrafts=(access:ProjectAccess)=>access.role==="owner"||access.role==="admin";

export class AiError extends Error {
  constructor(message:string,public status:number){super(message);}
}

async function hashToken(token:string) {
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token));
  return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,"0")).join("");
}

export async function actorForKey(token:string):Promise<AiActor|null> {
  const hash=await hashToken(token);
  const key=await db().prepare(
    "SELECT project_id,user_id,member_id,owner_email,expires_at FROM project_ai_keys WHERE token_hash=? AND expires_at>?"
  ).bind(hash,Date.now()).first<KeyRow>();
  return key?{key:{...key,hash}}:null;
}

export async function aiProjectAccess(actor:AiActor,projectId:string):Promise<ProjectAccess|null> {
  if(actor.user)return resolveProjectAccess(actor.user,projectId);
  const key=actor.key;
  if(key.project_id!==projectId)return null;
  if(!key.member_id)return key.owner_email&&isSiteOwnerEmail(key.owner_email)
    ?{role:"owner",nickname:"",userId:key.user_id}:null;
  const row=await db().prepare("SELECT role,nickname FROM project_members WHERE id=? AND project_id=? AND user_id=?")
    .bind(key.member_id,projectId,key.user_id).first<Pick<ProjectAccess,"role"|"nickname">>();
  return row?{...row,memberId:key.member_id,userId:key.user_id}:null;
}

export function aiProjectWriteGuard(actor:AiActor,id:string,access:ProjectAccess) {
  const guard=membershipWriteGuard(id,access);
  if(!actor.key)return guard;
  return {
    sql:guard.sql+" AND EXISTS (SELECT 1 FROM project_ai_keys WHERE project_id=? AND user_id=? AND token_hash=? AND expires_at>CAST(unixepoch('subsec')*1000 AS INTEGER))",
    args:[...guard.args,id,access.userId,actor.key.hash],
  };
}

export async function requireAiProject(actor:AiActor,id:string) {
  const access=await aiProjectAccess(actor,id);
  if(!access)throw new AiError("此帳號沒有這趟旅程的存取權限。",403);
  const row=await findProject(id);
  if(!row)throw new AiError("找不到旅程。",404);
  return {access,...projectData(row)};
}

export async function listAiProjects(actor:AiActor) {
  if(actor.key){
    const id=actor.key.project_id;
    const {access,trip}=await requireAiProject(actor,id);
    return [{id,title:trip.title,startDate:trip.startDate,endDate:trip.endDate,role:access.role}];
  }
  const user=actor.user;
  const result=await (user.owner
    ? db().prepare("SELECT id,title,start_date AS startDate,end_date AS endDate,'owner' AS role FROM projects ORDER BY updated_at DESC LIMIT 50")
    : db().prepare(
      "SELECT p.id,p.title,p.start_date AS startDate,p.end_date AS endDate,m.role FROM project_members m JOIN projects p ON p.id=m.project_id "+
      "WHERE m.user_id=? OR (m.user_id IS NULL AND m.email=?) ORDER BY p.updated_at DESC LIMIT 50"
    ).bind(user.userId,user.email)).all();
  return result.results;
}

export async function getAiKey(id:string,access:ProjectAccess) {
  const row=await db().prepare("SELECT expires_at AS expiresAt FROM project_ai_keys WHERE project_id=? AND user_id=? AND expires_at>?")
    .bind(id,access.userId,Date.now()).first<{expiresAt:number}>();
  return row?.expiresAt??null;
}

export async function issueAiKey(id:string,user:SiteIdentity,access:ProjectAccess) {
  const token="tabi_"+createToken();
  const hash=await hashToken(token);
  const expiresAt=Date.now()+tokenLifetime;
  const guard=access.role==="owner"?{sql:"",args:[]}:{
    sql:" AND EXISTS (SELECT 1 FROM project_members WHERE project_id=? AND user_id=? AND id=?)",
    args:[id,access.userId,access.memberId??null],
  };
  const result=await db().prepare(
    "INSERT INTO project_ai_keys (project_id,user_id,member_id,owner_email,token_hash,expires_at) "+
    "SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM projects WHERE id=?)"+guard.sql+
    " ON CONFLICT(project_id,user_id) DO UPDATE SET member_id=excluded.member_id,owner_email=excluded.owner_email,token_hash=excluded.token_hash,expires_at=excluded.expires_at"
  ).bind(id,access.userId,access.memberId??null,access.role==="owner"?user.email:null,hash,expiresAt,id,...guard.args).run();
  if(!result.meta.changes)throw new AiError("旅程權限已變更。",403);
  return {token,expiresAt};
}

export async function revokeAiKey(id:string,access:ProjectAccess) {
  await db().prepare("DELETE FROM project_ai_keys WHERE project_id=? AND user_id=?").bind(id,access.userId).run();
}

function unpackDraft(row:DraftRow) {
  return {
    id:row.id,revision:row.revision,createdAt:row.created_at,appliedAt:row.applied_at,
    ...(JSON.parse(row.data) as Draft),
  };
}

export async function listAiDrafts(id:string,access:ProjectAccess) {
  if(!canDraft(access))return [];
  const base="SELECT id,user_id,revision,data,created_at,applied_at FROM project_ai_drafts WHERE project_id=? AND applied_at IS NULL";
  const query=managesDrafts(access)?db().prepare(base+" ORDER BY created_at DESC LIMIT 80").bind(id)
    :db().prepare(base+" AND user_id=? ORDER BY created_at DESC LIMIT 80").bind(id,access.userId);
  const {results}=await query.all<DraftRow>();
  return results.map(unpackDraft);
}

export const draftRequest=z.object({
  revision:z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  requestId:z.string().uuid(),
  title:z.string().trim().min(1).max(100),
  activities:z.array(z.record(z.unknown())).min(1).max(60),
}).strict();

export async function createAiDraft(actor:AiActor,id:string,input:z.output<typeof draftRequest>) {
  const {access,trip,revision}=await requireAiProject(actor,id);
  if(!canDraft(access))throw new AiError("只有具備編輯權限的人才能建立草稿。",403);
  // Deterministic IDs make retries safe and keep the preview and final write identical.
  const items=input.activities.map((item,i)=>{
    const parsed=activity.safeParse({place:"",note:"",cost:0,...item,id:input.requestId+"-"+i});
    if(!parsed.success)throw new AiError("第 "+(i+1)+" 筆行程格式有誤。"+parsed.error.issues[0]?.message,400);
    return parsed.data;
  });
  const data=JSON.stringify({title:input.title,items:ordered(items)} satisfies Draft);
  const prior=()=>db().prepare("SELECT id,user_id,revision,data,created_at,applied_at FROM project_ai_drafts WHERE id=? AND project_id=? AND user_id=?")
    .bind(input.requestId,id,access.userId).first<DraftRow>();
  const matches=(row:DraftRow|null)=>row?.revision===input.revision&&row.data===data;
  const existing=await prior();
  if(matches(existing))return unpackDraft(existing!);
  if(existing)throw new AiError("這個請求 ID 已用於其他草稿，請產生新的 UUID。",409);
  if(input.revision!==revision)throw new AiError("旅程已更新。請重新讀取旅程後建立草稿。",409);
  const checked=tripSchema.safeParse({...trip,items:[...trip.items,...items]});
  if(!checked.success)throw new AiError(checked.error.issues[0]?.message??"行程草稿格式有誤。",400);
  const guard=membershipWriteGuard(id,access);
  const keyGuard=actor.key?" AND EXISTS (SELECT 1 FROM project_ai_keys WHERE project_id=? AND user_id=? AND token_hash=? AND expires_at>?)":"";
  const now=Date.now();
  await db().prepare(
    "INSERT INTO project_ai_drafts (id,project_id,user_id,revision,data,created_at) "+
    "SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM projects WHERE id=? AND revision=?) "+
    "AND (SELECT COUNT(*) FROM project_ai_drafts WHERE project_id=? AND user_id=? AND applied_at IS NULL) < ?"+
    guard.sql+keyGuard+" ON CONFLICT(id) DO NOTHING"
  ).bind(input.requestId,id,access.userId,revision,data,now,id,revision,id,access.userId,draftLimit,...guard.args,
    ...(actor.key?[id,access.userId,actor.key.hash,now]:[])).run();
  const saved=await prior();
  if(matches(saved))return unpackDraft(saved!);
  throw new AiError("旅程或權限已變更，或待確認草稿已達 20 份。",409);
}

export async function reviewAiDraft(id:string,access:ProjectAccess,draftId:string,createdAt:number,action:"apply"|"discard") {
  if(!canDraft(access))throw new AiError("只有具備編輯權限的人才能處理草稿。",403);
  const row=await db().prepare("SELECT id,user_id,revision,data,created_at,applied_at FROM project_ai_drafts WHERE id=? AND project_id=?")
    .bind(draftId,id).first<DraftRow>();
  if(!row||(!managesDrafts(access)&&row.user_id!==access.userId))throw new AiError("找不到可操作的草稿。",404);
  if(row.created_at!==createdAt)throw new AiError("草稿已變更，請重新整理。",409);
  const guard=membershipWriteGuard(id,access);
  if(action==="discard"){
    const result=await db().prepare("DELETE FROM project_ai_drafts WHERE id=? AND project_id=? AND created_at=? AND applied_at IS NULL"+guard.sql)
      .bind(draftId,id,createdAt,...guard.args).run();
    if(!result.meta.changes)throw new AiError("草稿已處理或權限已變更。",409);
    return;
  }
  if(row.applied_at!==null)return;
  const project=await findProject(id);
  if(!project)throw new AiError("找不到旅程。",404);
  const {trip,revision}=projectData(project);
  if(revision!==row.revision)throw new AiError("旅程在草稿建立後已修改。請讓 AI 讀取最新版再建立新草稿。",409);
  const draft=unpackDraft(row);
  const next=tripSchema.parse({...trip,items:[...trip.items,...draft.items]});
  const data=JSON.stringify(next);
  const now=Date.now();
  const database=db();
  const [updated]=await database.batch([
    database.prepare(
      "UPDATE projects SET data=?,revision=revision+1,updated_at=? WHERE id=? AND revision=? "+
      "AND EXISTS (SELECT 1 FROM project_ai_drafts WHERE id=? AND project_id=? AND created_at=? AND applied_at IS NULL)"+guard.sql
    ).bind(data,now,id,revision,draftId,id,createdAt,...guard.args),
    database.prepare(
      "UPDATE project_ai_drafts SET applied_at=? WHERE id=? AND project_id=? AND created_at=? AND applied_at IS NULL "+
      "AND EXISTS (SELECT 1 FROM projects WHERE id=? AND revision=? AND updated_at=? AND data=?)"
    ).bind(now,draftId,id,createdAt,id,revision+1,now,data),
  ]);
  if(!updated.meta.changes){
    const applied=await database.prepare("SELECT applied_at FROM project_ai_drafts WHERE id=? AND project_id=?")
      .bind(draftId,id).first<Pick<DraftRow,"applied_at">>();
    if(applied?.applied_at!=null)return;
    throw new AiError("旅程或權限已變更，請重新整理。",409);
  }
}
