#!/usr/bin/env node
// 收工：猫窝退出时把它带起来的全部收掉，再打开就是干干净净的一套（有问题退出重开就好）。
// 收的有：对话服务（连同底下的 Agent 和它们开的子进程）、主服务、平台起的项目服务（procs.json 的进程号，加各模板 services 端口上在听的）、对话起的临时进程（runs.json）、
// 试用版，以及没人认领的残留（父进程已是 1、目录或脚本在 CatBox 下面的，和无头模拟器）。adb、ollama 这类共用工具不收；USB 真手机不碰。
// 用法：node bin/down.mjs（bin/start.mjs down 调它；boot 先调它再起）
//       node bin/down.mjs --own（start.mjs stop / restart 调它）：只收这一套自己的（两个服务、按需服务、临时进程），不碰试用版和没人认领的
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { alive, cwdMap, killTree, portPids, processRows } from '../lib/os.mjs';
import { findOrphans } from '../core/runs.mjs';
import { askChatQuit, bookedPids, ownDirs, pruneBook, runsFrom, serviceTargets } from '../core/down-plan.mjs';
import net from 'node:net';
import { homeDir, defaultHome } from '../lib/home.mjs';

const here = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const root = path.dirname(here);
const home = homeDir(here);
const PORT = Number(process.env.CATBOX_PORT) || 4500, CHAT = Number(process.env.CATBOX_CHAT_PORT) || 4501;
const sleep = ms => new Promise(r => setTimeout(r, ms));

// 自己和一路上级（start.sh、外壳）不收
const mine = async () => {
  const rows = await processRows(), by = new Map(rows.map(r => [r.pid, r])), out = new Set();
  for (let p = by.get(process.pid); p && p.pid > 1; p = by.get(p.ppid)) out.add(p.pid);
  out.add(process.pid);
  return out;
};
// 收一批：连同下面的子进程先 SIGTERM，等一会儿还在的 SIGKILL
async function kill(pids, why) {
  const keep = await mine(), rows = await processRows(), kids = new Map();
  for (const r of rows) { if (!kids.has(r.ppid)) kids.set(r.ppid, []); kids.get(r.ppid).push(r.pid); }
  const all = new Set();
  const walk = p => { if (all.has(p) || keep.has(p)) return; all.add(p); for (const k of kids.get(p) || []) walk(k); };
  for (const p of pids) if (Number(p) > 1) walk(Number(p));
  const list = [...all].filter(alive);
  if (!list.length) return 0;
  for (const p of list) killTree(p, 'SIGTERM');
  for (let i = 0; i < 40 && list.some(alive); i++) await sleep(150);
  for (const p of list) if (alive(p)) killTree(p, 'SIGKILL');
  console.log(`${why}：收了 ${list.length} 个进程`);
  return list.length;
}
const onPorts = async ports => (await Promise.all(ports.map(p => portPids(p).catch(() => [])))).flat();
// 登记过的：只收还对得上的（进程号会被系统复用，见 core/proc-id.mjs）
const booked = async file => bookedPids({ home, file, rows: await processRows() });

// 先收对话服务，再收主服务，主服务停了就不会再叫醒什么。对话服务先请它自己退（记下正在干活的对话、收掉 Agent）：
// Windows 上从外面只能硬杀，它自己的收尾跑不到，重启后就接不上被打断的对话；没走成的照常收
const isUp = p => new Promise(r => { const s = net.connect({ host: '127.0.0.1', port: p }); const done = ok => { s.destroy(); r(ok); }; s.setTimeout(800, () => done(false)); s.once('connect', () => done(true)); s.once('error', () => done(false)); });
if (await askChatQuit({ home, port: CHAT, isUp })) console.log('对话服务：自己退了');
await kill(await onPorts([CHAT]), '对话服务');
await kill(await onPorts([PORT]), '主服务');
// 另一套（试用版、测试，数据目录不是默认那个）只收自己 procs.json 记着的：模板声明的端口上在听的多半是正式版起的，不归它收
const another = path.resolve(home) !== path.resolve(defaultHome(here));
const tplDir = process.env.CATBOX_TEMPLATES || path.join(root, 'templates');
const dirs = await ownDirs({ root, templatesDir: tplDir });
// 模板端口上在听的只收从这一套目录里跑起来的（另一套装在别处的同端口服务不碰）
const owns = async pid => { const r = (await processRows()).find(x => x.pid === pid); return runsFrom(dirs, { cmd: r?.cmd, cwd: (await cwdMap([pid])).get(pid) }); };
await kill(await serviceTargets({ home, templatesDir: another ? '' : tplDir, portPids, rows: await processRows(), skipPorts: [PORT, CHAT, 4510, 4511], owns }), '按需服务');
// 模板自己脱开父进程起的后台（比如剪辑的录音室）：父进程已是 1、从模板目录里跑起来的，停这一套时一起收
if (!another) {
  const tplRows = (await processRows()).filter(r => r.ppid === 1 && dirs.some(d => d !== path.resolve(root)) && runsFrom(dirs.filter(d => d !== path.resolve(root)), { cmd: r.cmd }));
  await kill(tplRows.map(r => r.pid), '模板留下的后台');
}
await kill(await booked('runs.json'), '临时进程');
const own = process.argv.includes('--own');
if (!own) await kill(await onPorts([4510, 4511]), '试用版');
// 剩下没人认领的：父进程已是 1、在 CatBox 下面的（含工作树、试用外壳），和无头模拟器
const rows = own ? [] : await processRows();
const cand = rows.filter(r => r.ppid === 1).map(r => r.pid);
const left = findOrphans({ rows, claimed: new Set(), cwd: await cwdMap(cand), roots: [root], soft: [path.join(root, '.worktrees')] });
await kill(left.flatMap(o => [o.pid, ...(o.family || [])]), '残留');
// 登记里已经不在的划掉
for (const file of ['procs.json', 'runs.json']) await pruneBook({ home, file, rows: await processRows() }).catch(() => {});
console.log('猫窝的进程都收了');
