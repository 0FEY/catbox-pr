// 往项目服务、对话服务转大文件时，服务没读完就先回了话（拒收）：发的一方要很快收到结果，不能卡在半路；发的一方中途断开，服务那头也要跟着断。
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createSvcProxy } from '../lib/svc-proxy.mjs';
import { createTermProxy } from '../lib/term-proxy.mjs';

const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port)));
const shut = s => { s.closeAllConnections(); s.close(); };
// 一直发，发到 total 或断开
function push(port, path, total) {
  const chunk = Buffer.alloc(65536), out = { status: 0, over: null, req: null };
  out.over = new Promise(done => {
    const q = out.req = http.request({ host: '127.0.0.1', port, path, method: 'POST', headers: { 'Content-Length': total } }, r => { out.status = r.statusCode; r.resume(); });
    q.on('error', () => {}); q.on('close', done);
    let sent = 0;
    const go = () => { while (sent < total && !q.destroyed) { sent += chunk.length; if (!q.write(chunk)) return q.once('drain', go); } if (!q.destroyed) q.end(); };
    go();
  });
  return out;
}
const within = (p, ms, what) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(`等不到：${what}`)), ms); })]).finally(() => clearTimeout(t)); };

test('转发上传：服务先拒收，发的一方很快有结果；发的一方断开，服务那头也断开', async () => {
  let gone, came; const aborted = new Promise(r => { gone = r; }), arrived = new Promise(r => { came = r; });
  const up = http.createServer((q, r) => {
    if (q.url.includes('slow')) { came(); q.resume(); q.on('close', () => { if (!q.complete) gone(); }); return; }
    r.writeHead(403); r.end('{}');
  });
  const port = await listen(up);
  const svc = createSvcProxy({ allowedPorts: async () => new Set([port]) }), term = createTermProxy({ termInfo: async () => ({ port, token: 'x' }) });
  const front = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); void (u.pathname.startsWith('/term/') ? term : svc)(q, r, u); });
  const at = await listen(front);
  try {
    for (const p of [`/svc/${port}/up`, '/term/up']) {
      const one = push(at, p, 65536 * 16384);
      await within(one.over, 5000, `${p} 有结果`);
      assert.ok(one.status === 403 || one.status === 0, `${p} ${one.status}`);
    }
    const slow = push(at, `/svc/${port}/slow`, 65536 * 1048576);
    await within(arrived, 5000, '请求到了服务那头');
    slow.req.destroy();
    await within(aborted, 5000, '服务那头断开');
  } finally { shut(front); shut(up); }
});

test('服务回到一半断了：推送流、下载、网页都让对方马上知道，不一直挂着', async () => {
  const up = http.createServer((q, r) => {
    if (q.url.includes('sse')) { r.writeHead(200, { 'Content-Type': 'text/event-stream' }); r.write('data: 1\n\n'); }
    else if (q.url.includes('file')) { r.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': 1000 }); r.write('x'); }
    else { r.writeHead(200, { 'Content-Type': 'text/html' }); r.write('<html>'); }
    setImmediate(() => setImmediate(() => r.destroy()));
  });
  const port = await listen(up);
  const svc = createSvcProxy({ allowedPorts: async () => new Set([port]) }), term = createTermProxy({ termInfo: async () => ({ port, token: 'x' }) });
  const front = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); void (u.pathname.startsWith('/term/') ? term : svc)(q, r, u); });
  const at = await listen(front);
  const get = path => new Promise(done => { const q = http.get({ host: '127.0.0.1', port: at, path }, r => { r.resume(); r.on('close', () => done({ status: r.statusCode, whole: r.complete })); r.on('error', () => {}); }); q.on('error', () => done({ status: 0, whole: false })); });
  try {
    for (const p of ['/term/sse', `/svc/${port}/sse`, `/svc/${port}/file`, '/term/file']) assert.equal((await within(get(p), 5000, p)).whole, false, p);
    assert.equal((await within(get(`/svc/${port}/page`), 5000, '网页')).status, 502);
  } finally { shut(front); shut(up); }
});

test('等端口名单的工夫对方走了：不再去连服务', async () => {
  let hits = 0, release, asked;
  const up = http.createServer((q, r) => r.end()), gate = new Promise(r => { release = r; }), asking = new Promise(r => { asked = r; });
  up.on('connection', () => { hits++; });
  const port = await listen(up);
  let left, over;
  const closed = new Promise(r => { left = r; }), handled = new Promise(r => { over = r; });
  const svc = createSvcProxy({ allowedPorts: async () => { asked(); await gate; return new Set([port]); } });
  const front = http.createServer((q, r) => { r.on('close', left); void svc(q, r, new URL(q.url, 'http://x')).then(over); });
  const at = await listen(front);
  try {
    const q = http.get({ host: '127.0.0.1', port: at, path: `/svc/${port}/x` });
    q.on('error', () => {});
    await asking; q.destroy(); await closed;
    release(); await handled;
    await new Promise(r => http.get({ host: '127.0.0.1', port }, x => { x.resume(); x.on('end', r); }));
    assert.equal(hits, 1, '只有测试自己那一次');
  } finally { shut(front); shut(up); }
});
