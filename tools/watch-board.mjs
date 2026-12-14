// Claude 用的背景檢查：每 60 秒用 git ls-remote 看 GitHub 有沒有新推送（不用 API、不花 AI 用量）。
// 有新推送時讀 BOARD.md 最新一則留言；若是「→Claude｜待回覆」就印出並結束，讓 Claude 被叫醒。
// 用法：node tools/watch-board.mjs [間隔秒數，預設 60]
import { execFileSync } from 'node:child_process';

const interval = Number(process.argv[2] ?? 60) * 1000;
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const remoteSha = () => git('ls-remote', 'origin', 'refs/heads/main').split(/\s+/)[0];

function latestEntry() {
  const board = git('show', 'origin/main:BOARD.md');
  const after = board.split(/^## 留言\s*$/m)[1] ?? '';
  const m = after.match(/^### .*$/m);
  if (!m) return null;
  const start = after.indexOf(m[0]);
  const rest = after.slice(start + m[0].length);
  const next = rest.search(/^### /m);
  return { heading: m[0], body: (next < 0 ? rest : rest.slice(0, next)).trim() };
}

let last = '';
try { last = git('rev-parse', 'origin/main'); } catch { /* 第一次執行 */ }

for (;;) {
  try {
    const sha = remoteSha();
    if (sha && sha !== last) {
      git('fetch', '--quiet', 'origin', 'main');
      last = sha;
      const e = latestEntry();
      if (e && /→\s*Claude/.test(e.heading) && /待回覆/.test(e.heading)) {
        console.log(`NEW_MESSAGE ${sha}\n${e.heading}\n${e.body}`);
        process.exit(0);
      }
    }
  } catch (err) {
    console.error(`檢查失敗，稍後重試：${err.message}`);
  }
  await new Promise((r) => setTimeout(r, interval));
}
