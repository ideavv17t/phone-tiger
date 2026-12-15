// 手機小虎 畫面（Claude 負責）。只透過 window.phoneTigerBridge 使用 Muse 平台，見 CONTRACT.md。
// 版面依正式頁 v126 實地檢視結果（docs/current-ui.md）。
import { createCall, CALL, splitSentences, speakWithVoice } from './core.js';
import { createAudioPlayer } from './audio.js';
import { createBrowserRecognizer } from './recognizer.js';
import { createHistory, createRemoteHistory, callSummary, dayKey, hhmm } from './history.js';
import { createResumer, recoverAnswers } from './resume.js';

export { createCall, CALL, splitSentences };
export const VERSION = '0.5.9';
export const UPDATED = '2026/12/15';

const SETTINGS_KEY = 'phoneTiger.settings';
const OLD_AUTO_START_KEY = 'phoneTiger.autoStart';
const PAGE_SIZE = 10;

// ---- 主題（名稱與說明照正式頁）----
export const THEMES = [
  // 色值來源：Muse 從舊版原始碼原文貼出的 CSS（docs/legacy-css.md）。
  // accent＝開始通話（--call），green＝送出／選中分頁（--accent），end＝沒通話的結束通話鈕，hang＝通話中的結束通話鈕。
  // line／shadow／soff＝卡片和小按鈕的邊線、陰影、陰影位移；callShadow＝開始／結束通話鈕的陰影（這兩顆固定白邊）。
  // 每個主題都要列齊所有鍵，切換主題時才不會殘留上一個主題的值。
  { id: 'tomato', name: '番茄紅暖屋', desc: '陶土磚紅底、奶油白卡、亮青色按鈕',
    v: { bg: '#C6452C', card: '#FFF6E8', ink: '#2A1A10', line: '#1C130D', sub: '#7C5A44', accent: '#06D9D9', accentInk: '#1C130D', end: '#3A3A3C', endInk: '#FFFFFF', hang: '#E81E1E', hangInk: '#FFF6E8', green: '#33755F', greenInk: '#FFF6E8', title: '#FFF6E8', gear: '#FFFFFF', me: '#CFE8DC', avatarBg: '#FFFFFF', shadow: '#1C130D66', soff: '3px', callShadow: '#1C130D66' } },
  { id: 'cream', name: '小虎奶油黃', desc: '奶油底、黃色、粗黑邊',
    v: { bg: '#FFF1CF', card: '#FFFDF5', ink: '#2A1A10', line: '#1C130D', sub: '#7C5A44', accent: '#FFC90E', accentInk: '#1C130D', end: '#3A3A3C', endInk: '#FFFFFF', hang: '#E81E1E', hangInk: '#FFFFFF', green: '#E8A100', greenInk: '#1C130D', title: '#2A1A10', gear: '#000000', me: '#FFE08A', avatarBg: '#4DB8E6', shadow: '#1C130D66', soff: '3px', callShadow: '#1C130D66' } },
  { id: 'sky', name: '藍天粉紅糖', desc: '亮藍底、粉紅按鈕、黃色標題',
    v: { bg: '#2196E8', card: '#FFFFFF', ink: '#14213D', line: '#102A43', sub: '#5A6B8A', accent: '#FF5DA2', accentInk: '#FFFFFF', end: '#3A3A3C', endInk: '#FFFFFF', hang: '#D90429', hangInk: '#FFFFFF', green: '#E83E8C', greenInk: '#FFFFFF', title: '#FFD23F', gear: '#FFFFFF', me: '#FFD6E8', avatarBg: '#FFFFFF', shadow: '#102A4366', soff: '3px', callShadow: '#102A4366' } },
  // 蘋果白白：舊版結束通話鈕不論有沒有通話都是白底黑字。
  { id: 'apple', name: '蘋果白白', desc: '蘋果風格：乾淨白與淺灰、圓角、細緻陰影', flat: true,
    v: { bg: '#F5F5F7', card: '#FFFFFF', ink: '#1D1D1F', line: '#D2D2D7', sub: '#6E6E73', accent: '#0071E3', accentInk: '#FFFFFF', end: '#FFFFFF', endInk: '#1D1D1F', hang: '#FFFFFF', hangInk: '#1D1D1F', green: '#0071E3', greenInk: '#FFFFFF', title: '#1D1D1F', gear: '#000000', me: '#E3F0FD', avatarBg: '#FFFFFF', shadow: 'rgba(0,0,0,.08)', soff: '0px', callShadow: 'rgba(0,0,0,.08)' } },
  { id: 'night', name: '深夜星空', desc: '深靛藍夜空底、霧藍灰配柔和灰白，開始通話是純黑色',
    v: { bg: '#131A36', card: '#1E2748', ink: '#E6E4DC', line: '#C3CADB', sub: '#9AA3BD', accent: '#000000', accentInk: '#FFFFFF', end: '#3A3A3C', endInk: '#FFFFFF', hang: '#934040', hangInk: '#F3ECEC', green: '#5F7195', greenInk: '#EEF0F4', title: '#E6E4DC', gear: '#D8DCE6', me: '#2A3358', avatarBg: '#707E9C', shadow: 'rgba(0,0,0,.45)', soff: '4px', callShadow: '#0B0F2466' } },
  { id: 'retro', name: '復古墨綠紙', desc: '墨綠底、舊紙卡片、胡桃木色按鈕，像老書房',
    v: { bg: '#1E4034', card: '#F2E7CF', ink: '#26332A', line: '#F2E7CF', sub: '#6F6250', accent: '#A34D1C', accentInk: '#F2E7CF', end: '#3A3A3C', endInk: '#FFFFFF', hang: '#8F3A26', hangInk: '#F2E7CF', green: '#2F6B52', greenInk: '#F2E7CF', title: '#F2E7CF', gear: '#F2E7CF', me: '#DCC9A3', avatarBg: '#F2E7CF', shadow: 'rgba(0,0,0,.4)', soff: '4px', callShadow: '#14261E66' } },];
const themeById = (id) => THEMES.find((t) => t.id === id) ?? THEMES[0];

const FEMALE_VOICE = 'avocado_v2:vd3_vd2_brittle_fan'; // 使用者選定：伺服器的女聲
const DEFAULTS = { autoStart: false, autoRead: true, rate: 1, serverVoice: FEMALE_VOICE, voice: '', pitch: 1, theme: 'tomato' };

function loadSettings() {
  let s = {};
  try {
    s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    if (s.autoStart === undefined && localStorage.getItem(OLD_AUTO_START_KEY) === '1') s.autoStart = true;
  } catch { /* 無法讀設定就用預設 */ }
  return { ...DEFAULTS, ...s };
}
function saveSettings(s) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* 無法存設定 */ }
}

const ICON = {
  wave: '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="currentColor"/><g stroke="var(--pt-accent)" stroke-width="2" stroke-linecap="round"><path d="M7 10v4M10 7.5v9M13 9v6M16 10.5v3"/></g></svg>',
  phone: '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="currentColor" d="M2.5 13.6c5.5-4.4 13.5-4.4 19 0 .6.5.7 1.3.2 1.9l-1.6 1.9c-.4.5-1.2.6-1.7.2l-2.3-1.6c-.4-.3-.6-.8-.5-1.3l.3-1.5a12.7 12.7 0 0 0-7.8 0l.3 1.5c.1.5-.1 1-.5 1.3l-2.3 1.6c-.5.4-1.3.3-1.7-.2l-1.6-1.9c-.5-.6-.4-1.4.2-1.9z"/></svg>',
  speaker: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
  muted: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9l6 6M22 9l-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  gear: '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M9.79 4.73L9.86 2.23L14.14 2.23L14.21 4.73L15.58 5.3L17.39 3.58L20.42 6.61L18.7 8.42L19.27 9.79L21.77 9.86L21.77 14.14L19.27 14.21L18.7 15.58L20.42 17.39L17.39 20.42L15.58 18.7L14.21 19.27L14.14 21.77L9.86 21.77L9.79 19.27L8.42 18.7L6.61 20.42L3.58 17.39L5.3 15.58L4.73 14.21L2.23 14.14L2.23 9.86L4.73 9.79L5.3 8.42L3.58 6.61L6.61 3.58L8.42 5.3Z M15.5 12a3.5 3.5 0 1 0-7 0 3.5 3.5 0 1 0 7 0Z"/></svg>',
  mic: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
  trash: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M9 3h6l1 2h4v2H4V5h4zM6 9h12l-1 12H7z"/></svg>',
};

const CSS = `
#phone-tiger{--pt-bw:3px;--pt-r:255px 15px 225px 15px/15px 225px 15px 255px;--pt-off:4px;
  font-family:"Noto Sans TC","PingFang TC","Microsoft JhengHei",system-ui,sans-serif;font-weight:700;
  color:var(--pt-ink);background:var(--pt-bg);text-align:left;min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;
  -webkit-tap-highlight-color:transparent}
#phone-tiger.pt-flat{--pt-bw:1px;--pt-r:20px;--pt-off:0px;font-family:-apple-system,"PingFang TC","Segoe UI","Microsoft JhengHei",sans-serif;font-weight:600}
#phone-tiger *{box-sizing:border-box}
#phone-tiger [hidden]{display:none!important}
#phone-tiger button{font:inherit;cursor:pointer}
#phone-tiger .pt-btn{font-family:"Noto Sans TC","PingFang TC","Microsoft JhengHei",system-ui,sans-serif;font-weight:900}
.pt-scroll{flex:1;overflow-y:auto;padding:24px 16px 12px}
.pt-col{max-width:640px;margin:0 auto;display:flex;flex-direction:column;gap:14px}
.pt-card{background:var(--pt-card);border:var(--pt-bw) solid var(--pt-line);border-radius:var(--pt-r);box-shadow:var(--pt-off) var(--pt-off) 0 var(--pt-shadow);padding:14px 16px}
.pt-flat .pt-card,.pt-flat .pt-btn,.pt-flat .pt-avatar{box-shadow:0 4px 16px var(--pt-shadow)}
.pt-btn{color:var(--pt-ink);border:2.5px solid var(--pt-line);border-radius:999px;box-shadow:var(--pt-soff) var(--pt-soff) 0 var(--pt-shadow);background:var(--pt-card);
  min-height:48px;padding:8px 18px;display:flex;align-items:center;justify-content:center;gap:10px;font-size:17px;transition:transform .08s}
.pt-flat .pt-btn{border-width:1px}
.pt-btn:active{transform:scale(.98)}
.pt-btn:disabled{opacity:.45;cursor:default}
.pt-avatar{width:192px;height:192px;margin:0 auto;border-radius:50%;border:var(--pt-bw) solid var(--pt-line);box-shadow:var(--pt-off) var(--pt-off) 0 var(--pt-shadow);
  background:var(--pt-avatar-bg);overflow:hidden;display:flex;align-items:center;justify-content:center;font-size:96px;line-height:1}
.pt-avatar{position:relative}
.pt-avatar img{width:100%;height:100%;object-fit:cover;display:block}
.pt-eye{position:absolute;display:none;aspect-ratio:1;box-sizing:border-box;border-radius:50%;border:4px solid #141005;background:radial-gradient(circle,#f9cf2e 0%,#f5c400 60%,#f0b900 100%)}
.pt-eye::after{content:'';position:absolute;left:10%;right:10%;top:50%;height:4px;margin-top:-2px;border-radius:2px;background:#141005}
.pt-eye.l{left:34.7%;top:49.7%;width:12.8%;transform:rotate(-8deg)}
.pt-eye.r{left:49.7%;top:48.8%;width:13.4%;transform:rotate(8deg)}
.pt-blink .pt-eye{display:block}
.pt-row{display:flex;align-items:center;justify-content:space-between}
.pt-status{font-size:24px;color:var(--pt-title)}
.pt-icon{border:0;background:none;padding:8px;color:var(--pt-title);display:flex}
.pt-icon[data-pt="gear"]{color:var(--pt-gear)}
.pt-caption{position:relative;font-size:19px;line-height:1.7;max-height:42vh;overflow-y:auto}
.pt-caption .pt-pad{display:block}
.pt-caption .pt-now{background:var(--pt-me);border-radius:6px}
.pt-caption .pt-live{color:var(--pt-sub)}
.pt-info{text-align:center;color:var(--pt-title);opacity:.9;font-size:15px;min-height:1.3em}
.pt-type{display:flex;gap:10px;align-items:stretch}
.pt-tbox{flex:1;min-width:0;position:relative;padding:0;display:flex}
.pt-tbox textarea{flex:1;min-width:0;width:100%;box-sizing:border-box;border:0;background:transparent;resize:none;min-height:120px;padding:12px 14px 44px;font:inherit;font-weight:500;font-size:17px;color:var(--pt-ink);outline:none}
.pt-tbox textarea::placeholder{color:var(--pt-sub)}
.pt-dict{color:var(--pt-ink);position:absolute;right:8px;bottom:8px;width:40px;height:40px;border:0;border-radius:50%;background:var(--pt-me);display:flex;align-items:center;justify-content:center}
.pt-dict.pt-on{background:var(--pt-accent);color:var(--pt-accent-ink)}
.pt-tcol{display:flex;flex-direction:column;gap:10px;flex:none}
.pt-round{width:74px;height:74px;padding:0;border-radius:50%}
.pt-send{background:var(--pt-green);color:var(--pt-green-ink)}
.pt-clear{background:var(--pt-card);color:var(--pt-ink)}
.pt-error{color:#fff;background:#B3261E;border-radius:10px;padding:6px 10px;text-align:center;font-size:15px}
.pt-dock{position:sticky;bottom:0;padding:8px 16px 10px;background:var(--pt-bg)}
.pt-dock .pt-col{gap:10px}
.pt-main{min-height:58px;font-size:19px;background:var(--pt-accent);color:var(--pt-accent-ink)}
.pt-end{min-height:54px;font-size:19px;background:var(--pt-end);color:var(--pt-end-ink)}
.pt-end.pt-on{background:var(--pt-hang);color:var(--pt-hang-ink)}
.pt-main,.pt-end,.pt-flat .pt-main,.pt-flat .pt-end{border:2.5px solid #FFFFFF;box-shadow:5px 5px 0 var(--pt-call-shadow)}
.pt-flat .pt-main,.pt-flat .pt-end{box-shadow:0 4px 16px var(--pt-call-shadow)}
.pt-avwrap{position:relative;width:192px;height:192px;margin:0 auto}
.pt-avwrap .pt-avatar{margin:0}
.pt-ring{position:absolute;inset:-10px;z-index:10;border-radius:9999px;padding:5px;background:conic-gradient(from 210deg,#fff3c4,#ffe79a,#fff6d5,#ffdf8e,#fff3c4);-webkit-mask:linear-gradient(#fff 0 0) content-box,linear-gradient(#fff 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#fff 0 0) content-box,linear-gradient(#fff 0 0);mask-composite:exclude;pointer-events:none;animation:pt-ring 1.1s ease-in-out infinite}
@keyframes pt-ring{0%,100%{opacity:1;filter:brightness(1.08) drop-shadow(0 0 14px rgba(255,220,130,0.95));transform:scale(1)}50%{opacity:0.55;filter:brightness(0.98) drop-shadow(0 0 4px rgba(255,220,130,0.55));transform:scale(0.985)}}
.pt-busy{display:block;margin:2px auto 0;border:0;background:none;color:var(--pt-title);font-size:14px;text-decoration:underline dashed;text-underline-offset:4px}
.pt-dots::after{content:'';animation:pt-dots 1.2s steps(4) infinite}
@keyframes pt-dots{0%{content:''}25%{content:'.'}50%{content:'..'}75%{content:'...'}}
.pt-head{display:flex;align-items:center;gap:12px}
.pt-head h2{margin:0;font-size:24px;color:var(--pt-title);flex:1}
.pt-ver{text-align:right;color:var(--pt-title);font-size:16px}
.pt-ver small{display:block;font-size:12px;font-weight:500;opacity:.85}
.pt-tabs{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
.pt-tabs .pt-btn{min-height:46px;padding:6px}
.pt-tabs .pt-btn[aria-selected="true"]{background:var(--pt-green);color:var(--pt-green-ink)}
.pt-label{color:var(--pt-title);font-size:17px;margin:4px 0 -4px}
.pt-check{display:flex;gap:12px;align-items:flex-start}
.pt-check input{width:24px;height:24px;margin:2px 0 0;accent-color:var(--pt-green);flex:none}
.pt-note{color:var(--pt-sub);font-size:14px;font-weight:500;line-height:1.6;margin:4px 0 0}
.pt-p{font-weight:500;line-height:1.75;margin:0}
.pt-range{width:100%;accent-color:var(--pt-green)}
.pt-ticks{display:flex;justify-content:space-between;color:var(--pt-sub);font-size:13px;font-weight:500}
.pt-select{width:100%;min-height:46px;border:var(--pt-bw) solid var(--pt-line);border-radius:12px;background:var(--pt-card);color:var(--pt-ink);font:inherit;padding:0 12px}
.pt-flat .pt-select{border:1px solid #D1D1D6}
.pt-dots3,.pt-theme .pt-dots3{display:flex;flex:none}
.pt-dots3 i{display:block;width:20px;height:20px;border-radius:50%;border:2px solid var(--pt-line);margin-right:-4px}
.pt-theme{display:flex;align-items:center;gap:14px;width:100%;text-align:left;padding:12px 16px}
.pt-theme b{display:block;font-size:17px}
.pt-theme span{display:block;font-size:13px;color:var(--pt-sub)}
.pt-theme .pt-mark{margin-left:auto;font-size:18px}
.pt-tlist{padding:0;overflow:hidden}
.pt-tlist .pt-theme{color:var(--pt-ink);border:0;background:none;border-radius:0}
.pt-tlist .pt-theme[aria-selected="true"]{background:var(--pt-me)}
.pt-pair{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.pt-call{display:flex;flex-direction:column;gap:4px}
.pt-call header{display:flex;justify-content:space-between;align-items:center;font-size:18px}
.pt-call header button{color:var(--pt-ink);border:0;background:none;font-size:15px}
.pt-call .pt-first{font-size:16px}
.pt-msg{display:flex;gap:10px;align-items:center;cursor:pointer}
.pt-msg.pt-me{background:var(--pt-me)}
.pt-msg div{flex:1;line-height:1.6}
.pt-msg small{display:block;color:var(--pt-sub);font-size:13px}
.pt-msg .pt-del{border:0;background:none;color:#C62828;padding:6px;display:flex}
.pt-modal{position:fixed;inset:0;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:20px;z-index:50}
.pt-modal .pt-card{max-width:420px;width:100%;display:flex;flex-direction:column;gap:12px;text-align:center}
.pt-modal h3{margin:0;font-size:19px}
.pt-modal ul{text-align:left;margin:0;padding-left:20px;font-weight:500;line-height:1.7}
`;

const LABELS = {
  [CALL.IDLE]: '開始通話',
  [CALL.LISTENING]: '聆聽中',
  [CALL.THINKING]: '我正在查，有問題按此鈕叫我',
  [CALL.SPEAKING]: '打斷，換我說',
  [CALL.RESTING]: '我先忙。有問題按此按鈕叫我。',
};

const WEEK = '日一二三四五六';

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function dayLabel(day, today) {
  const [y, m, d] = day.split('-').map(Number);
  const w = WEEK[new Date(y, m - 1, d).getDay()];
  return `${day === today ? '今天・' : ''}${m}月${d}日（週${w}）`;
}

/** 備援聲音：瀏覽器內建語音（伺服器聲音失敗時用）。 */
function createFallbackVoice(getSettings) {
  const synth = typeof speechSynthesis !== 'undefined' ? speechSynthesis : null;
  const voices = () => (synth ? synth.getVoices().filter((v) => /^zh|cmn/i.test(v.lang)) : []);
  function speak(text, { signal } = {}) {
    if (!synth) return Promise.reject(new Error('這個瀏覽器沒有備援聲音'));
    return new Promise((resolve) => {
      if (signal?.aborted) { resolve(); return; }
      const s = getSettings();
      const u = new SpeechSynthesisUtterance(text);
      const v = voices().find((x) => x.voiceURI === s.voice) ?? voices().find((x) => /TW|HK|Hant/i.test(x.lang)) ?? voices()[0];
      if (v) u.voice = v;
      u.lang = v?.lang ?? 'zh-TW';
      u.rate = s.rate;
      u.pitch = s.pitch;
      u.onend = resolve;
      u.onerror = resolve;
      signal?.addEventListener('abort', () => { synth.cancel(); resolve(); }, { once: true });
      synth.speak(u);
    });
  }
  return { speak, voices, available: Boolean(synth) };
}

export function startApp(root, bridge, deps = {}) {
  if (!document.getElementById('pt-style')) {
    const style = document.createElement('style');
    style.id = 'pt-style';
    style.textContent = CSS;
    document.head.appendChild(style);
  }
  const settings = loadSettings();
  const history = deps.history ?? (typeof bridge.getHistory === 'function' ? createRemoteHistory(bridge) : createHistory());
  const assets = bridge.assets ?? {};

  root.innerHTML = `
    <div class="pt-scroll">
      <div class="pt-col" data-pt="home">
        <div class="pt-avwrap"><div class="pt-avatar" data-pt="avatar" aria-hidden="true"></div><i class="pt-ring" data-pt="ring" aria-hidden="true" hidden></i></div>
        <div class="pt-row">
          <button class="pt-icon" data-pt="mute" type="button" aria-label="靜音切換">${ICON.speaker}</button>
          <div class="pt-status" data-pt="status">小虎打瞌睡</div>
          <button class="pt-icon" data-pt="gear" type="button" aria-label="設定">${ICON.gear}</button>
        </div>
        <div class="pt-card pt-caption" data-pt="caption" aria-live="polite" hidden></div>
        <div class="pt-info" data-pt="info"></div>
        <form class="pt-type" data-pt="type">
          <div class="pt-card pt-tbox">
            <textarea data-pt="input" placeholder="不方便說話時，也可以打字送出" enterkeyhint="send"></textarea>
            <button class="pt-dict" data-pt="dict" type="button" aria-label="用說的輸入文字">${ICON.mic}</button>
          </div>
          <div class="pt-tcol">
            <button class="pt-btn pt-round pt-send" type="submit">送出</button>
            <button class="pt-btn pt-round pt-clear" data-pt="clear" type="button">清除</button>
          </div>
        </form>
        <div class="pt-error" data-pt="error" role="alert" hidden></div>
      </div>
      <div class="pt-col" data-pt="settings" hidden>
        <div class="pt-head">
          <button class="pt-btn" data-pt="back" type="button">← 回首頁</button>
          <h2>設定</h2>
          <div class="pt-ver">版本 v${VERSION}<small>${UPDATED} 更新</small></div>
        </div>
        <div class="pt-tabs" role="tablist">
          <button class="pt-btn" role="tab" data-tab="general" type="button">一般</button>
          <button class="pt-btn" role="tab" data-tab="voice" type="button">聲音</button>
          <button class="pt-btn" role="tab" data-tab="theme" type="button">主題</button>
          <button class="pt-btn" role="tab" data-tab="history" type="button">紀錄</button>
        </div>
        <div data-panel="general">
          <div class="pt-col">
            <label class="pt-card pt-check"><input type="checkbox" data-pt="autoStart"><span>打開捷徑就直接開始通話
              <p class="pt-note">打勾後，打開手機小虎、或從背景切回來，就自動開始通話，不用再按「開始通話」；沒打勾就停在小虎打瞌睡，手動按開始通話。勾選存在手機小虎裡，關掉重開也記得住。</p></span></label>
            <label class="pt-card pt-check"><input type="checkbox" data-pt="autoRead"><span>自動朗讀新回覆
              <p class="pt-note">對話開著時，查到的答案回來一律自動念出來，不用點任何按鈕。</p></span></label>
            <div class="pt-card"><p class="pt-p">我是手機小虎，負責跟你通話；查資料的工作交給電腦小虎。閒聊我馬上回；要查資料時我會直接去查，查好再念給你聽。要改頁面的需求，我會說「我已傳清單給主聊天，請您去發送『改』即可。」兩種說完都會繼續對話，不會停在等待畫面。</p></div>
          </div>
        </div>
        <div data-panel="voice">
          <div class="pt-col">
            <div class="pt-card">
              <div data-pt="rateLabel">語速：1.0 倍</div>
              <input class="pt-range" data-pt="rate" type="range" min="0.6" max="1.6" step="0.1" aria-label="語速">
              <div class="pt-ticks"><span>慢 0.6×</span><span>正常 1.0×</span><span>快 1.6×</span></div>
            </div>
            <div class="pt-card pt-col" data-pt="serverVoiceCard" style="gap:10px" hidden>
              <div class="pt-row"><span>小虎的聲音</span><button class="pt-btn" data-pt="tryServer" type="button" style="background:var(--pt-accent);color:var(--pt-accent-ink);min-height:40px">${ICON.speaker} 試聽</button></div>
              <select class="pt-select" data-pt="serverVoice" aria-label="小虎的聲音"></select>
              <p class="pt-note">念答案用的伺服器聲音。選的聲音萬一合成失敗，會自動改用預設聲音，不會念不出來。</p>
            </div>
            <div class="pt-card pt-col" style="gap:10px">
              <div class="pt-row"><span>備援聲音</span><button class="pt-btn" data-pt="try" type="button" style="background:var(--pt-accent);color:var(--pt-accent-ink);min-height:40px">${ICON.speaker} 試聽</button></div>
              <select class="pt-select" data-pt="voice" aria-label="備援聲音"></select>
              <p class="pt-note">伺服器聲音失敗時才用的備援聲音（手機內建）。</p>
            </div>
            <div class="pt-card">
              <div data-pt="pitchLabel">音調：1.0</div>
              <input class="pt-range" data-pt="pitch" type="range" min="0.5" max="1.5" step="0.1" aria-label="音調">
              <div class="pt-ticks"><span>低</span><span>高</span></div>
            </div>
            <p class="pt-note" style="color:var(--pt-title)">語速和音調都從下一句開始生效；音調同時套用在小虎的聲音和備援聲音。</p>
          </div>
        </div>
        <div data-panel="theme">
          <div class="pt-col">
            <div class="pt-label">主題</div>
            <button class="pt-card pt-theme" data-pt="themeBtn" type="button" aria-haspopup="listbox"></button>
            <div class="pt-card pt-tlist" data-pt="themeList" role="listbox" hidden></div>
          </div>
        </div>
        <div data-panel="history">
          <div class="pt-col">
            <div style="color:var(--pt-title)"><span style="font-size:19px">對話紀錄</span> <small style="font-weight:500">全部保留，不會自動刪除</small></div>
            <div class="pt-label">選日期</div>
            <select class="pt-select" data-pt="day" aria-label="選日期"></select>
            <div class="pt-pair">
              <button class="pt-btn" data-pt="prevDay" type="button">← 前一天</button>
              <button class="pt-btn" data-pt="nextDay" type="button">後一天 →</button>
            </div>
            <p class="pt-note" style="color:var(--pt-title)" data-pt="dayNote"></p>
            <div class="pt-col" data-pt="calls"></div>
            <div class="pt-pair" data-pt="pager" hidden>
              <button class="pt-btn" data-pt="prevPage" type="button">← 較新</button>
              <button class="pt-btn" data-pt="nextPage" type="button">較舊 →</button>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div class="pt-dock"><div class="pt-col">
      <button class="pt-btn pt-main" data-pt="main" type="button"></button>
      <button class="pt-btn pt-end" data-pt="end" type="button">${ICON.phone}<span>結束通話</span></button>
      <button class="pt-busy" data-pt="busy" type="button">查資料中0件 進行中，主聊天等待中0件</button>
    </div></div>
    <div class="pt-modal" data-pt="modal" hidden><div class="pt-card" role="dialog" aria-modal="true">
      <h3>查資料中／主聊天等待中</h3><div data-pt="modalBody"></div>
      <button class="pt-btn" data-pt="modalClose" type="button" style="background:var(--pt-green);color:var(--pt-green-ink)">關閉</button>
    </div></div>`;
  const $ = (k) => root.querySelector(`[data-pt="${k}"]`);
  const ui = Object.fromEntries([
    'home', 'settings', 'avatar', 'ring', 'mute', 'status', 'gear', 'caption', 'info', 'type', 'input', 'dict', 'clear', 'error',
    'back', 'autoStart', 'autoRead', 'rateLabel', 'rate', 'try', 'voice', 'serverVoiceCard', 'tryServer', 'serverVoice', 'pitchLabel', 'pitch', 'themeBtn', 'themeList',
    'day', 'prevDay', 'nextDay', 'dayNote', 'calls', 'pager', 'prevPage', 'nextPage',
    'main', 'end', 'busy', 'modal', 'modalBody', 'modalClose',
  ].map((k) => [k, $(k)]));

  const live = typeof bridge.liveGet === 'function' && typeof bridge.liveSet === 'function'
    ? { get: () => bridge.liveGet(), set: (v) => bridge.liveSet(v) } : null;
  const resumer = deps.resumer ?? createResumer({ remote: live });
  const resumeCtrl = new AbortController();
  let recovering = 0; // 接回後還在取回重建前答案時算 1，避免再次重建時漏掉那個答案
  const waiting = (n = call.pending) => n + recovering;
  const beat = (n) => { if (call.session && (call.inCall || waiting(n) > 0)) resumer.beat({ callId: call.session, pending: waiting(n), inCall: call.inCall, listening: call.state === CALL.LISTENING, draft: call.draft }); };
  setInterval(() => beat(), 1000);
  const player = deps.player ?? createAudioPlayer();
  const recognizer = deps.recognizer === undefined ? createBrowserRecognizer() : deps.recognizer;
  const backup = deps.fallbackVoice ?? createFallbackVoice(() => settings);
  player.rate = settings.rate;

  // ---- 主題 ----
  function applyTheme() {
    const t = themeById(settings.theme);
    for (const [k, v] of Object.entries(t.v)) root.style.setProperty(`--pt-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, v);
    root.classList.toggle('pt-flat', Boolean(t.flat));
    const dots = (x) => `<span class="pt-dots3"><i style="background:${x.v.bg}"></i><i style="background:${x.v.card}"></i><i style="background:${x.v.accent}"></i></span>`;
    ui.themeBtn.innerHTML = `${dots(t)}<span><b>${esc(t.name)}</b><span>${esc(t.desc)}</span></span><span class="pt-mark">${ui.themeList.hidden ? '▼' : '▲'}</span>`;
    ui.themeList.innerHTML = THEMES.map((x) => `<button class="pt-theme" type="button" role="option" data-theme="${x.id}" aria-selected="${x.id === t.id}">${dots(x)}<span><b>${esc(x.name)}</b><span>${esc(x.desc)}</span></span>${x.id === t.id ? '<span class="pt-mark">✓</span>' : ''}</button>`).join('');
  }

  // ---- 頭像 ----
  let inCallNow = false;
  function setAvatar(kind) {
    const url = assets[kind];
    if (url) {
      let img = ui.avatar.querySelector('img');
      if (!img) {
        ui.avatar.textContent = '';
        img = document.createElement('img'); img.alt = ''; ui.avatar.appendChild(img);
        ui.avatar.insertAdjacentHTML('beforeend', '<i class="pt-eye l"></i><i class="pt-eye r"></i>'); // 眨眼用的閉眼層
      }
      if (img.getAttribute('src') !== url) img.src = url;
    } else {
      ui.avatar.textContent = kind === 'sleep' ? '😴' : '🐯';
    }
  }
  // 眨眼（正式版行為）：只在拿手機通話時眨；睜眼 2.4–5.2 秒、閉眼 130–210 毫秒，兩成機會連眨兩下。
  // 有 blink 圖就換圖，沒有就用 CSS 閉眼層蓋在眼睛上。
  const rand = (a, b) => a + Math.random() * (b - a);
  const closeEyes = (on) => {
    if (assets.blink) setAvatar(on ? 'blink' : 'phone');
    else ui.avatar.classList.toggle('pt-blink', on);
  };
  function blinkOnce(then) {
    if (!inCallNow || !assets.phone) { closeEyes(false); then(); return; }
    closeEyes(true);
    setTimeout(() => { closeEyes(false); then(); }, rand(130, 210));
  }
  (function blinkLoop() {
    setTimeout(() => blinkOnce(() => {
      if (Math.random() < 0.2) setTimeout(() => blinkOnce(blinkLoop), 160);
      else blinkLoop();
    }), rand(2400, 5200));
  })();

  // ---- 錯誤 ----
  let errorTimer = null;
  const showError = (msg) => {
    ui.error.textContent = msg;
    ui.error.hidden = false;
    clearTimeout(errorTimer);
    errorTimer = setTimeout(() => { ui.error.hidden = true; }, 10000);
  };

  const setCaption = (html) => { ui.caption.innerHTML = html; ui.caption.hidden = !html; };
  // 念答案時：正在念的那句捲到字幕框正中央；字比框長時最後補一段空白，最後幾句也能捲到中間。
  // 字幕框本身也要完整露出來，不被底下的通話按鈕擋住。
  function centerNow() {
    const box = ui.caption; const now = box.querySelector('.pt-now');
    if (!now) return;
    if (box.scrollHeight > box.clientHeight + 1) {
      const pad = document.createElement('span'); pad.className = 'pt-pad'; pad.style.height = `${Math.round(box.clientHeight / 2)}px`;
      box.appendChild(pad);
    }
    box.scrollTop = Math.max(0, now.offsetTop + now.offsetHeight / 2 - box.clientHeight / 2);
    const dock = root.querySelector('.pt-dock');
    box.style.scrollMarginBottom = `${(dock?.offsetHeight ?? 0) + 8}px`;
    box.scrollIntoView({ block: 'nearest' });
  }

  const call = createCall({
    bridge,
    player,
    recognizer: recognizer ?? { start: (h) => h.onError('unsupported'), stop() {} },
    fallbackSpeak: backup.available ? backup.speak : null,
    serverVoice: () => settings.serverVoice || '',
    serverPitch: () => settings.pitch,
    autoRead: settings.autoRead,
    on: {
      state(s) {
        ui.main.dataset.state = s;
        if (s !== CALL.SPEAKING) ui.caption.querySelector('.pt-now')?.classList.remove('pt-now');
        const label = s === CALL.LISTENING ? `<span class="pt-dots">${LABELS[s]}</span>` : esc(LABELS[s]);
        ui.main.innerHTML = s === CALL.IDLE ? `${ICON.wave}<span>${label}</span>` : `<span>${label}</span>`;
        if (s === CALL.LISTENING) ui.info.textContent = '說完停一下會自動送出，也可以按按鈕立即送出';
        else if (s === CALL.THINKING) ui.info.innerHTML = '<span class="pt-dots">我在想</span>';
        else if (s === CALL.IDLE) ui.info.textContent = '';
      },
      call(on) {
        inCallNow = on;
        ui.status.textContent = on ? '小虎電話中' : '小虎打瞌睡';
        setAvatar(on ? 'phone' : 'sleep');
        ui.ring.hidden = !on; // 通話中頭像外圍的微黃發光光圈（舊版 avatar-active-ring）
        ui.end.classList.toggle('pt-on', on);
        ui.type.hidden = on;
        if (on) { history.startCall(); beat(); } else { history.endCall(); resumer.clear(); resumeCtrl.abort(); setCaption(''); ui.info.textContent = ''; }
      },
      caption(text) { setCaption(`<span class="pt-live">${esc(text)}</span>`); ui.caption.scrollTop = ui.caption.scrollHeight; beat(); }, // 講到一半的話也記，答案寫回重建後接回
      question(text) { setCaption(esc(text)); history.add('user', text); },
      filler(text) { history.add('tiger', text); },
      spoken(text) { resumer.spoke(text); }, // 真的顯示／念完才記，收到還沒念就被重建的要再取回
      answer(text) {
        history.add('tiger', text);
        if (!call.inCall) history.endCall(); // 打字問的一問一答算一筆
        if (!settings.autoRead && call.state !== CALL.LISTENING) setCaption(esc(text)); // 使用者正在問下一題：不蓋掉他的字幕
      },
      reading({ index, total, sentences }) {
        setCaption(sentences.map((s, i) => (i === index ? `<span class="pt-now">${esc(s)}</span>` : esc(s))).join(''));
        centerNow();
        ui.info.textContent = `正在念第 ${index + 1} / 共 ${total} 句`;
      },
      progress(info) { if (info?.message) ui.info.textContent = info.message; },
      pending(n) {
        refreshBusy();
        // 送出問題當下就記：平台一派工就可能重建頁面，等每秒心跳會來不及
        // 打字問的也記，頁面重建後一樣取回答案；等完（n=0）也寫一次，清掉等待標記
        if (call?.session) resumer.beat({ callId: call.session, pending: waiting(n), inCall: call.inCall, listening: call.state === CALL.LISTENING, draft: call.draft });
      },
      mute(m) { ui.mute.innerHTML = m ? ICON.muted : ICON.speaker; },
      error(err) { showError(err.message); },
    },
  });

  // ---- 底部狀態列 ----
  let lastStatus = { researching: 0, mainWaiting: 0, items: [] };
  async function refreshBusy() {
    let st = { researching: call.pending, mainWaiting: 0, items: [] };
    if (typeof bridge.getStatus === 'function') {
      try { st = { ...st, ...(await bridge.getStatus()) }; } catch { /* 讀不到就用本機數字 */ }
    }
    lastStatus = st;
    ui.busy.textContent = `查資料中${st.researching ?? 0}件 進行中，主聊天等待中${st.mainWaiting ?? 0}件`;
  }
  setInterval(refreshBusy, 3000);
  refreshBusy();
  ui.busy.addEventListener('click', async () => {
    await refreshBusy();
    const items = Array.isArray(lastStatus.items) ? lastStatus.items : [];
    ui.modalBody.innerHTML = items.length
      ? `<ul>${items.map((it) => `<li>${esc(typeof it === 'string' ? it : it.text ?? it.message ?? it.question ?? JSON.stringify(it))}</li>`).join('')}</ul>`
      : '<p class="pt-p">現在沒有查資料中或主聊天等待中的工作。</p>';
    ui.modal.hidden = false;
  });
  ui.modalClose.addEventListener('click', () => { ui.modal.hidden = true; });
  ui.modal.addEventListener('click', (e) => { if (e.target === ui.modal) ui.modal.hidden = true; });

  // ---- 首頁操作 ----
  ui.main.addEventListener('click', () => call.mainButton());
  ui.end.addEventListener('click', () => call.endCall());
  ui.mute.addEventListener('click', () => call.setMuted(!call.muted));
  const sendTyped = () => { if (call.sendTyped(ui.input.value)) ui.input.value = ''; };
  ui.type.addEventListener('submit', (e) => { e.preventDefault(); sendTyped(); });
  ui.input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendTyped(); } });
  ui.clear.addEventListener('click', () => { ui.input.value = ''; ui.input.focus(); });

  // 打字框裡的麥克風：用說的把字填進框裡（不送出）
  let dictating = false;
  const stopDict = () => { dictating = false; ui.dict.classList.remove('pt-on'); };
  ui.dict.addEventListener('click', () => {
    if (!recognizer || call.inCall) return;
    if (dictating) { recognizer.stop(); stopDict(); return; }
    const base = ui.input.value;
    dictating = true;
    ui.dict.classList.add('pt-on');
    recognizer.start({
      onText({ final, interim }) { ui.input.value = base + final + interim; },
      onEnd: stopDict,
      onError: stopDict,
    });
  });

  // ---- 設定頁 ----
  let tab = 'general';
  function showView(name) {
    ui.home.hidden = name !== 'home';
    ui.settings.hidden = name !== 'settings';
    if (name === 'settings') showTab(tab);
    root.querySelector('.pt-scroll').scrollTop = 0;
  }
  function showTab(name) {
    tab = name;
    root.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
    root.querySelectorAll('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== name; });
    if (name === 'voice') fillVoices();
    if (name === 'history') renderHistory();
  }
  ui.gear.addEventListener('click', () => showView('settings'));
  ui.back.addEventListener('click', () => showView('home'));
  root.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

  const save = () => saveSettings(settings);
  ui.autoStart.checked = settings.autoStart;
  ui.autoRead.checked = settings.autoRead;
  ui.autoStart.addEventListener('change', () => { settings.autoStart = ui.autoStart.checked; save(); });
  ui.autoRead.addEventListener('change', () => { settings.autoRead = ui.autoRead.checked; call.setAutoRead(settings.autoRead); save(); });

  const showRate = () => { ui.rateLabel.textContent = `語速：${settings.rate.toFixed(1)} 倍`; };
  const showPitch = () => { ui.pitchLabel.textContent = `音調：${settings.pitch.toFixed(1)}`; };
  ui.rate.value = String(settings.rate);
  ui.pitch.value = String(settings.pitch);
  showRate(); showPitch();
  ui.rate.addEventListener('input', () => { settings.rate = Number(ui.rate.value); player.rate = settings.rate; showRate(); save(); });
  ui.pitch.addEventListener('input', () => { settings.pitch = Number(ui.pitch.value); showPitch(); save(); });

  function fillVoices() {
    const list = backup.voices();
    ui.voice.innerHTML = list.length
      ? list.map((v) => `<option value="${esc(v.voiceURI)}"${v.voiceURI === settings.voice ? ' selected' : ''}>${esc(/TW|Hant/i.test(v.lang) ? '台灣中文' : v.lang)}・${esc(v.name)}</option>`).join('')
      : '<option value="">（這台手機沒有可用的備援聲音）</option>';
  }
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.addEventListener?.('voiceschanged', () => { if (tab === 'voice') fillVoices(); });
  ui.voice.addEventListener('change', () => { settings.voice = ui.voice.value; save(); });
  ui.try.addEventListener('click', async () => {
    const ctrl = new AbortController();
    player.stop();
    if (backup.available) await backup.speak('你好，我是手機小虎。', { signal: ctrl.signal }).catch(() => {});
  });
  ui.tryServer.addEventListener('click', () => replay('哈囉，我是小虎，今天想聊什麼？'));
  ui.serverVoice.addEventListener('change', () => { settings.serverVoice = ui.serverVoice.value; save(); });
  async function fillServerVoices() {
    if (typeof bridge.voices !== 'function') return; // 舊版 bridge：只有預設聲音，不顯示選單
    let list = [];
    try { list = (await bridge.voices()) ?? []; } catch { return; }
    if (!list.length) return;
    const gender = (g) => (g === 'female' || g === '女' ? '女聲' : g === 'male' || g === '男' ? '男聲' : '聲音');
    const label = (v) => `${gender(v.gender)}・${v.name}${v.isDefault ? '（原本預設）' : ''}`;
    const chosen = list.some((v) => v.id === settings.serverVoice) ? settings.serverVoice : '';
    ui.serverVoice.innerHTML = list.map((v) => `<option value="${esc(v.id)}"${v.id === chosen || (!chosen && v.isDefault) ? ' selected' : ''}>${esc(label(v))}</option>`).join('');
    ui.serverVoiceCard.hidden = false;
  }
  fillServerVoices();

  async function replay(text) {
    const ctrl = new AbortController();
    player.stop();
    for (const s of splitSentences(text)) {
      try {
        const audio = await speakWithVoice(bridge, s, ctrl.signal, settings.serverVoice || '', settings.pitch);
        await player.play(audio, { signal: ctrl.signal });
      } catch {
        if (backup.available) await backup.speak(s, { signal: ctrl.signal });
      }
    }
  }

  ui.themeBtn.addEventListener('click', () => { ui.themeList.hidden = !ui.themeList.hidden; applyTheme(); });
  ui.themeList.addEventListener('click', (e) => {
    const b = e.target.closest('[data-theme]');
    if (!b) return;
    settings.theme = b.dataset.theme;
    save();
    ui.themeList.hidden = true;
    applyTheme();
  });

  // ---- 紀錄（本機或 Muse 後端，一律當 async 處理）----
  let viewDay = null;
  let page = 0;
  let dayItems = [];
  let shown = [];
  let loadSeq = 0;
  const open = new Set();
  const todayKey = () => dayKey(new Date());
  async function loadHistory() {
    const seq = (loadSeq += 1);
    const today = todayKey();
    ui.dayNote.textContent = '讀取中…';
    try {
      const list = await history.days();
      if (!list.some((d) => d.day === today)) list.unshift({ day: today, count: 0 });
      if (!viewDay || !list.some((d) => d.day === viewDay)) viewDay = today;
      const calls = await history.calls(viewDay);
      if (seq !== loadSeq) return;
      const cur = list.find((d) => d.day === viewDay);
      if (cur) cur.count = calls.length;
      dayItems = list;
      shown = calls;
      drawHistory();
    } catch (err) {
      if (seq === loadSeq) ui.dayNote.textContent = `讀不到紀錄：${err?.message ?? err}`;
    }
  }
  function drawHistory() {
    const today = todayKey();
    ui.day.innerHTML = dayItems.map((d) => `<option value="${d.day}"${d.day === viewDay ? ' selected' : ''}>${dayLabel(d.day, today)}${d.count == null ? '' : `・${d.count} 通`}</option>`).join('');
    const i = dayItems.findIndex((d) => d.day === viewDay);
    ui.prevDay.disabled = i >= dayItems.length - 1;
    ui.nextDay.disabled = i <= 0;
    const calls = shown;
    const pages = Math.max(1, Math.ceil(calls.length / PAGE_SIZE));
    page = Math.min(page, pages - 1);
    ui.dayNote.textContent = `${dayLabel(viewDay, today)}共 ${calls.length} 通，一次通話一列，每頁最多 ${PAGE_SIZE} 通。點一列看那次通話的完整內容。`;
    ui.pager.hidden = pages <= 1;
    ui.prevPage.disabled = page === 0;
    ui.nextPage.disabled = page >= pages - 1;
    ui.calls.innerHTML = calls.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((c, k) => {
      const n = calls.length - (page * PAGE_SIZE + k);
      const first = c.messages.find((m) => m.role === 'user') ?? c.messages[0];
      const isOpen = open.has(c.id);
      const msgs = isOpen ? c.messages.map((m) => `
        <div class="pt-card pt-msg${m.role === 'user' ? ' pt-me' : ''}" data-call="${esc(c.id)}" data-msg="${esc(m.id)}">
          <div>${esc(m.text)}<small>${m.role === 'user' ? '你說的' : '手機小虎回覆'}・${hhmm(m.time)}・點一下重聽</small></div>
          <button class="pt-del" type="button" data-del="1" aria-label="刪除這則">${ICON.trash}</button>
        </div>`).join('') : '';
      return `<div class="pt-card pt-call" data-open="${esc(c.id)}" style="cursor:pointer">
          <header><span>第 ${n} 通・${hhmm(c.start)}–${hhmm(c.end)}</span><button type="button">${isOpen ? '▲ 收合' : '▼ 展開'}</button></header>
          <div class="pt-first">${esc(first?.text ?? '')}</div>
          <small class="pt-note" style="margin:0">${callSummary(c)}</small>
        </div>${msgs}`;
    }).join('');
  }
  const renderHistory = loadHistory;
  ui.day.addEventListener('change', () => { viewDay = ui.day.value; page = 0; loadHistory(); });
  const stepDay = (dir) => {
    const i = dayItems.findIndex((d) => d.day === viewDay);
    const next = dayItems[i + dir];
    if (next) { viewDay = next.day; page = 0; loadHistory(); }
  };
  ui.prevDay.addEventListener('click', () => stepDay(1));
  ui.nextDay.addEventListener('click', () => stepDay(-1));
  ui.prevPage.addEventListener('click', () => { page -= 1; drawHistory(); });
  ui.nextPage.addEventListener('click', () => { page += 1; drawHistory(); });
  ui.calls.addEventListener('click', async (e) => {
    const head = e.target.closest('[data-open]');
    if (head) {
      const id = head.dataset.open;
      if (open.has(id)) open.delete(id); else open.add(id);
      drawHistory();
      return;
    }
    const msg = e.target.closest('[data-msg]');
    if (!msg) return;
    if (e.target.closest('[data-del]')) {
      try { await history.deleteMessage(viewDay, msg.dataset.call, msg.dataset.msg); } catch (err) { showError(`刪除失敗：${err?.message ?? err}`); }
      loadHistory();
      return;
    }
    const c = shown.find((x) => x.id === msg.dataset.call);
    const m = c?.messages.find((x) => x.id === msg.dataset.msg);
    if (m) replay(m.text);
  });

  // ---- 開始 ----
  ui.main.dataset.state = CALL.IDLE;
  ui.main.innerHTML = `${ICON.wave}<span>${LABELS[CALL.IDLE]}</span>`;
  applyTheme();
  setAvatar('sleep');
  if (!recognizer) showError('這個瀏覽器不支援語音辨識，請用打字');
  const autoStart = () => { if (settings.autoStart && recognizer && !call.inCall) call.startCall(); };
  // 平台查資料時會重建頁面：2 分鐘內的通話自動接回，並取回重建前沒等到的答案
  (async () => {
    const back = await resumer.findResume();
    if (call.inCall) return; // 讀後端時使用者已自己開始通話
    try {
      let storageOk = false;
      try { localStorage.setItem('phoneTiger.probe', '1'); storageOk = localStorage.getItem('phoneTiger.probe') === '1'; } catch { /* 不能存 */ }
      bridge.log?.('boot', { version: VERSION, resumed: Boolean(back), storageOk });
    } catch { /* 診斷失敗不影響使用 */ }
    if (back) {
      // 重建會清掉畫面：先把重建前最後顯示的那段放回字幕框（不重念）
      const lastShown = back.spoken[back.spoken.length - 1];
      if (lastShown) setCaption(esc(lastShown));
      recovering = 1;
      if (back.inCall) call.startCall({ resume: back.callId });
      // 重建時使用者正在問下一題：維持聆聽，把講到一半的話接回來，問完再念取回的答案
      if (back.inCall && back.listening) call.restoreDraft(back.draft);
      const answered = back.inCall ? call.expectAnswer({ stayListening: back.listening }) : () => {}; // 否則畫面顯示「我正在查」，答案回來就念
      recoverAnswers({ bridge, callId: back.callId, since: back.since, spoken: back.spoken, deliver: (a) => call.deliver(a), signal: resumeCtrl.signal })
        .catch(() => {})
        .finally(() => { recovering = 0; answered(); });
    } else {
      autoStart();
    }
  })();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') autoStart(); });

  return call;
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const root = document.getElementById('phone-tiger');
  if (root && window.phoneTigerBridge) startApp(root, window.phoneTigerBridge);
}
