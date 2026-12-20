// Token 用量库的 -wal 日志写回库后要截短，不能一直停在最大那次的大小
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { createTokens } from '../core/tokens.mjs';

test('Token 用量库：打开时把大的 -wal 截掉', async () => {
  const home = await mkdtemp(path.join(tmpdir(), 'catbox-wal-'));
  const file = path.join(home, 'catbox.sqlite3');
  try {
    const raw = new DatabaseSync(file);
    raw.exec('PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0; CREATE TABLE junk (x BLOB);');
    const ins = raw.prepare('INSERT INTO junk VALUES (randomblob(100000))');
    for (let i = 0; i < 100; i++) ins.run();
    assert.ok((await stat(`${file}-wal`)).size > 5e6, '先造一个大日志');
    // 连接一直开着（像服务一直在跑），日志不会自己缩回去
    const tokens = createTokens({ home, tree: { nodes: async () => [] }, talks: { all: async () => ({}) }, dbFile: file, claudeRoot: path.join(home, 'none'), codexRoot: path.join(home, 'none'), agyRoot: path.join(home, 'none'), codebuddyRoot: path.join(home, 'none'), gooseDb: path.join(home, 'none.db') });
    await tokens.summary().catch(() => {});
    const size = (await stat(`${file}-wal`).catch(() => ({ size: 0 }))).size;
    assert.ok(size <= 4194304, `日志应截到 4MB 内，实际 ${size}`);
    tokens.close(); raw.close();
  } finally { await rm(home, { recursive: true, force: true }); }
});

test('Token 用量库关了以后，后台还没跑完的扫描不会再把库打开', async () => {
  const home = await mkdtemp(path.join(tmpdir(), 'catbox-wal-'));
  const file = path.join(home, 'catbox.sqlite3');
  try {
    const tokens = createTokens({ home, tree: { nodes: async () => [] }, talks: { all: async () => ({}) }, dbFile: file, claudeRoot: path.join(home, 'none'), codexRoot: path.join(home, 'none'), agyRoot: path.join(home, 'none'), codebuddyRoot: path.join(home, 'none'), gooseDb: path.join(home, 'none.db') });
    await tokens.summary();
    tokens.close();
    await tokens.scan(true).catch(() => {});
    await new Promise(r => setTimeout(r, 50));
    // 在 Mac 上开着的库也删得掉，所以直接看它还开着没：关了以后另开一个连接能拿到排他锁
    const raw = new DatabaseSync(file);
    raw.exec('PRAGMA locking_mode = EXCLUSIVE; BEGIN EXCLUSIVE; COMMIT;');
    raw.close();
    await assert.rejects(Promise.resolve().then(() => tokens.scan(true)), /用量库已关/);
  } finally { await rm(home, { recursive: true, force: true }); }
});

test('Token 用量库坏了（不是库、写花了）：挪到一边留着、建新的照常用，报一次', async () => {
  const home = await mkdtemp(path.join(tmpdir(), 'catbox-wal-'));
  const file = path.join(home, 'catbox.sqlite3');
  try {
    await writeFile(file, 'garbage '.repeat(500));
    const told = [];
    const tokens = createTokens({ home, tree: { nodes: async () => [] }, talks: { all: async () => ({}) }, dbFile: file, claudeRoot: path.join(home, 'none'), codexRoot: path.join(home, 'none'), agyRoot: path.join(home, 'none'), codebuddyRoot: path.join(home, 'none'), gooseDb: path.join(home, 'none.db'), onCorrupt: x => told.push(x) });
    const sum = await tokens.summary();
    assert.ok(sum, '照常给统计');
    assert.equal(told.length, 1);
    const bad = (await readdir(home)).find(n => n.startsWith('catbox.sqlite3.bad-'));
    assert.ok(bad, '坏的那份留着');
    assert.match(await readFile(path.join(home, bad), 'utf8'), /^garbage/);
    tokens.close();
  } finally { await rm(home, { recursive: true, force: true }); }
});
