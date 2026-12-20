// 执行待办（标「进行中」、发不出去回滚）写回待办文件时，留着刚删掉、还能撤销的那几条
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCatbox } from '../server.mjs';

const plat = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('执行待办：写回时不丢「已删除 · 撤销」那几条', async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-todo-run-'));
  const home = path.join(top, 'runtime'), nest = path.join(top, 'chats', '猫窝'), file = path.join(nest, '.catbox', 'todos.json');
  await mkdir(home, { recursive: true });
  await mkdir(path.join(nest, '.catbox'), { recursive: true });
  const removed = [{ id: 't_gone', text: '扫地', status: 'todo', done: false, images: [], at: Date.now(), removedAt: Date.now(), index: 1 }];
  await writeFile(file, JSON.stringify({ items: [{ id: 't_a', text: '浇花', status: 'todo', done: false, images: [], at: Date.now() }], removed }));
  const box = createCatbox({ home, selfDir: plat, catboxDir: nest, agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  try {
    const r = await fetch(`http://127.0.0.1:${box.server.address().port}/api/dev/todos/run`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Catbox': '1' }, body: JSON.stringify({ id: 'catbox', itemIds: ['t_a'] }) });
    await r.text();
    const book = JSON.parse(await readFile(file, 'utf8'));
    assert.deepEqual(book.items.map(x => x.id), ['t_a']);
    assert.deepEqual((book.removed || []).map(x => x.id), ['t_gone'], '刚删的还能撤销');
  } finally {
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
