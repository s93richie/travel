import { redirect } from "next/navigation";
import { chatGPTSignInPath } from "./chatgpt-auth";
import { siteIdentity } from "@/lib/trip-server";

export const dynamic = "force-dynamic";

export default async function Page() {
  if (await siteIdentity()) redirect("/admin");
  return <main className="gate"><section className="panel gate-card">
    <h1>旅途手帳</h1>
    <p>登入查看你加入的旅程，或直接開啟團主提供的免登入連結。</p>
    <p>登入後，站長可辨識你的帳號並授予旅程權限。</p>
    <a className="btn primary" href={chatGPTSignInPath("/admin")} target="_top">使用 ChatGPT 登入</a>
  </section></main>;
}
