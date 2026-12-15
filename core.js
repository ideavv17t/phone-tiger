// 手機小虎 通話核心（Claude 負責）。不碰畫面、不碰瀏覽器 API，全部透過注入的物件運作，方便自動測試。

export const CALL = Object.freeze({
  IDLE: 'idle',           // 沒在通話
  LISTENING: 'listening', // 聆聽使用者說話
  THINKING: 'thinking',   // 等 Muse 回答
  SPEAKING: 'speaking',   // 念答案
  RESTING: 'resting',     // 一直沒聽到聲音，先停止聆聽：「我先忙」，按按鈕再叫回來
});

const QUIET_LIMIT = 10; // 連續幾次辨識都沒聽到聲音就先停（正式版行為）

const MAX_SENTENCE = 40;

/** 把答案切成短句，讓第一句可以先合成先播。太長的句子再依逗號或字數切開。 */
export function splitSentences(text) {
  const parts = String(text ?? '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[。！？!?；;\n])/)
    .map((s) => s.trim())
    .filter(Boolean);
  const out = [];
  for (const p of parts) {
    if (p.length <= MAX_SENTENCE) { out.push(p); continue; }
    let buf = '';
    for (const piece of p.split(/(?<=[，,、：:])/)) {
      if (buf && (buf + piece).length > MAX_SENTENCE) { out.push(buf); buf = ''; }
      buf += piece;
      while (buf.length > MAX_SENTENCE) { out.push(buf.slice(0, MAX_SENTENCE)); buf = buf.slice(MAX_SENTENCE); }
    }
    if (buf.trim()) out.push(buf.trim());
  }
  return out;
}

/**
 * GTA 辨識修正（Muse v125 行為）：說「六代」→ GTA6；說「五代」→ GTA5；
 * 同一通電話出現過 GTA6 後，單獨的 GTA5 拉回 GTA6；永遠不把 GTA6 改成 GTA5。
 */
export function createTextFixer() {
  let gta6Context = false;
  return {
    fix(text) {
      let t = String(text ?? '');
      // 一次掃過，避免「五代」改成 GTA5 後又被當成單獨的 GTA5 再改一次
      return t.replace(/GTA\s*(?:(6|六)(?:\s*代)?|(五|5)(?:\s*(代))?)/gi, (m, six, five, dai) => {
        if (six) { gta6Context = true; return 'GTA6'; }
        if (dai) return 'GTA5';
        return gta6Context ? 'GTA6' : 'GTA5';
      });
    },
    reset() { gta6Context = false; },
  };
}

/**
 * 一通電話的完整流程。
 * recognizer: { start({ onText({final, interim}), onEnd(), onError(code) }), stop() }
 * player:     { unlock(), play(audio, {signal}) → Promise, stop(), shutdown() }
 * bridge:     見 CONTRACT.md（ask、speak）
 */
/** 用選的聲音和音調合成；失敗就改用預設聲音、原音調再試一次，絕不因為換聲音或調音調而念不出來。 */
export function speakWithVoice(bridge, sentence, signal, voice, pitch = 1) {
  const p = Number(pitch);
  const custom = {};
  if (voice) custom.voice = voice;
  if (Number.isFinite(p) && Math.abs(p - 1) > 0.001) custom.pitch = Math.min(1.5, Math.max(0.5, p));
  if (!Object.keys(custom).length) return bridge.speak(sentence, { signal });
  return Promise.resolve()
    .then(() => bridge.speak(sentence, { signal, ...custom }))
    .catch((err) => {
      if (signal?.aborted) throw err;
      return bridge.speak(sentence, { signal });
    });
}

export function createCall({
  bridge,
  player,
  recognizer,
  silenceMs = 2500,
  restartMs = 300,
  errorRestartMs = 1500,
  answerHoldMs = 6000, // 答案回來時使用者在聆聽但還沒開口：最多等這麼久再念
  silentCharMs = 250, // 通話中靜音時，字幕每個字停留多久（約等於念的速度）
  fillerText = '', // 使用者要求查資料前不說「我看看喔」，直接去查；要恢復就填字
  fallbackSpeak = null, // (sentence, {signal}) → Promise，伺服器聲音失敗時用
  serverVoice = () => '', // 選的伺服器聲音 id；空字串＝預設聲音
  serverPitch = () => 1, // 音調 0.5～1.5，主要聲音和備援聲音都套用
  autoRead: autoReadInitial = true,
  on = {},
}) {
  let autoRead = autoReadInitial;
  if (!bridge || typeof bridge.ask !== 'function' || typeof bridge.speak !== 'function') {
    throw new Error('bridge 不符合 CONTRACT.md：需要 ask() 與 speak()');
  }
  const emit = (name, ...args) => { try { on[name]?.(...args); } catch { /* 畫面錯誤不影響通話 */ } };
  const fixer = createTextFixer();

  let state = CALL.IDLE;
  let inCall = false;
  let callId = 0;
  let session = null; // 給 Muse 記紀錄用的通話編號：每通一個，掛斷換新，打字沿用目前這個
  const newSession = () => (globalThis.crypto?.randomUUID?.() ?? `call-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  let callCtrl = new AbortController();
  let manualMute = false;
  let typedMute = false;
  let pending = 0;

  // 聆聽緩衝
  let carried = '';
  let sessionFinal = '';
  let interim = '';
  let silenceTimer = null;
  let restartTimer = null;
  let recognizing = false;
  let quietRounds = 0; // 連續沒聽到任何字的辨識回合數

  // 念答案
  const queue = [];
  let speaking = false;
  let speakCtrl = null;

  const muted = () => manualMute || typedMute;
  const setState = (s) => { if (state !== s) { state = s; emit('state', s); } };
  const bufferText = () => (carried + sessionFinal + interim).trim();
  const clearTimer = (t) => { if (t) clearTimeout(t); return null; };

  function stopRecognizer() {
    restartTimer = clearTimer(restartTimer);
    silenceTimer = clearTimer(silenceTimer);
    if (recognizing) { recognizing = false; recognizer.stop(); }
  }

  function resetBuffer() {
    carried = ''; sessionFinal = ''; interim = '';
    silenceTimer = clearTimer(silenceTimer);
  }

  function scheduleRestart(ms) {
    if (restartTimer || !inCall || state !== CALL.LISTENING) return;
    restartTimer = setTimeout(() => { restartTimer = null; if (inCall && state === CALL.LISTENING) startRecognizer(); }, ms);
  }

  function startRecognizer() {
    if (recognizing) return;
    recognizing = true;
    recognizer.start({
      onText({ final = '', interim: inter = '' }) {
        if (state !== CALL.LISTENING) return;
        sessionFinal = final;
        interim = inter;
        if ((final + inter).trim()) quietRounds = 0;
        emit('caption', fixer.fix(bufferText()));
        silenceTimer = clearTimer(silenceTimer);
        if (bufferText()) silenceTimer = setTimeout(submit, silenceMs);
      },
      onEnd() {
        recognizing = false;
        const heard = Boolean((sessionFinal + interim).trim());
        carried += sessionFinal; sessionFinal = ''; interim = '';
        if (!heard && !carried.trim() && state === CALL.LISTENING && ++quietRounds >= QUIET_LIMIT) { rest(); return; }
        scheduleRestart(restartMs);
      },
      onError(code) {
        // 不跳提示，背景重試（Muse v125 行為）
        recognizing = false;
        const heard = Boolean((sessionFinal + interim).trim());
        carried += sessionFinal; sessionFinal = ''; interim = '';
        if (code === 'no-speech' && !heard && !carried.trim() && state === CALL.LISTENING && ++quietRounds >= QUIET_LIMIT) { rest(); return; }
        scheduleRestart(errorRestartMs);
      },
    });
  }

  function rest() {
    stopRecognizer();
    setState(CALL.RESTING);
  }

  function listen() {
    if (!inCall) { setState(CALL.IDLE); return; }
    quietRounds = 0;
    setState(CALL.LISTENING);
    startRecognizer();
  }

  function submit() {
    silenceTimer = clearTimer(silenceTimer);
    const text = fixer.fix(bufferText());
    resetBuffer();
    if (!text) return;
    stopRecognizer();
    emit('question', text);
    ask(text);
    pump(); // 問題已存起來，接著念先前等著的答案
  }

  function ask(text) {
    const myCall = callId;
    const current = () => myCall === callId;
    let fillerSaid = false;
    pending += 1;
    emit('pending', pending);
    if (!speaking) setState(CALL.THINKING);

    if (!session) session = newSession();
    bridge.ask(text, {
      callId: session,
      signal: callCtrl.signal,
      onProgress: (info) => {
        if (!current()) return;
        emit('progress', info);
        if (info?.kind === 'research' && !fillerSaid && fillerText) {
          fillerSaid = true;
          emit('filler', fillerText);
        enqueue(fillerText, 'filler');
        }
      },
    }).then((answer) => {
      if (!current()) return;
      if (typeof answer !== 'string' || !answer.trim()) throw new Error('Muse 回傳的答案是空的');
      emit('answer', answer);
      enqueue(answer, 'answer');
    }).catch((err) => {
      if (!current()) return;
      emit('error', err instanceof Error ? err : new Error(String(err)));
    }).finally(() => {
      if (!current()) return;
      pending -= 1;
      emit('pending', pending);
      if (!speaking && queue.length === 0 && state === CALL.THINKING && pending === 0) listen();
    });
  }

  function enqueue(text, kind) {
    const sentences = splitSentences(text);
    if (sentences.length) queue.push({ sentences, kind, text });
    pump();
  }

  // 答案回來時使用者正在聆聽（按了打斷、想問下一題）：先等他問完，第二題送出後再念第一題的答案。
  // 一直沒開口才念，不讓答案卡住。
  let holdTimer = null;
  let holdSince = 0;
  function userIsTalking() {
    if (state !== CALL.LISTENING || !inCall) return false;
    if (bufferText().length > 0) return true; // 問到一半：送出時再念（submit 會叫 pump）
    if (!holdSince) holdSince = Date.now();
    const left = answerHoldMs - (Date.now() - holdSince);
    if (left <= 0) return false; // 等了一陣子都沒開口 → 直接念
    if (!holdTimer) holdTimer = setTimeout(() => { holdTimer = null; pump(); }, left);
    return true;
  }

  function pump() {
    if (speaking || queue.length === 0) return;
    if (userIsTalking()) return;
    holdTimer = clearTimer(holdTimer);
    holdSince = 0;
    const item = queue.shift();
    speaking = true;
    stopRecognizer();
    resetBuffer();
    setState(CALL.SPEAKING);
    const ctrl = new AbortController();
    speakCtrl = ctrl;
    read(item, ctrl).finally(() => {
      if (speakCtrl === ctrl) speakCtrl = null;
      emit('spoken', item.text); // 已經顯示／念過（或被使用者打斷）：頁面重建後不用再取回
      if (ctrl.signal.aborted) return; // 被打斷或結束通話，後續由打斷流程處理
      speaking = false;
      afterSpeaking(item.kind);
    });
  }

  function afterSpeaking(lastKind) {
    if (queue.length) { pump(); return; }
    if (!inCall) { setState(CALL.IDLE); return; }
    // 還有問題在查（剛說完「我看看喔」，或念完第一題、第二題還在查）→ 顯示「我正在查」；都查完才恢復聆聽
    if (pending > 0) { setState(CALL.THINKING); return; }
    listen();
  }

  function waitAbortable(ms, signal) {
    return new Promise((resolve) => {
      if (signal.aborted) { resolve(); return; }
      const t = setTimeout(resolve, ms);
      signal.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
    });
  }

  async function read({ sentences }, ctrl) {
    const { signal } = ctrl;
    const total = sentences.length;
    const synth = (i) => {
      const p = speakWithVoice(bridge, sentences[i], signal, serverVoice(), serverPitch());
      p.catch(() => {});
      return p;
    };
    const silent = () => muted() || !autoRead;
    let next = silent() ? null : synth(0);
    for (let i = 0; i < total; i += 1) {
      if (signal.aborted) return;
      emit('reading', { index: i, total, sentences });
      if (silent()) {
        next = null;
        // 通話中按靜音：只是沒聲音，字幕照念的速度一句一句往下走，念完才回到聆聽
        if (inCall && autoRead && muted()) await waitAbortable(Math.max(3, sentences[i].length) * silentCharMs, signal);
        continue;
      }
      let audio;
      try {
        audio = await (next ?? synth(i));
      } catch (err) {
        audio = null;
        if (signal.aborted) return;
        if (!fallbackSpeak) emit('error', err instanceof Error ? err : new Error(String(err)));
      }
      if (signal.aborted) return;
      next = i + 1 < total && !silent() ? synth(i + 1) : null;
      try {
        if (audio != null) await player.play(audio, { signal });
        else if (fallbackSpeak) await fallbackSpeak(sentences[i], { signal }); // 伺服器聲音失敗 → 備援聲音
      } catch (err) {
        if (signal.aborted) return;
        emit('error', err instanceof Error ? err : new Error(String(err))); // 這句失敗就跳過，繼續下一句
      }
    }
  }

  // ---- 對外操作 ----

  /** 開始通話。resume：頁面被平台重建後接回原本那通（沿用通話編號）。 */
  function startCall({ resume } = {}) {
    if (inCall) return;
    inCall = true;
    callId += 1;
    session = resume || newSession();
    callCtrl = new AbortController();
    typedMute = false; // 切回語音，解除打字自動靜音
    fixer.reset();
    resetBuffer();
    if (!muted()) player.unlock();
    emit('call', true);
    listen();
  }

  function endCall() {
    const wasActive = inCall || speaking || pending > 0;
    inCall = false;
    callId += 1;
    session = null;
    callCtrl.abort();
    callCtrl = new AbortController(); // 結束通話後打字送出要用新的，不能沿用已取消的
    if (speakCtrl) speakCtrl.abort();
    speakCtrl = null;
    speaking = false;
    queue.length = 0;
    pending = 0;
    holdTimer = clearTimer(holdTimer); holdSince = 0;
    stopRecognizer();
    resetBuffer();
    player.shutdown();
    setState(CALL.IDLE);
    if (wasActive) { emit('pending', 0); emit('call', false); }
  }

  /** 打斷：立刻停念、清佇列、開始聆聽，通話不結束。 */
  function interrupt() {
    if (speakCtrl) speakCtrl.abort();
    speakCtrl = null;
    speaking = false;
    queue.length = 0;
    player.stop();
    listen();
  }

  /** 主按鈕：依目前狀態做對的事。 */
  function mainButton() {
    switch (state) {
      case CALL.IDLE: startCall(); break;
      case CALL.LISTENING: submit(); break;
      case CALL.THINKING: listen(); break; // 「我正在查，有問題按此鈕叫我」
      case CALL.RESTING: listen(); break;  // 「我先忙。有問題按此按鈕叫我。」
      case CALL.SPEAKING: interrupt(); break;
      default: break;
    }
  }

  /** 沒在通話時打字送出：自動靜音，只看文字。 */
  function sendTyped(text) {
    const t = fixer.fix(String(text ?? '').trim());
    if (!t) return false;
    if (!typedMute) { typedMute = true; emit('mute', muted()); }
    emit('question', t);
    ask(t);
    return true;
  }

  function setMuted(value) {
    manualMute = Boolean(value);
    if (muted()) player.stop();
    if (muted() && !inCall) player.shutdown();
    if (!muted() && inCall) player.unlock();
    emit('mute', muted());
  }

  /**
   * 接回後還有答案在路上：畫面跟重建前一樣顯示「我正在查」，不是空等的「聆聽中」。
   * 回傳 done()，取回結束時呼叫。
   */
  function expectAnswer({ stayListening = false } = {}) {
    const myCall = callId;
    pending += 1;
    emit('pending', pending);
    if (!stayListening && !speaking && state === CALL.LISTENING && bufferText().length === 0) { stopRecognizer(); setState(CALL.THINKING); }
    let done = false;
    return () => {
      if (done || myCall !== callId) return;
      done = true;
      pending -= 1;
      emit('pending', pending);
      if (!speaking && queue.length === 0 && state === CALL.THINKING && pending === 0) listen();
    };
  }

  /** 把重建前沒等到、事後取回的答案交給通話念出來（跟一般答案一樣排隊）。 */
  function deliver(answer) {
    if (typeof answer !== 'string' || !answer.trim()) return false;
    if (!inCall && !typedMute) { typedMute = true; emit('mute', muted()); } // 打字問的：只顯示文字
    emit('answer', answer);
    enqueue(answer, 'answer');
    return true;
  }

  /** 頁面重建前使用者講到一半的話：放回聆聽緩衝，接著講、停頓後一起送出。 */
  function restoreDraft(text) {
    const t = String(text ?? '').trim();
    if (!t || !inCall || state !== CALL.LISTENING) return false;
    carried = t + carried;
    emit('caption', fixer.fix(bufferText()));
    silenceTimer = clearTimer(silenceTimer);
    silenceTimer = setTimeout(submit, silenceMs);
    return true;
  }

  /** 「自動朗讀新回覆」：關掉時答案只顯示文字。 */
  function setAutoRead(value) {
    autoRead = Boolean(value);
    if (!autoRead) player.stop();
  }

  return {
    get state() { return state; },
    get autoRead() { return autoRead; },
    get session() { return session; },
    deliver,
    expectAnswer,
    restoreDraft,
    get draft() { return state === CALL.LISTENING ? bufferText() : ''; },
    setAutoRead,
    get inCall() { return inCall; },
    get muted() { return muted(); },
    get pending() { return pending; },
    startCall,
    endCall,
    interrupt,
    mainButton,
    submit,
    sendTyped,
    setMuted,
  };
}
