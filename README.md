# 旅途手帳｜Tabi Travel Planner

[English README](README.en.md)

旅途手帳是用來規劃旅行、分享行程與記錄旅費的網站。這個 repository 保存了 ChatGPT Sites 上的 **V16 原始碼**，使用 Vinext、Cloudflare Workers、D1 與 Drizzle。

## 可以做什麼

- **排旅程**：用時間軸、週曆和地圖查看行程，記錄交通、航班與待辦事項。
- **一起規劃**：用分享連結查看旅程，依照成員權限開放共編。
- **管理旅費**：記錄多幣別支出、分帳，並匯出帳務明細與查閱匯出紀錄。
- **透過 MCP 整理行程**：依旅程權限讀取行程與管理草稿，可新增、修改或刪除指定活動。

## 在本機啟動

需要 **Node.js 22.13.0 以上**、npm 和 Git。

```sh
git clone https://github.com/s93richie/travel.git
cd travel
npm run install:ci
npm run dev
```

在瀏覽器開啟終端機顯示的網址。一般本機環境預設為 [http://localhost:5173](http://localhost:5173)。若要測試需要登入的頁面，可在本機開發模式使用 `/signin-with-chatgpt?return_to=/` 模擬登入。

第一次在本機使用涉及旅程或帳務的功能時，先建置並初始化本機 D1。以下指令適用於 macOS、Linux 或 Git Bash，請在專案根目錄執行：

```sh
npm run build
for sql in drizzle/*.sql; do
  node --import ./scripts/sites-env.mjs \
    ./node_modules/wrangler/bin/wrangler.js d1 execute DB \
    --local --config dist/server/wrangler.json \
    --persist-to .wrangler/state --file "$sql" || break
done
```

既有的本機資料庫只需依序套用尚未執行的 migration。要預覽建置後的 Worker，可執行 `npm start`。

## 原始碼在哪裡

| 路徑 | 用途 |
| --- | --- |
| [`app/`](app/) | 旅程、地圖、分帳、管理頁面及 API |
| [`lib/`](lib/) | 行程、權限、帳務與 MCP 的共用邏輯 |
| [`db/schema.ts`](db/schema.ts) | Drizzle 資料表定義 |
| [`drizzle/`](drizzle/) | D1 資料庫 migration |
| [`worker/index.ts`](worker/index.ts) | Cloudflare Worker 入口 |
| [`.openai/hosting.json`](.openai/hosting.json) | ChatGPT Sites 的 D1 與 MCP 設定 |

公開備份包含程式碼、資料庫結構及範例資料。正式行程、成員、帳務資料與憑證保存在各自的正式環境。若要部署到自己的環境，需設定自己的 D1 和登入機制。若沿用 ChatGPT Sites，也要填入自己的 Sites 專案 ID。

如需查閱完整的登入、建置和本機預覽細節，可參考 [英文 README](README.en.md)。
