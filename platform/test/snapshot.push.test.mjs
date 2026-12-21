// 每小时快照：默认整个根目录都备，能重装的、有副本的（视频原片）、Agent 的登录钥匙不备；能回到某个时间点；恢复演练能跑通
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pickSnapshot, snapshotPaths } from '../core/snapshot-plan.mjs';
import { findCommand, processRows, withPath } from '../lib/os.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const hasRestic = !!findCommand('restic', withPath(process.env));

test('快照：回到某个时间取那之前最近的一张', () => {
  const list = [{ id: 'a', time: '2026-12-16T10:00:00Z' }, { id: 'b', time: '2026-12-16T11:00:00Z' }, { id: 'c', time: '2026-12-16T12:00:00Z' }];
  assert.equal(pickSnapshot(list).id, 'c');
  assert.equal(pickSnapshot(list, '2026-12-16T11:30:00Z').id, 'b');
  assert.equal(pickSnapshot(list, '2026-12-16T09:00:00Z'), null);
});

test('快照：Agent 只带设置和记忆，不带登录钥匙和会话记录', () => {
  const home = mkdtempSync(path.join(tmpdir(), 'snap-home-'));
  try {
    for (const f of ['.claude/projects/p1/memory/a.md', '.claude/projects/p1/s.jsonl', '.claude/projects/p2/x.jsonl', '.codex/config.toml', '.codex/auth.json', '.gemini/oauth_creds.json', '.gemini/settings.json']) {
      mkdirSync(path.dirname(path.join(home, f)), { recursive: true }); writeFileSync(path.join(home, f), 'x');
    }
    assert.deepEqual(snapshotPaths({ root: '/r', home }), [path.resolve('/r'), ...['.claude/projects/p1/memory', '.codex/config.toml', '.gemini/settings.json'].map(f => path.join(home, f))]);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test('快照：拍、改、再拍，能回到改之前；视频、依赖、tools、runtime、标了不备的都不进；恢复演练通过', { skip: hasRestic ? false : '没装 restic' }, async () => {
  const top = mkdtempSync(path.join(tmpdir(), 'snap-'));
  const root = path.join(top, 'CatBox'), home = path.join(root, 'runtime'), user = path.join(top, 'user'), repo = path.join(top, 'repo');
  const put = (f, s = 'x') => { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, s); };
  put(path.join(root, 'chats/猫窝/AGENTS.md'), '第一版');
  put(path.join(root, 'chats/猫窝/.catbox/history/2026-12/talk.jsonl'), '{}'); // 演练要连子目录一起核对
  put(path.join(root, 'chats/cupcat/videos/a/project/edit.json'), '{"cuts":1}');
  put(path.join(root, 'chats/cupcat/videos/a/sources/raw.MOV'), 'video');
  put(path.join(root, 'chats/cupcat/.local/tool/node_modules/x.js'));
  put(path.join(root, 'chats/cupcat/.local/fx/venv/lib/big.so'));
  put(path.join(root, 'chats/小游戏/旧版/.catbox-nobackup'), '');
  put(path.join(root, 'chats/小游戏/旧版/game.js'));
  put(path.join(root, 'tools/model/weights.bin'));
  put(path.join(root, 'runtime/catbox.sqlite3'));
  put(path.join(user, '.claude/projects/p/memory/m.md'), '记忆');
  put(path.join(user, '.codex/auth.json'), '钥匙');
  const env = { ...process.env, CATBOX_ROOT: root, CATBOX_HOME: home, CATBOX_USER_HOME: user, CATBOX_SNAPSHOT_REPO: repo };
  const run = (...a) => spawnSync(process.execPath, [path.join(here, '..', 'bin', 'snapshot.mjs'), ...a], { env, encoding: 'utf8', timeout: 120e3 });
  try {
    let p = run('backup');
    assert.equal(p.status, 0, p.stderr);
    assert.match(p.stdout, /拍了快照/);
    // 「回到改之前」：拿第一张自己记的时间当 --at（第二张一定比它晚：拍完第一张才开始改、再拍）
    const restic = findCommand('restic', withPath(process.env));
    const between = JSON.parse(spawnSync(restic, ['snapshots', '--json', '--no-lock', '--no-cache'], { env: { ...process.env, RESTIC_REPOSITORY: repo, RESTIC_PASSWORD: 'catbox' }, encoding: 'utf8' }).stdout)[0].time;
    writeFileSync(path.join(root, 'chats/猫窝/AGENTS.md'), '第二版');
    assert.equal(run('backup').status, 0);
    // 回到改之前
    const back = path.join(top, 'back');
    p = run('restore', back, '--at', between);
    assert.equal(p.status, 0, p.stderr);
    const at = f => path.join(back, root, f);
    assert.equal(readFileSync(at('chats/猫窝/AGENTS.md'), 'utf8'), '第一版');
    assert.ok(existsSync(at('chats/cupcat/videos/a/project/edit.json')), '剪辑文件要备');
    for (const f of ['chats/cupcat/videos/a/sources/raw.MOV', 'chats/cupcat/.local/tool/node_modules/x.js', 'chats/cupcat/.local/fx/venv/lib/big.so', 'chats/小游戏/旧版/game.js', 'tools/model/weights.bin', 'runtime/catbox.sqlite3']) assert.equal(existsSync(at(f)), false, `${f} 不该备`);
    assert.equal(readFileSync(path.join(back, user, '.claude/projects/p/memory/m.md'), 'utf8'), '记忆');
    assert.equal(existsSync(path.join(back, user, '.codex/auth.json')), false, '登录钥匙不备');
    // 最新一张
    p = run('restore', path.join(top, 'now'));
    assert.equal(readFileSync(path.join(top, 'now', root, 'chats/猫窝/AGENTS.md'), 'utf8'), '第二版');
    // 清理和演练
    assert.equal(run('prune').status, 0);
    p = run('drill');
    assert.equal(p.status, 0, p.stderr);
    assert.match(p.stdout, /恢复演练通过/);
    assert.equal(JSON.parse(readFileSync(path.join(home, 'snapshot-status.json'), 'utf8')).drill.ok, true);
  } finally { rmSync(top, { recursive: true, force: true }); }
});

test('快照：恢复演练时快照里那一块一个文件都没有，照样记成演练失败（不带堆栈崩掉）', { skip: hasRestic ? false : '没装 restic' }, () => {
  const top = mkdtempSync(path.join(tmpdir(), 'snap-'));
  const root = path.join(top, 'CatBox'), home = path.join(root, 'runtime'), user = path.join(top, 'user'), repo = path.join(top, 'repo');
  mkdirSync(path.join(root, 'chats/猫窝/.catbox'), { recursive: true });   // 演练要核对的这块是空的
  mkdirSync(user, { recursive: true });
  writeFileSync(path.join(root, 'chats/猫窝/AGENTS.md'), 'x');
  const env = { ...process.env, CATBOX_ROOT: root, CATBOX_HOME: home, CATBOX_USER_HOME: user, CATBOX_SNAPSHOT_REPO: repo };
  const run = (...a) => spawnSync(process.execPath, [path.join(here, '..', 'bin', 'snapshot.mjs'), ...a], { env, encoding: 'utf8', timeout: 120e3 });
  try {
    assert.equal(run('backup').status, 0);
    const p = run('drill');
    assert.equal(p.status, 1, p.stderr);
    assert.match(p.stderr, /快照里找不到/);
    assert.doesNotMatch(p.stderr, /\n\s+at /, '不带堆栈');
    const st = JSON.parse(readFileSync(path.join(home, 'snapshot-status.json'), 'utf8')).drill;
    assert.equal(st.ok, false);
    assert.match(st.error, /快照里找不到/);
  } finally { rmSync(top, { recursive: true, force: true }); }
});

test('快照：find 查出历史里的钥匙，scrub 从所有快照里剔掉，别的文件照在', { skip: hasRestic ? false : '没装 restic' }, async () => {
  const top = mkdtempSync(path.join(tmpdir(), 'snap-scrub-'));
  const root = path.join(top, 'CatBox'), home = path.join(root, 'runtime'), user = path.join(top, 'user'), repo = path.join(top, 'repo');
  const put = (f, s = 'x') => { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, s); };
  put(path.join(root, 'chats/a/.catbox/todos.json'), '上下文');
  put(path.join(root, 'chats/a/old/drive-token.json'), '钥匙');
  put(path.join(root, 'chats/a/old/push/live.key'), '推流码');
  put(path.join(root, 'chats/a/.catbox/chat.json'), JSON.stringify({ id: 'a', backup: { keep: ['.local/works.txt'] } }));
  put(path.join(root, 'chats/a/.local/works.txt'), '作品库');
  put(path.join(root, 'chats/a/.local/deps.txt'), '依赖');
  mkdirSync(user, { recursive: true });
  const env = { ...process.env, CATBOX_ROOT: root, CATBOX_HOME: home, CATBOX_USER_HOME: user, CATBOX_SNAPSHOT_REPO: repo };
  const run = (...a) => spawnSync(process.execPath, [path.join(here, '..', 'bin', 'snapshot.mjs'), ...a], { env, encoding: 'utf8', timeout: 120e3 });
  try {
    assert.equal(run('backup').status, 0);
    writeFileSync(path.join(root, 'chats/a/.catbox/todos.json'), '第二版');
    assert.equal(run('backup').status, 0);
    let p = run('find', 'works.txt', 'deps.txt');
    assert.match(p.stdout, /\/chats\/a\/\.catbox\/keep\/local\/works\.txt\t在 2 张快照里/, 'keep 拷贝真进了快照');
    assert.match(p.stdout, /共 1 个路径/, '.local 本身不进快照');
    p = run('find', '*-token.json', '*.key');
    assert.equal(p.status, 0, p.stderr);
    assert.match(p.stdout, /drive-token\.json\t在 2 张快照里/);
    assert.match(p.stdout, /live\.key/);
    p = run('scrub', '*-token.json', '*.key');
    assert.equal(p.status, 0, p.stderr);
    assert.match(p.stdout, /还剩 2 张快照/);
    assert.match(run('find', '*-token.json', '*.key').stdout, /共 0 个路径/);
    p = run('restore', path.join(top, 'back'));
    assert.equal(readFileSync(path.join(top, 'back', root, 'chats/a/.catbox/todos.json'), 'utf8'), '第二版');
    assert.equal(existsSync(path.join(top, 'back', root, 'chats/a/old/drive-token.json')), false);
  } finally { rmSync(top, { recursive: true, force: true }); }
});

test('快照存到设置里选的地方：选文件夹就建在它下面的 catbox-snapshots/；选整机备份或还没选就不拍、退出码 2', { skip: hasRestic ? false : '没装 restic' }, async () => {
  const top = mkdtempSync(path.join(tmpdir(), 'snap-target-'));
  const root = path.join(top, 'CatBox'), home = path.join(root, 'runtime'), data = path.join(top, 'data'), user = path.join(top, 'user'), disk = path.join(top, 'disk');
  for (const d of [path.join(root, 'chats/a/.catbox'), data, user, disk, home]) mkdirSync(d, { recursive: true });
  writeFileSync(path.join(root, 'chats/a/.catbox/todos.json'), '上下文');
  const env = { ...process.env, CATBOX_ROOT: root, CATBOX_HOME: home, CATBOX_USER_HOME: user, CATBOX_DATA: data };
  delete env.CATBOX_SNAPSHOT_REPO;
  const run = (...a) => spawnSync(process.execPath, [path.join(here, '..', 'bin', 'snapshot.mjs'), ...a], { env, encoding: 'utf8', timeout: 120e3 });
  try {
    writeFileSync(path.join(data, 'backup.json'), JSON.stringify({ kind: 'folder', folder: disk }));
    let p = run('backup');
    assert.equal(p.status, 0, p.stderr);
    assert.ok(existsSync(path.join(disk, 'catbox-snapshots', 'config')), '仓库建在选的文件夹里');
    writeFileSync(path.join(data, 'backup.json'), JSON.stringify({ kind: 'timemachine' }));
    p = run('backup');
    assert.equal(p.status, 2);
    assert.match(p.stderr, /整机备份/);
    writeFileSync(path.join(data, 'backup.json'), JSON.stringify({ kind: 'none' }));
    p = run('backup');
    assert.equal(p.status, 2);
    assert.match(p.stderr, /还没选备份存到哪/);
  } finally { rmSync(top, { recursive: true, force: true }); }
});

test('快照：进程被半路收掉留下的死锁不挡清理', { skip: hasRestic ? false : '没装 restic' }, async () => {
  const top = mkdtempSync(path.join(tmpdir(), 'snap-lock-'));
  const root = path.join(top, 'CatBox'), home = path.join(root, 'runtime'), user = path.join(top, 'user'), repo = path.join(top, 'repo');
  mkdirSync(path.join(root, 'chats/a/.catbox'), { recursive: true }); writeFileSync(path.join(root, 'chats/a/.catbox/todos.json'), 'x');
  mkdirSync(user, { recursive: true });
  const env = { ...process.env, CATBOX_ROOT: root, CATBOX_HOME: home, CATBOX_USER_HOME: user, CATBOX_SNAPSHOT_REPO: repo, CATBOX_SNAPSHOT_RETRY_LOCK: '2s' };
  const run = (...a) => spawnSync(process.execPath, [path.join(here, '..', 'bin', 'snapshot.mjs'), ...a], { env, encoding: 'utf8', timeout: 120e3 });
  const restic = findCommand('restic', withPath(process.env));
  const renv = { ...process.env, RESTIC_REPOSITORY: repo, RESTIC_PASSWORD: 'catbox' };
  try {
    assert.equal(run('backup').status, 0);
    // 一个拿着锁的 restic 被 kill -9：等着读标准输入的 backup 一直拿着锁
    const { spawn } = await import('node:child_process');
    const held = spawn(restic, ['backup', '--stdin', '--stdin-filename', 'x'], { env: renv, stdio: ['pipe', 'ignore', 'ignore'] });
    const locks = () => spawnSync(restic, ['list', 'locks', '--no-lock'], { env: renv, encoding: 'utf8' }).stdout.trim();
    for (let i = 0; i < 50 && !locks(); i++) await new Promise(r => setTimeout(r, 200));
    assert.ok(locks(), '测试前提：仓库里有锁');
    held.kill('SIGKILL');
    await new Promise(r => held.once('exit', r));
    assert.ok(locks(), '进程没了锁还在');
    const p = run('prune');
    assert.equal(p.status, 0, p.stderr);
    assert.match(p.stdout, /清理完了/);
  } finally { rmSync(top, { recursive: true, force: true }); }
});

test('快照：清理开头锁的主人还活着、等锁时死了，留下的过期锁也不挡清理（再清一次重试）', { skip: hasRestic ? false : '没装 restic' }, async () => {
  const top = mkdtempSync(path.join(tmpdir(), 'snap-lock2-'));
  const root = path.join(top, 'CatBox'), home = path.join(root, 'runtime'), user = path.join(top, 'user'), repo = path.join(top, 'repo');
  mkdirSync(path.join(root, 'chats/a/.catbox'), { recursive: true }); writeFileSync(path.join(root, 'chats/a/.catbox/todos.json'), 'x');
  mkdirSync(user, { recursive: true });
  const env = { ...process.env, CATBOX_ROOT: root, CATBOX_HOME: home, CATBOX_USER_HOME: user, CATBOX_SNAPSHOT_REPO: repo, CATBOX_SNAPSHOT_RETRY_LOCK: '6s' };
  const { spawn } = await import('node:child_process');
  const restic = findCommand('restic', withPath(process.env));
  const renv = { ...process.env, RESTIC_REPOSITORY: repo, RESTIC_PASSWORD: 'catbox' };
  try {
    assert.equal(spawnSync(process.execPath, [path.join(here, '..', 'bin', 'snapshot.mjs'), 'backup'], { env, encoding: 'utf8', timeout: 120e3 }).status, 0);
    const held = spawn(restic, ['backup', '--stdin', '--stdin-filename', 'x'], { env: renv, stdio: ['pipe', 'ignore', 'ignore'] });
    const locks = () => spawnSync(restic, ['list', 'locks', '--no-lock'], { env: renv, encoding: 'utf8' }).stdout.trim();
    for (let i = 0; i < 50 && !locks(); i++) await new Promise(r => setTimeout(r, 200));
    assert.ok(locks(), '测试前提：仓库里有锁');
    // 清理开始时锁的主人还活着（开头清死锁清不掉它），等锁的时候被 kill -9
    const prune = spawn(process.execPath, [path.join(here, '..', 'bin', 'snapshot.mjs'), 'prune'], { env });
    let out = '', err = '';
    prune.stdout.on('data', d => { out += d; }); prune.stderr.on('data', d => { err += d; });
    // 清理开头先清死锁（锁主人活着，清不掉），然后起 restic forget 等锁：看到它起来了再杀锁的主人，就是「等锁时死了」
    for (const end = Date.now() + 30000; !(await processRows()).some(x => x.ppid === prune.pid && /\bforget\b/.test(x.cmd));) { if (Date.now() > end) assert.fail(`等不到：清理起 restic forget 等锁\n${err}`); await new Promise(r => setTimeout(r, 50)); }
    held.kill('SIGKILL');
    const code = await new Promise(r => prune.once('exit', r));
    assert.equal(code, 0, err);
    assert.match(out, /清理完了/);
    assert.match(err, /过期的锁/, '撞上过期锁时再清一次重试');
  } finally { rmSync(top, { recursive: true, force: true }); }
});
