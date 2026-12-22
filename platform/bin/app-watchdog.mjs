#!/usr/bin/env node
// 桌面外壳主进程独立看门狗（Mac / Windows 跨平台）：
// 盯着外壳主进程 PID；正常退出（有 clean-exit.json）时安静退出、不留常驻进程；
// 非正常退出（崩溃或被强杀）时按 10 分钟内最多 3 次滑动窗口自动重新拉起外壳，第 4 次熔断停手并发系统通知。
import { appendFileSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { alive, notify } from '../lib/os.mjs';

const WINDOW_MS = 10 * 60e3;
const MAX_RETRIES = 3;

function readJsonSync(file) {
  try {
    if (!existsSync(file)) return null;
    const j = JSON.parse(readFileSync(file, 'utf8'));
    return j && typeof j === 'object' ? j : null;
  } catch { return null; }
}

function logApp(userData, msg) {
  try {
    mkdirSync(userData, { recursive: true });
    appendFileSync(path.join(userData, 'app.log'), `${new Date().toISOString()} ${msg}\n`);
  } catch { /* ignore */ }
}

// 纯决策函数：判断上次外壳退出是否正常；非正常则按滑动窗口记录并决定拉起还是熔断
export function decideWatchdogAction({ userData, now = Date.now, windowMs = WINDOW_MS, maxRetries = MAX_RETRIES }) {
  const prevRun = readJsonSync(path.join(userData, 'running.json'));
  const prevClean = readJsonSync(path.join(userData, 'clean-exit.json'));
  if (!prevRun || (prevClean && Number(prevClean.at || 0) >= Number(prevRun.at || 0))) {
    return { action: 'clean', count: 0, tripped: false };
  }
  const histFile = path.join(userData, 'watchdog-history.json');
  const t = now();
  const prev = readJsonSync(histFile);
  const hits = (Array.isArray(prev?.hits) ? prev.hits : []).filter(at => t - Number(at || 0) < windowMs);
  hits.push(t);
  try {
    mkdirSync(userData, { recursive: true });
    writeFileSync(histFile, JSON.stringify({ hits }));
  } catch { /* ignore */ }
  const count = hits.length;
  const tripped = count > maxRetries;
  return { action: tripped ? 'trip' : 'relaunch', count, maxRetries, tripped };
}

function relaunchApp(launchPath) {
  if (!launchPath) return;
  if (process.platform === 'darwin' && launchPath.endsWith('.app')) {
    spawn('/usr/bin/open', ['-a', launchPath], { detached: true, stdio: 'ignore' }).unref();
    return;
  }
  spawn(launchPath, [], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

function runCli() {
  const args = process.argv.slice(2);
  let pid = 0, userData = '', launchPath = '', pollMs = 2000;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--pid') pid = Number(args[++i]) || 0;
    else if (args[i] === '--user-data') userData = args[++i] || '';
    else if (args[i] === '--launch') launchPath = args[++i] || '';
    else if (args[i] === '--poll') pollMs = Math.max(100, Number(args[++i]) || 2000);
  }
  if (!pid || !userData) process.exit(2);

  // 单实例守护：若已有旧守护进程在跑先停掉，写入本次 watchdog.pid
  const pidFile = path.join(userData, 'watchdog.pid');
  const oldPid = Number(readJsonSync(pidFile)?.pid || 0);
  if (oldPid && oldPid !== process.pid && alive(oldPid)) {
    try { process.kill(oldPid, 'SIGTERM'); } catch { /* ignore */ }
  }
  try {
    mkdirSync(userData, { recursive: true });
    writeFileSync(pidFile, JSON.stringify({ pid: process.pid, watch: pid, at: Date.now() }));
  } catch { /* ignore */ }

  const cleanup = () => {
    try {
      const cur = readJsonSync(pidFile);
      if (Number(cur?.pid) === process.pid) unlinkSync(pidFile);
    } catch { /* ignore */ }
  };
  process.on('SIGTERM', () => { cleanup(); process.exit(0); });

  const timer = setInterval(() => {
    if (alive(pid)) return;
    clearInterval(timer);
    cleanup();
    const res = decideWatchdogAction({ userData });
    if (res.action === 'clean') process.exit(0);
    if (res.action === 'relaunch') {
      logApp(userData, `看门狗：桌面外壳异常退出（10 分钟内第 ${res.count} 次），自动重新拉起`);
      relaunchApp(launchPath);
    } else {
      logApp(userData, `看门狗：桌面外壳 10 分钟内连续异常退出 ${res.count} 次，已熔断停止自动拉起`);
      notify('CatBox 外壳已熔断', `10 分钟内连续异常退出 ${res.count} 次，已停止自动拉起`);
    }
    process.exit(0);
  }, pollMs);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli();
}
