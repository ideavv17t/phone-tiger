import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createConversation, STATES } from '../app.js';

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
