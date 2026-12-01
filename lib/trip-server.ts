import { env } from "cloudflare:workers";
import { getChatGPTUser } from "@/app/chatgpt-auth";
import { seed, tripSchema } from "./trip";

export function json(data: unknown, status = 200) {
  return Response.json(data, {status,headers:{"Cache-Control":"private, no-store"}});
}

export async function siteIdentity(allowPreview=true) {
  const user = await getChatGPTUser();
  if (!user) {
    return allowPreview&&process.env.NODE_ENV === "development"
      ? {userId:"local-preview",email:"preview@example.invalid",displayName:"",owner:true}
      : null;
  }
  const email=user.email.trim().toLowerCase();
  return {userId:user.userId,email,displayName:user.fullName?.trim().slice(0,120)??"",owner:isSiteOwnerEmail(email)};
}

export async function browserIdentity() {
  const user=await siteIdentity();
  if(user&&!user.owner) {
    const now=Date.now();
    try {
      await db().prepare(
        "INSERT INTO site_accounts (user_id,email,display_name,last_seen_at) VALUES (?,?,?,?) "+
        "ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,display_name=excluded.display_name,last_seen_at=excluded.last_seen_at "+
        "WHERE site_accounts.email<>excluded.email OR site_accounts.display_name<>excluded.display_name OR site_accounts.last_seen_at<=?"
      ).bind(user.userId,user.email,user.displayName,now,now-15*60*1000).run();
    } catch(error) {
      console.error("Could not record signed-in site account",error instanceof Error?error.name:"Unknown error");
    }
  }
  return user;
}

export function isSiteOwnerEmail(email:string) {
  const adminEmail = (env as typeof env & {TRIP_ADMIN_EMAIL?: string}).TRIP_ADMIN_EMAIL;
  return email===adminEmail?.trim().toLowerCase();
}

export async function visitor() {
  const user=await siteIdentity();
  return user?.owner?user.userId:null;
}

export function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  return origin === new URL(req.url).origin || req.headers.get("sec-fetch-site") === "same-origin";
}

export async function body(req: Request, max: number) {
  if (!req.body) throw new Error("缺少請求內容");
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  while (true) {
    const {done,value} = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      throw new Error("資料大小超過上限");
    }
    text += decoder.decode(value,{stream:true});
  }
  return JSON.parse(text + decoder.decode());
}

export function db() {
  if (!env.DB) throw new Error("Missing D1");
  return env.DB;
}

export async function loadTrip(userId: string) {
  const row = await db().prepare("SELECT revision, data FROM trips WHERE user_id = ?").bind(userId).first<{revision:number;data:string}>();
  return row ? {revision:row.revision,trip:tripSchema.parse(JSON.parse(row.data))} : {revision:0,trip:seed};
}
