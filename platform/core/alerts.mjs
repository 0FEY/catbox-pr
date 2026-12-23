// 后台出了问题、没人在旁边看着（定时任务按时跑出错、Google 授权失效、后台进程自己出错退出……）：
// 报进相关的那段对话（Agent 看一眼、回一句，左栏亮黄点，早上起来就看得到）；那段打不开就报进猫窝；同时发系统通知。
// 对话服务正好不在、没送进去的记在 <home>/alerts-pending.json，隔一会儿再送（系统通知不重弹），三天还送不进去才算了。
// 同一件事（key）every 里只报一次，记在 <home>/alerts.json，主服务重启也不重报。
import path from 'node:path';
import { readJson, writeJson } from '../lib/agent/jsonfile.mjs';
import { notify as osNotify } from '../lib/os.mjs';

export const NEST = 'catbox';

export function createAlerts({ home = '', chat = null, notify = osNotify, now = Date.now, every = 12 * 3600e3, retryMs = 60e3 } = {}) {
  const file = home ? path.join(home, 'alerts.json') : '';
  let queue = Promise.resolve();
  // 这件事最近报过没有：报过就不再报；没报过记下时间
  const fresh = key => (queue = queue.catch(() => {}).then(async () => {
    if (!key) return true;
    const seen = file ? (await readJson(file, {})) || {} : (fresh.mem ||= {});
    if (seen[key] && now() - seen[key] < every) return false;
    seen[key] = now();
    for (const k of Object.keys(seen)) if (now() - seen[k] > 7 * 86400e3) delete seen[k];
    if (file) await writeJson(file, seen);
    return true;
  }));
  // to：发进哪段对话（编号）；toName：它的名字（发不进去改发猫窝时写明）；title：通知标题；text：发进对话的整段话（第一行是结论）
  async function report({ to = NEST, toName = '', title = '', text, key = '' }) {
    if (!(await fresh(key))) return { skipped: true };
    notify(title || 'CatBox', String(text).split('\n')[0].replace(/^⚠️\s*/, '').slice(0, 200));
    if (!chat) return { sent: '' };
    const item = { to, toName, text, at: now() }, sent = await deliver(item);
    if (!sent) await hold(list => [...list, item].slice(-50));
    return { sent };
  }
  async function deliver({ to, toName, text }) {
    for (const id of [...new Set([to, NEST].filter(Boolean))]) {
      const r = await chat.ensure(id).catch(() => null);
      if (!r?.ok || r.kind !== 'chat') continue;
      const body = id === to ? text : `（「${toName || to}」那段对话打不开，发到这里）\n${text}`;
      const sent = await chat.term('agent/send', { method: 'POST', id, body: { text: body } }).catch(() => null);
      if (sent?.ok) return id;
    }
    return '';
  }
  const waitFile = home ? path.join(home, 'alerts-pending.json') : '';
  let waiting = null, line = Promise.resolve(), timer = null;
  // 改没送出去的那份：排着队来，落盘，还有剩的就定下一次
  const hold = fn => (line = line.catch(() => {}).then(async () => {
    waiting ||= (waitFile ? await readJson(waitFile, []) : []) || [];
    const next = (await fn(waiting)).filter(x => now() - x.at < 3 * 86400e3);
    const dirty = next.length || waiting.length;
    waiting = next;
    if (waitFile && dirty) await writeJson(waitFile, waiting);
    clearTimeout(timer); timer = null;
    if (waiting.length) { timer = setTimeout(() => void retry().catch(() => {}), retryMs); timer.unref?.(); }
  }));
  const retry = () => hold(async list => { const left = []; for (const x of list) if (!(await deliver(x))) left.push(x); return left; });
  // 一件每隔一会儿就做一次的事：连着三次不成才报，成了就从头数
  function streak(key, title, what) {
    let n = 0;
    return { ok() { n = 0; }, fail(e) { if (++n === 3) void report({ key: `streak:${key}`, title, text: `⚠️【${title}】${what}\n连着三次不成，最近一次：${String(e?.message || e || '').slice(0, 200)}\n\n平台发来的：查平台日志弄清原因；是代码的问题就照规矩修好，要用户做什么就说清楚。第一行以 ⚠️ 开头。` }).catch(() => {}); } };
  }
  if (home && chat) void hold(list => list).catch(() => {});
  return { report, retry, streak };
}
