import { z } from "zod";
import { AiError, aiProjectWriteGuard, requireAiProject } from "./project-ai";
import type { AiActor } from "./project-ai";
import { projectId } from "./projects";
import { digitsFor, expenseCategories, splitCurrencies } from "./split";
import { expenseRequest, listSplitMembers, readExpenses, saveExpense } from "./split-server";
import { tripSchema } from "./trip";
import { db } from "./trip-server";

const uuid={type:"string",format:"uuid"};
const text=(maxLength:number)=>({type:"string",minLength:1,maxLength});
const projectArgs=z.object({projectId});
const expensesArgs=projectArgs.extend({
  limit:z.number().int().min(1).max(25).default(10),
  beforeId:z.string().uuid().optional(),
}).strict();
const checklistItem=z.object({
  requestId:z.string().uuid(),
  text:z.string().trim().min(1).max(200),
  group:z.string().trim().min(1).max(50).default("其他"),
  quantity:z.string().trim().max(50).optional(),
  packing:z.string().trim().max(50).optional(),
  note:z.string().trim().max(500).optional(),
});
const checklistArgs=projectArgs.merge(checklistItem).strict();

const read={readOnlyHint:true,openWorldHint:false};
const write={readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false};
const schema=(properties:Record<string,unknown>, required:string[]=[])=>
  ({type:"object",properties:{projectId:uuid,...properties},required:["projectId",...required],additionalProperties:false});

export const ledgerTools=[
  {name:"list_expenses",title:"查詢支出",description:"List active expenses in a trip, newest spending date first. Pass nextBeforeId as beforeId to read the next page. Includes original amounts, saved exchange rates, and TWD shares.",annotations:read,
    inputSchema:schema({limit:{type:"integer",minimum:1,maximum:25,default:10},beforeId:uuid})},
  {name:"create_expense",title:"新增支出",description:"Record a real expense in the trip. Use the actual amount, currency and spending date. Generate a fresh requestId UUID and reuse it for retries. For split expenses, call list_members first and use active member IDs. Omit payerId and participants for unsplit expenses.",annotations:write,
    inputSchema:schema({
      requestId:uuid,title:text(120),spentOn:{type:"string",format:"date"},
      currency:{type:"string",enum:splitCurrencies},amount:{type:"string",pattern:"^[0-9]+(\\.[0-9]{1,2})?$",maxLength:15},
      category:{type:"string",enum:expenseCategories},payerId:{type:["string","null"],format:"uuid"},participants:{type:"array",items:uuid,maxItems:100,uniqueItems:true},
      manualRate:{type:"string",pattern:"^[0-9]{1,7}(\\.[0-9]{1,10})?$",description:"Optional known rate in TWD per unit of the source currency. Omit to use the current reference rate."},
    },["requestId","title","spentOn","currency","amount"])},
  {name:"list_members",title:"查詢分帳成員",description:"List the trip's expense splitting members. Only active member IDs can be used for new expenses.",annotations:read,inputSchema:schema({})},
  {name:"list_checklist",title:"查詢待辦清單",description:"Read all checklist items in a trip, including completed items.",annotations:read,inputSchema:schema({})},
  {name:"create_checklist_item",title:"新增待辦事項",description:"Add an unchecked item to a trip. Generate a fresh requestId UUID for each intended item and reuse it for retries.",annotations:write,
    inputSchema:schema({requestId:uuid,text:text(200),group:text(50),quantity:text(50),packing:text(50),note:text(500)},["requestId","text"])},
];

export async function callLedgerTool(actor:AiActor,name:string,args:Record<string,unknown>) {
  const {projectId:id}=projectArgs.parse(args);
  const {access,trip,revision}=await requireAiProject(actor,id);
  const scope="project:"+id;

  if(name==="list_expenses"){
    const {limit,beforeId}=expensesArgs.parse(args);
    const expenses=await readExpenses(scope,limit+1,beforeId);
    const page=expenses.slice(0,limit);
    return {
      projectId:id,
      expenses:page.map(expense=>({...expense,originalAmount:expense.amountMinor/10**digitsFor(expense.currency)})),
      nextBeforeId:expenses.length>limit?page.at(-1)?.id:null,
    };
  }
  if(name==="list_members"||name==="list_checklist"){
    projectArgs.strict().parse(args);
    return name==="list_members"
      ? {projectId:id,members:(await listSplitMembers(scope)).map(member=>({...member,active:Boolean(member.active)}))}
      : {projectId:id,revision,items:trip.checklist};
  }

  if(access.role==="view")throw new AiError("只有具備旅程編輯權限的人可以新增資料。",403);
  const guard=aiProjectWriteGuard(actor,id,access);

  if(name==="create_expense"){
    const {projectId:_,requestId,...input}=args;
    const expense=expenseRequest.parse({...input,id:requestId,payerId:input.payerId??null,participants:input.participants??[]});
    const {created}=await saveExpense(scope,expense,{
      sql:" AND EXISTS (SELECT 1 FROM projects WHERE id=?)"+guard.sql,args:[id,...guard.args],
    });
    return {projectId:id,expenseId:expense.id,created};
  }

  const {projectId:_,requestId,...fields}=checklistArgs.parse(args);
  const item={id:requestId,...fields,done:false};
  const existing=trip.checklist.find(entry=>entry.id===requestId);
  if(existing){
    const fieldsToMatch=["text","group","quantity","packing","note"] as const;
    if(fieldsToMatch.some(key=>existing[key]!==item[key])) {
      throw new AiError("此請求 ID 已用於其他待辦事項。",409);
    }
    return {projectId:id,item:existing,created:false};
  }
  if(trip.checklist.length>=200)throw new AiError("此旅程的待辦清單已達 200 筆上限。",409);
  const next=tripSchema.parse({...trip,checklist:[...trip.checklist,item]});
  const result=await db().prepare(
    "UPDATE projects SET data=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?"+guard.sql
  ).bind(JSON.stringify(next),Date.now(),id,revision,...guard.args).run();
  if(!result.meta.changes)throw new AiError("旅程或權限已變更，請使用相同的 requestId 重試。",409);
  return {projectId:id,item,created:true};
}
