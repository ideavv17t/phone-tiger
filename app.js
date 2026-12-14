// 手機小虎 功能程式（Claude 負責）。只透過 window.phoneTigerBridge 使用 Muse 平台，見 CONTRACT.md。

export const STATES = Object.freeze({
  IDLE: 'idle',
  LISTENING: 'listening',
  THINKING: 'thinking',
  SPEAKING: 'speaking',
});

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
 * 對話核心：管理「待機 → 聽 → 想 → 說 → 待機」。
 * 每一輪有編號；被打斷或過期的結果一律丟掉，避免舊答案蓋掉新答案。
 * 答案逐句合成：播第 N 句時，同時先合成第 N+1 句。
 */
export function createConversation({
  bridge,
  play,
  stopPlayback = () => {},
  onState = () => {},
  onAnswer = () => {},
  onProgress = () => {},
  onError = () => {},
}) {
  if (!bridge || typeof bridge.ask !== 'function' || typeof bridge.speak !== 'function') {
    throw new Error('bridge 不符合 CONTRACT.md：需要 ask() 與 speak()');
  }
  let state = STATES.IDLE;
  let turn = 0;
  let controller = null;

  const setState = (next) => {
    if (state !== next) {
      state = next;
      onState(next);
    }
  };

  function interrupt() {
    turn += 1;
    if (controller) controller.abort();
    controller = null;
    stopPlayback();
    setState(STATES.IDLE);
  }

  function startListening() {
    interrupt();
    setState(STATES.LISTENING);
  }

  async function handleUtterance(text) {
    const question = String(text ?? '').trim();
    interrupt();
    if (!question) return { status: 'empty' };

    const myTurn = turn;
    const ctrl = new AbortController();
    const { signal } = ctrl;
    controller = ctrl;
    const isCurrent = () => myTurn === turn;

    try {
      setState(STATES.THINKING);
      const answer = await bridge.ask(question, {
        signal,
        onProgress: (info) => { if (isCurrent()) onProgress(info); },
      });
      if (!isCurrent()) return { status: 'stale' };
      if (typeof answer !== 'string' || !answer.trim()) throw new Error('Muse 回傳的答案是空的');
      onAnswer(answer);

      const sentences = splitSentences(answer);
      const synth = (i) => {
        const p = bridge.speak(sentences[i], { signal });
        p.catch(() => {}); // 先合成的句子若用不到，不要變成未處理錯誤
        return p;
      };
      let next = synth(0);
      for (let i = 0; i < sentences.length; i += 1) {
        const audio = await next;
        if (!isCurrent()) return { status: 'stale' };
        next = i + 1 < sentences.length ? synth(i + 1) : null;
        setState(STATES.SPEAKING);
        await play(audio, { signal });
        if (!isCurrent()) return { status: 'stale' };
      }
      setState(STATES.IDLE);
      return { status: 'done', answer };
    } catch (err) {
      if (!isCurrent()) return { status: 'stale' };
      setState(STATES.IDLE);
      onError(err instanceof Error ? err : new Error(String(err)));
      return { status: 'error', error: err };
    } finally {
      if (controller === ctrl) controller = null;
    }
  }

  return {
    get state() { return state; },
    startListening,
    handleUtterance,
    interrupt,
  };
}

// ---- 以下只在瀏覽器執行 ----

// 0.5 秒的無聲 WAV，用來讓播放通道一直開著（Muse 實測：沒有保活，Android App 內會播不出聲音）。
function silentWavUrl() {
  const rate = 8000;
  const samples = rate / 2;
  const buf = new ArrayBuffer(44 + samples);
  const v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + samples, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true);
  v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, samples, true);
  for (let i = 0; i < samples; i += 1) v.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

/** 全程只用一個 audio 元素：沒在念答案時循環播放無聲音檔保活。 */
export function createAudioPlayer() {
  const el = new Audio();
  el.preload = 'auto';
  const silent = silentWavUrl();
  let current = null; // { resolve, url, revoke }

  const keepAlive = () => {
    el.loop = true;
    el.src = silent;
    el.play().catch(() => {});
  };

  const finish = () => {
    if (!current) return;
    const c = current;
    current = null;
    if (c.revoke) URL.revokeObjectURL(c.url);
    keepAlive();
    c.resolve();
  };

  el.addEventListener('ended', () => { if (current) finish(); });
  el.addEventListener('error', () => { if (current) finish(); });

  return {
    /** 必須在使用者點按時呼叫一次，手機才允許之後自動播放。 */
    unlock() { if (!el.src || el.src !== silent) keepAlive(); },
    play(audio, { signal } = {}) {
      return new Promise((resolve) => {
        finish();
        const revoke = typeof audio !== 'string';
        const url = revoke ? URL.createObjectURL(audio) : audio;
        current = { resolve, url, revoke };
        signal?.addEventListener('abort', finish, { once: true });
        el.loop = false;
        el.src = url;
        el.play().catch(finish);
      });
    },
    stop() { finish(); },
  };
}

export function startApp(root, bridge) {
  const label = { idle: '按一下開始說話', listening: '聆聽中…', thinking: '思考中…', speaking: '回答中（按一下打斷）' };
  root.innerHTML = `
    <button id="pt-talk" type="button"></button>
    <p id="pt-progress" aria-live="polite"></p>
    <p id="pt-answer" aria-live="polite"></p>
    <p id="pt-error" role="alert" hidden></p>`;
  const btn = root.querySelector('#pt-talk');
  const progressEl = root.querySelector('#pt-progress');
  const answerEl = root.querySelector('#pt-answer');
  const errorEl = root.querySelector('#pt-error');
  const player = createAudioPlayer();

  const convo = createConversation({
    bridge,
    play: player.play,
    stopPlayback: player.stop,
    onState: (s) => {
      btn.textContent = label[s];
      btn.dataset.state = s;
      if (s !== STATES.THINKING) progressEl.textContent = '';
    },
    onProgress: (info) => { progressEl.textContent = info?.message ?? ''; },
    onAnswer: (a) => { answerEl.textContent = a; errorEl.hidden = true; },
    onError: (e) => { errorEl.textContent = e.message; errorEl.hidden = false; },
  });
  btn.textContent = label.idle;

  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  btn.addEventListener('click', () => {
    player.unlock();
    if (convo.state !== STATES.IDLE) { convo.interrupt(); return; }
    if (!Recognition) {
      const typed = window.prompt('這個瀏覽器不支援語音辨識，請輸入問題：');
      if (typed) convo.handleUtterance(typed);
      return;
    }
    const rec = new Recognition();
    rec.lang = 'zh-TW';
    rec.interimResults = false;
    rec.onresult = (ev) => convo.handleUtterance(ev.results[0][0].transcript);
    rec.onerror = (ev) => { convo.interrupt(); errorEl.textContent = `語音辨識失敗：${ev.error}`; errorEl.hidden = false; };
    rec.onend = () => { if (convo.state === STATES.LISTENING) convo.interrupt(); };
    convo.startListening();
    rec.start();
  });
  return convo;
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const root = document.getElementById('phone-tiger');
  if (root && window.phoneTigerBridge) startApp(root, window.phoneTigerBridge);
}
