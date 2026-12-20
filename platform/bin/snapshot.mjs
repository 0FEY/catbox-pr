#!/usr/bin/env node
// 每小时快照：整个 CatBox（除了能重装、有副本的）加三家 Agent 的设置和记忆，用 restic 增量去重存到 Google Drive CatBox/snapshots/，
// 能回到任意一张快照的时间点（两天内每小时、一个月内每天、三个月内每周、再往前每月）。备什么、留多久见 core/snapshot-plan.mjs。
//
//   snapshot.mjs backup                              拍一张（每小时，定时任务）
//   snapshot.mjs prune                               按保留规则删旧的、回收空间（每天）
//   snapshot.mjs drill                               恢复演练：抽查一部分数据，再挑一个目录恢复到临时目录核对（每月）
//   snapshot.mjs list                                列出所有快照
//   snapshot.mjs restore <目标目录> [--at "2026-12-16 14:00"] [路径…]   把那个时间以前最近一张（不写就是最新一张）恢复到目标目录
//
// 仓库密码固定写在这里、也写在 Drive 的说明里：这份备份防的是硬盘坏、误删、丢电脑，不防 Google 账号本身，
// 好处是换电脑只要 Google 账号就能恢复，不会因为忘了密码整份备份打不开。
// 测试或别处用：CATBOX_SNAPSHOT_REPO 指定仓库（比如本地目录），CATBOX_HOME 指定运行目录，CATBOX_USER_HOME 指定用户目录。
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync, readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { excludeArgs, keepArgs, keepCopies, pickSnapshot, restoreKeeps, snapshotPaths } from '../core/snapshot-plan.mjs';
import { findCommand, withPath } from '../lib/os.mjs';
import { readTarget, repoOf } from '../core/backup-target.mjs';

const self = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const root = path.resolve(process.env.CATBOX_ROOT || path.dirname(self));
const home = process.env.CATBOX_HOME || path.join(root, 'runtime');
const userHome = process.env.CATBOX_USER_HOME || homedir();
const normPath = p => { try { return realpathSync.native(p); } catch { return path.resolve(p); } };
const defaultRt = path.join(root, 'runtime');
// 存到哪：用户在「设置 › 备份与仓库」选的（个人数据目录的 backup.json，见 core/backup-target.mjs）；没选过就是 Drive
const dataDir = process.env.CATBOX_DATA || (normPath(home) !== normPath(defaultRt) ? home : path.join(root, 'chats', '.catbox'));
const target = (await readTarget(dataDir)) || { kind: 'drive' };
const REPO = process.env.CATBOX_SNAPSHOT_REPO || repoOf(target);
const PASSWORD = process.env.CATBOX_SNAPSHOT_PASSWORD || 'catbox';
const statusFile = path.join(home, 'snapshot-status.json');
const [op = 'backup', ...rest] = process.argv.slice(2);
if (op === '--help' || op === '-h' || op === 'help' || rest.includes('--help') || rest.includes('-h')) {
  console.log('用法：node platform/bin/snapshot.mjs [backup | prune | drill | list | restore <目标目录> | find <模式…> | scrub <模式…>]');
  process.exit(0);
}
if (!['backup', 'prune', 'drill', 'list', 'restore', 'find', 'scrub'].includes(op)) {
  console.error(`不认得「${op}」：backup / prune / drill / list / restore / find / scrub`);
  process.exit(2);
}

const fail = (msg, code = 1) => { console.error(msg); record(op, { ok: false, error: msg }); process.exit(code); };
function record(name, entry) {
  let all = {};
  try { all = JSON.parse(readFileSync(statusFile, 'utf8')); } catch { /* 第一次 */ }
  all[name] = { at: new Date().toISOString(), ...entry };
  try { writeFileSync(statusFile, `${JSON.stringify(all, null, 2)}\n`); } catch { /* 记不下不影响 */ }
}

const env = withPath(process.env);
const restic = findCommand('restic', env), rclone = findCommand('rclone', env);
if (!REPO) fail(target.kind === 'timemachine' ? '备份选的是整机备份（Time Machine 等），平台不拍快照' : '还没选备份存到哪：去「设置 › 连接 › 备份与仓库」选一个', 2);
if (!restic) fail('缺 restic：node platform/bin/tools.mjs ensure restic');
if (REPO.startsWith('rclone:') && !rclone) fail('缺 rclone：node platform/bin/tools.mjs ensure rclone');

// 连 Drive：用平台「设置 › 连接」里的 Google 授权，交给 rclone（只放进这个进程的环境变量，不落盘）
async function driveEnv() {
  if (!REPO.startsWith('rclone:cbdrive:')) return {};
  const { createGoogleAuth, GOOGLE_SCOPES } = await import('../core/google-auth.mjs');
  const g = createGoogleAuth({ dir: path.join(home, 'connections', 'google') });
  const c = await g.client(), need = GOOGLE_SCOPES.drive.urls;
  const t = (await g.tokens()).find(x => need.every(u => String(x.scope || '').split(/\s+/).includes(u)));
  const a = c && t ? await g.access(['drive']).catch(() => null) : null;
  if (!a) fail('Drive 没授权（或授权失效）：快照没拍，去「设置 › 连接」重新授权 Google', 2);
  return {
    RCLONE_CONFIG_CBDRIVE_TYPE: 'drive', RCLONE_CONFIG_CBDRIVE_SCOPE: 'drive',
    RCLONE_CONFIG_CBDRIVE_CLIENT_ID: c.id, RCLONE_CONFIG_CBDRIVE_CLIENT_SECRET: c.secret,
    RCLONE_CONFIG_CBDRIVE_TOKEN: JSON.stringify({ access_token: a.access_token, token_type: 'Bearer', refresh_token: t.refresh_token, expiry: new Date(a.expires_at).toISOString() }),
  };
}
const runEnv = { ...env, ...(await driveEnv()), RESTIC_PASSWORD: PASSWORD, RESTIC_REPOSITORY: REPO, RESTIC_CACHE_DIR: path.join(home, 'cache', 'restic') };
const opts = rclone ? ['-o', `rclone.program=${rclone}`] : [];
const r = (args, { json = false, quiet = false, again = null } = {}) => {
  // again：上一回已经跑过、失败了的结果，直接拿它报错，不再跑一遍
  const p = again || spawnSync(restic, [...opts, ...args, ...(json ? ['--json'] : [])], { env: runEnv, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (p.status !== 0 && !quiet) fail(`restic ${args[0]} 出错了：${(p.stderr || p.stdout || '').trim().split('\n').slice(-3).join(' / ').slice(0, 400)}`);
  return p;
};
const lines = s => String(s || '').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const mb = n => `${(Number(n || 0) / 1048576).toFixed(1)} MB`;
const snapshots = () => JSON.parse(r(['snapshots'], { json: true }).stdout || '[]');
// 拍快照、清理的进程被半路收掉（重启、退出 CatBox）会在仓库里留一把锁，之后要独占的清理一直拿不到锁。
// 动手前先清掉死锁：restic unlock 只删过期的（半小时没续、或本机上那个进程已经没了），正在跑的不碰
const RETRY = process.env.CATBOX_SNAPSHOT_RETRY_LOCK || '1h';
const unlockStale = () => {
  const p = r(['unlock'], { quiet: true });
  if (p.status !== 0) console.error(`清死锁没成功：${(p.stderr || p.stdout || '').trim().split('\n').slice(-2).join(' / ').slice(0, 300)}`);
  return p;
};
// 要独占的（forget --prune、rewrite）等锁时撞上的是过期的锁（开头清的时候主人还活着、等着等着死了，或者头一回没清掉）：
// 再清一次死锁、重试一次；别的错照常报
const STALE_LOCK = /command can be used to remove stale locks/;
const rLocked = args => {
  const p = r(args, { quiet: true });
  if (p.status === 0) return p;
  if (!STALE_LOCK.test(p.stderr || '')) return r(args, { again: p });
  console.error('撞上了过期的锁：再清一次死锁，重试一次');
  unlockStale();
  return r(args);
};
const ensureRepo = () => { if (r(['cat', 'config'], { quiet: true }).status !== 0) { r(['init']); console.log(`新建了快照仓库：${REPO}`); } };

if (op === 'backup') {
  ensureRepo();
  unlockStale();
  await keepCopies({ chatsDir: process.env.CATBOX_CHATS || path.join(root, 'chats'), templatesDir: process.env.CATBOX_TEMPLATES || path.join(root, 'templates') });
  const paths = snapshotPaths({ root, home: userHome });
  const p = r(['backup', '--retry-lock', RETRY, '--host', 'catbox', '--tag', 'catbox', ...excludeArgs(root), ...paths], { json: true });
  const s = lines(p.stdout).find(x => x.message_type === 'summary') || {};
  const summary = `拍了快照 ${String(s.snapshot_id || '').slice(0, 8)}：${s.total_files_processed ?? '?'} 个文件，新的 ${s.files_new ?? 0}、改了 ${s.files_changed ?? 0}，上传 ${mb(s.data_added_packed ?? s.data_added)}`;
  record('backup', { ok: true, summary, id: s.snapshot_id || '' });
  console.log(summary);
} else if (op === 'prune') {
  ensureRepo();
  unlockStale();
  rLocked(['forget', '--retry-lock', RETRY, '--group-by', 'host', '--prune', ...keepArgs()]);
  const summary = `按保留规则清理完了，还剩 ${snapshots().length} 张快照`;
  record('prune', { ok: true, summary });
  console.log(summary);
} else if (op === 'drill') {
  // 抽查二十分之一的数据块（每次换一批），再把猫窝的个人数据从最新一张里恢复出来，和快照里记的文件数、大小对一遍
  r(['check', '--read-data-subset', `${1 + new Date().getMonth() % 20}/20`]);
  const last = pickSnapshot(snapshots());
  if (!last) fail('恢复演练：仓库里还没有快照');
  const normRest = p => String(p || '').replace(/^([A-Za-z]):/, '/$1').replace(/\\/g, '/').replace(/\/+$/, '');
  const want = [path.join(root, 'chats', '猫窝', '.catbox'), root].find(p => last.paths.some(x => normRest(p).startsWith(normRest(x))) && existsSync(p)) || last.paths[0];
  const wantPosix = normRest(want);
  const listed = lines(r(['ls', '--long', '--recursive', last.id, want], { json: true }).stdout).filter(x => x.type === 'file' && (normRest(x.path) === wantPosix || normRest(x.path).startsWith(`${wantPosix}/`)));
  if (!listed.length) fail(`恢复演练：快照里找不到 ${want} 下的文件`);   // 不在下面的 try 里：直接 throw 会带堆栈退出、也不记进 snapshot-status.json
  const tmp = mkdtempSync(path.join(tmpdir(), 'catbox-drill-'));
  try {
    r(['restore', last.id, '--target', tmp, '--include', want]);
    let n = 0, size = 0;
    const walk = d => { for (const e of readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (e.isFile()) { n++; size += statSync(f).size; } } };
    const got = path.join(tmp, ...wantPosix.split('/').filter(Boolean));
    if (existsSync(got)) walk(got);
    const wantSize = listed.reduce((a, x) => a + (x.size || 0), 0);
    if (n !== listed.length || size !== wantSize) throw new Error(`恢复演练对不上：快照里 ${listed.length} 个文件 ${mb(wantSize)}，恢复出来 ${n} 个 ${mb(size)}`);
    const summary = `恢复演练通过：抽查了一部分数据块，从 ${last.time.slice(0, 16).replace('T', ' ')} 那张恢复出 ${n} 个文件（${mb(size)}），和快照里记的一致`;
    record('drill', { ok: true, summary });
    console.log(summary);
  } catch (e) {
    rmSync(tmp, { recursive: true, force: true });
    fail(e.message || String(e));
  } finally { rmSync(tmp, { recursive: true, force: true }); }
} else if (op === 'list') {
  for (const s of snapshots()) console.log(`${s.short_id}  ${new Date(s.time).toLocaleString('zh-CN', { hour12: false })}  ${s.paths.length} 个路径`);
} else if (op === 'restore') {
  const atI = rest.indexOf('--at'), at = atI >= 0 ? rest[atI + 1] : null;
  const args = rest.filter((_, i) => i !== atI && i !== atI + 1 || atI < 0);
  const [target, ...only] = args;
  if (!target) fail('用法：snapshot.mjs restore <目标目录> [--at "YYYY-MM-DD HH:mm"] [路径…]');
  const s = pickSnapshot(snapshots(), at ? at.replace(' ', 'T') : null);
  if (!s) fail(at ? `${at} 以前没有快照` : '仓库里还没有快照');
  r(['restore', s.id, '--target', path.resolve(target), ...only.flatMap(p => ['--include', path.resolve(p)])]);
  for (const p of restoreKeeps(path.resolve(target))) console.log(`拷回 ${p}`);
  console.log(`恢复好了：${new Date(s.time).toLocaleString('zh-CN', { hour12: false })} 那张（${s.short_id}）→ ${path.resolve(target)}（里面按原来的绝对路径摆）`);
} else if (op === 'find') {
  // 历史快照里有没有这类文件：snapshot.mjs find <文件名模式>…（restic 的通配，如 '*.key' 'drive-token.json'）
  if (!rest.length) fail('用法：snapshot.mjs find <文件名模式>…');
  const hits = new Map();
  for (const g of JSON.parse(r(['find', '--json', ...rest]).stdout || '[]')) for (const m of g.matches || []) hits.set(m.path, (hits.get(m.path) || 0) + 1);
  for (const [p, n] of [...hits].sort()) console.log(`${p}\t在 ${n} 张快照里`);
  console.log(`共 ${hits.size} 个路径`);
} else if (op === 'scrub') {
  // 从所有快照里剔掉一类文件（钥匙这类本不该备的）：snapshot.mjs scrub <排除模式>…，改写后删掉旧快照并清理，删了就找不回
  if (!rest.length) fail('用法：snapshot.mjs scrub <排除模式>…');
  unlockStale();
  rLocked(['rewrite', '--forget', '--retry-lock', RETRY, ...rest.flatMap(p => ['--exclude', p])]);
  r(['prune', '--retry-lock', RETRY]);
  const summary = `从所有快照里剔掉了：${rest.join('、')}；还剩 ${snapshots().length} 张快照`;
  record('scrub', { ok: true, summary });
  console.log(summary);
} else fail(`不认得「${op}」：backup / prune / drill / list / restore / find / scrub`);
