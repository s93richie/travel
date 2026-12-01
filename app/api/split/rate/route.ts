import { z } from "zod";
import { splitCurrencies } from "@/lib/split";
import { expenseRate } from "@/lib/split-server";
import { json } from "@/lib/trip-server";

export const dynamic = "force-dynamic";
const currencySchema=z.enum(splitCurrencies);

export async function GET(req:Request) {
  const currency=currencySchema.safeParse(new URL(req.url).searchParams.get("currency"));
  if(!currency.success)return json({error:"請選擇支援的幣別。"},400);
  try {
    return Response.json(await expenseRate(currency.data),{headers:{"Cache-Control":"public, max-age=60"}});
  }catch {
    return json({error:"目前無法取得參考匯率，可以手動輸入。"},503);
  }
}
