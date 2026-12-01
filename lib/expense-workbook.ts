import writeXlsxFile from "write-excel-file/browser";
import type { Row } from "write-excel-file/browser";
import { digitsFor, summarize } from "./split";
import type { SplitExpense, SplitMember } from "./split";
import type { Trip } from "./trip";

export type ExpenseReport = Pick<Trip,"title"|"startDate"|"endDate"|"budget"|"currency"> & {estimate:number};

const taipeiTime = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Taipei", dateStyle: "short", timeStyle: "medium",
});
const rateSources = { manual: "手動輸入", frankfurter: "Frankfurter", twd: "台幣" };

function sheet(name: string, headers: string[], widths: number[], rows: Row[]) {
  return {
    sheet: name,
    columns: widths.map(width => ({ width })),
    data: [
      headers.map(value => ({ value, fontWeight: "bold" as const, backgroundColor: "#DDECE5" })),
      ...rows,
    ],
  };
}

export function expenseWorkbook(trip: ExpenseReport, members: SplitMember[], expenses: SplitExpense[], exportedAt: number) {
  const { total, balances, transfers } = summarize(members, expenses);
  const names = new Map(members.map(person => [person.id, person.name]));
  const name = (id: string) => names.get(id) ?? "未知成員";

  return writeXlsxFile([
    sheet("帳務總覽", ["項目", "數值", "單位"], [25, 39, 15], [
      ["旅程", trip.title, null],
      ["旅程日期", trip.startDate + " ～ " + trip.endDate, null],
      ["匯出時間", taipeiTime.format(exportedAt), "台灣時間"],
      ["旅程預算", trip.budget, trip.currency],
      ["行程預估費用", trip.estimate, trip.currency],
      ["實際總支出", total, "TWD"],
      ["支出筆數", expenses.length, "筆"],
    ]),
    sheet("支出明細", ["支出編號", "消費日期", "品項", "分類", "原幣", "原幣金額", "匯率（台幣／原幣）", "折合台幣", "付款人", "匯率來源", "報價日期", "入帳時間（台灣）"],
      [40, 14, 34, 12, 10, 14, 24, 14, 20, 16, 14, 25],
      expenses.map(expense => [
        expense.id, expense.spentOn, expense.title, expense.category, expense.currency,
        expense.amountMinor / 10 ** digitsFor(expense.currency), Number(expense.rate), expense.amountTwd,
        expense.payerId ? name(expense.payerId) : null,
        rateSources[expense.rateSource], expense.rateDate, taipeiTime.format(expense.capturedAt),
      ])),
    sheet("逐筆分攤", ["支出編號", "消費日期", "品項", "分攤人", "分攤金額（TWD）"], [40, 14, 34, 20, 23],
      expenses.flatMap(expense => expense.shares.map(share => [
        expense.id, expense.spentOn, expense.title, name(share.id), share.amount,
      ]))),
    sheet("每人結算", ["成員", "成員狀態", "已代墊（TWD）", "應分攤（TWD）", "應收（TWD）", "應付（TWD）"],
      [20, 14, 20, 20, 18, 18],
      balances.map(person => [
        person.name, person.active ? "啟用" : "已停用", person.paid, person.share,
        Math.max(0, person.balance), Math.max(0, -person.balance),
      ])),
    sheet("建議轉帳", ["付款方", "收款方", "建議轉帳（TWD）"], [20, 20, 23],
      transfers.map(transfer => [name(transfer.from), name(transfer.to), transfer.amount])),
  ]).toBlob();
}
