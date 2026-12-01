"use client";

import { Download, History, X } from "lucide-react";
import { useRef, useState } from "react";
import { taipeiToday, twd } from "@/lib/split";

import type { ExpenseReport } from "@/lib/expense-workbook";
import type { SplitExpense, SplitMember } from "@/lib/split";

type ExportRecord = {id:string;actorName:string;createdAt:number;expenseCount:number;totalTwd:number};

type HistoryPage = {records:ExportRecord[];nextCursor:string|null};

const taipeiTime = new Intl.DateTimeFormat("zh-TW", {
  timeZone:"Asia/Taipei",dateStyle:"short",timeStyle:"medium",
});

async function requestExport(projectId:string|undefined,method:"GET"|"POST",before?:string|null,signal?:AbortSignal) {
  const params = new URLSearchParams(projectId ? {project:projectId} : {});
  if (before) params.set("before",before);
  const response = await fetch("/api/split/export"+(params.size ? "?"+params : ""),{method,cache:"no-store",signal});
  if (response.ok) return response;
  const result = await response.json().catch(()=>null) as {error?:string}|null;
  throw new Error(result?.error ?? "無法存取帳務匯出，請稍後重試。");
}

export function ExpenseExport({projectId}:{projectId?:string}) {
  const [page,setPage] = useState<HistoryPage|null>(null);
  const [pageCursors,setPageCursors] = useState<(string|null)[]>([null]);
  const [historyLoading,setHistoryLoading] = useState(false);
  const historyRequest = useRef<AbortController|null>(null);
  const [historyError,setHistoryError] = useState("");
  const [downloadStatus,setDownloadStatus] = useState("");
  const [downloadError,setDownloadError] = useState("");
  const [exporting,setExporting] = useState(false);
  const history = useRef<HTMLDialogElement>(null);

  async function loadHistory(cursors:(string|null)[]) {
    historyRequest.current?.abort();
    const request = new AbortController();
    historyRequest.current = request;
    setHistoryLoading(true);
    setHistoryError("");
    try {
      const response = await requestExport(projectId,"GET",cursors.at(-1),request.signal);
      const result = await response.json() as HistoryPage;
      if (request.signal.aborted) return;
      setPage(result);
      setPageCursors(cursors);
    } catch(error) {
      if (!request.signal.aborted) {
        setHistoryError(error instanceof Error ? error.message : "讀取匯出紀錄失敗。");
      }
    } finally {
      if (!request.signal.aborted) setHistoryLoading(false);
    }
  }

  function openHistory() {
    setPage(null);
    setPageCursors([null]);
    history.current?.showModal();
    void loadHistory([null]);
  }

  async function download() {
    if (exporting) return;
    setExporting(true);
    setDownloadStatus("");
    setDownloadError("");
    try {
      const { expenseWorkbook } = await import("@/lib/expense-workbook");
      const result = await (await requestExport(projectId,"POST")).json() as {
        report:ExpenseReport;members:SplitMember[];expenses:SplitExpense[];createdAt:number;
      };
      const workbook = await expenseWorkbook(result.report,result.members,result.expenses,result.createdAt);
      const url = URL.createObjectURL(workbook);
      const link = document.createElement("a");
      link.href = url;
      link.download = "旅途手帳-帳務-"+taipeiToday()+".xlsx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30_000);
      setDownloadStatus("Excel 已產生，請查看瀏覽器的下載項目。");
    } catch(error) {
      setDownloadError(error instanceof Error ? error.message : "匯出失敗，請稍後重試。");
    } finally {
      setExporting(false);
    }
  }

  return <section className="split-section">
    <h3>帳務匯出</h3>
    <div className="expense-export-actions">
      <button type="button" className="btn" onClick={()=>void download()} disabled={exporting}><Download size={16}/> {exporting ? "匯出中…" : "匯出 Excel"}</button>
      <button type="button" className="btn" onClick={openHistory} disabled={exporting}><History size={16}/> 匯出紀錄</button>
    </div>
    {downloadStatus&&<p className="form-intro" role="status">{downloadStatus}</p>}
    {downloadError&&<p className="error" role="alert">{downloadError}</p>}
    <dialog ref={history} aria-label="帳務匯出紀錄" onClose={()=>historyRequest.current?.abort()}>
      <div className="dialog-inner">
        <header className="panel-head">
          <h2>帳務匯出紀錄</h2>
          <button type="button" className="icon-btn" aria-label="關閉" onClick={()=>history.current?.close()}><X size={18}/></button>
        </header>
        <p className="form-intro">所有匯出紀錄依時間由新到舊排列，時間以台灣時間顯示。</p>
        {historyLoading&&<p className="form-intro" role="status">讀取匯出紀錄中…</p>}
        {historyError&&<p className="error" role="alert">{historyError} {!page&&<button type="button" className="text-link" onClick={()=>void loadHistory([null])}>重試</button>}</p>}
        {page&&(page.records.length===0 ? <p className="empty">尚未有匯出紀錄。</p>
          : <div className="split-table-wrap">
            <table className="split-table">
              <thead><tr><th scope="col">時間</th><th scope="col">匯出人</th><th scope="col">支出筆數</th><th scope="col">總支出</th></tr></thead>
              <tbody>{page.records.map(record=><tr key={record.id}>
                <td><time dateTime={new Date(record.createdAt).toISOString()}>{taipeiTime.format(record.createdAt)}</time></td>
                <td>{record.actorName}</td><td>{record.expenseCount}</td><td>{twd(record.totalTwd)}</td>
              </tr>)}</tbody>
            </table>
          </div>)}
        {page&&(pageCursors.length>1||page.nextCursor)&&<nav className="expense-export-actions" aria-label="匯出紀錄分頁">
          <button type="button" className="btn" disabled={historyLoading||pageCursors.length===1}
            onClick={()=>void loadHistory(pageCursors.slice(0,-1))}>上一頁</button>
          <span className="form-intro" aria-live="polite">第 {pageCursors.length} 頁</span>
          <button type="button" className="btn" disabled={historyLoading||!page.nextCursor}
            onClick={()=>void loadHistory([...pageCursors,page.nextCursor])}>下一頁</button>
        </nav>}
      </div>
    </dialog>
  </section>;
}
