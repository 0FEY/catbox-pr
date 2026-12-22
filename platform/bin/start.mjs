#!/usr/bin/env node
// 起 CatBox 的两个进程（已经在的不重起）：主服务（4500）和对话服务（4501），macOS / Linux / Windows 通用。日志在数据目录的 logs/ 下面。
// 用法：node platform/bin/start.mjs                 起没在跑的
//       node platform/bin/start.mjs restart         这一套的两个服务连同按需服务、临时进程收掉再起（会打断正在进行的对话）
//       node platform/bin/start.mjs stop            这一套全停
//       node platform/bin/start.mjs main            只重启主服务（对话不断）
//       node platform/bin/start.mjs all [--wait|--force]  两个都重启：有对话在干活或在后台等着时不动，--wait 等它们空下来（最多 10 分钟；在对话里调的不等调它的那段自己），--force 不等
//       node platform/bin/start.mjs fresh           代码比在跑的服务新才重启两个（等对话空下来）
//       node platform/bin/start.mjs down            收工：连试用版和没人认领的残留全部收掉（bin/down.mjs；桌面外壳退出时调）
//       node platform/bin/start.mjs boot            先收工再全新起两个（桌面外壳打开时调）
// 起停只有这一份做法：桌面外壳（Mac、Windows）直接调它，macOS 命令行的 scripts/start.sh 补好 PATH 转给它（start.sh restart = boot）。
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, openSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { IS_WIN, killTree, portPids, processRows, psArgs, withPath } from '../lib/os.mjs';
import { homeTag } from '../lib/home-tag.mjs';
import { busySessions, downRunning, markRestartBy, mustLeaveTree, serviceEnv, stale, staleHolders, underAny } from '../lib/start-plan.mjs';
import { homeDir } from '../lib/home.mjs';

const plat = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.dirname(plat);
const home = homeDir(plat);
const port = Number(process.env.CATBOX_PORT || 4500), cport = Number(process.env.CATBOX_CHAT_PORT || 4501);
const up = p => new Promise(r => { const s = net.connect({ host: '127.0.0.1', port: p }); const done = ok => { s.destroy(); r(ok); }; s.setTimeout(800, () => done(false)); s.once('connect', () => done(true)); s.once('error', () => done(false)); });
const sleep = ms => new Promise(r => setTimeout(r, ms));

function run(script, log) {
  mkdirSync(path.join(home, 'logs'), { recursive: true });
  mkdirSync(path.join(home, 'run'), { recursive: true });
  writeFileSync(path.join(home, 'run', `${log}.started`), '');
  const env = withPath({ ...serviceEnv(process.env), CATBOX_HOME: home });
  if (IS_WIN) {
    // Windows：detached 起的进程没有控制台，它跑的每个命令行程序都会弹一个黑窗口。经 PowerShell 的 Start-Process -WindowStyle Hidden 起，
    // 服务带一个看不见的控制台，下面所有进程都继承它；它是 PowerShell 起的（不在本进程的作业里），本脚本退出也不带走它。错误输出另记在 <名>.err.log
    const q = v => `'${String(v).replace(/'/g, "''")}'`;
    const ps = `Start-Process -WindowStyle Hidden -FilePath ${q(process.execPath)} -ArgumentList ${q(`"${path.join(plat, script)}"`)} -WorkingDirectory ${q(plat)} -RedirectStandardOutput ${q(path.join(home, 'logs', `${log}.log`))} -RedirectStandardError ${q(path.join(home, 'logs', `${log}.err.log`))}`;
    execFileSync('powershell.exe', psArgs(ps), { env, stdio: 'ignore', windowsHide: true });
    return;
  }
  const fd = openSync(path.join(home, 'logs', `${log}.log`), 'a');
  spawn(process.execPath, [path.join(plat, script)], { cwd: plat, detached: true, stdio: ['ignore', fd, fd], env }).unref();
}
async function stop(p) { for (const pid of await portPids(p)) killTree(pid, 'SIGTERM'); for (let i = 0; i < 30 && await up(p); i++) await sleep(200); }

// 在对话里调、又要收对话服务（Windows）：先把自己挪到进程树外面接着做（经 PowerShell 起，同 run），这一份说一声就退出。结果记在 logs/start.log
async function leaveTree() {
  if (!mustLeaveTree({ isWin: IS_WIN, env: process.env, cmd: process.argv[2] || '' })) return;
  // 停的那套对话服务不是调用方的上级（停试用版、测试起的另一套）：不会把自己收掉，就地做完
  const hosting = await portPids(cport).catch(() => []);
  if (!hosting.length || !underAny(await processRows().catch(() => []), process.pid, hosting)) return;
  mkdirSync(path.join(home, 'logs'), { recursive: true });
  const q = v => `'${String(v).replace(/'/g, "''")}'`;
  const out = path.join(home, 'logs', 'start.log');
  const args = [path.join(plat, 'bin', 'start.mjs'), ...process.argv.slice(2)].map(a => `"${a}"`).join(' ');
  const ps = `Start-Process -WindowStyle Hidden -FilePath ${q(process.execPath)} -ArgumentList ${q(args)} -WorkingDirectory ${q(plat)} -RedirectStandardOutput ${q(out)} -RedirectStandardError ${q(path.join(home, 'logs', 'start.err.log'))}`;
  execFileSync('powershell.exe', psArgs(ps), { env: withPath({ ...process.env, CATBOX_HOME: home, CATBOX_START_OUT: '1' }), stdio: 'ignore', windowsHide: true });
  console.log(`对话服务要停，这条命令会跟着被收掉：已挪到后台接着做，结果看 ${out}`);
  process.exit(0);
}

const downAll = own => { try { execFileSync(process.execPath, [path.join(plat, 'bin', 'down.mjs'), ...(own ? ['--own'] : [])], { stdio: 'inherit', env: { ...process.env, CATBOX_HOME: home }, windowsHide: true }); } catch { /* 收不干净的下面再按端口收一遍 */ } };

let cmd = process.argv[2] || '';
const flag = process.argv[3] || '';
const VALID_CMDS = new Set(['', 'stop', 'restart', 'down', 'boot', 'fresh', 'main', 'all']);
if (cmd === '--help' || cmd === '-h') {
  console.log('用法：node platform/bin/start.mjs [main | all [--wait|--force] | restart | boot | fresh | stop | down]');
  process.exit(0);
}
if (!VALID_CMDS.has(cmd)) {
  console.error(`不认识的命令「${cmd}」\n用法：node platform/bin/start.mjs [main | all [--wait|--force] | restart | boot | fresh | stop | down]`);
  process.exit(2);
}
const markCaller = () => markRestartBy({ runDir: path.join(home, 'run'), env: process.env, cmd });
// 通知桌面外壳看门狗这是计划内停起，避免把 start.sh main / all --wait 误判成服务异常崩溃
const markRestarting = (ms = 60000, stopped = false) => {
  try {
    const dir = path.join(home, 'run');
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'restarting.json'), JSON.stringify({ at: Date.now(), until: Date.now() + ms, cmd, stopped }));
  } catch { /* ignore */ }
};
// 上一次退出的收工还没做完：等它做完再动，免得它把刚起的收掉
for (let i = 0; i < 100 && await downRunning(plat); i++) await sleep(200);
// 停、重启、收工：连模板起的按需服务、对话起的临时进程一起收（bin/down.mjs），不留在后台
if (cmd === 'stop' || cmd === 'restart' || cmd === 'down' || cmd === 'boot') {
  await leaveTree();
  markRestarting(60000, cmd === 'stop' || cmd === 'down');
  markCaller();
  downAll(cmd === 'stop' || cmd === 'restart');
  await stop(port); await stop(cport);
}
if (cmd === 'stop' || cmd === 'down') { console.log('CatBox 已停'); process.exit(0); }
if (cmd === 'fresh') {
  if (await up(port) && await up(cport) && stale({ plat, home })) { console.error('代码比在跑的服务新，等对话空下来重启'); cmd = 'all'; } else cmd = '';
}
if (cmd === 'main') { markRestarting(); await stop(port); }
if (cmd === 'all') {
  if (flag !== '--force' && process.env.CATBOX_FORCE !== '1') {
    const self = process.env.CATBOX_EDIT_ID || '';
    let busy = await busySessions({ home, port, self });
    if (busy.length && (flag === '--wait' || process.argv[2] === 'fresh')) {
      await leaveTree();   // 等的就是调这条命令的这一轮干完：在树里等会互相等死
      console.error(`等待运行中的对话结束：${busy.join('、')}`);
      for (let i = 0; i < 300 && busy.length; i++) { await sleep(2000); busy = await busySessions({ home, port, self }); }
    }
    if (busy.length) { console.error(`以下对话正在运行或在后台等着，暂不重启对话服务（加 --wait 等待空闲再重启，或 --force 强制重启）：${busy.join('、')}`); process.exit(1); }
  }
  await leaveTree();
  markRestarting();
  markCaller();
  await stop(port); await stop(cport);
}
// 端口上还是目录挪走前（或删掉的工作树里）的旧进程：收掉，换成这一份
for (const [p, name] of [[cport, 'chat-server.mjs'], [port, 'server.mjs']]) {
  const old = await staleHolders(p, name);
  if (old.length) { for (const pid of old) killTree(pid, 'SIGTERM'); for (let i = 0; i < 30 && (await staleHolders(p, name)).length; i++) await sleep(200); }
}
// 先确认主端口没被别的程序或另一套猫窝占着，免得白拉起一个对话服务孤儿进程
const portTaken = async () => {
  if (!await up(port)) return null;
  const who = await fetch(`http://127.0.0.1:${port}/api/ping`, { signal: AbortSignal.timeout(3000) }).then(r => r.json()).catch(() => null);
  return (!who?.ok || (who.tag && who.tag !== homeTag(home))) ? { otherCatbox: !!who?.ok } : null;
};
const takenBefore = await portTaken();
if (takenBefore) {
  console.error(`端口 ${port} 被${takenBefore.otherCatbox ? '另一套猫窝' : '别的程序'}占着，这一套没起来。先停掉它，或设环境变量 CATBOX_PORT（还有 CATBOX_CHAT_PORT、CATBOX_SITE_PORT）换几个没人用的端口再跑。`);
  process.exit(1);
}
let startedChat = false;
if (!await up(cport)) { run('chat-server.mjs', 'chat'); startedChat = true; }
if (!await up(port)) run('server.mjs', 'main');
for (let i = 0; i < 75 && !(await up(port) && await up(cport)); i++) await sleep(200);
// 端口通了还要看是不是自己这一套：被别的程序或另一套猫窝占着时说清楚，别把别人的网址当成装好了
const takenAfter = await portTaken();
if (takenAfter) {
  if (startedChat) { await leaveTree(); await stop(cport); }
  console.error(`端口 ${port} 被${takenAfter.otherCatbox ? '另一套猫窝' : '别的程序'}占着，这一套没起来。先停掉它，或设环境变量 CATBOX_PORT（还有 CATBOX_CHAT_PORT、CATBOX_SITE_PORT）换几个没人用的端口再跑。`);
  process.exit(1);
}
if (await up(port) && await up(cport)) { markRestarting(5000); console.log(`CatBox：http://127.0.0.1:${port}/`); }
else { console.error(`没起来，看 ${path.join(home, 'logs')}`); process.exit(1); }
