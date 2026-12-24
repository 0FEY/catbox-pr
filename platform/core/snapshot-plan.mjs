// 每小时快照（restic，增量去重）备什么、不备什么、留多久。
// 这是唯一的 Drive 备份，备的是不可再生的个人数据。默认整个 CatBox 根目录都备，只排除能再生的：
//   tools/（按 tool.json 重装）、runtime/（只属于这台机器：钥匙、登录态、配对设备、会话编号、日志、缓存）、工作树、依赖和缓存、
//   视频原片（Google Photos 有）、各对话的 .local/（依赖、工具、模型、本机备份、构建产物；里面不可再生的由模板用 backup.keep 声明，见 keepCopies）、
//   目录里放了 .catbox-nobackup 的（比如原仓库就在 GitHub 上的旧版资料）。代码在 GitHub，快照里带着只是顺手。
// 另外带上三家 Agent 的设置和记忆（不带登录钥匙、不带会话记录：会话记录平台档案里有）。
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { lstat, readdir } from 'node:fs/promises';
import path from 'node:path';

export const NO_BACKUP_MARK = '.catbox-nobackup';
export const VIDEO_EXTS = ['mp4', 'mov', 'm4v', 'mkv', 'webm', 'avi', 'mts', 'm2ts', 'mxf', 'braw', '3gp'];
// 用户目录下的 Agent 设置与记忆（相对 ~）；* 只在一层里展开
export const AGENT_FILES = [
  '.claude.json', '.claude/commands', '.claude/dev-mods', '.claude/scheduled-tasks', '.claude/projects/*/memory',
  '.codex/config.toml', '.codex/AGENTS.md', '.codex/rules', '.codex/memories', '.codex/automations',
  '.gemini/settings.json', '.gemini/GEMINI.md', '.gemini/projects.json', '.gemini/trustedFolders.json',
];
// 留多久：两天内每小时一张，一个月内每天一张，三个月内每周一张，再往前每月一张永久保留
export const KEEP = { hourly: 48, daily: 30, weekly: 12, monthly: 'unlimited' };

const expand = (base, rel, exists = existsSync, list = readdirSync) => {
  const parts = rel.split('/'), star = parts.indexOf('*');
  if (star < 0) return exists(path.join(base, rel)) ? [path.join(base, rel)] : [];
  const head = path.join(base, ...parts.slice(0, star));
  let names = [];
  try { names = list(head); } catch { return []; }
  return names.flatMap(n => expand(head, [n, ...parts.slice(star + 1)].join('/'), exists, list));
};

// 登记在 roots.json 里、目录落在 CatBox 根目录外面的对话：跟着一起进快照、一起拷 backup.keep（已在根目录里的不重复）
export function externalRootDirs(root, dataDir = path.join(path.resolve(root), 'chats', '.catbox'), exists = existsSync) {
  const absRoot = path.resolve(root);
  const inside = (parent, child) => {
    const rel = path.relative(parent, child);
    return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
  };
  let list = [];
  try { list = JSON.parse(readFileSync(path.join(dataDir, 'roots.json'), 'utf8')); } catch { return []; }
  if (!Array.isArray(list)) return [];
  const raw = [];
  for (const x of list) {
    const d = typeof x?.dir === 'string' && x.dir.trim();
    if (!d) continue;
    const abs = path.isAbsolute(d) ? path.resolve(d) : path.resolve(absRoot, d);
    if (!inside(absRoot, abs) && exists(abs) && !exists(path.join(abs, NO_BACKUP_MARK))) raw.push(abs);
  }
  const uniq = [...new Set(raw)].sort((a, b) => a.length - b.length);
  const out = [];
  for (const d of uniq) if (!out.some(p => inside(p, d))) out.push(d);
  return out;
}

// 要备的路径（绝对路径）：根目录 + 根外对话目录 + 用户目录下在的 Agent 文件
export function snapshotPaths({ root, home, dataDir = path.join(path.resolve(root), 'chats', '.catbox'), exists = existsSync, list = readdirSync }) {
  return [path.resolve(root), ...externalRootDirs(root, dataDir, exists), ...AGENT_FILES.flatMap(rel => expand(home, rel, exists, list))];
}

// 快照按名字排除的（依赖、缓存、日志、临时文件、视频原片）；对话目录起名时要躲开，不然整段对话都不备份
const SKIP_NAMES = ['node_modules', 'venv', '.venv', 'site-packages', '__pycache__', '.cache', '.local', '.DS_Store', '*.log', '*.tmp'];
export const backupSkipsName = name => {
  const n = String(name || '');
  return SKIP_NAMES.some(p => (p.startsWith('*.') ? n.endsWith(p.slice(1)) : n === p)) || VIDEO_EXTS.some(e => n.toLowerCase().endsWith(`.${e}`));
};

// 交给 restic backup 的排除参数
export function excludeArgs(root) {
  root = path.resolve(root);
  return [
    ...['tools', 'runtime', '.worktrees'].flatMap(d => ['--exclude', path.join(root, d)]),
    ...SKIP_NAMES.flatMap(p => ['--exclude', p]),
    ...VIDEO_EXTS.flatMap(e => ['--iexclude', `*.${e}`]),
    '--exclude-if-present', NO_BACKUP_MARK, '--exclude-caches',
  ];
}

export const keepArgs = (k = KEEP) => ['--keep-hourly', String(k.hourly), '--keep-daily', String(k.daily), '--keep-weekly', String(k.weekly), '--keep-monthly', String(k.monthly)];

// 备份占用的历史点：一周内的都留，更早的每天只留当天最后一笔，最多留五年
export function thinHistory(points, now = Date.now()) {
  const week = now - 7 * 86400e3, keep = now - 5 * 366 * 86400e3, byDay = new Map(), recent = [];
  for (const p of [...points].filter(p => p && +new Date(p.at) > keep).sort((a, b) => +new Date(a.at) - +new Date(b.at))) {
    if (+new Date(p.at) >= week) recent.push(p); else byDay.set(String(p.at).slice(0, 10), p);
  }
  return [...byDay.values(), ...recent];
}

// 「回到某个时间」：取那个时间以前最近的一张；at 不给就是最新一张
export function pickSnapshot(list, at = null) {
  const t = at == null ? Infinity : +new Date(at);
  return [...list].filter(s => +new Date(s.time) <= t).sort((a, b) => +new Date(b.time) - +new Date(a.time))[0] || null;
}

// 对话声明的相对路径展开（支持单段通配符 *，如 trip/*/attachments）
export function expandRel(baseDir, pattern) {
  let cur = [''];
  for (const seg of String(pattern || '').split('/').filter(Boolean)) {
    const next = [];
    for (const rel of cur) {
      if (seg === '*') {
        let list = [];
        try { list = readdirSync(path.join(baseDir, rel), { withFileTypes: true }); } catch { continue; }
        for (const e of list) if (!e.name.startsWith('.')) next.push(rel ? `${rel}/${e.name}` : e.name);
      } else {
        const p = rel ? `${rel}/${seg}` : seg;
        if (existsSync(path.join(baseDir, p))) next.push(p);
      }
    }
    cur = next;
  }
  return cur;
}

const SKIP_DIR = new Set(['node_modules', '.git', '.venv', 'venv', '__pycache__', '.cache', '.local', '.worktrees']);
// 一项（文件或目录）多大：依赖、缓存、.local 不算，软链不跟
export async function sizeOf(from) {
  const walk = async p => {
    const st = await lstat(p).catch(() => null);
    if (!st || st.isSymbolicLink()) return 0;
    if (!st.isDirectory()) return st.size;
    if (SKIP_DIR.has(path.basename(p))) return 0;
    const names = await readdir(p).catch(() => []);
    if (names.includes(NO_BACKUP_MARK)) return 0;
    let sum = 0;
    for (const name of names) sum += await walk(path.join(p, name));
    return sum;
  };
  return walk(from);
}

const readJson = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
// 找带 .catbox/chat.json 的对话目录（不进 .local、依赖、隐藏目录）
export function chatDirs(chatsDir, depth = 8) {
  const out = [];
  const walk = (dir, d) => {
    if (d > depth) return;
    if (existsSync(path.join(dir, NO_BACKUP_MARK))) return;
    if (existsSync(path.join(dir, '.catbox', 'chat.json'))) out.push(dir);
    let list = [];
    try { list = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of list) if (e.isDirectory() && !e.name.startsWith('.') && !SKIP_DIR.has(e.name)) walk(path.join(dir, e.name), d + 1);
  };
  walk(chatsDir, 0);
  return out;
}

const SQLITE = /\.(sqlite3?|db)$/i;
export const keepPath = rel => rel.split('/').map(s => s === '.local' ? 'local' : s).join('/');
// 每张快照前：把对话 .local/ 等不备份的地方里声明为不可再生的（模板 template.json 或对话 chat.json 的 backup.keep，路径相对对话目录）
// 拷进对话的 .catbox/keep/<原相对路径，.local 写成 local>（路径里带 .local 会被快照的排除规则一起排掉），随快照一起备；SQLite 用 VACUUM INTO 拍一份一致的（正在写的库直接拷会坏）。每次整份重做，不再声明的自然没了。
// 回：[{ dir, rel }] 拷了哪些；没声明的对话不留 .catbox/keep。
export async function keepCopies({ chatsDir, templatesDir, root = path.dirname(path.resolve(chatsDir)), dataDir = path.join(chatsDir, '.catbox') }) {
  const done = [];
  const { DatabaseSync } = await import('node:sqlite');
  // 归档里的对话（个人数据目录 archived/、改名前的 trash/）和根外对话也算：.local 要留的照样进快照
  const archived = ['archived', 'trash'].flatMap(n => chatDirs(path.join(chatsDir, '.catbox', n)));
  const external = externalRootDirs(root, dataDir).flatMap(d => chatDirs(d));
  for (const dir of [...new Set([...chatDirs(chatsDir), ...archived, ...external])]) {
    const chat = readJson(path.join(dir, '.catbox', 'chat.json')) || {};
    const tpl = chat.template ? readJson(path.join(templatesDir, String(chat.template), 'template.json')) || {} : {};
    const keep = [...(tpl.backup?.keep || []), ...(chat.backup?.keep || [])].filter(x => typeof x === 'string' && x && !x.includes('\\') && !path.isAbsolute(x) && !x.split(/[\\/]/).includes('..'));
    const out = path.join(dir, '.catbox', 'keep');
    rmSync(out, { recursive: true, force: true });
    let realDir; try { realDir = realpathSync(dir); } catch { continue; }
    for (const rel of keep.flatMap(k => expandRel(dir, k))) {
      const src = path.join(dir, rel), dest = path.join(out, keepPath(rel));
      let st, realSrc; try { st = lstatSync(src); realSrc = realpathSync(src); } catch { continue; }
      if (st.isSymbolicLink() || (realSrc !== realDir && !realSrc.startsWith(realDir + path.sep))) continue;
      mkdirSync(path.dirname(dest), { recursive: true });
      if (st.isFile() && SQLITE.test(rel)) {
        const db = new DatabaseSync(src, { readOnly: true });
        try { db.exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`); } finally { db.close(); }
      } else cpSync(src, dest, { recursive: true, filter: f => !/(^|[\\/])(node_modules|\.git)$/.test(f) && !/-(wal|shm)$/.test(f) });
      done.push({ dir, rel });
    }
  }
  return done;
}

// 恢复以后：各对话 .catbox/keep/ 里的拷回原处（keepPath 的反过来：快照里没有同名的 local 目录时，local 就是原来的 .local）；原处已经有的不覆盖
export function restoreKeeps(baseDir, depth = 24) {
  const done = [];
  const walk = (d, n) => {
    let list; try { list = readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      if (!e.isDirectory() || e.name === 'node_modules' || e.name === '.git') continue;
      const p = path.join(d, e.name);
      if (e.name === 'keep' && path.basename(d) === '.catbox') back(path.dirname(d), p);
      else if (n < depth) walk(p, n + 1);
    }
  };
  const back = (chatDir, keepDir) => {
    for (const e of readdirSync(keepDir, { withFileTypes: true })) {
      const rel = (e.name === 'local' && !existsSync(path.join(chatDir, 'local'))) ? '.local' : e.name;
      const src = path.join(keepDir, e.name), dest = path.join(chatDir, rel);
      cpSync(src, dest, { recursive: true, force: false, errorOnExist: false });
      done.push(path.relative(baseDir, dest));
    }
  };
  walk(baseDir, 0);
  return done;
}
