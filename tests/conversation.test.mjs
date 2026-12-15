import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCall, createTextFixer, splitSentences, CALL, speakWithVoice } from '../core.js';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

function fakeRecognizer() {
  const r = { handlers: null, starts: 0, stops: 0 };
  r.start = (h) => { r.handlers = h; r.starts += 1; };
  r.stop = () => { r.handlers = null; r.stops += 1; };
  r.say = (final, interim = '') => r.handlers?.onText({ final, interim });
  r.end = () => { const h = r.handlers; r.handlers = null; h?.onEnd(); };
  r.fail = (code) => { const h = r.handlers; r.handlers = null; h?.onError(code); };
  return r;
}

function fakePlayer({ playMs = 2 } = {}) {
  const p = { played: [], unlocks: 0, stops: 0, shutdowns: 0 };
  p.unlock = () => { p.unlocks += 1; };
  p.play = (audio, { signal } = {}) => new Promise((resolve) => {
    p.played.push(audio);
    const t = setTimeout(resolve, playMs);
    signal?.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
  });
  p.stop = () => { p.stops += 1; };
  p.shutdown = () => { p.shutdowns += 1; };
  return p;
}

function setup({ ask, speak, playMs, silenceMs = 20, fallbackSpeak = null, autoRead = true, answerHoldMs = 15, silentCharMs = 1 } = {}) {
  const rec = fakeRecognizer();
  const player = fakePlayer({ playMs });
  const log = { states: [], answers: [], errors: [], reading: [], pending: [], questions: [], spoken: [] };
  const bridge = {
    ask: ask ?? (async (q) => `答:${q}。`),
    speak: speak ?? (async (s) => `audio:${s}`),
  };
  const call = createCall({
    bridge, player, recognizer: rec, silenceMs, restartMs: 5, errorRestartMs: 10, fallbackSpeak, autoRead, answerHoldMs, silentCharMs,
    on: {
      state: (s) => log.states.push(s),
      answer: (a) => log.answers.push(a),
      error: (e) => log.errors.push(e.message),
      reading: (r) => log.reading.push(`${r.index + 1}/${r.total}`),
      pending: (n) => log.pending.push(n),
      question: (q) => log.questions.push(q),
      spoken: (s) => log.spoken.push(s),
    },
  });
  return { call, rec, player, log };
}

// ---- 純文字工具 ----

test('切句：依句號問號切開，太長的句子再切短', () => {
  assert.deepEqual(splitSentences('今天晴天。明天下雨嗎？會！'), ['今天晴天。', '明天下雨嗎？', '會！']);
  const long = '一'.repeat(30) + '，' + '二'.repeat(30) + '。';
  const parts = splitSentences(long);
  assert.ok(parts.length >= 2 && parts.every((p) => p.length <= 40));
  assert.equal(parts.join(''), long);
  assert.deepEqual(splitSentences('   '), []);
});

test('GTA 修正：六代→GTA6、五代→GTA5、有 GTA6 脈絡後單獨 GTA5 拉回 GTA6、GTA6 永不變 GTA5', () => {
  const f = createTextFixer();
  assert.equal(f.fix('GTA 5 好玩嗎'), 'GTA5 好玩嗎');
  assert.equal(f.fix('GTA六代什麼時候出'), 'GTA6什麼時候出');
  assert.equal(f.fix('那 GTA 5 呢'), '那 GTA6 呢');
  assert.equal(f.fix('我是說 GTA五代'), '我是說 GTA5');
  assert.equal(f.fix('GTA6 跟 GTA6'), 'GTA6 跟 GTA6');
  f.reset();
  assert.equal(f.fix('GTA5'), 'GTA5');
});

// ---- 通話流程 ----

test('開始通話：解鎖播放器並開始聆聽', () => {
  const { call, rec, player } = setup();
  call.mainButton();
  assert.equal(call.state, CALL.LISTENING);
  assert.equal(call.inCall, true);
  assert.equal(rec.starts, 1);
  assert.equal(player.unlocks, 1);
});

test('說完停頓自動送出 → 念答案 → 念完自動恢復聆聽', async () => {
  const { call, rec, player, log } = setup();
  call.startCall();
  rec.say('', '今天天');
  rec.say('今天天氣如何');
  await tick(60);
  assert.deepEqual(log.questions, ['今天天氣如何']);
  assert.deepEqual(player.played, ['audio:答:今天天氣如何。']);
  assert.equal(call.state, CALL.LISTENING);
  assert.ok(log.states.includes(CALL.SPEAKING));
  assert.ok(rec.starts >= 2, '念完要重新開始聆聽');
});

test('聆聽中按主按鈕立即送出', async () => {
  const { call, rec, log } = setup({ silenceMs: 10_000 });
  call.startCall();
  rec.say('馬上送');
  call.mainButton();
  assert.deepEqual(log.questions, ['馬上送']);
  call.endCall();
});

test('辨識中斷或出錯都會自動重新聆聽，不跳錯誤', async () => {
  const { call, rec, log } = setup();
  call.startCall();
  rec.end();
  await tick(15);
  assert.equal(rec.starts, 2);
  rec.fail('network');
  await tick(30);
  assert.equal(rec.starts, 3);
  assert.deepEqual(log.errors, []);
  call.endCall();
});

test('辨識斷線前說的話會保留，接上後一起送出', async () => {
  const { call, rec, log } = setup({ silenceMs: 30 });
  call.startCall();
  rec.say('前半句');
  rec.end();
  await tick(10);
  rec.say('後半句');
  await tick(60);
  assert.deepEqual(log.questions, ['前半句後半句']);
  call.endCall();
});

test('查資料：不說「我看看喔」直接去查，等待時顯示我正在查，答案回來再念', async () => {
  let release;
  const { call, rec, player } = setup({
    ask: (q, { onProgress }) => { onProgress({ kind: 'research' }); return new Promise((r) => { release = () => r('查到了。'); }); },
  });
  call.startCall();
  rec.say('幫我查新聞');
  await tick(50);
  assert.deepEqual(player.played, [], '不說「我看看喔」');
  assert.equal(call.state, CALL.THINKING);
  release();
  await tick(30);
  assert.deepEqual(player.played, ['audio:查到了。']);
  assert.equal(call.state, CALL.LISTENING);
  call.endCall();
});

test('等待查資料時按按鈕恢復聆聽，答案回來仍會念', async () => {
  let release;
  const { call, rec, player } = setup({
    ask: (q, { onProgress }) => { onProgress({ kind: 'research' }); return new Promise((r) => { release = () => r('好了。'); }); },
  });
  call.startCall();
  rec.say('查東西');
  await tick(50);
  call.mainButton();
  assert.equal(call.state, CALL.LISTENING);
  release();
  await tick(30);
  assert.ok(player.played.includes('audio:好了。'));
  call.endCall();
});

test('使用者正在說話時答案先不念，送出後再念', async () => {
  let release;
  const { call, rec, player } = setup({
    silenceMs: 40,
    ask: (q) => (q === '第一題' ? new Promise((r) => { release = () => r('一答。'); }) : Promise.resolve('二答。')),
  });
  call.startCall();
  rec.say('第一題');
  await tick(60);
  call.mainButton(); // 等待中按按鈕回到聆聽
  rec.say('', '第二');
  release();
  await tick(5);
  assert.deepEqual(player.played, [], '說話中不念');
  rec.say('第二題');
  await tick(120);
  assert.deepEqual(player.played, ['audio:一答。', 'audio:二答。']);
  call.endCall();
});

test('答案回來時剛按打斷、還沒開口：先讓使用者問完第二題，存起來，再念第一題答案', async () => {
  const releases = {};
  const { call, rec, player, log } = setup({
    silenceMs: 40, playMs: 200, answerHoldMs: 300,
    ask: (q, { onProgress }) => { onProgress({ kind: 'research' }); return new Promise((r) => { releases[q] = () => r(`${q}的答案。`); }); },
  });
  call.startCall();
  rec.say('第一題');
  await tick(60);
  assert.equal(call.state, CALL.THINKING, '正在查（我正在查）');
  call.mainButton(); // 打斷，準備問第二題
  assert.equal(call.state, CALL.LISTENING);
  releases['第一題'](); // 第一題剛好查回來，使用者還沒開口
  await tick(20);
  assert.equal(call.state, CALL.LISTENING, '不可以馬上跳去念第一題、把聆聽畫面收掉');
  assert.ok(!player.played.includes('audio:第一題的答案。'));
  rec.say('', '第二');
  rec.say('第二題');
  await tick(60); // 說完停頓自動送出
  assert.deepEqual(log.questions, ['第一題', '第二題'], '第二題有存起來送出');
  assert.ok(player.played.includes('audio:第一題的答案。'), '第二題送出後接著念第一題答案');
  call.endCall();
});

test('答案回來時在聆聽但一直沒開口：等一下就照常念，不會卡住', async () => {
  let release;
  const { call, rec, player } = setup({
    answerHoldMs: 40,
    ask: (q, { onProgress }) => { onProgress({ kind: 'research' }); return new Promise((r) => { release = () => r('好了。'); }); },
  });
  call.startCall();
  rec.say('查東西');
  await tick(50);
  call.mainButton();
  release();
  await tick(10);
  assert.ok(!player.played.includes('audio:好了。'));
  await tick(80);
  assert.ok(player.played.includes('audio:好了。'));
  call.endCall();
});

test('多句答案逐句念並回報第幾句；播第一句時已先合成第二句', async () => {
  const order = [];
  const { call, rec, log } = setup({
    ask: async () => '一。二。三。',
    speak: async (s) => { order.push(`合成${s}`); return s; },
    playMs: 5,
  });
  call.startCall();
  rec.say('問');
  await tick(80);
  assert.deepEqual(log.reading, ['1/3', '2/3', '3/3']);
  assert.ok(order.indexOf('合成二。') < 2);
  call.endCall();
});

test('念到一半打斷：立刻停、清佇列、開始聆聽，通話不結束', async () => {
  const { call, rec, player } = setup({ ask: async () => 'A。B。C。', playMs: 30 });
  call.startCall();
  rec.say('問');
  await tick(35);
  assert.equal(call.state, CALL.SPEAKING);
  call.mainButton();
  await tick(80);
  assert.deepEqual(player.played, ['audio:A。']);
  assert.equal(call.state, CALL.LISTENING);
  assert.equal(call.inCall, true);
  assert.ok(player.stops >= 1);
  call.endCall();
});

test('結束通話：停止一切，之後回來的答案不念', async () => {
  let release;
  const { call, rec, player, log } = setup({ ask: () => new Promise((r) => { release = () => r('晚到的答案。'); }) });
  call.startCall();
  rec.say('問');
  await tick(40);
  call.endCall();
  release();
  await tick(20);
  assert.equal(call.state, CALL.IDLE);
  assert.deepEqual(player.played, []);
  assert.deepEqual(log.answers, []);
  assert.equal(player.shutdowns, 1);
});

test('同時查兩件事：進行中件數正確，答案依回來順序念', async () => {
  const releases = {};
  const { call, rec, player, log } = setup({
    silenceMs: 10,
    ask: (q) => new Promise((r) => { releases[q] = () => r(`${q}答。`); }),
  });
  call.startCall();
  rec.say('甲');
  await tick(30);
  call.mainButton();
  rec.say('乙');
  await tick(30);
  assert.equal(call.pending, 2);
  releases['乙']();
  await tick(20);
  releases['甲']();
  await tick(40);
  assert.deepEqual(player.played, ['audio:乙答。', 'audio:甲答。']);
  assert.equal(log.pending.at(-1), 0);
  call.endCall();
});

test('Muse 失敗：回報錯誤並恢復聆聽', async () => {
  const { call, rec, log } = setup({ ask: async () => { throw new Error('查資料逾時（90 秒）'); } });
  call.startCall();
  rec.say('問');
  await tick(50);
  assert.deepEqual(log.errors, ['查資料逾時（90 秒）']);
  assert.equal(call.state, CALL.LISTENING);
  call.endCall();
});

test('某一句合成失敗：跳過那句，其餘照念', async () => {
  const { call, rec, player, log } = setup({
    ask: async () => '好。壞。好二。',
    speak: async (s) => { if (s === '壞。') throw new Error('合成失敗'); return s; },
  });
  call.startCall();
  rec.say('問');
  await tick(80);
  assert.deepEqual(player.played, ['好。', '好二。']);
  assert.deepEqual(log.errors, ['合成失敗']);
  call.endCall();
});

test('靜音：只顯示文字不播放；打字送出自動靜音，開始通話解除', async () => {
  const { call, player, log } = setup();
  assert.equal(call.sendTyped('打字問'), true);
  assert.equal(call.muted, true);
  await tick(30);
  assert.deepEqual(log.answers, ['答:打字問。']);
  assert.deepEqual(player.played, []);
  assert.equal(call.state, CALL.IDLE);
  call.startCall();
  assert.equal(call.muted, false);
  call.setMuted(true);
  assert.equal(call.muted, true);
  call.endCall();
});

test('空白內容不送出、bridge 不符約定立刻報錯', () => {
  const { call } = setup();
  assert.equal(call.sendTyped('   '), false);
  assert.throws(() => createCall({ bridge: {}, player: fakePlayer(), recognizer: fakeRecognizer() }), /CONTRACT/);
});

test('打過電話、結束通話後再打字送出：照常回答，不會一送出就被取消（aborted）', async () => {
  const { call, log } = setup({
    ask: (q, { signal }) => (signal?.aborted ? Promise.reject(new Error('aborted')) : Promise.resolve(`答:${q}。`)),
  });
  call.startCall();
  call.endCall();
  assert.equal(call.sendTyped('現在有下雨嗎'), true);
  await tick(30);
  assert.deepEqual(log.errors, []);
  assert.deepEqual(log.answers, ['答:現在有下雨嗎。']);
});

test('念答案時按靜音：只是沒聲音，字幕照速度一句一句往下走，不會馬上跳回聆聽', async () => {
  const { call, rec, player, log } = setup({ ask: async () => '第一句話。第二句話。第三句話。', playMs: 30, silentCharMs: 10 });
  call.startCall();
  rec.say('問');
  await tick(40);
  assert.equal(call.state, CALL.SPEAKING);
  call.setMuted(true);
  await tick(40);
  assert.equal(call.state, CALL.SPEAKING, '靜音後仍在念（只是沒聲音）');
  assert.ok(log.reading.length < 3, '字幕不會一下子跳到最後');
  await tick(1000);
  assert.deepEqual(log.reading.slice(-1), ['3/3']);
  assert.equal(call.state, CALL.LISTENING, '字幕走完才回到聆聽');
  assert.ok(!player.played.includes('第三句話。') && !player.played.includes('audio:第三句話。'), '靜音後的句子不出聲');
  call.endCall();
});

// ---- v0.4：備援聲音、自動朗讀 ----

test('伺服器聲音失敗：改用備援聲音念那句，不報錯', async () => {
  const backup = [];
  const { call, rec, player, log } = setup({
    ask: async () => '第一句。第二句。',
    speak: async (s) => { if (s === '第一句。') throw new Error('合成失敗'); return `audio:${s}`; },
    fallbackSpeak: async (s) => { backup.push(s); },
  });
  call.mainButton();
  rec.say('你好');
  await tick(80);
  assert.deepEqual(backup, ['第一句。']);
  assert.deepEqual(player.played, ['audio:第二句。']);
  assert.deepEqual(log.errors, []);
  call.endCall();
});

test('關掉自動朗讀：答案只顯示不播放，打開後下一個答案照念', async () => {
  const { call, rec, player, log } = setup({ autoRead: false });
  call.mainButton();
  rec.say('甲');
  await tick(80);
  assert.equal(log.answers.length, 1);
  assert.deepEqual(player.played, []);
  call.setAutoRead(true);
  assert.equal(call.autoRead, true);
  rec.say('乙');
  await tick(80);
  assert.deepEqual(player.played, ['audio:答:乙。']);
  call.endCall();
});

test('callId：同一通電話的每個問題同一個編號，掛斷再打換新編號', async () => {
  const ids = [];
  const { call, rec } = setup({ ask: async (q, opts) => { ids.push(opts.callId); return '好。'; } });
  call.mainButton(); rec.say('一'); await tick(60); rec.say('二'); await tick(60);
  call.endCall();
  call.mainButton(); rec.say('三'); await tick(60);
  call.endCall();
  assert.equal(ids.length, 3);
  assert.ok(ids[0]);
  assert.equal(ids[0], ids[1]);
  assert.notEqual(ids[1], ids[2]);
});

test('接回：沿用原本通話編號；取回的答案照常排隊念出', async () => {
  const ids = [];
  const { call, rec, player } = setup({ ask: async (q, o) => { ids.push(o.callId); return '好。'; } });
  call.startCall({ resume: 'old-call' });
  assert.equal(call.session, 'old-call');
  assert.equal(call.deliver('重建前查到的答案。'), true);
  await tick(40);
  assert.deepEqual(player.played, ['audio:重建前查到的答案。']);
  rec.say('下一題'); await tick(60);
  assert.deepEqual(ids, ['old-call']);
  call.endCall();
  const before = player.played.length;
  assert.equal(call.deliver('沒在通話時取回的答案。'), true); // 打字問的：只顯示文字，不出聲
  assert.equal(call.muted, true);
  await tick(40);
  assert.equal(player.played.length, before);
});

test('接回時有答案在路上：顯示「我正在查」，答案念完回到聆聽', async () => {
  const { call, player } = setup();
  call.startCall({ resume: 'c9' });
  const done = call.expectAnswer();
  assert.equal(call.state, CALL.THINKING);
  assert.equal(call.pending, 1);
  call.deliver('取回的答案。');
  done();
  await tick(60);
  assert.deepEqual(player.played, ['audio:取回的答案。']);
  assert.equal(call.pending, 0);
  assert.equal(call.state, CALL.LISTENING);
  call.endCall();
});

test('念完（或顯示完）才發 spoken；收到還沒念完不算', async () => {
  const { call, log } = setup({ playMs: 40 });
  call.startCall();
  call.deliver('第一個答案。');
  await tick(5);
  assert.deepEqual(log.spoken, []); // 正在念，頁面此時被重建 → 接回時要再取回
  await tick(80);
  assert.deepEqual(log.spoken, ['第一個答案。']);
  call.endCall();
});
test('連續 10 次沒聽到聲音：「我先忙」停止聆聽；按按鈕恢復聆聽', async () => {
  const { call, rec } = setup();
  call.startCall();
  for (let i = 0; i < 10; i += 1) {
    await tick(20);
    if (i % 2) rec.end(); else rec.fail('no-speech');
  }
  await tick(30);
  assert.equal(call.state, CALL.RESTING);
  call.mainButton();
  assert.equal(call.state, CALL.LISTENING);
  call.endCall();
});

test('選的聲音合成失敗：自動改用預設聲音，照樣念得出來', async () => {
  const calls = [];
  const { call, player } = setup({
    speak: async (s, opts = {}) => {
      calls.push(opts.voice ?? 'default');
      if (opts.voice === 'bad') throw new Error('這把聲音壞了');
      return `audio:${s}`;
    },
  });
  call.startCall();
  call.deliver('答案一。');
  await tick(60);
  assert.deepEqual(player.played, ['audio:答案一。']);
  call.endCall();
  // 直接測：壞聲音 → 退回預設
  const audio = await speakWithVoice({ speak: async (s, o = {}) => { if (o.voice) throw new Error('x'); return 'ok'; } }, '你好。', undefined, 'bad');
  assert.equal(audio, 'ok');
});

test('音調：主要聲音也帶音調；音調 1 不帶；伺服器不支援時退回原音照樣念', async () => {
  const seen = [];
  const bridge = { speak: async (s, o = {}) => { seen.push({ voice: o.voice, pitch: o.pitch }); if (o.pitch === 1.3) throw new Error('不支援'); return 'ok'; } };
  await speakWithVoice(bridge, '一。', undefined, 'v1', 1.2);
  await speakWithVoice(bridge, '二。', undefined, '', 1);
  assert.equal(await speakWithVoice(bridge, '三。', undefined, '', 1.3), 'ok');
  assert.deepEqual(seen, [
    { voice: 'v1', pitch: 1.2 },
    { voice: undefined, pitch: undefined },
    { voice: undefined, pitch: 1.3 },
    { voice: undefined, pitch: undefined },
  ]);
});

test('頁面重建前講到一半的話：接回後放回聆聽，接著講完一起送出；取回的答案等問完再念', async () => {
  const { call, rec, player, log } = setup({ silenceMs: 40, answerHoldMs: 300 });
  call.startCall({ resume: 'c1' });
  assert.equal(call.restoreDraft('台北明天'), true);
  const done = call.expectAnswer({ stayListening: true });
  assert.equal(call.state, CALL.LISTENING, '維持聆聽，不跳成我正在查');
  call.deliver('第一題的答案。');
  await tick(10);
  assert.ok(!player.played.includes('audio:第一題的答案。'), '問到一半不念');
  rec.say('會下雨嗎');
  await tick(80);
  assert.deepEqual(log.questions, ['台北明天會下雨嗎']);
  assert.ok(player.played.includes('audio:第一題的答案。'));
  done();
  call.endCall();
});

test('draft：只有聆聽中才回報講到一半的話', async () => {
  const { call, rec } = setup({ silenceMs: 10_000 });
  call.startCall();
  rec.say('', '你好');
  assert.equal(call.draft, '你好');
  call.mainButton(); // 送出
  assert.equal(call.draft, '');
  call.endCall();
});