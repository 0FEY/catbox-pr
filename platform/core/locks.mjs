// 独享资源的锁：一次只能一段对话用的东西（本机主浏览器 chrome、Windows 实机 windows、USB 手机、模拟器……）。
// 要用先拿锁、用完放，有人占着就排队、先来先轮；同时需要多个资源时必须一次性全部申请（原子全拿或全不拿，申请不到一个都不锁，并拒绝持锁再申防死锁）。
// 拿锁的进程没了平台自动放，排队的那头不再来问了（进程没了、或隔 staleMs 没再问）就从队里去掉。
// 改动装机、重启这类动作由脚本自己拿锁（bin/lock.mjs、lib/lock-client.mjs），不靠 Agent 记。锁只记在内存：主服务重启就全清，拿锁的那头重新拿。
//   GET  /api/locks                                          → { locks: [{ name, holder, queue }], resources: [...] }（resources 由 server 给的 resources() 列）
//   POST /api/locks/take { name|names, chat, what, pid, ticket?, wait? } → 全拿到 { ok: true, ticket, names }；没拿到等最多 wait 毫秒（≤ 25 秒），回 { ok: false, ticket, names, holder, holders, ahead }
//   POST /api/locks/give { name|names, ticket } 放锁；{ name, force: true } 是用户在「资源」页强制放开占着的
import { randomBytes } from 'node:crypto';

const NAME = /^[\w.:@-]{1,80}$/;
const aliveDefault = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; } };

function parseNames({ name, names } = {}) {
  const raw = Array.isArray(names) ? names : String(name || '').split(',');
  const out = [...new Set(raw.map(x => String(x || '').trim()).filter(Boolean))].sort();
  if (!out.length || out.some(n => !NAME.test(n))) throw new Error('资源名不对');
  return out;
}

export function createLocks({ alive = aliveDefault, now = Date.now, onChange = null, staleMs = 60e3, tickMs = 2000, every = (fn, ms) => setInterval(fn, ms), stop = clearInterval, later = setTimeout, cancel = clearTimeout, resources = async () => [] } = {}) {
  const holders = new Map();    // name → entry（一次锁多个资源时，这些资源指向同一 entry）
  let queue = [];               // 全局 FIFO 等待队列：[{ ticket, names, chat, what, pid, at, seen }]
  const wakers = new Set();     // 等着的 take 请求：有变化就叫醒它们再看一眼
  let ticker = null;
  const changed = () => { for (const w of [...wakers]) w(); onChange?.(); };
  const live = e => !!e && (!e.pid || alive(e.pid));
  const releaseTicket = ticket => {
    let hit = false;
    for (const [n, h] of [...holders]) if (h.ticket === ticket) { holders.delete(n); hit = true; }
    return hit;
  };
  const view = e => ({ chat: e.chat, what: e.what, pid: e.pid, since: e.since || e.at, ...(e.names.length > 1 ? { names: [...e.names] } : {}) });

  // 理一遍：占着的人没了就整票放、排队里不来问的去掉、按 FIFO 扫描能一次性全拿的原子授予（拿不全一个都不锁）
  function settle() {
    let moved = false;
    const deadTickets = new Set();
    for (const h of holders.values()) if (!live(h)) deadTickets.add(h.ticket);
    for (const t of deadTickets) moved = releaseTicket(t) || moved;
    const before = queue.length;
    queue = queue.filter(e => live(e) && now() - e.seen <= staleMs);
    if (queue.length !== before) moved = true;
    const rest = [];
    for (const e of queue) {
      if (e.names.every(n => !holders.has(n))) {
        const entry = { ...e, since: now() };
        for (const n of e.names) holders.set(n, entry);
        moved = true;
      } else rest.push(e);
    }
    queue = rest;
    if (!holders.size && !queue.length && ticker) { stop(ticker); ticker = null; }
    return moved;
  }
  function tick() { if (settle()) changed(); }
  const arm = () => { if (!ticker && (holders.size || queue.length)) { ticker = every(tick, tickMs); ticker?.unref?.(); } };

  function ask(req = {}) {
    const names = parseNames(req);
    const chat = String(req.chat || '').slice(0, 120);
    const what = String(req.what || '').slice(0, 120);
    const pid = Number(req.pid) || 0;
    let ticket = String(req.ticket || '');
    let moved = settle();
    if (ticket && names.every(n => holders.get(n)?.ticket === ticket)) {
      if (moved) changed();
      return state(names, ticket);
    }
    const mine = ticket && queue.find(e => e.ticket === ticket);
    if (mine) {
      mine.seen = now();
    } else {
      // 防死锁：同一进程（同对话）已持有其他资源锁时，禁止持锁再申，必须一次性全部申请
      if (pid > 0 && [...holders.values()].some(h => h.pid === pid && h.chat === chat)) {
        if (moved) changed();
        throw new Error('已持有其他资源锁，请一次性同时申请全部所需资源以防死锁');
      }
      ticket = randomBytes(8).toString('hex');
      queue.push({ ticket, names, chat, what, pid, at: now(), seen: now() });
      moved = true;
    }
    if (settle() || moved) changed();
    arm();
    return state(names, ticket);
  }
  function state(names, ticket) {
    if (names.every(n => holders.get(n)?.ticket === ticket)) return { ok: true, ticket, names: [...names] };
    const busy = {};
    for (const n of names) { const h = holders.get(n); if (h) busy[n] = view(h); }
    const holder = Object.values(busy)[0] || null;
    const idx = queue.findIndex(e => e.ticket === ticket);
    let before = 0;
    if (idx > 0) {
      for (let i = 0; i < idx; i++) if (queue[i].names.some(n => names.includes(n))) before++;
    }
    return { ok: false, ticket, names: [...names], holder, holders: busy, ahead: idx < 0 ? 0 : before + (holder ? 1 : 0) };
  }

  // 拿锁：没轮到就等着，有变化或到 wait 毫秒回一次
  async function take(req) {
    let st = ask(req);
    const wait = Math.max(0, Math.min(25000, Number(req.wait) || 0));
    if (st.ok || !wait) return st;
    await new Promise(resolve => {
      let timer = null;
      const done = () => { wakers.delete(check); cancel(timer); resolve(); };
      const check = () => { st = state(st.names, st.ticket); if (st.ok) done(); };
      wakers.add(check);
      timer = later(done, wait);
    });
    return st.ok ? st : ask({ ...req, names: st.names, ticket: st.ticket });
  }
  function give({ name, names, ticket = '', force = false } = {}) {
    let touched = false;
    if (ticket) {
      touched = releaseTicket(ticket) || touched;
      const before = queue.length;
      queue = queue.filter(e => e.ticket !== ticket);
      if (queue.length !== before) touched = true;
    }
    if (force) {
      const target = Array.isArray(names) ? names : name ? String(name).split(',').map(s => s.trim()).filter(Boolean) : [];
      const toDrop = new Set();
      for (const n of target) { const h = holders.get(n); if (h) toDrop.add(h.ticket); }
      for (const t of toDrop) touched = releaseTicket(t) || touched;
    }
    if (settle() || touched) changed();
    return { ok: true };
  }
  function list() {
    const all = new Set(holders.keys());
    for (const e of queue) for (const n of e.names) all.add(n);
    return [...all].map(name => ({
      name,
      holder: holders.get(name) ? view(holders.get(name)) : null,
      queue: queue.filter(e => e.names.includes(name)).map(view),
    }));
  }
  // 在排队等资源的对话（左栏算后台忙、任务里列「在等资源」）：[{ chat, name, holder }]
  function waits() {
    return queue.filter(e => e.chat).map(e => {
      const h = e.names.map(n => holders.get(n)).find(Boolean);
      return { chat: e.chat, name: e.names.join(', '), holder: h ? view(h) : null };
    });
  }
  function close() { if (ticker) { stop(ticker); ticker = null; } for (const w of [...wakers]) w(); }

  async function handle({ req, url, send, body }) {
    if (!url.pathname.startsWith('/api/locks')) return false;
    const answer = async job => { try { send(200, (await job()) || {}); } catch (e) { send(400, { error: String(e.message || e).slice(0, 200) }); } return true; };
    if (req.method === 'GET' && url.pathname === '/api/locks') return answer(async () => ({ locks: list(), resources: await resources().catch(() => []) }));
    if (req.method === 'POST' && url.pathname === '/api/locks/take') return answer(async () => take(await body()));
    if (req.method === 'POST' && url.pathname === '/api/locks/give') return answer(async () => give(await body()));
    return false;
  }
  return { take, give, list, waits, tick, close, handle };
}
