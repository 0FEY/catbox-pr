// 崩溃自愈、熔断与自动派查，经 alerts 发给猫窝或对应对话。
import path from 'node:path';
import { readJson, writeJson } from '../lib/agent/jsonfile.mjs';

export const CRASH_WINDOW_MS = 10 * 60e3;
export const CRASH_MAX_RETRIES = 3;
export const CRASH_ALERT_COOLDOWN_MS = 30 * 60e3;
const KEEP_MS = 24 * 3600e3;

const cut = (s, n) => { s = String(s || '').trim(); return s.length > n ? `…\n${s.slice(-(n - 2))}` : s; };

export function crashPrompt({ label, count, maxRetries = CRASH_MAX_RETRIES, tripped = false, restarted = false, detail = '', code = null, signal = '', logTail = '' }) {
  const state = tripped
    ? `已连续异常 ${count} 次（超过 10 分钟内 ${maxRetries} 次上限），已熔断停止自动拉起`
    : restarted
      ? `10 分钟内第 ${count} 次，已自动拉起`
      : `10 分钟内第 ${count} 次`;
  const exitMeta = [code != null && code !== '' ? `退出码=${code}` : '', signal ? `信号=${signal}` : ''].filter(Boolean).join('，');
  const lines = [
    `⚠️ ${label || 'CatBox 服务'} 异常退出（${state}）。`,
    detail ? `现场：${detail}${exitMeta ? `（${exitMeta}）` : ''}` : (exitMeta ? `现场：${exitMeta}` : ''),
    '请查清这次异常退出的根因（结合下面的日志片段、runtime/logs/ 和外壳 app.log）：如果是代码或脚本 bug，按规矩开 worktree 修好、补回归测试并合回 main（不自动重开外壳、不自动推送 GitHub），修完向用户汇报；如果是外部原因或需要用户拍板，汇报原因与建议。',
  ].filter(Boolean);
  const tail = cut(logTail, 1500);
  if (tail) lines.push(`最近日志：\n\`\`\`\n${tail}\n\`\`\``);
  return lines.join('\n\n');
}

export function createCrashGuard({
  home = '',
  alerts = null,
  now = Date.now,
  windowMs = CRASH_WINDOW_MS,
  maxRetries = CRASH_MAX_RETRIES,
  alertCooldownMs = CRASH_ALERT_COOLDOWN_MS,
} = {}) {
  const file = home ? path.join(home, 'crash-history.json') : '';
  let mem = { events: [], alerted: {} };
  let lock = Promise.resolve();

  const withState = fn => {
    const next = lock.catch(() => {}).then(async () => {
      const cur = file ? ((await readJson(file, null)) || { events: [], alerted: {} }) : mem;
      if (!Array.isArray(cur.events)) cur.events = [];
      if (!cur.alerted || typeof cur.alerted !== 'object') cur.alerted = {};
      const out = await fn(cur);
      if (file) await writeJson(file, cur);
      else mem = cur;
      return out;
    });
    lock = next.catch(() => {});
    return next;
  };

  async function record(kind, { detail = '', code = null, signal = '' } = {}) {
    const k = String(kind || 'unknown');
    return withState(cur => {
      const t = now();
      cur.events = cur.events.filter(e => e && t - Number(e.at || 0) < KEEP_MS);
      cur.events.push({ kind: k, at: t, detail: String(detail || '').slice(0, 300), code, signal });
      const recent = cur.events.filter(e => e.kind === k && t - e.at < windowMs);
      const count = recent.length;
      const tripped = count > maxRetries;
      const lastAlert = Number(cur.alerted[k] || 0);
      const justTripped = count === maxRetries + 1;
      const shouldAlert = justTripped || (t - lastAlert >= alertCooldownMs);
      if (shouldAlert) cur.alerted[k] = t;
      return { kind: k, count, maxRetries, tripped, shouldRestart: !tripped, shouldAlert };
    });
  }

  async function report({ kind = 'unknown', label = '', to = 'catbox', toName = '', detail = '', code = null, signal = '', logTail = '', restarted = false, counted = null } = {}) {
    const rec = counted || await record(kind, { detail, code, signal });
    if (!rec.shouldAlert || !alerts) return { ...rec, sent: '' };
    const text = crashPrompt({ label: label || kind, count: rec.count, maxRetries: rec.maxRetries, tripped: rec.tripped, restarted: restarted && !rec.tripped, detail, code, signal, logTail });
    const title = rec.tripped ? `${label || 'CatBox'} 连续异常已熔断` : `${label || 'CatBox'} 异常退出，正在排查`;
    // 冷却与熔断已由 crashGuard 控制，key 留空避免被 alerts 12 小时窗口吞掉熔断通知
    const res = await alerts.report({ to, toName, title, text, key: '' }).catch(() => ({ sent: '' }));
    return { ...rec, sent: res?.sent || '' };
  }

  async function summary() {
    return withState(cur => ({ events: cur.events.slice(-50), alerted: { ...cur.alerted } }));
  }

  return { record, report, summary };
}
