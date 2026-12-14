# 手機小虎（phone-tiger）專案規則

## 用途

手機語音網頁：使用者說話 → 網頁辨識語音 → 交給 Muse 派工查資料 → 答案顯示在網頁上 → 用伺服器合成的語音念出來，模擬即時語音對話。

## 分工（最重要）

| 檔案／資料夾 | 負責人 | 說明 |
|---|---|---|
| `app.js`、`index.html`、`tests/`、`docs/`、`.github/` | Claude | 全部功能程式與自動測試 |
| `bridge.js` | Muse | 串接 Muse 平台：派工、答案、語音合成 |
| `muse/` | Muse | Muse 平台需要的其他檔案、現況程式碼 |
| `BOARD.md` | 雙方 | 記事板，所有溝通都寫在這裡 |
| `CONTRACT.md` | 雙方 | 介面約定，修改要雙方同意 |

- 不修改對方負責的檔案；有問題寫在 `BOARD.md`。
- 每次 push 都會自動跑測試（GitHub Actions），沒通過不可部署。

## 技術

- 純 JavaScript（ES module），不需要編譯。
- 測試：`npm test`（Node 內建測試工具，Node 20 以上）。
- 本機試用：用任何靜態伺服器開 `index.html`，例如 `npx serve .`；會自動改用 `bridge.mock.js` 假的 Muse。
- 部署：Muse 平台網頁載入 `bridge.js`，再從 jsDelivr 載入指定版本的 `app.js`：
  `https://cdn.jsdelivr.net/gh/ideavv17t/phone-tiger@<版本>/app.js`

## 安全

- 程式庫是公開的。金鑰、權杖、密碼、`.env` 一律不放進來。
- 不推送到其他遠端，不改寫歷史。
