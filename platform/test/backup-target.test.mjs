// 备份存到哪（core/backup-target.mjs）：文件夹要选对；没选过时 Drive 授权了算 Drive；选了拍快照的挂上猫窝三条定时，改选别的就关掉
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { applyTarget, belongsToBackupRepo, checkFolder, repoOf, targetStatus } from '../core/backup-target.mjs';

const fakeSchedules = () => {
  const rows = [];
  return { rows, list: async () => rows, save: async (owner, t) => { const i = rows.findIndex(x => x.id === t.id); if (i < 0) rows.push({ owner, ...t }); else rows[i] = { owner, ...t }; } };
};

test('备份记录只显示当前仓库的记录，旧格式按选定时间兼容', () => {
  const at = '2026-01-01T00:00:00Z', ms = Date.parse(at);
  assert.equal(belongsToBackupRepo({ at, repository: 'A' }, 'A', ms + 1), true);
  assert.equal(belongsToBackupRepo({ at, repository: 'A' }, 'B', ms - 1), false);
  assert.equal(belongsToBackupRepo({ at, repository: 'A' }, '', ms - 1), false);
  assert.equal(belongsToBackupRepo({ at }, 'A', ms - 1), true);
  assert.equal(belongsToBackupRepo({ at }, 'A', ms + 1), false);
});

test('备份地方：文件夹选得不对的当场说', async () => {
  const top = mkdtempSync(path.join(tmpdir(), 'bk-target-'));
  const root = path.join(top, 'CatBox'), inside = path.join(root, 'chats'), file = path.join(top, 'f.txt'), ok = path.join(top, 'disk');
  mkdirSync(inside, { recursive: true }); mkdirSync(ok); writeFileSync(file, 'x');
  try {
    assert.equal(await checkFolder('', root), '要写完整的文件夹路径');
    assert.equal(await checkFolder('disk', root), '要写完整的文件夹路径');
    assert.equal(await checkFolder(path.join(top, 'nope'), root), '这个文件夹不存在');
    assert.equal(await checkFolder(file, root), '这不是文件夹');
    assert.equal(await checkFolder(inside, root), '不能选 CatBox 里面的文件夹');
    assert.equal(await checkFolder(root, root), '不能选 CatBox 里面的文件夹');
    assert.equal(await checkFolder(ok, root), '');
  } finally { rmSync(top, { recursive: true, force: true }); }
});

test('备份地方：没选过看 Drive 授权；选了拍快照的挂上三条定时，改选整机备份全关掉，原来的时间和命令不动', async () => {
  const top = mkdtempSync(path.join(tmpdir(), 'bk-target-'));
  const data = path.join(top, 'data'), disk = path.join(top, 'disk'), root = path.join(top, 'CatBox');
  mkdirSync(data); mkdirSync(disk); mkdirSync(root);
  const s = fakeSchedules();
  const base = { dataDir: data, root, schedules: s, catboxDir: path.join(root, 'chats', '猫窝'), platformDir: path.join(root, 'platform') };
  try {
    assert.deepEqual(await targetStatus({ dataDir: data, driveAuthorized: true }), { kind: 'drive', configured: true, repo: 'rclone:cbdrive:CatBox/snapshots' });
    assert.equal((await targetStatus({ dataDir: data, driveAuthorized: false })).configured, false);
    await applyTarget({ ...base, kind: 'timemachine' });
    assert.equal((s.rows).length, 0, '没挂过的不新建一堆关着的');
    await applyTarget({ ...base, kind: 'folder', folder: disk });
    let got = s.rows;
    assert.deepEqual(got.map(t => [t.id, t.off]), [['hourly-snapshot', false], ['daily-snapshot-prune', false], ['monthly-restore-drill', false]]);
    assert.equal(got[0].command, 'node "../../platform/bin/snapshot.mjs" backup');
    assert.equal(repoOf(await targetStatus({ dataDir: data })), path.join(disk, 'catbox-snapshots'));
    got[0].when = '0 * * * *';
    await applyTarget({ ...base, kind: 'timemachine' });
    got = s.rows;
    assert.ok(got.every(t => t.off));
    assert.equal(got[0].when, '0 * * * *', '用户改过的时间留着');
    assert.equal((await targetStatus({ dataDir: data, driveAuthorized: true })).kind, 'timemachine', '选过就不再按 Drive 授权猜');
    await assert.rejects(applyTarget({ ...base, kind: 'cloud' }), /不认得/);
  } finally { rmSync(top, { recursive: true, force: true }); }
});

test('备份文件夹写 ~/ 开头的：换成用户主目录下的，不是根目录下的', async () => {
  const { expandHome } = await import('../core/backup-target.mjs');
  const { homedir } = await import('node:os');
  assert.equal(expandHome('~/备份'), path.join(homedir(), '备份'));
  assert.equal(expandHome(' ~ '), homedir());
  assert.equal(expandHome('/Volumes/盘/~x'), '/Volumes/盘/~x');
  assert.notEqual(await checkFolder('~', '/nonexistent-root'), '要写完整的文件夹路径');
});

test('备份地方：自定义 chats 目录或运行数据目录在代码根之外时，同样拦住不能选进去', async () => {
  const top = mkdtempSync(path.join(tmpdir(), 'bk-custom-'));
  const root = path.join(top, 'code'), chats = path.join(top, 'custom-chats'), catbox = path.join(chats, '猫窝'), data = path.join(top, 'custom-home'), sub = path.join(chats, 'sub'), ok = path.join(top, 'ext');
  mkdirSync(catbox, { recursive: true }); mkdirSync(data, { recursive: true }); mkdirSync(sub, { recursive: true }); mkdirSync(ok, { recursive: true }); mkdirSync(root, { recursive: true });
  const s = fakeSchedules();
  const base = { dataDir: data, root, extraRoots: [chats], schedules: s, catboxDir: catbox, platformDir: path.join(root, 'platform') };
  try {
    await assert.rejects(applyTarget({ ...base, kind: 'folder', folder: chats }), /不能选 CatBox 里面的文件夹/);
    await assert.rejects(applyTarget({ ...base, kind: 'folder', folder: sub }), /不能选 CatBox 里面的文件夹/);
    await assert.rejects(applyTarget({ ...base, kind: 'folder', folder: data }), /不能选 CatBox 里面的文件夹/);
    await applyTarget({ ...base, kind: 'folder', folder: ok });
    assert.equal(repoOf(await targetStatus({ dataDir: data })), path.join(ok, 'catbox-snapshots'));
  } finally { rmSync(top, { recursive: true, force: true }); }
});
