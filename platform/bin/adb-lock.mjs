#!/usr/bin/env node
// 对话里的 Agent 用 adb 都经过这里（bin/agent-path/adb）：手机、模拟器是全机共用的，用之前自动替这段对话占住（adb:<序列号>，core/locks.mjs），
// 接着用不用再拿；这段对话说完、一分钟没再用，或忙着但 10 分钟没用，平台自动放，早用完了跑 bin/lock.mjs --release adb:<序列号>。
// 别的对话占着时最多等 WAIT 秒，等不到退出码 75 并写明谁在用。不碰设备的（devices、version……）和只读属性直接放行；不在对话里、连不上平台也直接放行。
import { execFileSync, spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { holdLock } from '../lib/lock-client.mjs';
import { findCommand, pathKey } from '../lib/os.mjs';

const WAIT = 60;
const FREE = new Set(['devices', 'version', 'help', '--help', '--version', 'start-server', 'connect', 'pair', 'mdns', 'keygen', 'get-state', 'get-serialno', 'get-devpath', 'host-features']);
const TAKES = new Set(['-s', '-t', '-H', '-P', '-L', '--one-device']);   // 后面跟一个值的全局选项

// adb 的参数 → { serial, tid, how, sub, free, all }：指了哪台、干什么、用不用占；all 是会断掉别人设备的（kill-server、不写地址的 disconnect）
export function parse(args, env = {}) {
  let serial = env.ANDROID_SERIAL || '', tid = '', i = 0, how = '';
  const opts = () => {
    for (; i < args.length && args[i].startsWith('-') && !FREE.has(args[i]); i++) {
      if (args[i] === '-s' || args[i] === '--one-device') serial = args[i + 1] || '';
      if (args[i] === '-t') tid = args[i + 1] || '';
      if (args[i] === '-e' || args[i] === '-d') how = args[i];
      if (TAKES.has(args[i])) i++;
    }
  };
  opts();
  // wait-for-device 后面还能接命令：看接的是什么
  while (/^wait-for/.test(args[i] || '')) { i++; opts(); }
  const rest = args.slice(i), sub = rest[0] || '';
  if (sub === 'disconnect' && rest[1]) serial = rest[1].includes(':') ? rest[1] : `${rest[1]}:5555`;
  // 只读属性：整条就是一个 getprop，后面没再接别的命令
  const prop = sub === 'shell' && /^getprop(?:\s+[\w.]+)?$/.test(rest.slice(1).join(' ').trim());
  return { serial, tid, how, sub: rest.join(' '), free: !sub || FREE.has(sub) || prop, all: sub === 'kill-server' || (sub === 'disconnect' && !rest[1]) };
}
// 要占哪几台。text 是 adb devices -l 的输出；没写哪台、连着的又只有一台（或 -e / -d 挑剩一台）就是它；认不出交给 adb 自己报错
export function targets(got, text = '') {
  if (got.serial && !got.all) return [got.serial];
  const list = String(text).split('\n').map(l => /^(\S.*?)\s+device\b(.*)$/.exec(l)).filter(Boolean).map(([, serial, rest]) => ({ serial, tid: /transport_id:(\d+)/.exec(rest)?.[1] || '' }));
  if (got.all) return list.map(d => d.serial).filter(s => got.sub === 'kill-server' || /:\d+$|_adb-tls/.test(s));
  const hit = got.tid ? list.filter(d => d.tid === got.tid) : list.filter(d => (got.how === '-e' ? d.serial.startsWith('emulator-') : got.how === '-d' ? !d.serial.startsWith('emulator-') : true));
  return hit.length === 1 ? [hit[0].serial] : [];
}
// 锁名只收字母数字和 . : @ _ -：无线配对的设备名里有空格、括号
export const lockName = serial => `adb:${serial.replace(/[^\w.:@-]/g, '_')}`.slice(0, 80);

async function main() {
  const here = path.join(path.dirname(fileURLToPath(import.meta.url)), 'agent-path');
  const key = pathKey(process.env), env = { ...process.env, [key]: String(process.env[key] || '').split(path.delimiter).filter(d => path.resolve(d) !== here).join(path.delimiter) };
  const adb = findCommand('adb', env), args = process.argv.slice(2);
  if (!adb) { console.error('adb: command not found'); process.exit(127); }
  const chat = process.env.CATBOX_EDIT_ID || '', got = parse(args, process.env);
  let beat = null;
  if (chat && !got.free) {
    let text = '';
    if (!got.serial || got.all) try { text = execFileSync(adb, ['devices', '-l'], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }); } catch { /* 读不出设备：交给 adb */ }
    const what = `adb ${got.sub}`.replace(/\s+/g, ' ').slice(0, 60), names = [];
    for (const serial of targets(got, text).sort()) {
      const name = lockName(serial), st = await holdLock(name, what, { wait: WAIT * 1000 });
      if (st?.refused) { console.error(`占不住手机「${serial}」：${st.refused}`); process.exit(75); }
      if (st && !st.ok) {
        console.error(`手机「${serial}」正被${st.holder?.chat ? `对话「${st.holder.chat}」` : '别的进程'}占着${st.holder?.what ? `（${st.holder.what}）` : ''}，等了 ${WAIT} 秒还没空下来。先做别的，过会儿再试；不要绕开这把锁。`);
        process.exit(75);
      }
      if (st) names.push(name);
    }
    // 装 App、看日志这种跑得久的：跑着就一直算在用
    if (names.length) { beat = setInterval(() => { for (const n of names) void holdLock(n, what).catch(() => {}); }, 20000); beat.unref(); }
  }
  const child = spawn(adb, args, { stdio: 'inherit', env, windowsHide: true });
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
  child.on('error', e => { console.error(e.message); process.exit(127); });
  child.on('exit', (code, sig) => { clearInterval(beat); process.exit(code ?? (sig ? 1 : 0)); });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
