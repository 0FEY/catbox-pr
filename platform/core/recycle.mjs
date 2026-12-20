// 归档（原回收站）：归档的项目（连同它的对话）先进这里，左栏底下「归档」能看、能恢复；30 天后从本地删掉，但留一条记录（gone），标「只在备份里有」，去备份里找（存在设置里选的地方）。
// 数据目录 trash/：每删一次一个子目录（项目目录挪进去），index.json 记着删了什么、原来在哪、清单里那一条、对话记录（talks.json 里的那几条）。
// 最上面一层的项目只从 roots.json 摘掉、目录不动（和以前一样），恢复就是放回去。
// GET /api/trash → { days, items: [{ tid, id, name, at, until, moved, gone, from }] }
// POST /api/trash/restore { tid } → 放回去；POST /api/trash/purge { tid } → 马上从本地删掉、留记录；已经只剩记录的再 purge 就把记录也拿掉
import { randomBytes } from 'node:crypto';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { readJson, readJsonStrict, writeJson } from '../lib/agent/jsonfile.mjs';

export const TRASH_DAYS = 30;

// marks：跟着对话走的左栏标记（隐藏、置顶）：归档时 take(ids) 拿走记在这一条里，恢复时 give(记下的) 放回去；新建的同名对话不沾旧的
export function createRecycle({ home = '', dir = path.join(home, 'trash'), tree, talks, marks = null, days = TRASH_DAYS, now = Date.now, every = 6 * 3600e3, log = line => console.error(line) }) {
  const file = path.join(dir, 'index.json');
  const ttl = days * 86400e3;
  let queue = Promise.resolve(), timer = null;
  const read = async () => { const j = await readJson(file, []); return Array.isArray(j) ? j : []; };
  // 改索引排着队来，不互相盖；索引文件损坏时拒绝覆写清空
  const change = fn => (queue = queue.catch(() => {}).then(async () => {
    const list = await readJsonStrict(file, [], { check: Array.isArray });
    const out = await fn(list);
    await mkdir(dir, { recursive: true });
    await writeJson(file, list);
    return out;
  }));
  // 只删自己归档目录里的东西
  const inside = p => !!p && path.resolve(p).startsWith(path.resolve(dir) + path.sep);

  async function put(id) {
    const n = (await tree.nodes()).find(x => x.id === id);
    if (!n) throw new Error('没有这段对话');
    const tid = `${now().toString(36)}-${randomBytes(3).toString('hex')}`;
    const book = await talks.all();
    const res = await tree.remove(id, { into: path.join(dir, tid) });
    const kept = Object.fromEntries(res.ids.filter(x => book[x]).map(x => [x, book[x]]));
    await talks.forget(res.ids);
    const marked = (await marks?.take(res.ids).catch(() => null)) || null;
    await change(list => { list.push({ tid, id, name: n.name, at: now(), ids: res.ids, from: res.from || '', trashed: res.trashed || '', undo: res.undo || null, talks: kept, ...(marked ? { marks: marked } : {}) }); });
    return { ...res, tid };
  }
  async function restore(tid) {
    const list = await read(), e = list.find(x => x.tid === tid);
    if (!e) throw new Error('归档里没有这一条');
    if (e.gone) throw new Error('本地已经删了，只在备份里有');
    const ids = (await tree.nodes()).map(x => x.id);
    if (ids.includes(e.id)) throw new Error('原来的位置上已经有一段同名的新对话了，把那段归档后才能恢复这一段');
    // 上级也归档了：先放回下级会建出一个空的上级目录，下级挂不上列表、上级也再恢复不了
    const upId = e.id.includes('.') ? e.id.slice(0, e.id.lastIndexOf('.')) : '';
    if (upId && !ids.includes(upId)) {
      throw new Error(list.some(x => !x.gone && (x.ids || [x.id]).includes(upId)) ? '上级对话也在归档里，先恢复上级' : '上级对话已经不在了');
    }
    await tree.restore(e);
    await talks.putBack(e.talks);
    if (e.marks) await marks?.give(e.marks).catch(() => {});
    await change(l => { const i = l.findIndex(x => x.tid === tid); if (i >= 0) l.splice(i, 1); });
    if (inside(e.trashed)) await rm(path.join(dir, tid), { recursive: true, force: true }).catch(() => {});
    return { id: e.id, ids: e.ids };
  }
  // 从本地删掉：挪进来过的只留一条记录（标 gone，只在备份里有）；没挪过目录的（最上层只摘清单）或已经只剩记录的，整条拿掉
  const forget = (l, e) => {
    if (e.gone || !e.trashed) { l.splice(l.indexOf(e), 1); return; }
    e.gone = now(); delete e.talks; delete e.undo; delete e.marks;
  };
  async function purge(tid) {
    const e = await change(l => { const x = l.find(y => y.tid === tid); if (x) forget(l, x); return x || null; });
    if (!e) throw new Error('归档里没有这一条');
    await rm(path.join(dir, tid), { recursive: true, force: true }).catch(() => {});
    return { ok: true };
  }
  // 过期的从本地删掉，留记录
  async function sweep() {
    const gone = await change(l => { const old = l.filter(x => !x.gone && now() - x.at > ttl); for (const x of old) forget(l, x); return old; });
    for (const e of gone) await rm(path.join(dir, e.tid), { recursive: true, force: true }).catch(() => {});
    if (gone.length) log(`归档：过期从本地删掉 ${gone.map(x => x.name).join('、')}（只在备份里有）`);
    return gone.length;
  }
  const items = async () => (await read()).sort((a, b) => b.at - a.at).map(e => ({ tid: e.tid, id: e.id, name: e.name, at: e.at, until: e.at + ttl, moved: !!e.trashed, gone: e.gone || 0, from: e.from || '', count: e.ids?.length || 1 }));

  async function handle({ req, url, send, body }) {
    const p = url.pathname;
    if (!p.startsWith('/api/trash')) return false;
    const fail = e => send(400, { error: e.message || String(e) });
    if (req.method === 'GET' && p === '/api/trash') { send(200, { days, items: await items() }); return true; }
    if (req.method === 'POST' && p === '/api/trash/restore') { try { send(200, await restore(String((await body()).tid || ''))); } catch (e) { fail(e); } return true; }
    if (req.method === 'POST' && p === '/api/trash/purge') { try { send(200, await purge(String((await body()).tid || ''))); } catch (e) { fail(e); } return true; }
    return false;
  }
  return {
    put, restore, purge, sweep, items, handle, dir,
    start() { if (!timer) { void sweep().catch(() => {}); timer = setInterval(() => void sweep().catch(() => {}), every); timer.unref?.(); } },
    stop() { clearInterval(timer); timer = null; },
  };
}
