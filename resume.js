// 通話接回（Claude 負責）：Muse 平台開始查資料時會重建整個頁面。
// 通話中每秒記一次心跳；頁面重建後 2 分鐘內打開，就自動接回同一通，並把重建前沒等到的答案取回來念。

const KEY = 'phoneTiger.live';
export const RESUME_MAX_AGE = 120000; // 2 分鐘內算同一通（跟正式版一樣）
const SPOKEN_KEEP = 20;

/**
 * remote：{ get(): Promise<obj|null>, set(obj|null): Promise }，Muse 的 bridge.liveGet/liveSet。
 * 電腦版頁面重建後 localStorage 會被清掉，所以同時存在後端；讀的時候後端優先。
 */
export function createResumer({ storage, now = () => Date.now(), remote = null } = {}) {
  let store = storage;
  if (!store) { try { store = globalThis.localStorage; } catch { store = null; } }
  const read = () => { try { return JSON.parse(store?.getItem(KEY) || 'null'); } catch { return null; } };
  let sentKey = '';
  let sentAt = 0;
  let sentDraft = '';
  const write = (v) => {
    try { store?.setItem(KEY, JSON.stringify(v)); } catch { /* 存不了就算了 */ }
    if (!remote) return;
    // 後端：內容有變（換通話、開始／結束等待、念了新答案）馬上存；沒變每 5 秒續一次時間
    // 使用者講到一半的話（draft）：答案寫回約 1.5 秒後就重建，所以變了 0.8 秒內就存
    const key = JSON.stringify([v.callId, v.pendingSince, v.spoken.length, v.inCall, Boolean(v.listening)]);
    const draftChanged = (v.draft || '') !== sentDraft;
    if (key === sentKey && !(draftChanged && now() - sentAt >= 800) && now() - sentAt < 5000) return;
    sentKey = key;
    sentDraft = v.draft || '';
    sentAt = now();
    Promise.resolve().then(() => remote.set(v)).catch(() => {});
  };
  const toResume = (v) => {
    if (!v?.callId || typeof v.at !== 'number' || now() - v.at > RESUME_MAX_AGE) return null;
    live = { ...v, spoken: Array.isArray(v.spoken) ? v.spoken : [] };
    // 沒記到「有問題在等」也往回找 15 秒，防重建比記錄還快；念過的答案會被濾掉
    const since = typeof v.pendingSince === 'number' ? v.pendingSince : v.at - 15000;
    return { callId: v.callId, since, spoken: live.spoken, inCall: v.inCall !== false, listening: Boolean(v.listening), draft: typeof v.draft === 'string' ? v.draft : '' };
  };

  let live = null; // { callId, at, pendingSince, spoken: [答案文字…] }

  return {
    /** 通話中（或打字問題還在等答案時）每秒呼叫：callId、有幾題在等、是不是在通話中。 */
    beat({ callId, pending, inCall = true, listening = false, draft = '' }) {
      const t = now();
      if (!live || live.callId !== callId) live = { callId, at: t, pendingSince: null, spoken: [] };
      live.at = t;
      live.inCall = Boolean(inCall);
      live.listening = Boolean(listening); // 重建時正在聆聽（使用者按了按鈕要問下一題）
      live.draft = String(draft || '');    // 使用者講到一半的話，重建後接回
      if (pending > 0 && live.pendingSince == null) live.pendingSince = t;
      if (pending === 0) live.pendingSince = null;
      write(live);
    },
    /** 念到（或收到）一個答案時記下，接回時不重念。 */
    spoke(text) {
      if (!live) return;
      live.spoken = [...live.spoken, String(text)].slice(-SPOKEN_KEEP);
      write(live);
    },
    /** 使用者自己掛斷：不再接回。 */
    clear() {
      live = null;
      sentKey = '';
      try { store?.removeItem?.(KEY); } catch { /* 略過 */ }
      if (remote) Promise.resolve().then(() => remote.set(null)).catch(() => {});
    },
    /** 頁面打開時：有沒有要接回的通話？回 { callId, since, spoken } 或 null。 */
    pendingResume() { return toResume(read()); },
    /** 同上，但先問後端（電腦版重建後本機資料會被清掉）；後端讀不到再看本機。 */
    async findResume() {
      if (remote) {
        try {
          const back = toResume(await remote.get());
          if (back) return back;
        } catch { /* 讀不到就看本機 */ }
      }
      return toResume(read());
    },
  };
}

/**
 * 取回重建前沒等到的答案。bridge.waitAnswers(callId, { signal, since, after })
 *   → Promise<{ answers: [{ id, text }], next }>，有新答案就回，沒有最久約 25 秒回空的。
 * since：ISO 時間（只要這之後產生的答案）；after：上次回傳的 next 游標。
 */
export async function recoverAnswers({ bridge, callId, since, spoken = [], deliver, signal, now = () => Date.now(), maxMs = 120000 }) {
  // 診斷留痕：bridge 有 log 就記（只記編號、時間、數量，不記內容）
  const log = (event, data) => { try { bridge.log?.(event, { callId, ...data }); } catch { /* 略過 */ } };
  log('resume', { since: since == null ? null : new Date(since).toISOString(), hasWait: typeof bridge.waitAnswers === 'function', spoken: spoken.length });
  if (typeof bridge.waitAnswers !== 'function' || since == null) return 0;
  const seen = new Set([...spoken.map((s) => s.trim()), '我看看喔']); // 平台紀錄裡舊的「我看看喔」不念
  const sinceIso = new Date(since - 2000).toISOString();
  const end = now() + maxMs;
  let after;
  let delivered = 0;
  while (!signal?.aborted && now() < end) {
    let r;
    try {
      r = await bridge.waitAnswers(callId, { signal, since: sinceIso, after });
    } catch (err) {
      log('waitError', { message: String(err?.message ?? err).slice(0, 120) });
      if (signal?.aborted) break;
      await new Promise((res) => setTimeout(res, 3000));
      continue;
    }
    after = r?.next ?? after;
    log('waitAnswers', { after: after ?? null, got: (r?.answers ?? []).length });
    for (const a of r?.answers ?? []) {
      const text = String(a?.text ?? '').trim();
      if (!text || seen.has(text)) continue;
      seen.add(text);
      const ok = deliver(text);
      if (ok) delivered += 1;
      log('deliver', { id: a?.id ?? null, ok });
    }
    let status = null;
    try { status = typeof bridge.getStatus === 'function' ? await bridge.getStatus() : null; } catch { /* 讀不到就繼續等 */ }
    if (status && !(status.researching > 0)) break; // 沒有查資料在跑了
  }
  return delivered;
}
