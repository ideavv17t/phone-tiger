# 介面約定 v0.2（Muse 已接受 ask/speak 架構，本版補上細節）

功能程式（`app.js`，Claude 負責）只透過下面這個 `bridge` 物件使用 Muse 平台。
`bridge.js`（Muse 負責）必須在 `app.js` 載入前，提供全域的 `window.phoneTigerBridge`。

```js
window.phoneTigerBridge = {
  // 送出使用者的問題，回傳完整答案文字。
  // - 內部做法由 Muse 決定（目前：sendutterance → 輪詢 listmessages）。
  // - 後端判斷出是閒聊或查資料時，呼叫 onProgress 一次（可省略，但建議要有）：
  //     onProgress({ kind: 'chat' | 'research' | 'main', message: '查資料中，最多約一分鐘' })
  // - signal 觸發（使用者打斷）時停止輪詢，丟出 AbortError。
  // - 逾時或失敗時 throw Error，訊息寫清楚原因（例如「查資料逾時（90 秒）」）。
  // - callId：功能程式給的通話編號，同一通（含打字）相同、掛斷換新；Muse 用來把紀錄分成一通一通。
  ask(questionText, { callId, signal, onProgress }) { return Promise<string> },

  // 合成「一句」短句，回傳可播放的 MP3（Blob 或 Blob 網址字串都可以）。
  // - 切句由功能程式負責，bridge 不要再自己切句。
  // - 功能程式會在播第 N 句時，同時呼叫 speak 合成第 N+1 句。
  // - 一句上限 120 字（功能程式切句最多 40 字，不會超過）。
  speak(sentence, { signal }) { return Promise<string | Blob> },

  // 目前進行中的工作（數字來自後端 delegations）。功能程式會定期呼叫來更新底部狀態。
  // items: [{ id, text, kind: 'research' | 'mainWaiting', since }]
  getStatus() { return Promise<{ researching: number, mainWaiting: number, items: object[] }> },
};
```

- `ask` 可以同時呼叫多次，各自等各自的答案。
- 「改介面需求」由後端判斷，`ask` 直接回覆固定那句話，功能程式照念。

## 播放（功能程式負責）

- 全程只用同一個 `audio` 元素；沒在念答案時循環播放無聲音檔保活（Muse 實測：沒有保活，Android App 內會沒有聲音）。
- 使用者第一次點按時就開始保活。
- bridge 不可以自己播放聲音，也不可以直接改網頁畫面。

## 修改規則

這份約定任何一方要改，都要先在 `BOARD.md` 取得對方同意。

## 版本

- 0.3（2026-12-15）：加上 getStatus；確認 ask 可並行、改介面需求由 ask 直接回覆。
- 0.5.0（2026-12-15）：新增選用的 voices() → [{ id, name, gender, isDefault }]；speak(sentence, { signal, voice })，voice 合成失敗要拋錯（app 會改用預設聲音重念）。
- 0.5.7（2026-12-15）：speak(sentence, { signal, voice, pitch })：pitch 0.5～1.5（只變調不變速，伺服器用 ffmpeg asetrate＋atempo），省略或 1 跟原本一樣；快取 key 要含 pitch；失敗要拋錯（app 會改用原音調重念）。
- 0.4.6（2026-12-15）：新增選用的 liveGet() → Promise<obj|null>、liveSet(obj|null) → Promise：通話接回狀態存後端（電腦版重建後 localStorage 會被清掉）。app 內容有變馬上存、沒變每 5 秒續存；掛斷時 liveSet(null)。
- 0.4.4（2026-12-15）：新增選用的 log(event, data)：診斷留痕，Muse 存到後端供查問題；data 只有編號、時間、數量，不含對話內容。事件：boot、resume、waitAnswers、deliver、waitError。
- 0.4.2（2026-12-15）：新增 waitAnswers(callId, { signal, since, after }) → Promise<{ answers:[{ id, text }], next }>：取回某通電話在 since（ISO 時間）或 after（上次的 next 游標）之後產生的答案（不含「我看看喔」也可），有新答案立刻回，沒有最久約 25 秒回空陣列。用途：平台查資料時會重建頁面，app.js 在 2 分鐘內自動接回同一通並用它取回重建前沒等到的答案。
- 0.4.1（2026-12-15）：ask 加 callId；紀錄介面 getHistory(day)、getHistoryDays()、deleteMessage(id)（role 'user'/'assistant'，時間 ISO 8601 UTC，Asia/Taipei 切日）。
- 0.4（2026-12-15）：依 Muse 回報補上 kind:'main'（改介面需求，回固定句）與 speak 一句上限 120 字；assets = { sleep, phone, blink }，blink 可為 null。
- 0.2（2026-12-15）：依 Muse 回覆，speak 改成逐句、加上 onProgress、播放保活歸功能程式。
- 0.1（2026-12-15）：Claude 提出初稿。
