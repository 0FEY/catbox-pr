// 写小文件：先写临时文件再改名；同一个文件同时写也不撞（临时文件名各不相同、排队，后写的落在最后），不留临时文件
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { readJson, renameRetry, writeJson } from '../lib/agent/jsonfile.mjs';

test('同一个文件同时写：不报错、后写的落在最后、不留临时文件', async () => {
  const d = await mkdtemp(path.join(tmpdir(), 'jsonfile-'));
  try {
    const f = path.join(d, 'sub', 'a.json');
    await Promise.all(Array.from({ length: 30 }, (_, i) => writeJson(f, { i, pad: 'x'.repeat(5000) }, { pretty: i % 2 === 0 })));
    assert.equal((await readJson(f)).i, 29);
    assert.deepEqual(await readdir(path.dirname(f)), ['a.json']);
  } finally { await rm(d, { recursive: true, force: true }); }
});

test('改名盖过去时目标被别的程序短暂占着（Windows 的 EPERM / EACCES / EBUSY）：隔一会儿重试成功；别的错、一直占着的照样报出来', async () => {
  const flaky = (codes) => { let n = 0; return async () => { const c = codes[n++]; if (c) throw Object.assign(new Error(c), { code: c }); return 'ok'; }; };
  const waits = [];
  const wait = async ms => { waits.push(ms); };
  assert.equal(await renameRetry('a', 'b', { doRename: flaky(['EPERM', 'EBUSY', 'EACCES']), wait }), 'ok');
  assert.equal(waits.length, 3, '占着的三次各等一下');
  await assert.rejects(renameRetry('a', 'b', { doRename: flaky(['ENOENT']), wait }), /ENOENT/, '别的错不重试');
  await assert.rejects(renameRetry('a', 'b', { tries: 3, doRename: flaky(['EPERM', 'EPERM', 'EPERM', 'EPERM']), wait }), /EPERM/, '一直占着：试完照样报');
});
