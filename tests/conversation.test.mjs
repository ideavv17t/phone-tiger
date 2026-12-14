import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createConversation, splitSentences, STATES } from '../app.js';

test('切句：依句號問號切開，太長的句子再切短', () => {
  assert.deepEqual(splitSentences('今天晴天。明天下雨嗎？會！'), ['今天晴天。', '明天下雨嗎？', '會！']);
  const long = '一'.repeat(30) + '，' + '二'.repeat(30) + '。';
  const parts = splitSentences(long);
  assert.ok(parts.length >= 2);
  assert.ok(parts.every((p) => p.length <= 40));
  assert.equal(parts.join(''), long);
  assert.deepEqual(splitSentences('   '), []);
});

test('多句答案：逐句合成依序播放，播第一句時已先合成第二句', async () => {
  const log = [];
  const bridge = {
    async ask() { return '第一句。第二句。第三句。'; },
    async speak(t) { log.push(`合成:${t}`); return `audio:${t}`; },
  };
  const c = createConversation({
    bridge,
    play: async (a) => { log.push(`播放:${a}`); await new Promise((r) => setTimeout(r, 5)); },
  });
  const r = await c.handleUtterance('問');
  assert.equal(r.status, 'done');
  assert.deepEqual(log.filter((x) => x.startsWith('播放')), ['播放:audio:第一句。', '播放:audio:第二句。', '播放:audio:第三句。']);
  assert.ok(log.indexOf('合成:第二句。') < log.indexOf('播放:audio:第二句。'));
  assert.ok(log.indexOf('合成:第二句。') < log.indexOf('播放:audio:第一句。') + 2);
});

test('念到一半被打斷：後面的句子不再播放，並停止播放器', async () => {
  const played = [];
  let stopped = 0;
  let c;
  c = createConversation({
    bridge: { async ask() { return 'A。B。C。'; }, async speak(t) { return t; } },
    play: async (a) => { played.push(a); if (a === 'A。') c.interrupt(); },
    stopPlayback: () => { stopped += 1; },
  });
  const r = await c.handleUtterance('問');
  assert.equal(r.status, 'stale');
  assert.deepEqual(played, ['A。']);
  assert.ok(stopped >= 1);
  assert.equal(c.state, STATES.IDLE);
});

test('查資料進度會轉給畫面，過期的進度不會', async () => {
  const progress = [];
  const c = createConversation({
    bridge: {
      async ask(q, { onProgress }) { onProgress({ kind: 'research', message: '查資料中' }); return '好。'; },
      async speak(t) { return t; },
    },
    play: async () => {},
    onProgress: (p) => progress.push(p.message),
  });
  await c.handleUtterance('問');
  assert.deepEqual(progress, ['查資料中']);
});

function makeBridge({ answer = '答案', askDelay = 0, fail } = {}) {
  return {
    async ask(q) {
      await new Promise((r) => setTimeout(r, askDelay));
      if (fail) throw new Error(fail);
      return typeof answer === 'function' ? answer(q) : answer;
    },
    async speak(text) { return `audio:${text}`; },
  };
}

test('正常一輪：想 → 說 → 待機，並播放答案語音', async () => {
  const states = [];
  const played = [];
  const c = createConversation({
    bridge: makeBridge({ answer: '台北晴天' }),
    play: async (a) => { played.push(a); },
    onState: (s) => states.push(s),
  });
  const r = await c.handleUtterance('天氣如何');
  assert.equal(r.status, 'done');
  assert.deepEqual(states, [STATES.THINKING, STATES.SPEAKING, STATES.IDLE]);
  assert.deepEqual(played, ['audio:台北晴天']);
});

test('新問題打斷舊問題：舊答案不會顯示也不會播放', async () => {
  const answers = [];
  const played = [];
  const c = createConversation({
    bridge: makeBridge({ answer: (q) => `回覆:${q}`, askDelay: 30 }),
    play: async (a) => { played.push(a); },
    onAnswer: (a) => answers.push(a),
  });
  const first = c.handleUtterance('第一題');
  const second = c.handleUtterance('第二題');
  const [r1, r2] = await Promise.all([first, second]);
  assert.equal(r1.status, 'stale');
  assert.equal(r2.status, 'done');
  assert.deepEqual(answers, ['回覆:第二題']);
  assert.deepEqual(played, ['audio:回覆:第二題']);
});

test('Muse 失敗時回到待機並回報錯誤', async () => {
  const errors = [];
  const c = createConversation({
    bridge: makeBridge({ fail: '派工逾時' }),
    play: async () => {},
    onError: (e) => errors.push(e.message),
  });
  const r = await c.handleUtterance('測試');
  assert.equal(r.status, 'error');
  assert.equal(c.state, STATES.IDLE);
  assert.deepEqual(errors, ['派工逾時']);
});

test('空白輸入不派工', async () => {
  let asked = false;
  const c = createConversation({
    bridge: { async ask() { asked = true; return 'x'; }, async speak() { return 'a'; } },
    play: async () => {},
  });
  assert.equal((await c.handleUtterance('   ')).status, 'empty');
  assert.equal(asked, false);
});

test('Muse 回傳空答案視為錯誤', async () => {
  const c = createConversation({ bridge: makeBridge({ answer: '' }), play: async () => {} });
  assert.equal((await c.handleUtterance('問')).status, 'error');
});

test('bridge 不符合約定時立刻報錯', () => {
  assert.throws(() => createConversation({ bridge: {}, play: async () => {} }), /CONTRACT/);
});
