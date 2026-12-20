// 事件不能成风暴：只读接口不发事件（页面收到事件会重新来取，取数据又发事件就成死循环）；
// 万一哪里还是循环了，同一种事件 1 秒超过 STORM 次就合成每秒一次、记一条日志。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEvents, STORM } from '../core/events.mjs';
import { createCatbox } from '../server.mjs';

const plat = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('事件风暴：1 秒超过上限的合成每秒一次，最后那份照送，只记一条日志', async () => {
  const storms = [];
  const ev = createEvents({ onStorm: (topic, n) => storms.push([topic, n]) });
  const got = [];
  const res = { writeHead() {}, write(s) { const m = /event: (\w+)\ndata: (.*)\n/.exec(s); if (m) got.push([m[1], JSON.parse(m[2]).n]); } };
  const req = new http.IncomingMessage(null); req.method = 'GET';
  ev.handle({ req, res, url: new URL('http://x/api/events') });
  for (let n = 1; n <= 200; n++) ev.emit('loop', { n });
  ev.emit('calm', { n: 1 });
  assert.ok(got.filter(([t]) => t === 'loop').length <= STORM, `风暴里只送出前 ${STORM} 次`);
  assert.deepEqual(storms.map(([t]) => t), ['loop'], '只记一条');
  assert.deepEqual(got.filter(([t]) => t === 'calm'), [['calm', 1]], '别的事件照常');
  await new Promise(r => setTimeout(r, 1100));
  assert.deepEqual(got.at(-1), ['loop', 200], '合成的那一次送的是最后那份');
  // 平常的量（1 秒几次）一条不少
  const ev2 = createEvents({ onStorm: () => assert.fail('不该算风暴') });
  const got2 = [];
  ev2.handle({ req, res: { writeHead() {}, write(s) { if (s.startsWith('event:')) got2.push(s); } }, url: new URL('http://x/api/events') });
  for (let i = 0; i < 5; i++) ev2.emit('todos');
  assert.equal(got2.length, 5);
});

test('只读接口不发事件：连着 /api/events 挨个取一遍，一条事件都不该来', async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-readonly-'));
  const home = path.join(top, 'home'), dir = path.join(top, 'chat');
  await mkdir(path.join(dir, '.catbox'), { recursive: true });
  await writeFile(path.join(dir, '.catbox', 'chat.json'), JSON.stringify({ id: 'x', name: '测试' }));
  await writeFile(path.join(dir, '.catbox', 'schedules.json'), JSON.stringify([{ id: 'a', name: '每天', when: '0 4 * * *', command: 'true' }]));
  await writeFile(path.join(dir, '.catbox', 'todos.json'), JSON.stringify({ items: [{ id: 't1', text: '一件事', status: 'open' }] }));
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, 'roots.json'), JSON.stringify([{ id: 'x', dir }]));
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}`;
  const ac = new AbortController(), seen = [];
  try {
    const es = await fetch(`${base}/api/events`, { signal: ac.signal });
    // commits 只来自盯着真仓库 .git 的监听（读接口发不出它）：别的对话这时在仓库里提交就会来，不算
    void (async () => { const dec = new TextDecoder(); try { for await (const c of es.body) for (const m of dec.decode(c).matchAll(/event: (\S+)/g)) if (m[1] !== 'commits') seen.push(m[1]); } catch { /* 关了 */ } })();
    await new Promise(r => setTimeout(r, 100));
    const reads = ['/api/tree', '/api/ping', '/api/devices', '/api/devices/web', '/api/schedules?id=catbox', '/api/schedules?id=x', '/api/dev?id=x', '/api/dev?id=catbox', '/api/procs?id=x', '/api/chat/list', '/api/chat/waiting?id=x', '/api/dev/backup-local', '/api/cluster?id=catbox', '/api/templates', '/api/theme'];
    for (let round = 0; round < 3; round++) for (const u of reads) await fetch(base + u).then(r => r.arrayBuffer()).catch(() => null);
    await new Promise(r => setTimeout(r, 300));
    assert.deepEqual(seen, [], `只读接口发了事件：${seen.join('、')}`);
  } finally {
    ac.abort();
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
