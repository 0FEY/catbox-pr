// 归档带走左栏标记：藏起来或置顶的对话归档后，新建一个同名的不一出来就被藏着、置顶；旧的恢复回来标记跟着回来；原处已有同名新对话时恢复不了，报错说清该怎么办。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCatbox } from '../server.mjs';

const plat = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('归档：隐藏、置顶跟着对话进归档、跟着恢复回来，不落到新建的同名对话头上', async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-marks-'));
  const home = path.join(top, 'home'), life = path.join(top, 'life');
  await mkdir(path.join(life, '.catbox'), { recursive: true });
  await writeFile(path.join(life, '.catbox', 'chat.json'), JSON.stringify({ id: 'life', name: '生活' }));
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, 'roots.json'), JSON.stringify([{ id: 'life', dir: life }]));
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}`;
  const post = async (p, body) => { const r = await fetch(base + p, { method: 'POST', headers: { 'X-Catbox': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
  const node = async id => (await (await fetch(base + '/api/tree')).json()).nodes.find(n => n.id === id);
  try {
    const a = await post('/api/tree/add', { parent: 'life', name: '旧的' }), b = await post('/api/tree/add', { parent: 'life', name: '顶着' });
    await post('/api/tree/hide', { id: a.id, on: true }); await post('/api/tree/pin', { id: b.id, on: true });
    assert.ok((await node(a.id)).hidden && (await node(b.id)).pinned);
    const ta = await post('/api/tree/remove', { id: a.id }), tb = await post('/api/tree/remove', { id: b.id });
    assert.deepEqual(JSON.parse(await readFile(path.join(home, 'hidden.json'), 'utf8')).ids, [], '归档了就不在隐藏名单上');
    assert.deepEqual(JSON.parse(await readFile(path.join(home, 'pins.json'), 'utf8')).ids, [], '归档了就不在置顶名单上');
    // 新建同名的：编号一样，但不沾旧的标记
    const a2 = await post('/api/tree/add', { parent: 'life', name: '旧的' });
    assert.equal(a2.id, a.id);
    assert.ok(!(await node(a2.id)).hidden, '新建的同名对话不被藏着');
    // 原处有了新的：恢复不了，说清楚
    const no = await post('/api/trash/restore', { tid: ta.tid });
    assert.equal(no.status, 400); assert.match(no.error, /归档后才能恢复/);
    // 置顶的那段恢复：置顶跟着回来
    assert.equal((await post('/api/trash/restore', { tid: tb.tid })).status, 200);
    assert.ok((await node(b.id)).pinned, '恢复回来还是置顶的');
    // 新的归档掉，旧的就能恢复，隐藏跟着回来
    await post('/api/tree/remove', { id: a2.id });
    assert.equal((await post('/api/trash/restore', { tid: ta.tid })).status, 200);
    assert.ok((await node(a.id)).hidden, '恢复回来还是藏着的');
  } finally {
    await new Promise(r => box.server.close(r)); await box.stop?.();
    await rm(top, { recursive: true, force: true });
  }
});

test('同时点：几段一起置顶、隐藏都记上；两边同时建同名的各得一段、各用各的目录', async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-same-time-'));
  const home = path.join(top, 'home'), life = path.join(top, 'life');
  await mkdir(path.join(life, '.catbox'), { recursive: true });
  await writeFile(path.join(life, '.catbox', 'chat.json'), JSON.stringify({ id: 'life', name: '生活' }));
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, 'roots.json'), JSON.stringify([{ id: 'life', dir: life }]));
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}`;
  const post = async (p, body) => { const r = await fetch(base + p, { method: 'POST', headers: { 'X-Catbox': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
  const nodes = async () => (await (await fetch(base + '/api/tree')).json()).nodes;
  try {
    const made = await Promise.all(['甲', '乙', '丙', '丁', '戊'].map(name => post('/api/tree/add', { parent: 'life', name })));
    await Promise.all(made.map(m => post('/api/tree/pin', { id: m.id, on: true })));
    await Promise.all(made.map(m => post('/api/tree/hide', { id: m.id, on: true })));
    const after = await nodes();
    assert.equal(after.filter(n => n.pinned).length, 5, '五段同时置顶都记上');
    assert.equal(after.filter(n => n.hidden).length, 5, '五段同时隐藏都记上');
    const twins = await Promise.all([1, 2, 3].map(() => post('/api/tree/add', { parent: 'life', name: '同时' })));
    assert.equal(new Set(twins.map(t => t.id)).size, 3, '三个编号各不相同');
    const dirs = (await nodes()).filter(n => twins.some(t => t.id === n.id)).map(n => n.dir);
    assert.equal(new Set(dirs).size, 3, '三段各用各的目录');
  } finally {
    await new Promise(r => box.server.close(r)); await box.stop?.();
    await rm(top, { recursive: true, force: true });
  }
});
