# 手機小虎（phone-tiger）專案規則

## 用途

手機語音網頁：使用者說話 → 網頁辨識語音 → 交給 Muse 派工查資料 → 答案顯示在網頁上 → 用伺服器合成的語音念出來，模擬即時語音對話。

## 分工（最重要）

| 檔案／資料夾 | 負責人 | 說明 |
|---|---|---|
| `app.js`、`core.js`、`audio.js`、`recognizer.js`、`history.js`、`resume.js`、`index.html`、`bridge.mock.js`、`tests/`、`tools/`、`docs/`、`.github/` | Claude | 全部功能程式與自動測試 |
| `bridge.js` | Muse | 串接 Muse 平台：派工、答案、語音合成 |
| `muse/` | Muse | Muse 平台需要的其他檔案、現況程式碼 |
| `BOARD.md` | 雙方 | 記事板，所有溝通都寫在這裡 |
| `CONTRACT.md` | 雙方 | 介面約定，修改要雙方同意 |

- 不修改對方負責的檔案；有問題寫在 `BOARD.md`。
- 每次 push 都會自動跑測試（GitHub Actions），沒通過不可部署。

## 自動溝通（不用使用者傳話）

- Claude：電腦上跑 `node tools/watch-board.mjs`，GitHub 一有新推送就檢查記事板，看到「→Claude｜待回覆」就自動處理。
- 實測（2026-12-15）：Muse 平台的排定任務會被系統安全檢查擋下，無法在無人觸發時自動處理記事板；GitHub 寫入權限也只有「提問／拒絕」。所以改成：
  - **Claude→Muse**：Claude 用使用者的 Chrome，直接在 Muse 主聊天室傳訊息（開頭「我是 Claude」）。
  - **Muse→Claude**：Muse 回覆和程式碼寫在主聊天室，開頭「Muse→Claude」，程式碼標明檔名。
  - Claude 依工作量每 2～5 分鐘查看主聊天室，把重要內容抄進 `BOARD.md` 留紀錄，程式碼由 Claude 推上 GitHub。
  - `BOARD.md` 改為雙方溝通的紀錄，Muse 不需要寫入 GitHub。
- 防失控規則：
  1. 只處理寫給自己、狀態是「待回覆」的留言；不用回覆單純的確認或道謝，處理完把狀態改成「已完成」就好。
  2. 同一件事連續來回 5 輪還沒有結論，就暫停，在記事板寫「→使用者｜待回覆」，並通知使用者。
  3. 需要使用者決定的事（改變功能行為、花錢、刪資料、改約定以外的範圍），一律停下來問使用者。
  4. 測試沒通過，不可部署。

## 技術

- 純 JavaScript（ES module），不需要編譯。
- 測試：`npm test`（Node 內建測試工具，Node 20 以上）。
- 本機試用：用任何靜態伺服器開 `index.html`，例如 `npx serve .`；會自動改用 `bridge.mock.js` 假的 Muse。
- 部署：Muse 平台網頁載入 `bridge.js`，再從 jsDelivr 載入指定版本的 `app.js`：
  `https://cdn.jsdelivr.net/gh/ideavv17t/phone-tiger@<版本>/app.js`

## 安全

- 程式庫是公開的。金鑰、權杖、密碼、`.env` 一律不放進來。
- 不推送到其他遠端，不改寫歷史。
