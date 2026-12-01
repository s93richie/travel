import { z } from "zod";
import { tripSchema } from "@/lib/trip";
import { body, db, json, loadTrip, sameOrigin, visitor } from "@/lib/trip-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await visitor();
  if (!user) return json({error:"請先登入後讀取旅程。"},401);
  try {
    return json(await loadTrip(user));
  } catch {
    return json({error:"暫時無法讀取旅程。"},503);
  }
}

export async function PUT(req: Request) {
  const user = await visitor();
  if (!user) return json({error:"請先登入後儲存旅程。"},401);
  if (!sameOrigin(req)) return json({error:"請從網站內儲存。"},403);
  const data = await body(req, 1_000_000).catch(() => null);
  const result = z.object({revision:z.number().int().min(0),trip:tripSchema}).safeParse(data);
  if (!result.success) return json({error:result.error.issues[0]?.message ?? "旅程資料格式錯誤。"},400);
  const {trip:incoming,revision} = result.data;
  try {
    const flights=incoming.flights??(revision>0?(await loadTrip(user)).trip.flights:undefined);
    const trip={...incoming,flights};
    const serialized = JSON.stringify(trip);
    const saved = revision === 0
      ? await db().prepare("INSERT INTO trips (user_id,revision,data) VALUES (?,1,?) ON CONFLICT DO NOTHING").bind(user,serialized).run()
      : await db().prepare("UPDATE trips SET revision = revision + 1, data = ? WHERE user_id = ? AND revision = ?").bind(serialized,user,revision).run();
    if (!saved.meta.changes) return json({error:"此旅程已在另一個分頁更新。請重新整理後再編輯。"},409);
    return json({revision:revision+1,trip});
  } catch {
    return json({error:"儲存暫時失敗，請再試一次。"},503);
  }
}
