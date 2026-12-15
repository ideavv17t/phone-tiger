import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createResumer, recoverAnswers, RESUME_MAX_AGE } from '../resume.js';

function memStore() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

test('接回：2 分鐘內重建頁面接回同一通；掛斷或太久不接回', () => {
  const store = memStore();
  let t = 1_000_000;
  const a = createResumer({ storage: store, now: () => t });
  a.beat({ callId: 'c1', pending: 1 });
  a.spoke('我看看喔');
  t += 5000;
  a.beat({ callId: 'c1', pending: 1 });

  t += 3000; // 頁面被重建
  const b = createResumer({ storage: store, now: () => t });
  const back = b.pendingResume();
  assert.equal(back.callId, 'c1');
  assert.equal(back.since, 1_000_000);
  assert.deepEqual(back.spoken, ['我看看喔']);

  t += RESUME_MAX_AGE + 1;
  assert.equal(createResumer({ storage: store, now: () => t }).pendingResume(), null);

  t = 2_000_000;
  const c = createResumer({ storage: store, now: () => t });
  c.beat({ callId: 'c2', pending: 0 });
  c.clear();
  assert.equal(createResumer({ storage: store, now: () => t }).pendingResume(), null);

  // 重建比記錄快：沒記到在等的問題，也往回找 15 秒
  t = 3_000_000;
  const d = createResumer({ storage: store, now: () => t });
  d.beat({ callId: 'c3', pending: 0 });
  t += 800;
  assert.equal(createResumer({ storage: store, now: () => t }).pendingResume().since, 3_000_000 - 15000);
});

test('取回答案：念出重建前沒等到的答案、已念過的不重念、查資料都完成就停', async () => {
  const calls = [];
  let round = 0;
  const bridge = {
    async waitAnswers(callId, opts) {
      calls.push({ callId, ...opts, signal: undefined });
      round += 1;
      if (round === 1) return { answers: [{ id: 'a1', text: '我看看喔' }, { id: 'a2', text: '今天晴天。' }], next: 'a2' };
      return { answers: [{ id: 'a3', text: '明天下雨。' }], next: 'a3' };
    },
    async getStatus() { return { researching: round < 2 ? 1 : 0, mainWaiting: 0, items: [] }; },
  };
  const got = [];
  const n = await recoverAnswers({
    bridge, callId: 'c1', since: Date.UTC(2026, 11, 14, 23, 0), spoken: [], // 平台紀錄的「我看看喔」不念
    deliver: (a) => { got.push(a); return true; },
  });
  assert.equal(n, 2);
  assert.deepEqual(got, ['今天晴天。', '明天下雨。']);
  assert.equal(calls[0].callId, 'c1');
  assert.equal(calls[0].since, '2026-12-14T22:59:58.000Z');
  assert.equal(calls[1].after, 'a2');
});

test('取回答案：bridge 沒有 waitAnswers 或沒有在等的查資料就不做事', async () => {
  assert.equal(await recoverAnswers({ bridge: {}, callId: 'c', since: 1, deliver: () => true }), 0);
  assert.equal(await recoverAnswers({ bridge: { waitAnswers: async () => ({}) }, callId: 'c', since: null, deliver: () => true }), 0);
});

test('電腦版重建後本機資料被清掉：從後端（liveGet/liveSet）接回', async () => {
  let t = 3_000_000;
  let saved = null;
  const remote = { get: async () => saved, set: async (v) => { saved = v ? JSON.parse(JSON.stringify(v)) : null; } };
  const a = createResumer({ storage: memStore(), now: () => t, remote });
  a.beat({ callId: 'c7', pending: 1, inCall: false });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(saved.callId, 'c7');

  t += 4000; // 重建：本機是新的空白儲存
  const b = createResumer({ storage: memStore(), now: () => t, remote });
  const back = await b.findResume();
  assert.equal(back.callId, 'c7');
  assert.equal(back.since, 3_000_000);
  assert.equal(back.inCall, false);

  b.clear();
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(saved, null);
  assert.equal(await createResumer({ storage: memStore(), now: () => t, remote }).findResume(), null);
});

test('講到一半的話與聆聽狀態會存到後端，接回時拿得到', async () => {
  const saved = [];
  let t = 1000;
  const r = createResumer({ storage: memStore(), now: () => t, remote: { get: async () => saved.at(-1) ?? null, set: async (v) => { saved.push(v && JSON.parse(JSON.stringify(v))); } } });
  r.beat({ callId: 'c', pending: 1, listening: true, draft: '' });
  await Promise.resolve(); await Promise.resolve();
  t += 900;
  r.beat({ callId: 'c', pending: 1, listening: true, draft: '台北明天' });
  await Promise.resolve(); await Promise.resolve();
  assert.equal(saved.at(-1).draft, '台北明天', '講的話變了 0.8 秒以上就存後端');
  const back = await r.findResume();
  assert.equal(back.listening, true);
  assert.equal(back.draft, '台北明天');
});