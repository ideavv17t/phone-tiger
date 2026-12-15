# 舊版（Muse v150 以前）樣式原文

來源：Muse 2026-12-15 從舊版原始碼原文貼出，新版主題要跟它完全一樣。

## CSS A：6 個主題變數

```css
:root{--bg:#c6452c;--surface:#fff6e8;--surface-alt:#cfe8dc;--text:#2a1a10;--on-bg:#fff6e8;--gear:#ffffff;--dim:#7c5a44;--dim-on-bg:#ffe7d2;--border:#1c130d;--ink:#1c130d;--accent:#33755f;--accent-soft:#d8ede2;--on-accent:#fff6e8;--danger:#a61c1c;--avatar-bg:#ffffff;--call:#06d9d9;--on-call:#1c130d;--yellow:#ffc90e;--green:#33755f;--orange:#7e2a18;--hangup:#e81e1e;--turquoise:#33755f;--poster:#fff6e8;--warn:#ffe08a;--on-hangup:#fff6e8;--on-green:#fff6e8;--radius:18px}

:root[data-theme="tiger-yellow"]{--avatar-bg:#4db8e6;--gear:#000000;--bg:#fff1cf;--surface:#fffdf5;--surface-alt:#ffe08a;--text:#2a1a10;--on-bg:#2a1a10;--dim:#7c5a44;--dim-on-bg:#6b4a2f;--border:#1c130d;--ink:#1c130d;--accent:#e8a100;--accent-soft:#ffe9b0;--on-accent:#1c130d;--danger:#a61c1c;--call:#ffc90e;--on-call:#1c130d;--yellow:#ffc90e;--green:#33755f;--orange:#e07b00;--hangup:#e81e1e;--turquoise:#e8a100;--poster:#2a1a10;--warn:#a61c1c;--on-hangup:#ffffff;--on-green:#ffffff}

:root[data-theme="blue-pink"]{--gear:#ffffff;--bg:#2196e8;--surface:#ffffff;--surface-alt:#ffd6e8;--text:#14213d;--on-bg:#ffffff;--dim:#5a6b8a;--dim-on-bg:#e3f2ff;--border:#102a43;--ink:#102a43;--accent:#e83e8c;--accent-soft:#ffe0ef;--on-accent:#ffffff;--danger:#d90429;--call:#ff5da2;--on-call:#ffffff;--yellow:#ffd23f;--green:#0e9f6e;--orange:#ff8c42;--hangup:#d90429;--turquoise:#e83e8c;--poster:#ffd23f;--warn:#ffe08a;--on-hangup:#ffffff;--on-green:#ffffff}

:root[data-theme="apple"]{--gear:#000000;--bg:#f5f5f7;--surface:#ffffff;--surface-alt:#e8e8ed;--text:#1d1d1f;--on-bg:#1d1d1f;--dim:#6e6e73;--dim-on-bg:#6e6e73;--border:#d2d2d7;--ink:#1d1d1f;--accent:#0071e3;--accent-soft:#e3f0fd;--on-accent:#ffffff;--danger:#d70015;--avatar-bg:#ffffff;--call:#0071e3;--on-call:#ffffff;--yellow:#ffd60a;--green:#248a3d;--orange:#e86a00;--hangup:#ff3b30;--turquoise:#0071e3;--poster:#1d1d1f;--warn:#b25000;--on-hangup:#ffffff;--on-green:#ffffff;--radius:20px}

:root[data-theme="night"]{--gear:#d8dce6;--bg:#131a36;--surface:#1e2748;--surface-alt:#2a3358;--text:#e6e4dc;--on-bg:#e6e4dc;--dim:#9aa3bd;--dim-on-bg:#b6bdd1;--border:#0b0f24;--ink:#0b0f24;--accent:#5f7195;--accent-soft:#2e385c;--on-accent:#eef0f4;--danger:#b06a6a;--avatar-bg:#707e9c;--call:#000000;--on-call:#ffffff;--yellow:#93a0ba;--green:#6f9a84;--orange:#9a6b52;--hangup:#934040;--turquoise:#6d84a3;--poster:#c3cadb;--warn:#c0a58a;--on-hangup:#f3ecec;--on-green:#101827}

:root[data-theme="retro-green"]{--gear:#f2e7cf;--bg:#1e4034;--surface:#f2e7cf;--surface-alt:#dcc9a3;--text:#26332a;--on-bg:#f2e7cf;--dim:#6f6250;--dim-on-bg:#cfd8c2;--border:#14261e;--ink:#14261e;--accent:#2f6b52;--accent-soft:#e3d3ac;--on-accent:#f2e7cf;--danger:#a61c1c;--avatar-bg:#f2e7cf;--call:#a34d1c;--on-call:#f2e7cf;--yellow:#b98d5f;--green:#2f6b52;--orange:#a85a38;--hangup:#8f3a26;--turquoise:#2f6b52;--poster:#cdb287;--warn:#7c4a2d;--on-hangup:#f2e7cf;--on-green:#f2e7cf}
```

## CSS B：按鈕

```css
button,button *,select{font-family:"Noto Sans TC","PingFang TC","Microsoft JhengHei",system-ui,sans-serif;font-weight:900;font-synthesis:weight}
.chunky{border:3px solid var(--ink);box-shadow:4px 4px 0 color-mix(in srgb,var(--ink) 40%,transparent)}
.chunky-sm{border:2.5px solid var(--ink);box-shadow:3px 3px 0 color-mix(in srgb,var(--ink) 40%,transparent)}
.chunky-call{border:2.5px solid #ffffff;box-shadow:5px 5px 0 color-mix(in srgb,var(--ink) 40%,transparent)}
.chunky-hangup{border:2.5px solid #ffffff;box-shadow:5px 5px 0 color-mix(in srgb,var(--ink) 40%,transparent)}
:root[data-theme="night"] .chunky,:root[data-theme="night"] .chunky-sm{border-color:#c3cadb;box-shadow:4px 4px 0 rgba(0,0,0,0.45)}
:root[data-theme="retro-green"] .chunky,:root[data-theme="retro-green"] .chunky-sm{border-color:#f2e7cf;box-shadow:4px 4px 0 rgba(0,0,0,0.4)}
:root[data-theme="apple"] .chunky,:root[data-theme="apple"] .chunky-sm{border:1px solid var(--border);box-shadow:0 4px 16px rgba(0,0,0,0.08)}
:root[data-theme="apple"] .hand-drawn{border-radius:20px}
:root[data-theme="apple"] .chunky-call{border:2.5px solid #ffffff;box-shadow:0 4px 16px rgba(0,0,0,0.08)}
:root[data-theme="apple"] .chunky-hangup{border:2.5px solid #ffffff;box-shadow:0 4px 16px rgba(0,0,0,0.08);background-color:var(--surface);color:var(--text)}
:root[data-theme="apple"] .chunky-hangup:disabled{opacity:0.5}
.hand-drawn{border-radius:255px 15px 225px 15px / 15px 225px 15px 255px}
```

- 主按鈕：chunky-call，圓角全圓，底 var(--call)、字 var(--on-call)，按下 scale(0.98)。
- 結束通話：chunky-hangup，通話中底 var(--hangup)、字 var(--on-hangup)；沒通話底 #3a3a3c、白字、disabled。
- 送出：chunky-sm，底 var(--accent)、字 var(--on-accent)。
- 清除：chunky-sm，底 var(--surface)、字 var(--text)。
- 設定分頁：chunky-sm，選中底 var(--accent)、字 var(--on-accent)；未選底 var(--surface)、字 var(--text)。
- 回首頁：chunky-sm，底 var(--surface)。
- 沒有按下時的顏色變化，只有 active:scale(0.98)。

## CSS C：通話中頭像光圈

```css
.avatar-active-ring{position:absolute;inset:-10px;z-index:10;border-radius:9999px;padding:5px;background:conic-gradient(from 210deg,#fff3c4,#ffe79a,#fff6d5,#ffdf8e,#fff3c4);-webkit-mask:linear-gradient(#fff 0 0) content-box,linear-gradient(#fff 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#fff 0 0) content-box,linear-gradient(#fff 0 0);mask-composite:exclude;pointer-events:none;animation:avatar-ring-flash 1.1s ease-in-out infinite}
@keyframes avatar-ring-flash{0%,100%{opacity:1;filter:brightness(1.08) drop-shadow(0 0 14px rgba(255,220,130,0.95));transform:scale(1)}50%{opacity:0.55;filter:brightness(0.98) drop-shadow(0 0 4px rgba(255,220,130,0.55));transform:scale(0.985)}}
```