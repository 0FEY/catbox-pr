// 后台出了问题、没人在旁边看着（定时任务按时跑出错、Google 授权失效、后台进程自己出错退出……）：
// 报进相关的那段对话（Agent 看一眼、回一句，左栏亮黄点，早上起来就看得到）；那段打不开就报进猫窝；同时发系统通知。
// 同一件事（key）every 里只报一次，记在 <home>/alerts.json，主服务重启也不重报。
import path from 'node:path';
import { readJson, writeJson } from '../lib/agent/jsonfile.mjs';
import { notify as osNotify } from '../lib/os.mjs';

export const NEST = 'catbox';

export function createAlerts({ home = '', chat = null, notify = osNotify, now = Date.now, every = 12 * 3600e3 } = {}) {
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
    for (const id of [...new Set([to, NEST].filter(Boolean))]) {
      const r = await chat.ensure(id).catch(() => null);
      if (!r?.ok || r.kind !== 'chat') continue;
      const body = id === to ? text : `（「${toName || to}」那段对话打不开，发到这里）\n${text}`;
      const sent = await chat.term('agent/send', { method: 'POST', id, body: { text: body } }).catch(() => null);
      if (sent?.ok) return { sent: id };
    }
    return { sent: '' };
  }
  return { report };
}
