// 桌面外壳崩溃看门狗辅助：滑动窗口熔断器（10 分钟最多自动拉起 3 次）+ 干净退出标记（clean-exit）。
// 独立于 Electron，便于单测直接验证。
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export function createWindowBreaker({ windowMs = 10 * 60e3, maxRetries = 3, now = Date.now } = {}) {
  const hits = new Map();
  return {
    hit(kind) {
      const k = String(kind || 'default'), t = now();
      const list = (hits.get(k) || []).filter(at => t - at < windowMs);
      if (list.length > maxRetries) return { count: list.length, maxRetries, tripped: true, shouldRestart: false, repeated: true };
      list.push(t);
      hits.set(k, list);
      const count = list.length;
      const tripped = count > maxRetries;
      return { count, maxRetries, tripped, shouldRestart: !tripped };
    },
    reset(kind) { if (kind) hits.delete(String(kind)); else hits.clear(); },
  };
}

function readStamp(file) {
  try {
    if (!existsSync(file)) return null;
    const j = JSON.parse(readFileSync(file, 'utf8'));
    return j && typeof j === 'object' ? j : null;
  } catch { return null; }
}

// 启动时检查上次是否未干净退出（有 running.json 且无更新的 clean-exit.json）；随后写入本次 running.json
export function checkAndMarkRunning(userData, now = Date.now) {
  const runFile = path.join(userData, 'running.json');
  const cleanFile = path.join(userData, 'clean-exit.json');
  const prevRun = readStamp(runFile);
  const prevClean = readStamp(cleanFile);
  const unclean = !!(prevRun && (!prevClean || Number(prevClean.at || 0) < Number(prevRun.at || 0)));
  try {
    mkdirSync(userData, { recursive: true });
    writeFileSync(runFile, JSON.stringify({ at: now(), pid: process.pid }));
    if (existsSync(cleanFile)) unlinkSync(cleanFile);
  } catch { /* 目录不可写不影响启动 */ }
  return { unclean, prevStartedAt: Number(prevRun?.at || 0), prevPid: Number(prevRun?.pid || 0) };
}

export function markCleanExit(userData, now = Date.now) {
  try {
    mkdirSync(userData, { recursive: true });
    writeFileSync(path.join(userData, 'clean-exit.json'), JSON.stringify({ at: now(), pid: process.pid }));
  } catch { /* ignore */ }
}

export function tailFile(file, maxBytes = 2000) {
  try {
    if (!existsSync(file)) return '';
    const text = readFileSync(file, 'utf8');
    return text.length > maxBytes ? text.slice(-maxBytes) : text;
  } catch { return ''; }
}

// 主动停止保持停机，计划内重启只在有效期内暂停看门狗。
export function isPlannedRestart(runtimeDir, now = Date.now) {
  if (!runtimeDir) return false;
  const j = readStamp(path.join(runtimeDir, 'run', 'restarting.json'));
  return !!(j && (j.stopped === true || now() < Number(j.until || 0)));
}
