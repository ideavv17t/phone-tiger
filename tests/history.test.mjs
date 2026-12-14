import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHistory, callSummary, dayKey } from '../history.js';

function memStore() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

test('紀錄：一次通話一筆，依日期分，新的在前，中文來回不變', () => {
  let t = new Date(2026, 11, 15, 3, 50).getTime();
  const h = createHistory({ storage: memStore(), now: () => t });
  h.startCall();
  h.add('user', '幫我上網查NBA今年的總冠軍是誰');
  h.add('tiger', '我看看喔');
  t += 30000;
  h.add('tiger', '今年總冠軍是紐約尼克。');
  h.endCall();
  t += 3600000;
  h.startCall();
  h.add('user', '樹林現在的溫度是');
  h.endCall();

  assert.deepEqual(h.days(), [{ day: '2026-12-15', count: 2 }]);
  const calls = h.calls('2026-12-15');
  assert.equal(calls[0].messages[0].text, '樹林現在的溫度是');
  assert.equal(calls[1].messages.length, 3);
  assert.equal(calls[1].messages[0].text, '幫我上網查NBA今年的總冠軍是誰');
  assert.equal(callSummary(calls[1]), '不到 1 分鐘・你說了 1 句・共 3 則');
});

test('紀錄：沒在通話時打字也會記成一筆；空白不記；刪除單則、刪光整筆消失', () => {
  const t = new Date(2026, 11, 14, 9, 0).getTime();
  const h = createHistory({ storage: memStore(), now: () => t });
  assert.equal(h.add('user', '   '), null);
  const id = h.add('user', '打字問題');
  assert.equal(h.inCall, true);
  h.endCall();
  const day = dayKey(new Date(t));
  const [call] = h.calls(day);
  assert.equal(h.deleteMessage(day, call.id, 'nope'), false);
  assert.equal(h.deleteMessage(day, call.id, id), true);
  assert.deepEqual(h.calls(day), []);
  assert.deepEqual(h.days(), []);
});

test('紀錄：換一個 history 物件讀同一個儲存區，資料還在（關掉重開）', () => {
  const store = memStore();
  const t = new Date(2026, 11, 13, 8, 0).getTime();
  const a = createHistory({ storage: store, now: () => t });
  a.startCall(); a.add('user', '早安'); a.endCall();
  const b = createHistory({ storage: store, now: () => t });
  assert.equal(b.calls('2026-12-13')[0].messages[0].text, '早安');
});
