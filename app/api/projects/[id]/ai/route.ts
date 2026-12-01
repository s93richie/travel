import { z } from "zod";
import { AiError,getAiKey,issueAiKey,listAiDrafts,requireAiProject,reviewAiDraft,revokeAiKey } from "@/lib/project-ai";
import { projectId } from "@/lib/projects";
import { body,json,sameOrigin,siteIdentity } from "@/lib/trip-server";

export const dynamic="force-dynamic";
type Context={params:Promise<{id:string}>};
const input=z.discriminatedUnion("action",[
  z.object({action:z.literal("issue")}),
  z.object({action:z.literal("revoke")}),
  z.object({action:z.enum(["apply","discard"]),draftId:projectId,createdAt:z.number().int().nonnegative()}),
]);

async function handle(req:Request,{params}:Context) {
  if(req.method!=="GET"&&!sameOrigin(req))return json({error:"請從旅途手帳內操作。"},403);
  const user=await siteIdentity();
  if(!user)return json({error:"請先登入旅途手帳。"},401);
  const {id}=await params;
  if(!projectId.safeParse(id).success)return json({error:"找不到旅程。"},404);
  try{
    const {access,revision}=await requireAiProject({user},id);
    if(req.method==="GET"){
      const [expiresAt,drafts]=await Promise.all([getAiKey(id,access),listAiDrafts(id,access)]);
      return json({expiresAt,drafts,revision,role:access.role});
    }
    const parsed=input.safeParse(await body(req,4000).catch(()=>null));
    if(!parsed.success)return json({error:"操作格式有誤。"},400);
    const action=parsed.data;
    if(action.action==="issue")return json(await issueAiKey(id,user,access));
    if(action.action==="revoke")await revokeAiKey(id,access);
    else await reviewAiDraft(id,access,action.draftId,action.createdAt,action.action);
    return json({saved:true});
  }catch(error){
    return error instanceof AiError?json({error:error.message},error.status):json({error:"暫時無法處理 AI 連線或草稿。"},503);
  }
}

export const GET=handle;
export const POST=handle;
