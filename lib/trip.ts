import { z } from "zod";
import { parseGoogleMapsLink } from "./google-maps-links";

export const types = ["交通", "美食", "景點", "購物", "住宿", "其他"] as const;
const date = z.string().date();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const money = z.number().finite().min(0).max(1000000000);
const id = z.string().min(1).max(100);
export const transportModes = ["步行","電車","公車","自駕","計程車","飛機","船","其他"] as const;
const leg = z.object({mode:z.enum(transportModes),minutes:z.number().int().min(1).max(1440)});
export const activity = z.object({
  id, date, time, end: time, title: z.string().trim().min(1).max(120),
  type: z.enum(types), place: z.string().max(200), note: z.string().max(1000),
  cost: money, lat: z.number().min(-85).max(85).nullable().default(null),
  lon: z.number().min(-180).max(180).nullable().default(null),
  legs: z.array(leg).max(12).optional(),
  googleMapsUrl: z.string().trim().max(2000).refine(value=>Boolean(parseGoogleMapsLink(value)),{message:"請貼上有效的 Google Maps 分享網址。"}).optional(),
}).refine(x => x.end > x.time && ((x.lat === null) === (x.lon === null)), {
  message: "結束時間必須晚於開始時間，經緯度需同時填寫。",
});

export function addDays(d: string, n: number) {
  const value = new Date(d + "T00:00:00Z");
  value.setUTCDate(value.getUTCDate() + n);
  return value.toISOString().slice(0, 10);
}

export function dayCount(a: string, b: string) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1;
}

const airportCode=z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/,"請輸入三碼機場代碼。");
const flight=z.object({
  id,
  number:z.string().trim().toUpperCase().max(12),
  origin:airportCode,
  destination:airportCode,
  departureDate:date,
  departureTime:time,
  arrivalDate:date,
  arrivalTime:time,
});

export const tripSchema = z.object({
  title: z.string().trim().min(1).max(80), destination: z.string().trim().min(1).max(100),
  startDate: date, endDate: date, budget: money,
  currency: z.enum(["JPY","TWD","HKD","KRW","USD","EUR"]).default("JPY"),
  items: z.array(activity).max(200),
  flights: z.array(flight).max(20).optional(),
  checklist: z.array(z.object({
    id, text: z.string().trim().min(1).max(200), done: z.boolean(), group: z.string().min(1).max(50),
    quantity:z.string().trim().max(50).optional(), packing:z.string().trim().max(50).optional(), note:z.string().trim().max(500).optional(),
  })).max(200),
}).superRefine((s, ctx) => {
  if (dayCount(s.startDate,s.endDate) < 1 || dayCount(s.startDate,s.endDate) > 60)
    ctx.addIssue({code:"custom", message:"旅程日期需為 1 至 60 天。"});
  if (s.items.some(x => x.date < s.startDate || x.date > s.endDate))
    ctx.addIssue({code:"custom", message:"行程日期需在旅程日期範圍內。"});
  for (const list of [s.items,s.checklist,s.flights??[]]) {
    if (new Set(list.map(x=>x.id)).size !== list.length)
      ctx.addIssue({code:"custom", message:"資料含有重複的項目 ID。"});
  }
});

export type Trip = z.output<typeof tripSchema>;
export type Activity = Trip["items"][number];
export type Flight = z.output<typeof flight>;

export const seed: Trip = {
  title: "大阪・京都自由行", destination: "日本・關西", startDate: "2026-12-03", endDate: "2026-12-07", currency:"JPY", budget:45000,
  items: [
    {id:"a1",date:"2026-12-03",time:"09:00",end:"10:00",title:"抵達關西國際機場",type:"交通",place:"關西國際機場",note:"入境後領取交通卡與網路卡。",cost:0,lat:34.4347,lon:135.2442},
    {id:"a2",date:"2026-12-03",time:"11:30",end:"12:30",title:"南海電鐵前往難波",type:"交通",place:"南海難波站",note:"預留進站與購票時間。交通分段為範例。",cost:1000,lat:34.6625,lon:135.5018,legs:[{mode:"步行",minutes:5},{mode:"電車",minutes:45},{mode:"步行",minutes:10}]},
    {id:"a3",date:"2026-12-03",time:"13:00",end:"14:00",title:"道頓堀午餐",type:"美食",place:"大阪 道頓堀",note:"沿運河散步，找間章魚燒或大阪燒小店。",cost:1800,lat:34.6687,lon:135.5013},
    {id:"a4",date:"2026-12-03",time:"15:00",end:"16:30",title:"大阪城公園散步",type:"景點",place:"大阪城公園",note:"預留拍照時間，傍晚可順路逛梅田。",cost:0,lat:34.6868,lon:135.5262},
    {id:"a5",date:"2026-12-04",time:"09:00",end:"10:00",title:"搭車前往京都",type:"交通",place:"京都河原町站",note:"依出發站確認路線。",cost:600,lat:35.0036,lon:135.7691},
    {id:"a6",date:"2026-12-04",time:"11:00",end:"12:30",title:"清水寺與二年坂",type:"景點",place:"京都 清水寺",note:"預留步行和拍照時間。",cost:500,lat:34.9949,lon:135.7850},
    {id:"a7",date:"2026-12-05",time:"10:00",end:"12:00",title:"梅田購物",type:"購物",place:"大阪梅田",note:"自由安排。",cost:3000,lat:34.7025,lon:135.4959},
    {id:"a8",date:"2026-12-06",time:"10:00",end:"12:00",title:"勝尾寺散步",type:"景點",place:"大阪 勝尾寺",note:"先確認回程巴士時間。",cost:0,lat:34.8666,lon:135.4915},
    {id:"a9",date:"2026-12-07",time:"12:00",end:"13:30",title:"前往機場",type:"交通",place:"關西國際機場",note:"確認航廈及報到時間。",cost:1000,lat:34.4347,lon:135.2442},
  ],
  checklist: [
    {id:"c1",text:"護照與機票確認",done:true,group:"重要文件",quantity:"每人 1 份",packing:"隨身",note:"出門前確認護照效期與航班資訊。"},{id:"c2",text:"旅遊保險",done:false,group:"重要文件"},
    {id:"c3",text:"行動電源與充電器",done:false,group:"行李",quantity:"各 1 個",packing:"隨身"},{id:"c4",text:"日本網路／eSIM",done:false,group:"行前準備"},
    {id:"c5",text:"住宿與交通訂單備份",done:true,group:"重要文件"},{id:"c6",text:"折疊傘與保暖外套",done:false,group:"行李"},
  ],
};

export function ordered(items: Activity[]) {
  return [...items].sort((a,b) => (a.date+a.time).localeCompare(b.date+b.time));
}
