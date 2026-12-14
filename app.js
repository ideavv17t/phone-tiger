// 手機小虎 畫面（Claude 負責）。只透過 window.phoneTigerBridge 使用 Muse 平台，見 CONTRACT.md。
import { createCall, CALL, splitSentences } from './core.js';
import { createAudioPlayer } from './audio.js';
import { createBrowserRecognizer } from './recognizer.js';

export { createCall, CALL, splitSentences };
export const VERSION = '0.3.0';

const AUTO_START_KEY = 'phoneTiger.autoStart';

const CSS = `
#phone-tiger{--bg:#F2F2F2;--card:#fff;--text:#1C1C1E;--sub:#6E6E73;--accent:#0A84FF;--line:#ECECEC;
  font-family:-apple-system,"Segoe UI","Microsoft JhengHei",sans-serif;color:var(--text);background:var(--bg);
  max-width:480px;margin:0 auto;padding:16px;box-sizing:border-box;min-height:100vh;display:flex;flex-direction:column;gap:12px}
#phone-tiger *{box-sizing:border-box}
.pt-top{display:flex;justify-content:space-between;align-items:center}
.pt-icon{border:0;background:none;font-size:24px;padding:4px 8px}
.pt-avatar{font-size:72px;text-align:center;line-height:1}
.pt-status{text-align:center;font-size:18px;font-weight:600}
.pt-caption{background:var(--card);border-radius:16px;padding:16px;min-height:120px;max-height:40vh;overflow-y:auto;font-size:18px;line-height:1.7}
.pt-caption .pt-now{background:#E8F3FF;border-radius:6px}
.pt-caption .pt-live{color:var(--accent)}
.pt-info{text-align:center;color:var(--sub);font-size:14px;min-height:1.4em}
.pt-main{width:100%;min-height:96px;border:0;border-radius:16px;background:var(--accent);color:#fff;font-size:20px;font-weight:600}
.pt-main[data-state="thinking"]{background:#6E6E73}
.pt-main[data-state="speaking"]{background:#FF9F0A}
.pt-end{width:100%;min-height:48px;border:0;border-radius:12px;background:#D1D1D6;color:#fff;font-size:17px}
.pt-end.pt-on{background:#FF3B30}
.pt-type{display:flex;gap:8px}
.pt-type input{flex:1;min-height:44px;border:1px solid #D1D1D6;border-radius:12px;padding:0 12px;font-size:16px}
.pt-type button{min-width:72px;border:0;border-radius:12px;background:var(--accent);color:#fff;font-size:16px}
.pt-auto{color:var(--sub);font-size:14px;display:flex;gap:6px;align-items:center;justify-content:center}
.pt-error{color:#B3261E;text-align:center;font-size:14px;min-height:1.2em}
.pt-dots::after{content:'';animation:pt-dots 1.2s steps(4) infinite}
@keyframes pt-dots{0%{content:''}25%{content:'.'}50%{content:'..'}75%{content:'...'}}
`;

const LABELS = {
  [CALL.IDLE]: '開始通話',
  [CALL.LISTENING]: '聆聽中',
  [CALL.THINKING]: '我正在查，有問題按此鈕叫我',
  [CALL.SPEAKING]: '打斷，換我說',
};

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function startApp(root, bridge, deps = {}) {
  if (!document.getElementById('pt-style')) {
    const style = document.createElement('style');
    style.id = 'pt-style';
    style.textContent = CSS;
    document.head.appendChild(style);
  }
  root.innerHTML = `
    <div class="pt-top"><span></span><button class="pt-icon" data-pt="mute" type="button" aria-label="靜音切換">🔊</button></div>
    <div class="pt-avatar" data-pt="avatar" aria-hidden="true">😴</div>
    <div class="pt-status" data-pt="status">小虎打瞌睡</div>
    <div class="pt-caption" data-pt="caption" aria-live="polite"></div>
    <div class="pt-info" data-pt="info"></div>
    <button class="pt-main" data-pt="main" type="button">開始通話</button>
    <button class="pt-end" data-pt="end" type="button" disabled>結束通話</button>
    <form class="pt-type" data-pt="type"><input data-pt="input" type="text" placeholder="打字問小虎" enterkeyhint="send"><button type="submit">送出</button></form>
    <label class="pt-auto"><input data-pt="auto" type="checkbox">打開捷徑就直接開始通話</label>
    <div class="pt-error" data-pt="error" role="alert"></div>
    <div class="pt-info" data-pt="pending"></div>`;
  const $ = (k) => root.querySelector(`[data-pt="${k}"]`);
  const ui = {
    mute: $('mute'), avatar: $('avatar'), status: $('status'), caption: $('caption'), info: $('info'),
    main: $('main'), end: $('end'), type: $('type'), input: $('input'), auto: $('auto'), error: $('error'), pending: $('pending'),
  };

  const player = deps.player ?? createAudioPlayer();
  const recognizer = deps.recognizer ?? createBrowserRecognizer();
  let errorTimer = null;
  const showError = (msg) => {
    ui.error.textContent = msg;
    clearTimeout(errorTimer);
    errorTimer = setTimeout(() => { ui.error.textContent = ''; }, 10000);
  };

  const call = createCall({
    bridge,
    player,
    recognizer: recognizer ?? { start: (h) => h.onError('unsupported'), stop() {} },
    on: {
      state(s) {
        ui.main.dataset.state = s;
        if (s !== CALL.SPEAKING) ui.caption.querySelector('.pt-now')?.classList.remove('pt-now');
        ui.main.innerHTML = s === CALL.LISTENING ? `<span class="pt-dots">${LABELS[s]}</span>` : esc(LABELS[s]);
        if (s === CALL.LISTENING) ui.info.textContent = '說完停一下會自動送出，也可以按按鈕立即送出';
        else if (s === CALL.THINKING) ui.info.innerHTML = '<span class="pt-dots">我在想</span>';
        else if (s === CALL.IDLE) ui.info.textContent = '';
      },
      call(on) {
        ui.status.textContent = on ? '小虎電話中' : '小虎打瞌睡';
        ui.avatar.textContent = on ? '🐯📱' : '😴';
        ui.end.disabled = !on;
        ui.end.classList.toggle('pt-on', on);
        ui.type.hidden = on;
        if (!on) { ui.caption.textContent = ''; ui.info.textContent = ''; }
      },
      caption(text) { ui.caption.innerHTML = `<span class="pt-live">${esc(text)}</span>`; ui.caption.scrollTop = ui.caption.scrollHeight; },
      question(text) { ui.caption.textContent = text; },
      reading({ index, total, sentences }) {
        ui.caption.innerHTML = sentences.map((s, i) => (i === index ? `<span class="pt-now">${esc(s)}</span>` : esc(s))).join('');
        ui.caption.querySelector('.pt-now')?.scrollIntoView({ block: 'nearest' });
        ui.info.textContent = `正在念第 ${index + 1} / 共 ${total} 句`;
      },
      progress(info) { if (info?.message) ui.info.textContent = info.message; },
      pending(n) { ui.pending.textContent = n > 0 ? `查資料中 ${n} 件進行中` : ''; },
      mute(m) { ui.mute.textContent = m ? '🔇' : '🔊'; },
      error(err) { showError(err.message); },
    },
  });

  ui.main.addEventListener('click', () => call.mainButton());
  ui.end.addEventListener('click', () => call.endCall());
  ui.mute.addEventListener('click', () => call.setMuted(!call.muted));
  ui.type.addEventListener('submit', (e) => {
    e.preventDefault();
    if (call.sendTyped(ui.input.value)) ui.input.value = '';
  });

  try { ui.auto.checked = localStorage.getItem(AUTO_START_KEY) === '1'; } catch { /* 無法存設定 */ }
  ui.auto.addEventListener('change', () => {
    try { localStorage.setItem(AUTO_START_KEY, ui.auto.checked ? '1' : '0'); } catch { /* 無法存設定 */ }
  });
  if (!recognizer) showError('這個瀏覽器不支援語音辨識，請用打字');
  if (ui.auto.checked && recognizer) call.startCall();

  return call;
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const root = document.getElementById('phone-tiger');
  if (root && window.phoneTigerBridge) startApp(root, window.phoneTigerBridge);
}
