// 数据分层：个人数据从 runtime/ 搬到对话目录的 .catbox/；快照不带 runtime/ 和 .local/，.local 里声明要留的拷进 .catbox/keep/ 一起备。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { movePersonal } from '../core/personal.mjs';
import { excludeArgs, keepCopies, restoreKeeps, snapshotPaths } from '../core/snapshot-plan.mjs';

const put = (f, text = 'x') => { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, text); };

test('个人数据搬出 runtime、老名字改新名：对话清单、归档的对话（trash→archived）、没了的对话的聊天记录（archive→history）搬进 chats/.catbox；目标已有的不覆盖；钥匙和运行态留在 runtime', async () => {
  const top = mkdtempSync(path.join(tmpdir(), 'tiers-'));
  try {
    const home = path.join(top, 'runtime'), data = path.join(top, 'chats', '.catbox');
    put(path.join(home, 'roots.json'), '[{"id":"a"}]');
    put(path.join(home, 'trash', 'index.json'), '[{"tid":"k1"}]'); put(path.join(home, 'trash', 'k1', 'a.md'));
    put(path.join(home, 'archive', 'gone', '2026-01', 'talk.jsonl'));
    put(path.join(home, 'devices.json'), '{}'); put(path.join(home, 'connections', 'google', 'token.json'));
    put(path.join(data, 'archive', 'old', '2025-01', 'talk.jsonl'));
    put(path.join(data, 'trash', 'index.json'), '[{"tid":"k2"}]'); put(path.join(data, 'trash', 'k2', 'b.md'));
    const moved = await movePersonal(home, data, () => {});
    assert.ok(moved.includes('roots.json') && moved.length > 1, moved.join(','));
    assert.equal(readFileSync(path.join(data, 'roots.json'), 'utf8'), '[{"id":"a"}]');
    assert.ok(existsSync(path.join(data, 'archived', 'k1', 'a.md')) && existsSync(path.join(data, 'archived', 'k2', 'b.md')));
    assert.deepEqual(JSON.parse(readFileSync(path.join(data, 'archived', 'index.json'), 'utf8')).map(x => x.tid).sort(), ['k1', 'k2'], '两边的归档索引合在一起');
    assert.ok(existsSync(path.join(data, 'history', 'gone', '2026-01', 'talk.jsonl')) && existsSync(path.join(data, 'history', 'old')));
    for (const old of ['trash', 'archive']) assert.ok(!existsSync(path.join(data, old)) && !existsSync(path.join(home, old)), `老名字 ${old} 不留`);
    assert.ok(!existsSync(path.join(home, 'roots.json')));
    assert.ok(existsSync(path.join(home, 'devices.json')) && existsSync(path.join(home, 'connections', 'google', 'token.json')), '钥匙和运行态不动');
    assert.deepEqual(await movePersonal(home, data, () => {}), [], '再起一次什么都不搬');
  } finally { rmSync(top, { recursive: true, force: true }); }
});

test('试用版和测试（运行目录就是个人数据目录）也把老名字改成新名', async () => {
  const top = mkdtempSync(path.join(tmpdir(), 'tiers-same-'));
  try {
    put(path.join(top, 'trash', 'k1', 'a.md')); put(path.join(top, 'archive', 'x', '2026-01', 'talk.jsonl'));
    await movePersonal(top, top, () => {});
    assert.ok(existsSync(path.join(top, 'archived', 'k1', 'a.md')) && existsSync(path.join(top, 'history', 'x')));
    assert.ok(!existsSync(path.join(top, 'trash')) && !existsSync(path.join(top, 'archive')));
  } finally { rmSync(top, { recursive: true, force: true }); }
});

test('快照不带 runtime/ 和各对话的 .local/', () => {
  const args = excludeArgs('/x/CatBox');
  assert.ok(args.includes(path.join(path.resolve('/x/CatBox'), 'runtime')));
  const i = args.indexOf('.local');
  assert.ok(i > 0 && args[i - 1] === '--exclude');
});

test('.local 里声明不可再生的（模板和对话的 backup.keep）快照前拷进 .catbox/keep：SQLite 拍一致的一份，没声明的不拷，不再声明的旧拷贝清掉', async () => {
  const top = mkdtempSync(path.join(tmpdir(), 'tiers-keep-'));
  try {
    const chats = path.join(top, 'chats'), templates = path.join(top, 'templates');
    put(path.join(templates, 'demo', 'template.json'), JSON.stringify({ name: 'demo', backup: { keep: ['.local/data/app.sqlite3', '.local/notes/*'] } }));
    const a = path.join(chats, 'a'), b = path.join(chats, 'b');
    put(path.join(a, '.catbox', 'chat.json'), JSON.stringify({ id: 'a', template: 'demo', backup: { keep: ['.local/prefs.json'] } }));
    put(path.join(a, '.local', 'prefs.json'), '{"x":1}');
    put(path.join(a, '.local', 'notes', 'n1.md'), 'n1');
    put(path.join(a, '.local', 'deps', 'big.bin'), 'zzz');
    put(path.join(a, '.local', 'drive-token.json'), 'secret');
    const { DatabaseSync } = await import('node:sqlite');
    mkdirSync(path.join(a, '.local', 'data'), { recursive: true });
    const db = new DatabaseSync(path.join(a, '.local', 'data', 'app.sqlite3'));
    db.exec("PRAGMA journal_mode=WAL; CREATE TABLE t(v TEXT); INSERT INTO t VALUES ('还在 WAL 里')");
    put(path.join(b, '.catbox', 'chat.json'), JSON.stringify({ id: 'b' }));
    put(path.join(b, '.catbox', 'keep', 'stale.txt'), 'old');
    const done = await keepCopies({ chatsDir: chats, templatesDir: templates });
    db.close();
    assert.deepEqual(done.map(x => x.rel).sort(), ['.local/data/app.sqlite3', '.local/notes/n1.md', '.local/prefs.json']);
    const keep = path.join(a, '.catbox', 'keep');
    const copy = new DatabaseSync(path.join(keep, 'local', 'data', 'app.sqlite3'), { readOnly: true });
    assert.equal(copy.prepare('SELECT v FROM t').get().v, '还在 WAL 里', '写在 WAL 里还没合进主文件的也在');
    copy.close();
    assert.equal(readFileSync(path.join(keep, 'local', 'prefs.json'), 'utf8'), '{"x":1}');
    assert.ok(!existsSync(path.join(keep, 'local', 'deps')) && !existsSync(path.join(keep, 'local', 'drive-token.json')), '没声明的不拷');
    assert.ok(!existsSync(path.join(b, '.catbox', 'keep')), '没声明的对话不留旧拷贝');
  } finally { rmSync(top, { recursive: true, force: true }); }
});

test('个人数据放哪：start.mjs 把默认的 runtime/ 显式传进来也照样放 chats/.catbox/；试用版、测试指到别处才跟着 CATBOX_HOME；CATBOX_DATA 最优先', async () => {
  const { personalDir, defaultHome, defaultChats } = await import('../server.mjs');
  const keep = { home: process.env.CATBOX_HOME, data: process.env.CATBOX_DATA };
  const set = (k, v) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; };
  try {
    set('CATBOX_DATA', undefined);
    const chatsData = path.join(defaultChats(), '.catbox');
    set('CATBOX_HOME', undefined);
    assert.equal(personalDir(), chatsData, '没设');
    set('CATBOX_HOME', defaultHome());
    assert.equal(personalDir(), chatsData, 'start.mjs 显式传默认家目录');
    set('CATBOX_HOME', defaultHome() + path.sep);
    assert.equal(personalDir(), chatsData, '多个斜杠也认得');
    set('CATBOX_HOME', path.join(tmpdir(), 'staging-x'));
    assert.equal(personalDir(), path.join(tmpdir(), 'staging-x'), '试用版');
    set('CATBOX_DATA', path.join(tmpdir(), 'data-x'));
    assert.equal(personalDir(), path.join(tmpdir(), 'data-x'));
  } finally { set('CATBOX_HOME', keep.home); set('CATBOX_DATA', keep.data); }
});

test('恢复快照后 .catbox/keep 里的拷回原处：local 回到 .local，原处已有的不覆盖，真叫 local 的目录不动', () => {
  const base = mkdtempSync(path.join(tmpdir(), 'keep-back-'));
  try {
    const a = path.join(base, 'Users', 'x', 'chats', 'a'), b = path.join(a, 'b');
    mkdirSync(path.join(a, '.catbox', 'keep', 'local', 'db'), { recursive: true });
    writeFileSync(path.join(a, '.catbox', 'keep', 'local', 'db', 'one.sqlite'), 'snap');
    mkdirSync(path.join(b, '.catbox', 'keep', 'local'), { recursive: true });
    writeFileSync(path.join(b, '.catbox', 'keep', 'local', 'x.json'), 'snap');
    mkdirSync(path.join(b, '.local'), { recursive: true });
    writeFileSync(path.join(b, '.local', 'x.json'), 'mine');
    const c = path.join(base, 'c');
    mkdirSync(path.join(c, '.catbox', 'keep', 'local'), { recursive: true });
    mkdirSync(path.join(c, 'local'), { recursive: true });
    writeFileSync(path.join(c, '.catbox', 'keep', 'local', 'y.txt'), 'snap');
    restoreKeeps(base);
    assert.equal(readFileSync(path.join(a, '.local', 'db', 'one.sqlite'), 'utf8'), 'snap');
    assert.equal(readFileSync(path.join(b, '.local', 'x.json'), 'utf8'), 'mine');
    assert.equal(readFileSync(path.join(c, 'local', 'y.txt'), 'utf8'), 'snap');
    assert.equal(existsSync(path.join(c, '.local')), false);
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test('根外对话（roots.json 里落在 CatBox 根目录外的）一并进快照、一并拷 backup.keep；已在根目录里的不重复', async () => {
  const top = mkdtempSync(path.join(tmpdir(), 'tiers-ext-'));
  try {
    const root = path.join(top, 'CatBox'), chats = path.join(root, 'chats'), data = path.join(chats, '.catbox'), templates = path.join(root, 'templates');
    const inside = path.join(chats, 'in'), ext = path.join(top, 'outside-proj'), extChild = path.join(ext, 'sub'), missing = path.join(top, 'gone');
    put(path.join(inside, '.catbox', 'chat.json'), JSON.stringify({ id: 'in' }));
    put(path.join(ext, '.catbox', 'chat.json'), JSON.stringify({ id: 'ext', backup: { keep: ['.local/state.json'] } }));
    put(path.join(ext, '.local', 'state.json'), '{"ok":1}');
    put(path.join(extChild, '.catbox', 'chat.json'), JSON.stringify({ id: 'sub', backup: { keep: ['.local/c.json'] } }));
    put(path.join(extChild, '.local', 'c.json'), '{"c":2}');
    put(path.join(data, 'roots.json'), JSON.stringify([
      { id: 'in', dir: 'chats/in' },
      { id: 'ext', dir: ext },
      { id: 'ext-sub', dir: extChild },
      { id: 'missing', dir: missing },
    ]));
    const paths = snapshotPaths({ root, home: path.join(top, 'no-home'), dataDir: data });
    assert.deepEqual(paths, [path.resolve(root), path.resolve(ext)], '只带根目录和根外顶层目录（子目录、根目录里的、不存在的都不重复）');
    const done = await keepCopies({ chatsDir: chats, templatesDir: templates, root, dataDir: data });
    assert.deepEqual(done.map(x => `${path.basename(x.dir)}:${x.rel}`).sort(), ['outside-proj:.local/state.json', 'sub:.local/c.json']);
    assert.equal(readFileSync(path.join(ext, '.catbox', 'keep', 'local', 'state.json'), 'utf8'), '{"ok":1}');
    assert.equal(readFileSync(path.join(extChild, '.catbox', 'keep', 'local', 'c.json'), 'utf8'), '{"c":2}');
  } finally { rmSync(top, { recursive: true, force: true }); }
});
