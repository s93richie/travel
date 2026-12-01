import { z } from "zod";
import { tripSchema } from "./trip";
import type { Trip } from "./trip";
import { body, db, json, sameOrigin, siteIdentity } from "./trip-server";
import { membershipWriteGuard,resolveProjectAccess } from "./project-access";
import type { ProjectAccess } from "./project-access";

export const writeRequest = z.object({revision:z.number().int().positive(),trip:tripSchema});
export const projectId = z.string().uuid();
export const accessChange = z.object({
  role:z.enum(["view","edit"]),
  action:z.enum(["enable","rotate","disable"]),
  current:z.string().regex(/^[a-f0-9]{64}$/).nullable(),
});

export function createToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), b=>b.toString(16).padStart(2,"0")).join("");
}

type RecordRow = {
  id:string;revision:number;data:string;view_token:string|null;edit_token:string|null;updated_at:number;
};
const recordColumns = "id, revision, data, view_token, edit_token, updated_at";
export async function findProject(id:string) {
  return db().prepare("SELECT "+recordColumns+" FROM projects WHERE id = ?").bind(id).first<RecordRow>();
}

export function shareToken(req:Request) {
  return /^Bearer ([a-f0-9]{64})$/i.exec(req.headers.get("authorization")??"")?.[1];
}

export async function findShared(token:string) {
  return db().prepare("SELECT "+recordColumns+" FROM projects WHERE view_token = ? OR edit_token = ?").bind(token,token).first<RecordRow>();
}

export function projectData(row:RecordRow) {
  return {trip:tripSchema.parse(JSON.parse(row.data)),revision:row.revision,updatedAt:row.updated_at};
}

export function signedInProjectData(row:RecordRow,access:ProjectAccess) {
  const owner=access.role==="owner";
  return {
    ...projectData(row),role:access.role,nickname:access.nickname,
    canWrite:access.role!=="view",
    ...(owner?{viewToken:row.view_token,editToken:row.edit_token}:{}),
  };
}

export async function getShared(req:Request) {
  const token = shareToken(req);
  const row = token ? await findShared(token) : null;
  if(!row)return linkUnavailable();
  const user=await siteIdentity();
  const access=user?await resolveProjectAccess(user,row.id):null;
  return json({...projectData(row),canWrite:row.edit_token===token,...(access?{memberProjectId:row.id}:{})});
}

export function linkUnavailable() {
  return json({error:"這個旅程連結無效或已停用。請向團主索取新連結。"},404);
}

export async function saveProject(req:Request, signedIn?:{id:string;access:ProjectAccess}) {
  if (!sameOrigin(req)) return json({error:"請從旅途手帳內儲存。"},403);
  const token = signedIn ? null : shareToken(req);
  const row = signedIn ? await findProject(signedIn.id) : token ? await findShared(token) : null;
  if (!row) return signedIn ? json({error:"找不到旅程。"},404) : linkUnavailable();
  if (signedIn?.access.role==="view") return json({error:"你的旅程權限為僅查看。"},403);
  if (token && row.edit_token!==token) return json({error:"這是查看連結。共編請使用團主提供的共編連結。"},403);

  const input = writeRequest.safeParse(await body(req,1_000_000).catch(()=>null));
  if (!input.success) return json({error:input.error.issues[0]?.message??"旅程資料格式有誤。"},400);
  const {revision} = input.data;
  if (revision!==row.revision) return changed();
  const current=projectData(row).trip;
  const trip={...input.data.trip,flights:input.data.trip.flights??current.flights};
  if (token || signedIn?.access.role==="edit") {
    if (projectSettingsChanged(current,trip)) {
      return json({error:"旅程名稱、日期、幣別、總預算與航班由旅程管理員設定。"},403);
    }

  }

  const updatedAt = Date.now();
  const sql = "UPDATE projects SET title = ?, start_date = ?, end_date = ?, revision = revision + 1, data = ?, updated_at = ? WHERE id = ? AND revision = ?";
  const params = [trip.title,trip.startDate,trip.endDate,JSON.stringify(trip),updatedAt,row.id,revision];
  const guard = signedIn ? membershipWriteGuard(row.id,signedIn.access) : {sql:" AND edit_token = ?",args:[token]};
  const result = await db().prepare(sql+guard.sql).bind(...params,...guard.args).run();
  if (!result.meta.changes) {
    if (token && (await findProject(row.id))?.edit_token!==token) return linkUnavailable();
    return changed();
  }
  return json({trip,revision:revision+1,updatedAt});
}

function projectSettingsChanged(old:Trip,next:Trip) {
  const fields = ["title","destination","startDate","endDate","currency","budget"] as const;
  return fields.some(field=>old[field]!==next[field])||
    JSON.stringify(old.flights??[])!==JSON.stringify(next.flights??[]);
}

function changed() {
  return json({error:"其他人已儲存新版。請重新整理，確認最新內容後再編輯。"},409);
}
