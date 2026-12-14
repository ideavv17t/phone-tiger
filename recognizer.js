// 語音辨識包裝（Claude 負責）：瀏覽器內建 webkitSpeechRecognition（Muse 實測 S24 Muse App 內可用）。
// 對外介面：start({ onText({final, interim}), onEnd(), onError(code) })、stop()。

export function createBrowserRecognizer(lang = 'zh-TW') {
  const R = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  if (!R) return null;
  let rec = null;

  function stop() {
    if (!rec) return;
    const r = rec;
    rec = null;
    r.onresult = null; r.onend = null; r.onerror = null;
    try { r.abort(); } catch { /* 已經停了 */ }
  }

  function start(h) {
    stop();
    const r = new R();
    rec = r;
    r.lang = lang;
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      if (rec !== r) return;
      let final = '';
      let interim = '';
      for (let i = 0; i < e.results.length; i += 1) {
        const res = e.results[i];
        if (res.isFinal) final += res[0].transcript;
        else interim += res[0].transcript;
      }
      h.onText({ final, interim });
    };
    r.onerror = (e) => { if (rec === r) { rec = null; h.onError(e.error); } };
    r.onend = () => { if (rec === r) { rec = null; h.onEnd(); } };
    try { r.start(); } catch (err) { rec = null; h.onError(String(err)); }
  }

  return { start, stop };
}
