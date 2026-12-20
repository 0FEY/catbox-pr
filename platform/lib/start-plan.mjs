// 起停服务时要先判断的几件事（bin/start.mjs 用，macOS / Windows / Linux 通用）：
//   busySessions：哪些对话在干活、等确认，或这一轮说完了还在后台等着（后台命令、Monitor……；只等别的对话回话的不算）——重启对话服务会收掉 Agent，这些不能打断
//   stale：代码（.mjs / .cjs，不算测试、外壳和安卓）有没有比在跑的服务新（每次起服务在 run/<名>.started 留个时间）
//   staleHolders：端口上在听的旧进程，脚本路径已经不在了（目录挪过、工作树删了）——该收掉换成这一份
//   downRunning：上一次收工（bin/down.mjs）还没做完
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { commandOf, portPids, processRows } from './os.mjs';

// 这段在后台等的东西里有没有收掉 Agent 会断的（只等别的对话回话的不算：回话来了平台照样发进去）
export const holdsBack = items => (Array.isArray(items) ? items : []).some(x => x?.kind !== 'relay');

// self：发起重启的那段对话（命令带的 CATBOX_EDIT_ID）不算：它忙就是因为在等这条命令，等它空下来就互相等死；
// 它记在 restart-by.json 里，对话服务起来后会被告知已经重启好了
export async function busySessions({ home, port, self = '' }) {
  try {
    const info = JSON.parse(readFileSync(path.join(home, 'run', 'term.json'), 'utf8'));
    if (!info?.port || !info?.token) return [];
    const r = await fetch(`http://127.0.0.1:${info.port}/api/sessions`, { headers: { Authorization: `Bearer ${info.token}` }, signal: AbortSignal.timeout(2000) });
    if (!r.ok) return [];
    const list = ((await r.json()).sessions || []).filter(s => s.kind !== 'term' && (!self || s.id !== self));
    const busy = list.filter(s => s.phase === 'run' || s.phase === 'ask').map(s => s.id);
    for (const s of list) {
      if (busy.includes(s.id)) continue;
      const w = await fetch(`http://127.0.0.1:${port}/api/chat/waiting?id=${encodeURIComponent(s.id)}`, { signal: AbortSignal.timeout(5000) }).then(x => x.json()).catch(() => null);
      if (holdsBack(w?.items)) busy.push(s.id);
    }
    return busy;
  } catch { return []; }
}

export function stale({ plat, home }) {
  const skip = new Set(['node_modules', 'app', 'test', 'android'].map(d => path.join(plat, d)));
  const newer = (dir, t) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) { if (!skip.has(f) && !e.name.startsWith('.') && newer(f, t)) return true; } else if (/\.(mjs|cjs)$/.test(e.name) && statSync(f).mtimeMs > t) return true;
    }
    return false;
  };
  for (const s of ['main', 'chat']) {
    const f = path.join(home, 'run', `${s}.started`);
    if (!existsSync(f) || newer(plat, statSync(f).mtimeMs)) return true;
  }
  return false;
}

// 命令行里 node 后面那个以 name 结尾的脚本路径：绝对路径且已经不在了才算旧的
export function goneScript(command, name) {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`(?:^|\\s)("[^"]*[\\\\/]${esc}"|[^\\s"]*[\\\\/]${esc})(?=\\s|$)`).exec(String(command || ''));
  if (!m) return false;
  const script = m[1].replace(/^"|"$/g, '');
  return path.isAbsolute(script) && !existsSync(script);
}
export async function staleHolders(port, name) {
  const out = [];
  for (const pid of await portPids(port)) if (goneScript(await commandOf(pid), name)) out.push(pid);
  return out;
}

export async function downRunning(plat) {
  const me = process.pid, script = path.join(plat, 'bin', 'down.mjs');
  return (await processRows()).some(r => r.pid !== me && String(r.cmd || '').includes(script));
}

// 这条起停命令要不要先挪到对话服务的进程树外面再做：Windows 上收对话服务用 taskkill /T，按父子关系整棵收，
// 在对话里（Agent 跑的命令带 CATBOX_EDIT_ID）调的起停脚本也在这棵树上，会把自己收掉、死在半路，两个服务都停了没人再起。
// mac / Linux 的 Agent 各自一个进程组，收对话服务那一组碰不到它，不用挪；已经挪出来的（CATBOX_START_OUT）不再挪
export const STOPS_CHAT = new Set(['restart', 'all', 'boot', 'fresh', 'stop', 'down']);
// hosts：要停的那套对话服务是不是本进程的上级（null = 没查，照旧按在对话里算）。停的是别的一套（试用版、测试起的）就不用挪
export function mustLeaveTree({ isWin, env = {}, cmd = '', hosts = null }) {
  return !!isWin && !!env.CATBOX_EDIT_ID && !env.CATBOX_START_OUT && STOPS_CHAT.has(cmd) && hosts !== false;
}
// 本进程的上级链里有没有这些进程
export function underAny(rows, pid, targets) {
  const byPid = new Map(rows.map(r => [r.pid, r])), want = new Set(targets);
  for (let r = byPid.get(pid), n = 0; r && n < 64; r = byPid.get(r.ppid), n++) if (want.has(r.ppid)) return true;
  return false;
}

// 起停脚本起的服务不带调用它的那段对话的变量：带着 CATBOX_START_OUT，新服务起的 Agent 再在对话里重启时就不挪出进程树，把自己连同对话服务收掉、谁也不起
const CALLER_ENV = ['CATBOX_START_OUT', 'CATBOX_EDIT_ID', 'CATBOX_EDIT_DIR', 'CATBOX_AGENT'];
export function serviceEnv(env = {}) {
  const out = { ...env };
  for (const k of CALLER_ENV) delete out[k];
  return out;
}

// 在对话里调的会停对话服务的命令：记下是哪段对话发起的（运行目录 run/restart-by.json）。对话服务停的时候这一段照样记成被打断，
// 但重新打开时不发「接着做。」，改说已经重启好了：不然它接着跑同一条重启命令，一重启就再被打断，来回不停
export const RESTART_BY = 'restart-by.json';
export const RESTARTED = '对话服务已经按你刚才的命令重启好了，不要再重启。接着做重启前还没做完的事；全部做完了再说一声。';
export function markRestartBy({ runDir, env = {}, cmd = '', now = Date.now() }) {
  if (!env.CATBOX_EDIT_ID || !STOPS_CHAT.has(cmd)) return false;
  try { mkdirSync(runDir, { recursive: true }); writeFileSync(path.join(runDir, RESTART_BY), JSON.stringify({ id: env.CATBOX_EDIT_ID, cmd, at: now })); return true; } catch { return false; }
}
// 对话服务停的时候取走记号：十分钟内记的才算，取了就删
export function takeRestartBy(runDir, now = Date.now()) {
  const f = path.join(runDir, RESTART_BY);
  try {
    const rec = JSON.parse(readFileSync(f, 'utf8'));
    rmSync(f, { force: true });
    return rec?.id && now - Number(rec.at || 0) < 10 * 60e3 ? String(rec.id) : '';
  } catch { return ''; }
}
