// 「开发 › 资源」里列的独享资源（锁名见 core/locks.mjs）：本机主浏览器叫 chrome，配了的 Windows 实机（runtime 下 release/windows.json）叫 windows，
// adb 连着的手机和模拟器叫 adb:<序列号>。adb 读一次最多等 3 秒，10 秒内重复问用上一份。
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { findCommand, withPath } from '../lib/os.mjs';

// adb devices -l 的输出 → [{ name, label, kind }]
export function parseAdb(text) {
  return String(text || '').split('\n').map(l => /^(\S+)\s+device\b(.*)$/.exec(l.trim())).filter(Boolean).map(([, serial, rest]) => {
    const model = /\bmodel:(\S+)/.exec(rest)?.[1]?.replace(/_/g, ' ') || '';
    const emu = /^emulator-\d+$/.test(serial);
    return { name: `adb:${serial}`, label: emu ? `模拟器 ${serial.slice(9)}` : model || serial, kind: emu ? 'emulator' : 'phone' };
  });
}

let adbCache = { at: 0, list: [] };
async function adbDevices(now = Date.now()) {
  if (now - adbCache.at < 10e3) return adbCache.list;
  const adb = findCommand('adb', withPath(process.env));
  const text = adb ? await new Promise(r => execFile(adb, ['devices', '-l'], { timeout: 3000, windowsHide: true }, (e, out) => r(e ? '' : out))) : '';
  adbCache = { at: now, list: parseAdb(text) };
  return adbCache.list;
}

export async function lockResources({ home, adb = adbDevices } = {}) {
  const out = [
    { name: 'chrome', label: '主浏览器', note: 'Chrome', kind: 'browser' },
    { name: 'screen', label: '电脑屏幕', note: '键鼠与前台窗口', kind: 'screen' },
  ];
  const win = path.join(home, 'release', 'windows.json');
  if (existsSync(win)) {
    let host = '';
    try { host = String(JSON.parse(readFileSync(win, 'utf8')).ssh || '').replace(/^[^@]*@/, ''); } catch { /* 读不出就不写地址 */ }
    out.push({ name: 'windows', label: 'Windows 实机', note: host, kind: 'windows' });
  }
  out.push(...await adb().catch(() => []));
  return out;
}
