// 平台级网页登录（core/connections.mjs 的 web 类连接）在外壳这边的手脚：登录态都在共享登录空间（WEB_PARTITION）里，主服务够不着，
// 外壳开一个只听本机的口子（随机端口 + 随机口令），起来后和以后每半分钟把它报给主服务（/api/connections/shell），主服务重启也能接上。
// 能做的：check 查登录 Cookie 在不在、过没过期；open 开登录窗（关掉或跳转后告诉主服务重查）；import 写入从主 Chrome 导入的 Cookie；fetch 带登录态发请求；clear 清掉这几个域名的登录（退出）。
import { BrowserWindow, session } from 'electron';
import { randomBytes } from 'node:crypto';
import http from 'node:http';
import { existsSync, renameSync } from 'node:fs';
import path from 'node:path';

export const WEB_PARTITION = 'persist:logins';
// 共享登录空间以前叫 persist:hive：起来前把旧目录挪成新名字，已登的平台不用重登
export function migrateWebPartition(userData) {
  const old = path.join(userData, 'Partitions', 'hive'), now = path.join(userData, 'Partitions', 'logins');
  try { if (existsSync(old) && !existsSync(now)) renameSync(old, now); } catch {}
}
const MAX_BODY = 5 * 1024 * 1024;
const underDomain = (host, d) => { const h = String(host || '').replace(/^\./, ''); return h === d || h.endsWith(`.${d}`); };

export function startWebLogins({ home, headless = false, log = () => {} }) {
  const token = randomBytes(24).toString('hex');
  const wins = new Map();
  const ses = p => session.fromPartition(p || WEB_PARTITION);
  const tell = path => fetch(`${home}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Catbox': '1' }, body: '{}', signal: AbortSignal.timeout(5000) }).catch(() => {});
  const ops = {
    async check({ partition, checks = [] }) {
      const results = {};
      for (const c of checks) {
        const got = await ses(partition).cookies.get({ url: c.url }).catch(() => []);
        const hit = got.find(k => (c.names || []).includes(k.name) && k.value && (!k.expirationDate || k.expirationDate * 1000 > Date.now()));
        results[c.id] = { ok: !!hit, expires: hit?.expirationDate ? Math.round(hit.expirationDate * 1000) : 0 };
      }
      return { results };
    },
    async open({ partition, url, title }) {
      const old = wins.get(url);
      if (old && !old.isDestroyed()) { old.show(); old.focus(); return { opened: true }; }
      const w = new BrowserWindow({ width: 1100, height: 820, title: title || '登录', show: !headless, webPreferences: { partition: partition || WEB_PARTITION } });
      wins.set(url, w);
      w.webContents.on('did-navigate', () => void tell('api/connections/changed'));
      w.on('closed', () => { wins.delete(url); void tell('api/connections/changed'); });
      void w.loadURL(url).catch(err => log('登录窗打不开', err));
      return { opened: true };
    },
    async fetch({ partition, url, method = 'GET', headers = {}, body }) {
      const r = await ses(partition).fetch(url, { method, headers, ...(body != null && !/^(GET|HEAD)$/i.test(method) ? { body } : {}) });
      const text = await r.text();
      return { status: r.status, headers: Object.fromEntries(r.headers), body: text.length > MAX_BODY ? text.slice(0, MAX_BODY) : text, truncated: text.length > MAX_BODY };
    },
    // 从主 Chrome 导入的登录 Cookie 写进登录空间（主服务已按连接的域名筛过）
    async import({ partition, cookies = [] }) {
      const s = ses(partition), SAME = { Strict: 'strict', Lax: 'lax', None: 'no_restriction' };
      let imported = 0, failed = 0;
      for (const c of cookies) {
        const host = String(c.domain || '').replace(/^\./, '');
        try {
          await s.cookies.set({ url: `https://${host}${c.path || '/'}`, name: c.name, value: c.value, ...(String(c.domain).startsWith('.') ? { domain: c.domain } : {}), path: c.path || '/', secure: !!c.secure, httpOnly: !!c.httpOnly, ...(c.expires > 0 ? { expirationDate: c.expires } : {}), sameSite: SAME[c.sameSite] || 'unspecified' });
          imported++;
        } catch { failed++; }
      }
      await s.cookies.flushStore().catch(() => {});
      return { imported, failed };
    },
    async clear({ partition, domains = [] }) {
      const s = ses(partition);
      let n = 0;
      for (const k of await s.cookies.get({})) {
        if (!domains.some(d => underDomain(k.domain, d))) continue;
        await s.cookies.remove(`http${k.secure ? 's' : ''}://${String(k.domain).replace(/^\./, '')}${k.path || '/'}`, k.name).catch(() => {});
        n++;
      }
      for (const d of domains) for (const origin of [`https://${d}`, `https://www.${d}`]) await s.clearStorageData({ origin, storages: ['localstorage', 'indexdb', 'serviceworkers', 'cachestorage'] }).catch(() => {});
      return { cleared: n };
    },
  };
  const server = http.createServer(async (req, res) => {
    const send = (code, j) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(j)); };
    if (req.method !== 'POST' || req.headers['x-catbox-shell'] !== token) return send(403, { error: '口令不对' });
    const op = ops[(req.url || '').replace(/^\//, '')];
    if (!op) return send(404, { error: '没有这个操作' });
    const chunks = []; let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > 1 << 20) return send(413, { error: '请求太大' });
      chunks.push(c);
    }
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return send(400, { error: '请求格式不正确' }); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
    try { send(200, await op(body)); }
    catch (err) { log('网页登录操作出错', err); send(500, { error: String(err?.message || err).slice(0, 300) }); }
  });
  server.listen(0, '127.0.0.1', () => {
    const report = () => fetch(`${home}api/connections/shell`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Catbox': '1' }, body: JSON.stringify({ port: server.address().port, token }), signal: AbortSignal.timeout(5000) }).catch(() => {});
    void report();
    setInterval(report, 30000).unref?.();
  });
  return { partition: WEB_PARTITION };
}
