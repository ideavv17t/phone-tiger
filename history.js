// 對話紀錄（Claude 負責）：依日期存，一次通話一筆，全部保留不自動刪除。
// 預設存在手機本機（localStorage）；若 Muse 的 bridge 提供 getHistory，畫面改用 Muse 的紀錄。

const PREFIX = 'phoneTiger.history.';
const INDEX = 'phoneTiger.history.days';

const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hhmm = (t) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

export function createHistory({ storage, now = () => Date.now() } = {}) {
  let store = storage;
  if (!store) {
    try { store = globalThis.localStorage; store.getItem(INDEX); } catch { store = null; }
  }
  if (!store) store = memoryStorage();

  const read = (k, fallback) => {
    try { const v = store.getItem(k); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
  };
  const write = (k, v) => { try { store.setItem(k, JSON.stringify(v)); } catch { /* 空間不足就略過 */ } };

  let current = null; // { day, id }
  let seq = 0;
  const newId = () => `${now().toString(36)}${(seq += 1).toString(36)}`;

  function days() {
    return read(INDEX, []).slice().sort().reverse()
      .map((day) => ({ day, count: read(PREFIX + day, []).length }))
      .filter((d) => d.count > 0);
  }

  function calls(day) {
    return read(PREFIX + day, []).slice().reverse(); // 新的在前
  }

  function saveCall(day, call) {
    const list = read(PREFIX + day, []);
    const i = list.findIndex((c) => c.id === call.id);
    if (i >= 0) list[i] = call; else list.push(call);
    write(PREFIX + day, list);
    const idx = read(INDEX, []);
    if (!idx.includes(day)) { idx.push(day); write(INDEX, idx); }
  }

  function getCurrent() {
    if (!current) return null;
    return read(PREFIX + current.day, []).find((c) => c.id === current.id) ?? null;
  }

  function startCall() {
    const t = now();
    const call = { id: newId(), start: t, end: t, messages: [] };
    current = { day: dayKey(new Date(t)), id: call.id };
    return call.id;
  }

  /** role：'user'（你說的）或 'tiger'（手機小虎回覆）。沒在通話時（打字）自動開一筆。 */
  function add(role, text) {
    const s = String(text ?? '').trim();
    if (!s) return null;
    if (!current) startCall();
    const t = now();
    const call = getCurrent() ?? { id: current.id, start: t, end: t, messages: [] };
    const msg = { id: newId(), role, text: s, time: t };
    call.messages.push(msg);
    call.end = t;
    saveCall(current.day, call);
    return msg.id;
  }

  function endCall() { current = null; }

  function deleteMessage(day, callId, msgId) {
    const list = read(PREFIX + day, []);
    const call = list.find((c) => c.id === callId);
    if (!call) return false;
    const before = call.messages.length;
    call.messages = call.messages.filter((m) => m.id !== msgId);
    if (call.messages.length === before) return false;
    write(PREFIX + day, call.messages.length ? list : list.filter((c) => c.id !== callId));
    return true;
  }

  return { days, calls, startCall, add, endCall, deleteMessage, get inCall() { return Boolean(current); } };
}

/** 一通電話的摘要：「不到 1 分鐘・你說了 1 句・共 3 則」 */
export function callSummary(call) {
  const mins = Math.floor((call.end - call.start) / 60000);
  const said = call.messages.filter((m) => m.role === 'user').length;
  return `${mins < 1 ? '不到 1 分鐘' : `${mins} 分鐘`}・你說了 ${said} 句・共 ${call.messages.length} 則`;
}
