import { z } from "zod";
import { memberRoles } from "./project-roles";
import type { MemberRole,ProjectRole } from "./project-roles";
import { db,siteIdentity } from "./trip-server";

export type SiteIdentity=NonNullable<Awaited<ReturnType<typeof siteIdentity>>>;
export type ProjectAccess={role:ProjectRole;nickname:string;userId:string;memberId?:string};

export const projectMemberFields=z.object({
  nickname:z.string().trim().max(40),
  role:z.enum(memberRoles),
});
export const projectInvite=projectMemberFields.extend({
  email:z.string().trim().toLowerCase().max(254).email(),
});

// Invitations match the authenticated email once. Later access follows the stable account ID.
export async function claimProjectInvites(user:SiteIdentity,projectId?:string) {
  const projectFilter=projectId?" AND project_id=?":"";
  await db().prepare(
    "UPDATE project_members SET user_id=? WHERE email=? AND user_id IS NULL"+projectFilter+
    " AND NOT EXISTS (SELECT 1 FROM project_members AS existing WHERE existing.project_id=project_members.project_id AND existing.user_id=?)"
  ).bind(user.userId,user.email,...(projectId?[projectId]:[]),user.userId).run();
}

export async function resolveProjectAccess(user:SiteIdentity,id:string):Promise<ProjectAccess|null> {
  if(user.owner)return {role:"owner",nickname:"",userId:user.userId};
  let member=await readMembership(user.userId,id);
  if(!member) {
    await claimProjectInvites(user,id);
    member=await readMembership(user.userId,id);
  }
  return member?{...member,userId:user.userId}:null;
}

function readMembership(userId:string,id:string) {
  return db().prepare("SELECT id AS memberId,role,nickname FROM project_members WHERE project_id=? AND user_id=?")
    .bind(id,userId).first<{memberId:string;role:MemberRole;nickname:string}>();
}

export function membershipWriteGuard(id:string,access:ProjectAccess,adminOnly=false) {
  if(access.role==="owner")return {sql:"",args:[]};
  const roles=adminOnly||access.role==="admin"?"role='admin'":"role IN ('admin','edit')";
  return {
    sql:" AND EXISTS (SELECT 1 FROM project_members WHERE project_id=? AND user_id=? AND id=? AND "+roles+")",
    args:[id,access.userId,access.memberId??null],
  };
}
