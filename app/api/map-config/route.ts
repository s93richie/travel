import { z } from "zod";
import { body, db, json, sameOrigin, visitor } from "@/lib/trip-server";

export const dynamic = "force-dynamic";
const setting = "google-maps-browser-key";
const configInput = z.object({key:z.string().trim().regex(/^AIza[A-Za-z0-9_-]{35}$/).nullable()});

export async function GET() {
  try {
    const row=await db().prepare("SELECT value FROM site_settings WHERE key = ?").bind(setting).first<{value:string}>();
    return json({key:row?.value??null});
  } catch {
    return json({error:"無法讀取地圖設定。"},503);
  }
}

export async function PUT(req:Request) {
  if (!await visitor()||!sameOrigin(req)) return json({error:"請使用管理員帳號修改地圖設定。"},403);
  const parsed=configInput.safeParse(await body(req,2000).catch(()=>null));
  if (!parsed.success) return json({error:"請填入有效的 Google Maps 瀏覽器 API 金鑰。"},400);
  const {key}=parsed.data;
  try {
    if (key===null) await db().prepare("DELETE FROM site_settings WHERE key = ?").bind(setting).run();
    else await db().prepare("INSERT INTO site_settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(setting,key).run();
    return json({configured:key!==null});
  } catch {
    return json({error:"暫時無法更新地圖設定。"},503);
  }
}
