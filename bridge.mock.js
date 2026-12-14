// 假的 Muse（Claude 負責），只用在本機試用與測試。正式環境用 Muse 的 bridge.js。
window.phoneTigerBridge = {
  async ask(question) {
    await new Promise((r) => setTimeout(r, 600));
    return `（模擬答案）你剛剛問：「${question}」`;
  },
  async speak(text) {
    // 用瀏覽器內建語音合成模擬伺服器語音，回傳一段靜音，播放時另外念出文字。
    if ('speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-TW';
      speechSynthesis.speak(u);
    }
    return 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
  },
};
