// 归档：归档的对话（连同下级对话）先进这里，左栏底下「归档」能看、能恢复；30 天后从本地删掉，但留一条记录（gone），标「只在备份里有」，
// 点「从备份取回」从快照里把目录取回归档（重新算 30 天），再「恢复到原处」。
// 个人数据目录 archived/：每归档一次一个子目录 <tid>/（对话目录挪进去），index.json 记着删了什么、原来在哪、清单里那一条、对话记录（talks.json 里的那几条）。
// 目录在哪只认 <归档目录>/<tid>/<目录名>，不认记下的绝对路径（归档目录搬过家，记下的就不对了）。
// GET /api/trash → { days, items: [{ tid, id, name, at, until, moved, gone, from }] }
// POST /api/trash/restore { tid } → 放回去；POST /api/trash/purge { tid } → 马上从本地删掉、留记录；已经只剩记录的再 purge 就把记录也拿掉
// POST /api/trash/fetch { tid } → 只剩记录的从备份取回（后台跑，GET 里看 fetching / fetchError）
import { randomBytes } from 'node:crypto';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { readJson, readJsonStrict, writeJson } from '../lib/agent/jsonfile.mjs';

export const TRASH_DAYS = 30;

// backedUpAt：最近一次成功备份的时间（毫秒，没有给 0）。给了的话，归档之后没成功备份过的到期也不删，留在本地
// marks：跟着对话走的左栏标记（隐藏、置顶）：归档时 take(ids) 拿走记在这一条里，恢复时 give(记下的) 放回去；新建的同名对话不沾旧的
export function createRecycle({ home = '', dir = path.join(home, 'archived'), tree, talks, marks = null, pull = null, days = TRASH_DAYS, now = Date.now, every = 6 * 3600e3, backedUpAt = null, alerts = null, log = line => console.error(line) }) {
  const file = path.join(dir, 'index.json');
  const ttl = days * 86400e3;
  let queue = Promise.resolve(), timer = null;
  const read = async () => { const j = await readJson(file, []); return Array.isArray(j) ? j : []; };
  const readIndex = () => readJsonStrict(file, [], { check: Array.isArray });
  // 改索引排着队来，不互相盖；索引文件损坏时拒绝覆写清空
  const change = fn => (queue = queue.catch(() => {}).then(async () => {
    const list = await readIndex();
    const out = await fn(list);
    await mkdir(dir, { recursive: true });
    await writeJson(file, list);
    return out;
  }));
  // 归档的目录现在在哪：<归档目录>/<tid>/<原目录名>（记下的绝对路径只取目录名）
  const here = e => (e?.trashed ? path.join(dir, e.tid, path.basename(e.trashed)) : '');
  const jobs = new Map();
  const active = new Set();
  const busyMessage = '正在处理这条归档，请稍后再试';
  async function withEntry(tid, fn) {
    if (active.has(tid)) throw new Error(busyMessage);
    active.add(tid);
    try { return await fn(); }
    finally { active.delete(tid); }
  }

  async function put(id) {
    const n = (await tree.nodes()).find(x => x.id === id);
    if (!n) throw new Error('没有这段对话');
    // 隐藏模式对话：不进归档回收站、不留索引记录，立刻彻底删除目录、会话、标记与本机上传/交接/定时残留
    if (n.hidden) {
      const res = await tree.remove(id, { purge: true });
      await talks.forget(res.ids);
      await marks?.take(res.ids).catch(() => null);
      if (home) {
        for (const cid of res.ids) {
          const safe = String(cid).replace(/[^\p{L}\p{N}_.-]+/gu, '_');
          for (const sub of ['uploads', 'handoffs', 'schedules']) {
            await rm(path.join(home, sub, cid), { recursive: true, force: true }).catch(() => {});
            if (safe !== cid) await rm(path.join(home, sub, safe), { recursive: true, force: true }).catch(() => {});
          }
        }
      }
      return { ...res, purged: true };
    }
    await readIndex();   // 索引坏了先别动目录：挪走了又记不上，两边都看不到它
    const tid = `${now().toString(36)}-${randomBytes(3).toString('hex')}`;
    const book = await talks.all();
    const res = await tree.remove(id, { into: path.join(dir, tid) });
    const kept = Object.fromEntries(res.ids.filter(x => book[x]).map(x => [x, book[x]]));
    const marked = (await marks?.take(res.ids).catch(() => null)) || null;
    try { await change(list => { list.push({ tid, id, name: n.name, at: now(), ids: res.ids, from: res.from || '', trashed: res.trashed || '', undo: res.undo || null, talks: kept, ...(marked ? { marks: marked } : {}) }); }); } catch (e) {
      // 记不上就放回去，当没归档过
      await tree.restore({ id, trashed: res.trashed || '', from: res.from || '', undo: res.undo || null });
      if (marked) await marks?.give(marked).catch(() => {});
      throw e;
    }
    await talks.forget(res.ids);
    return { ...res, tid };
  }
  const restore = tid => withEntry(tid, async () => {
    const list = await readIndex(), e = list.find(x => x.tid === tid);
    if (!e) throw new Error('归档里没有这一条');
    if (e.gone) throw new Error('本地已经删了，只在备份里有');
    const ids = (await tree.nodes()).map(x => x.id);
    if (ids.includes(e.id)) throw new Error('原来的位置上已经有一段同名的新对话了，把那段归档后才能恢复这一段');
    // 上级也归档了：先放回下级会建出一个空的上级目录，下级挂不上列表、上级也再恢复不了
    const upId = e.id.includes('.') ? e.id.slice(0, e.id.lastIndexOf('.')) : '';
    if (upId && !ids.includes(upId)) {
      throw new Error(list.some(x => !x.gone && (x.ids || [x.id]).includes(upId)) ? '上级对话也在归档里，先恢复上级' : '上级对话已经不在了');
    }
    // 会话记录先放：放不上时目录还没动，能再试
    await talks.putBack(e.talks);
    try { await tree.restore({ ...e, trashed: here(e) }); } catch (err) { await talks.forget(Object.keys(e.talks || {})).catch(() => {}); throw err; }
    if (e.marks) await marks?.give(e.marks).catch(() => {});
    await change(l => { const i = l.findIndex(x => x.tid === tid); if (i >= 0) l.splice(i, 1); });
    if (e.trashed) await rm(path.join(dir, tid), { recursive: true, force: true }).catch(() => {});
    return { id: e.id, ids: e.ids };
  });
  // 从本地删掉：挪进来过的只留一条记录（标 gone，只在备份里有；清单里那一条和左栏标记留着，取回后还能放回原处）；
  // 没挪过目录的（外部目录或共用目录）或已经只剩记录的，整条拿掉
  const forget = (l, e) => {
    if (e.gone || !e.trashed) { l.splice(l.indexOf(e), 1); return; }
    e.gone = now(); delete e.talks;
  };
  // 从备份取回：候选路径依次是归档里现在的位置、归档目录改名前的位置、记下的位置、对话原来的位置；取回后重新算 30 天
  const fetchBack = tid => withEntry(tid, async () => {
    if (!pull) throw new Error('这里取不了备份');
    const e = (await readIndex()).find(x => x.tid === tid);
    if (!e) throw new Error('归档里没有这一条');
    if (!e.gone) throw new Error('本地还在，不用取回');
    if (!e.trashed) throw new Error('这一条没有目录可取');
    const base = path.basename(e.trashed), dest = here(e);
    await rm(path.join(dir, tid), { recursive: true, force: true });
    const originalBefore = Number.parseInt(tid.split('-')[0], 36) || e.at;
    await pull(dest, [dest, path.join(path.dirname(dir), 'trash', tid, base), e.trashed], { original: e.from, originalBefore });
    await change(l => { const x = l.find(y => y.tid === tid); if (x) { delete x.gone; x.at = now(); x.fetched = now(); } });
    return { ok: true };
  });
  function startFetch(tid) {
    if (jobs.get(tid)?.running) return;
    const job = { running: true, error: '' };
    jobs.set(tid, job);
    fetchBack(tid).then(() => jobs.delete(tid), err => { job.running = false; job.error = err.message || String(err); });
  }
  const expired = e => !e.gone && now() - e.at > ttl;
  const purge = (tid, { onlyExpired = false } = {}) => withEntry(tid, () => change(async list => {
    const entry = list.find(e => e.tid === tid);
    if (onlyExpired && (!entry || !expired(entry))) return null;
    if (!entry) throw new Error('归档里没有这一条');
    await rm(path.join(dir, tid), { recursive: true, force: true });
    forget(list, entry);
    jobs.delete(tid);
    return { ok: true };
  }));
  // 过期的从本地删掉，留记录
  async function sweep() {
    const gone = [], stuck = [], kept = [], safeAt = backedUpAt ? await backedUpAt() : Infinity;
    for (const e of (await readIndex()).filter(expired)) {
      if (active.has(e.tid)) continue;
      if (e.trashed && e.at >= safeAt) { kept.push(e); continue; }
      // 一条删不掉不挡后面的
      try { if (await purge(e.tid, { onlyExpired: true })) gone.push(e); } catch (error) { stuck.push({ e, error }); }
    }
    if (stuck.length) {
      const list = stuck.map(({ e, error }) => `${e.name}（${path.join(dir, e.tid)}）：${error.message}`).join('\n');
      log(`归档：过期的没删掉\n${list}`);
      await alerts?.report({ key: 'archive-sweep', title: '归档清理没做完', text: `⚠️ 过期的归档有 ${stuck.length} 条没能从本地删掉，下次还会再试。\n${list}\n请查是不是权限不够或正被别的程序占着。` }).catch(() => {});
    }
    if (kept.length) await alerts?.report({ key: 'archive-no-backup', title: '归档到期了，但还没有备份', text: `⚠️ ${kept.length} 条归档过了 ${days} 天，归档以后没有成功备份过，先留在本地没删：${kept.map(e => e.name).join('、')}。\n要腾地方：先在「设置 › 备份与仓库」设好备份，或在归档里手动删。` }).catch(() => {});
    if (gone.length) log(`归档：过期从本地删掉 ${gone.map(x => x.name).join('、')}（只在备份里有）`);
    return gone.length;
  }
  const items = async () => (await read()).sort((a, b) => b.at - a.at).map(e => ({ tid: e.tid, id: e.id, name: e.name, at: e.at, until: e.at + ttl, moved: !!e.trashed, gone: e.gone || 0, from: e.from || '', count: e.ids?.length || 1, canFetch: !!(pull && e.gone && e.trashed), ...(jobs.has(e.tid) ? { fetching: jobs.get(e.tid).running, fetchError: jobs.get(e.tid).error } : {}) }));

  async function handle({ req, url, send, body }) {
    const p = url.pathname;
    if (!p.startsWith('/api/trash')) return false;
    const fail = e => send(400, { error: e.message || String(e) });
    if (req.method === 'GET' && p === '/api/trash') { send(200, { days, items: await items() }); return true; }
    if (req.method === 'POST' && p === '/api/trash/restore') { try { send(200, await restore(String((await body()).tid || ''))); } catch (e) { fail(e); } return true; }
    if (req.method === 'POST' && p === '/api/trash/fetch') {
      const tid = String((await body()).tid || '');
      const e = (await read()).find(x => x.tid === tid);
      if (!e) { send(400, { error: '归档里没有这一条' }); return true; }
      if (!pull) { send(400, { error: '这里取不了备份' }); return true; }
      if (!e.gone) { send(400, { error: '本地还在，不用取回' }); return true; }
      if (active.has(tid) && !jobs.get(tid)?.running) { send(400, { error: busyMessage }); return true; }
      startFetch(tid);
      send(200, { ok: true, fetching: true });
      return true;
    }
    if (req.method === 'POST' && p === '/api/trash/purge') { try { send(200, await purge(String((await body()).tid || ''))); } catch (e) { fail(e); } return true; }
    return false;
  }
  return {
    put, restore, purge, sweep, items, handle, dir, fetchBack,
    start() { if (!timer) { const run = () => void sweep().catch(e => log(`归档清理出错：${e.message}`)); run(); timer = setInterval(run, every); timer.unref?.(); } },
    stop() { clearInterval(timer); timer = null; },
  };
}
