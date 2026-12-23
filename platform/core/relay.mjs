// 跨 Session 原生通信：让任意项目的对话（Claude / Codex / Antigravity 互不限制）都能唤醒并给另一个项目对话发消息、查记录、等回复或异步回传。
// 接口（均走主服务 4500，POST 须带 X-Catbox: 1）：
//   GET  /api/talk/list                        列出全部项目对话（id、名字、父级、Agent、当前状态）
//   GET  /api/talk/read?id=<编号或名字>&limit=8 只读查看目标最近记录（在线读实时快照，休眠读本地缓存，不叫醒目标）
//   POST /api/talk/send                        { from, to, text, wait?, callback?, timeoutSec?, force?, hops? }
//   GET  /api/talk/relays                      查看最近跨对话派发记录与状态
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { readJson, writeJson } from '../lib/agent/jsonfile.mjs';
import { createArchive } from '../lib/agent/archive.mjs';
import { clearedOf } from './chats.mjs';
import { notify as osNotify } from '../lib/os.mjs';

const MAX_HOPS = 3;
const MAX_TEXT = 20000;
const KEEP_HISTORY = 30;
const safeId = id => String(id || 'misc').replace(/[^\p{L}\p{N}_.-]+/gu, '_');
const firstLine = s => String(s || '').replace(/\r/g, '').split('\n').map(l => l.trim()).find(Boolean)?.slice(0, 160) || '';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const macNotify = (title, text) => {
  if (process.env.CATBOX_STAGING || process.env.CATBOX_TEST === '1') return;
  osNotify(String(title || '').slice(0, 180), String(text || '').slice(0, 180));
};

export function createRelay({ home, tree, talks, chat, pollMs = 1000, waitMaxMs = 600000, bgMaxMs = 90 * 60e3, now = Date.now, notify = macNotify }) {
  const talkArchive = createArchive({ dir: path.join(home, 'relay-history-unused') });   // 只按对话目录读（recent 带 home），不往这里写
  const history = [];
  const timers = new Set();
  // 派出去、还等着回传的记在盘上：只重启主服务时接着等（resume），不让发起方白等一个不会来的回话
  const openFile = path.join(home, 'relays-open.json'), openJobs = new Map();
  let saving = Promise.resolve();
  const saveOpen = () => (saving = saving.then(() => writeJson(openFile, [...openJobs.values()])).catch(e => console.error(`等回传的没记上：${e.message}`)));
  const waking = new Set();
  let stopped = false;

  const remember = rec => {
    history.unshift(rec);
    if (history.length > KEEP_HISTORY) history.length = KEEP_HISTORY;
  };

  async function liveSessions() {
    const r = await chat.term('sessions').catch(() => null);
    const j = r?.ok ? await r.json().catch(() => null) : null;
    return new Map((j?.sessions || []).map(s => [s.id, s]));
  }

  async function resolveNode(want) {
    const q = String(want || '').trim();
    if (!q) throw Object.assign(new Error('目标对话不能为空'), { status: 400 });
    const nodes = await tree.nodes();
    const byId = nodes.find(n => n.id === q);
    if (byId) return byId;
    const byName = nodes.filter(n => n.name === q);
    if (byName.length === 1) return byName[0];
    if (byName.length > 1) throw Object.assign(new Error(`有多个叫「${q}」的对话，请改用编号：${byName.map(x => x.id).join('、')}`), { status: 400 });
    const byMap = new Map(nodes.map(n => [n.id, n]));
    const byPath = nodes.filter(n => {
      const p = byMap.get(n.parent);
      return p && (`${p.name}/${n.name}` === q || `${p.name} › ${n.name}` === q);
    });
    if (byPath.length === 1) return byPath[0];
    throw Object.assign(new Error(`没有找到对话「${q}」`), { status: 404 });
  }

  async function list() {
    const [nodes, live, book] = await Promise.all([tree.nodes(), liveSessions(), talks.all()]);
    return nodes.filter(n => !n.missing).map(n => ({
      id: n.id,
      name: n.name,
      parent: n.parent,
      dir: n.dir,
      agent: live.get(n.id)?.agent || book[n.id]?.agent || '',
      phase: live.get(n.id)?.phase || '',
      ...(n.welcome ? { welcome: n.welcome } : {}),
    }));
  }

  async function snapshotOf(id) {
    const r = await chat.term('agent/snapshot', { id }).catch(() => null);
    if (r?.ok) {
      const j = await r.json().catch(() => null);
      if (j && Array.isArray(j.items)) return { live: true, agent: j.agent || '', items: j.items };
    }
    if (r?.status === 404 || !r) {
      const cached = await readJson(path.join(home, 'run', 'chat-cache', `${safeId(id)}.json`), null);
      if (cached && Array.isArray(cached.items)) return { live: false, agent: cached.agent || '', items: cached.items };
      // 没开着、运行目录里也没缓存（刚从归档恢复、缓存被清了）：从对话自己目录里的档案取最近的
      const n = (await tree.nodes()).find(x => x.id === id);
      if (n?.dir && !n.missing) {
        const items = await talkArchive.recent(id, { home: n.dir, limit: 200 }).catch(() => []);
        if (items.length) return { live: false, agent: '', items };
      }
    }
    return { live: false, agent: '', items: [] };
  }

  async function read(want, limit = 8) {
    const node = await resolveNode(want);
    const n = Math.max(1, Math.min(50, Number(limit) || 8));
    const [snap, live, book] = await Promise.all([snapshotOf(node.id), liveSessions(), talks.all()]);
    const sess = live.get(node.id);
    const items = snap.items
      .filter(it => it && ['me', 'ai', 'note', 'ask'].includes(it.k))
      .slice(-n)
      .map(it => ({ k: it.k, text: String(it.text || it.title || '').slice(0, 4000), ...(it.at ? { at: it.at } : {}) }));
    return {
      id: node.id,
      name: node.name,
      agent: sess?.agent || snap.agent || book[node.id]?.agent || '',
      phase: sess?.phase || '',
      live: snap.live,
      items,
    };
  }

  function extractReply(items, mark) {
    const idx = items.map(x => x?.k === 'me' && String(x.text || '').startsWith(mark)).lastIndexOf(true);
    if (idx < 0) return { found: false, reply: '', lastNote: '' };
    const after = items.slice(idx + 1);
    // 取本轮最后一条非空 ai 回复（避免把中途等待后台任务的过渡提示拼进最终回传）
    const reply = after.filter(x => x?.k === 'ai' && x.text).map(x => String(x.text).trim()).filter(Boolean).pop() || '';
    const lastNote = after.filter(x => x?.k === 'note' && x.text).map(x => String(x.text).trim()).pop() || '';
    return { found: true, reply, lastNote };
  }

  async function waitDone(targetId, mark, startedAt, maxMs) {
    let lastPhase = 'run', lastReply = '';
    const graceMs = Math.min(10000, Math.max(pollMs * 4, 200));
    while (!stopped && now() - startedAt <= maxMs) {
      const [live, r] = await Promise.all([liveSessions(), chat.term('agent/snapshot', { id: targetId }).catch(() => null)]);
      const phase = live.get(targetId)?.phase || '';
      if (phase) lastPhase = phase;
      if (r?.status === 404) return { done: true, ok: true, phase: 'gone', reply: lastReply, note: '目标对话已关闭，结果在对话记录里' };
      const j = r?.ok ? await r.json().catch(() => null) : null;
      const got = j && Array.isArray(j.items) ? extractReply(j.items, mark) : { found: false, reply: '', lastNote: '' };
      if (got.reply) lastReply = got.reply;
      if (phase === 'ask') return { done: true, ok: false, phase: 'ask', reply: lastReply, error: '目标对话正在等待用户确认' };
      if (phase === 'error' || phase === 'gone') return { done: true, ok: !!lastReply, phase, reply: lastReply, error: lastReply ? '' : (got.lastNote || '目标对话异常结束') };
      if ((phase === 'done' || phase === 'idle') && (lastReply || now() - startedAt >= graceMs)) return { done: true, ok: true, phase, reply: lastReply };
      if (now() - startedAt >= maxMs) break;
      await sleep(pollMs);
    }
    return { done: false, ok: true, pending: true, phase: lastPhase, reply: lastReply };
  }

  async function deliverReply(fromNode, targetNode, tag, result) {
    const body = result.reply
      ? result.reply
      : (result.error ? `（未能顺利完成：${result.error}）` : '（对方已完成，详细内容可在对方对话中查看）');
    const msg = [
      `【跨对话回复 #${tag} 来自「${targetNode.name}」（id: ${targetNode.id}）】`,
      '（这是此前跨对话派发任务的回传结果；除非用户另行要求，无需再反向回复对方）',
      '',
      body,
    ].join('\n');
    // 若发起方正在忙，稍微等它空闲再送入，不打断当前对话
    const deadline = now() + 60000;
    while (!stopped && now() < deadline) {
      const live = await liveSessions();
      const ph = live.get(fromNode.id)?.phase || '';
      if (ph !== 'run' && ph !== 'ask') break;
      await sleep(Math.min(2000, pollMs * 2));
    }
    if (stopped) return false;
    const ens = await chat.ensure(fromNode.id).catch(() => ({ ok: false }));
    if (!ens?.ok || ens.kind !== 'chat') return false;
    const sent = await chat.term('agent/send', { method: 'POST', id: fromNode.id, body: { text: msg } }).catch(() => null);
    return !!sent?.ok;
  }

  function watchBackground({ rec, fromNode, targetNode, tag, mark, startedAt }) {
    rec.callback = true;
    if (fromNode) { openJobs.set(tag, { tag, from: fromNode.id, to: targetNode.id, mark, startedAt, hops: rec.hops, agent: rec.agent }); void saveOpen(); }
    const job = (async () => {
      try {
        const res = await waitDone(targetNode.id, mark, startedAt, bgMaxMs);
        rec.doneAt = now();
        rec.status = res.done ? (res.ok ? 'done' : 'error') : 'timeout';
        rec.firstLine = firstLine(res.reply || res.error || '');
        if (fromNode && res.done) {
          rec.delivered = await deliverReply(fromNode, targetNode, tag, res).catch(() => false);
        }
        if (res.done) notify(`${targetNode.name} → ${fromNode ? fromNode.name : '完成'}`, rec.firstLine || '跨对话任务已完成');
      } finally {
        timers.delete(job);
        // 主服务正在退出的留着，起来接着等
        if (!stopped && openJobs.delete(tag)) void saveOpen();
      }
    })();
    timers.add(job);
  }

  // 主服务起来时：接着等上次派出去、还没回传的
  async function resume() {
    for (const x of (await readJson(openFile, [])) || []) {
      if (!x?.tag || openJobs.has(x.tag)) continue;
      const [fromNode, targetNode] = await Promise.all([x.from, x.to].map(id => resolveNode(id).catch(() => null)));
      if (!fromNode || !targetNode) continue;
      const rec = { tag: x.tag, from: x.from, to: x.to, toName: targetNode.name, agent: x.agent || '', hops: x.hops || 1, status: 'run', at: x.startedAt, doneAt: 0, firstLine: '', callback: true };
      remember(rec);
      watchBackground({ rec, fromNode, targetNode, tag: x.tag, mark: x.mark, startedAt: x.startedAt });
    }
    await saveOpen();
  }

  async function send({ from = '', to = '', text = '', wait = false, callback, timeoutSec = 180, force = false, hops = 0 } = {}) {
    const clean = String(text || '').trim().slice(0, MAX_TEXT);
    if (!clean) throw Object.assign(new Error('消息内容不能为空'), { status: 400 });
    const hopCount = Math.max(0, Number(hops) || 0);
    if (hopCount >= MAX_HOPS) throw Object.assign(new Error(`跨对话转发超过最大跳数（${MAX_HOPS}）`), { status: 400 });

    const target = await resolveNode(to);
    if (target.missing) throw Object.assign(new Error(`「${target.name}」目录不存在`), { status: 400 });
    const fromStr = String(from || '').trim();
    const fromNode = fromStr ? await resolveNode(fromStr).catch(() => null) : null;
    if (fromNode && fromNode.id === target.id) throw Object.assign(new Error('不能给自己发跨对话消息'), { status: 400 });
    // 发起方写错了编号还要回话：回话没处送，对方干完了这边一直等；不要回话的（callback: false）from 可以只是个落款
    if (fromStr && !fromNode && callback !== false && !wait) throw Object.assign(new Error(`没有找到发消息的对话「${fromStr}」：from 写这段对话自己的编号；不用回话就传 callback: false`), { status: 400 });

    // 先检查目标是否正停在等用户确认或正在忙
    const liveBefore = await liveSessions();
    const phaseBefore = liveBefore.get(target.id)?.phase || '';
    if (phaseBefore === 'ask') throw Object.assign(new Error(`「${target.name}」正在等用户确认，请稍后再发`), { status: 409 });
    if (phaseBefore === 'run' && !force) throw Object.assign(new Error(`「${target.name}」正在忙，请稍后再发（或传 force: true 排队送入）`), { status: 409 });

    // 叫醒目标对话（自动续接它的原会话，跨 Claude / Codex / Antigravity 通用）；唤醒期间立即标忙，消除冷启动空窗
    waking.add(target.id);
    let ens, sent;
    const tag = randomBytes(2).toString('hex');
    const fromLabel = fromNode ? fromNode.name : (fromStr || '猫窝');
    const fromTag = fromNode ? `（id: ${fromNode.id}）` : '';
    const mark = `【跨对话消息 #${tag} 来自「${fromLabel}」`;
    const prompt = [
      `${mark}${fromTag}】`,
      '对方通过 CatBox 跨对话接口发来协作请求：请直接按要求处理并给出清晰答复，不要反复追问确认；完成后第一行写一句话结论。',
      '',
      clean,
    ].join('\n');
    const startedAt = now();
    try {
      ens = await chat.ensure(target.id).catch(e => ({ ok: false, error: e.message }));
      if (!ens?.ok || ens.kind !== 'chat') {
        const msg = ens?.busy ? `「${target.name}」正开在外部 Claude 应用里，无法发入` : `无法唤醒「${target.name}」：${ens?.error || ens?.kind || ens?.status || ''}`.replace(/：$/, '');
        throw Object.assign(new Error(msg), { status: ens?.busy ? 409 : 502 });
      }
      sent = await chat.term('agent/send', { method: 'POST', id: target.id, body: { text: prompt } }).catch(() => null);
      if (!sent?.ok) throw Object.assign(new Error(`向「${target.name}」发送消息失败`), { status: 502 });
    } finally {
      waking.delete(target.id);
    }

    const liveAfter = await liveSessions();
    const agent = liveAfter.get(target.id)?.agent || '';
    const wantCallback = callback === undefined ? (!wait && !!fromNode) : (!!callback && !!fromNode);
    const rec = { tag, from: fromNode?.id || fromStr, to: target.id, toName: target.name, agent, hops: hopCount + 1, status: 'run', at: startedAt, doneAt: 0, firstLine: '', callback: false };
    remember(rec);

    if (!wait) {
      if (wantCallback) watchBackground({ rec, fromNode, targetNode: target, tag, mark, startedAt });
      return { ok: true, tag, id: target.id, name: target.name, agent, started: true, callback: wantCallback };
    }

    const maxMs = Math.max(1000, Math.min(waitMaxMs, (Number(timeoutSec) || 180) * 1000));
    const res = await waitDone(target.id, mark, startedAt, maxMs);
    rec.firstLine = firstLine(res.reply || res.error || '');
    if (res.done) {
      rec.doneAt = now();
      rec.status = res.ok ? 'done' : 'error';
      return { ok: res.ok, tag, id: target.id, name: target.name, agent, done: true, phase: res.phase, reply: res.reply, firstLine: rec.firstLine, ...(res.error ? { error: res.error } : {}) };
    }
    // 同步等待超时但目标仍在执行：若允许回传且有发起方，转入后台继续等并在完成后自动回传
    if (callback !== false && fromNode) watchBackground({ rec, fromNode, targetNode: target, tag, mark, startedAt });
    return { ok: true, tag, id: target.id, name: target.name, agent, done: false, pending: true, phase: res.phase, reply: res.reply, callback: callback !== false && !!fromNode };
  }

  async function handle({ req, url, send: reply, body }) {
    const p = url.pathname.replace(/^\/api\/talk(\/|$)/, '/api/chat$1');
    try {
      if (req.method === 'GET' && p === '/api/chat/list') { const chats = await list(); reply(200, { chats, talks: chats }); return true; }
      if (req.method === 'GET' && p === '/api/chat/read') {
        const got = await read(url.searchParams.get('id') || '', url.searchParams.get('limit') || 8);
        reply(200, got);
        return true;
      }
      // 对话页往上滑到顶：从对话自己目录的档案取 before 之前的一页（清空之前的不给）；more 说再往前还有没有
      if (req.method === 'GET' && p === '/api/chat/older') {
        const id = url.searchParams.get('id') || '';
        const before = Number(url.searchParams.get('before')) || 0;
        const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit')) || 50));
        const n = (await tree.nodes()).find(x => x.id === id);
        if (!n?.dir || n.missing || !before) { reply(200, { items: [], more: false }); return true; }
        const since = clearedOf((await talks.all())[id]);
        const got = await talkArchive.recent(id, { home: n.dir, since, before, limit: limit + 1 }).catch(() => []);
        const items = got.slice(-limit).map(x => (x?.k === 'ask' && !x.done ? { ...x, done: true } : x));
        reply(200, { items, more: got.length > limit });
        return true;
      }
      if (req.method === 'POST' && p === '/api/chat/send') {
        const j = await body();
        const out = await send({
          from: j.from,
          to: j.to,
          text: j.text,
          wait: !!j.wait,
          callback: 'callback' in j ? !!j.callback : undefined,
          timeoutSec: j.timeoutSec,
          force: !!j.force,
          hops: j.hops,
        });
        reply(200, out);
        return true;
      }
    } catch (e) {
      reply(e?.status || 400, { error: String(e?.message || e).slice(0, 240) });
      return true;
    }
    return false;
  }

  return { list, read, send, resume, handle, relays: () => history.slice(), isBusy: id => waking.has(id), stopAll: () => { stopped = true; } };
}
