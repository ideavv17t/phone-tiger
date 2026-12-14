// 手機小虎 功能程式（Claude 負責）。只透過 window.phoneTigerBridge 使用 Muse 平台，見 CONTRACT.md。

export const STATES = Object.freeze({
  IDLE: 'idle',
  LISTENING: 'listening',
  THINKING: 'thinking',
  SPEAKING: 'speaking',
});

/**
 * 對話核心：管理「待機 → 聽 → 想 → 說 → 待機」。
 * 每一輪有編號；被打斷或過期的結果一律丟掉，避免舊答案蓋掉新答案。
 */
export function createConversation({ bridge, play, onState = () => {}, onAnswer = () => {}, onError = () => {} }) {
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
    controller = ctrl;
    const isCurrent = () => myTurn === turn;

    try {
      setState(STATES.THINKING);
      const answer = await bridge.ask(question, { signal: ctrl.signal });
      if (!isCurrent()) return { status: 'stale' };
      if (typeof answer !== 'string' || !answer.trim()) throw new Error('Muse 回傳的答案是空的');
      onAnswer(answer);

      const audio = await bridge.speak(answer, { signal: ctrl.signal });
      if (!isCurrent()) return { status: 'stale' };
      setState(STATES.SPEAKING);
      await play(audio, { signal: ctrl.signal });
      if (!isCurrent()) return { status: 'stale' };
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

function playInBrowser(audio, { signal }) {
  return new Promise((resolve, reject) => {
    const url = typeof audio === 'string' ? audio : URL.createObjectURL(audio);
    const el = new Audio(url);
    const cleanup = () => { if (typeof audio !== 'string') URL.revokeObjectURL(url); };
    el.onended = () => { cleanup(); resolve(); };
    el.onerror = () => { cleanup(); reject(new Error('語音播放失敗')); };
    signal?.addEventListener('abort', () => { el.pause(); cleanup(); resolve(); }, { once: true });
    el.play().catch((e) => { cleanup(); reject(e); });
  });
}

export function startApp(root, bridge) {
  const label = { idle: '按一下開始說話', listening: '聆聽中…', thinking: '思考中…', speaking: '回答中（按一下打斷）' };
  root.innerHTML = `
    <button id="pt-talk" type="button"></button>
    <p id="pt-answer" aria-live="polite"></p>
    <p id="pt-error" role="alert" hidden></p>`;
  const btn = root.querySelector('#pt-talk');
  const answerEl = root.querySelector('#pt-answer');
  const errorEl = root.querySelector('#pt-error');

  const convo = createConversation({
    bridge,
    play: playInBrowser,
    onState: (s) => { btn.textContent = label[s]; btn.dataset.state = s; },
    onAnswer: (a) => { answerEl.textContent = a; errorEl.hidden = true; },
    onError: (e) => { errorEl.textContent = e.message; errorEl.hidden = false; },
  });
  btn.textContent = label.idle;

  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  btn.addEventListener('click', () => {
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
