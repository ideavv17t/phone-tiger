// 播放器（Claude 負責）：全程只用一個 audio 元素。
// 通話中沒在念答案時循環播放無聲音檔保活（Muse 實測：通道關掉會吃掉答案開頭、第三題沒聲音）。

function silentWavUrl() {
  const rate = 8000;
  const samples = rate / 2; // 0.5 秒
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

export function createAudioPlayer() {
  const el = new Audio();
  el.preload = 'auto';
  el.setAttribute('playsinline', '');
  const silent = silentWavUrl();
  let active = false;  // 通話中且未靜音
  let current = null;  // 正在念的那一句 { resolve, url, revoke }
  let rate = 1;        // 語速（設定頁），下一句開始生效

  const keepAlive = () => {
    if (!active) return;
    el.loop = true;
    if (el.src !== silent) el.src = silent;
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
    get rate() { return rate; },
    set rate(v) { rate = Math.min(1.6, Math.max(0.6, Number(v) || 1)); },
    /** 開始通話（使用者點按）時呼叫，解鎖並開始保活。 */
    unlock() { active = true; if (!current) keepAlive(); },
    play(audio, { signal } = {}) {
      return new Promise((resolve) => {
        if (signal?.aborted) { resolve(); return; }
        finish();
        const revoke = typeof audio !== 'string';
        const url = revoke ? URL.createObjectURL(audio) : audio;
        current = { resolve, url, revoke };
        signal?.addEventListener('abort', finish, { once: true });
        el.loop = false;
        el.src = url;
        el.defaultPlaybackRate = rate;
        el.playbackRate = rate;
        el.play().catch(finish);
      });
    },
    /** 停掉正在念的句子，回到保活。 */
    stop() { finish(); },
    /** 結束通話或靜音：完全停止，不再保活。 */
    shutdown() {
      active = false;
      finish();
      el.pause();
      el.removeAttribute('src');
      el.load();
    },
  };
}
