import { notFound,redirect } from "next/navigation";
import { projectId } from "@/lib/projects";
import { resolveProjectAccess } from "@/lib/project-access";
import { browserIdentity } from "@/lib/trip-server";
import { chatGPTSignInPath,chatGPTSignOutPath } from "../../chatgpt-auth";
import Planner from "../../planner";

export default async function Page({params}:{params:Promise<{id:string}>}) {
  const {id} = await params;
  if (!projectId.safeParse(id).success) notFound();
  const user=await browserIdentity();
  if(!user)redirect(chatGPTSignInPath("/admin/"+id));
  const access=await resolveProjectAccess(user,id);
  if(!access)return <main className="gate"><section className="panel gate-card">
    <h1>無法開啟旅程</h1>
    <p>這個帳號沒有此旅程的權限。若已受邀，請確認登入的 ChatGPT 帳號。</p>
    <div className="topbar-actions"><a className="btn primary" href="/admin">我的旅程</a><a className="btn" href={chatGPTSignOutPath("/")} target="_top">登出並切換帳號</a></div>
  </section></main>;
  return <Planner projectId={id} initialRole={access.role} initialNickname={access.nickname}/>;
}
