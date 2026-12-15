// 假的 Muse（Claude 負責），只用在本機試用與測試。正式環境用 Muse 的 bridge.js。
// 問題含「查」→ 模擬查資料（先回報進度，3 秒後回答）；其他 → 模擬閒聊（0.8 秒）。
window.phoneTigerBridge = {
  async ask(question, { signal, onProgress } = {}) {
    const research = /查|搜尋|新聞|天氣/.test(question);
    if (research) onProgress?.({ kind: 'research', message: '查資料中，最多約一分鐘' });
    else onProgress?.({ kind: 'chat', message: '' });
    await new Promise((resolve, reject) => {
      const t = setTimeout(resolve, research ? 3000 : 800);
      signal?.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('aborted', 'AbortError')); }, { once: true });
    });
    return research
      ? `（模擬查資料）關於「${question}」，我找到三個重點。第一點是測試。第二點也是測試。第三點，還是測試。`
      : `（模擬閒聊）你剛剛說：「${question}」。還想聊什麼？`;
  },
  async speak(sentence) {
    // 本機用瀏覽器內建語音念出來，回傳一小段靜音當作音檔。
    if ('speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(sentence);
      u.lang = 'zh-TW';
      speechSynthesis.speak(u);
    }
    return 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
  },
  // 模擬頁面重建後取回答案：3 秒後回一個答案
  async waitAnswers(callId, { signal } = {}) {
    await new Promise((resolve) => { const t = setTimeout(resolve, 3000); signal?.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true }); });
    return { answers: [{ id: 'mock-1', text: '（模擬取回）這是頁面重建前查到的答案。' }], next: 'mock-1' };
  },
  async getStatus() { return { researching: 0, mainWaiting: 0, items: [] }; },
  async voices() { return [{ id: 'm1', name: '預設男聲', gender: 'male', isDefault: true }, { id: 'avocado_v2:vd3_vd2_brittle_fan', name: 'Brisk Skate', gender: 'female', isDefault: false }]; },
  log(event, data) { console.info('[phone-tiger]', event, data); },
};