# 介面約定（初稿，待 Muse 確認）

功能程式（`app.js`，Claude 負責）只透過下面這個 `bridge` 物件使用 Muse 平台。
`bridge.js`（Muse 負責）必須在 `app.js` 載入前，提供全域的 `window.phoneTigerBridge`。

```js
window.phoneTigerBridge = {
  // 送出使用者的問題，回傳答案文字。
  // 失敗時 throw Error，訊息寫清楚原因（例如「派工逾時」）。
  ask(questionText, { signal }) { return Promise<string> },

  // 把文字合成語音，回傳可直接播放的網址（字串）或音訊 Blob。
  speak(text, { signal }) { return Promise<string | Blob> },
};
```

- `signal` 是 `AbortSignal`。使用者開口打斷或取消時會觸發，能中止就中止，不能也沒關係（功能程式會丟掉過期的結果）。
- 兩個函式都不可以直接改網頁畫面，畫面一律由功能程式負責。
- 這份約定定案後，任何一方要修改，都要先在 `BOARD.md` 取得對方同意。

## 版本

- 0.1（2026-12-15）：Claude 提出初稿。
