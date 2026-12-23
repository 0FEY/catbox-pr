// 试用版、测试另起的一套不许落在正式版的数据上：数据目录、个人数据、对话目录、清单里每段对话，有一处在正式版的 runtime/ 或 chats/ 里就不让起（软链指过去的也算）。
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { catboxRoot } from './home.mjs';

// 还没建的目录：按已有的那一段解软链
export function real(p) {
  let at = path.resolve(p), rest = '';
  for (;;) {
    try { return path.join(realpathSync.native(at), rest); } catch { /* 还没有，往上找 */ }
    const up = path.dirname(at);
    if (up === at) return path.resolve(p);
    rest = path.join(path.basename(at), rest); at = up;
  }
}
const norm = p => (process.platform === 'linux' ? p : p.toLowerCase());   // Mac、Windows 的盘不分大小写
export const inside = (p, dir) => { const rel = path.relative(norm(real(dir)), norm(real(p))); return !rel || (!rel.startsWith('..') && !path.isAbsolute(rel)); };
export const prodDirs = plat => { const root = catboxRoot(plat); return root ? ['runtime', 'chats'].map(d => path.join(root, d)).filter(existsSync) : []; };

// 有问题的回一句话，没问题回 ''
export function leak({ prod, home, dataDir, chatsDir }) {
  const hit = p => p && prod.some(d => inside(p, d));
  for (const [what, p] of [['数据目录', home], ['个人数据目录', dataDir], ['对话目录', chatsDir]]) if (hit(p)) return `${what} ${p}`;
  let roots = [];
  try { roots = JSON.parse(readFileSync(path.join(dataDir, 'roots.json'), 'utf8')); } catch { return ''; }
  const root = prod[0] ? path.dirname(prod[0]) : '';
  for (const r of Array.isArray(roots) ? roots : []) { const dir = r?.dir && (path.isAbsolute(r.dir) ? r.dir : path.join(root, r.dir)); if (hit(dir)) return `对话「${r.id}」${dir}`; }
  return '';
}
export function assertIsolated(got) {
  const bad = leak(got);
  if (bad) { console.error(`试用版不能用正式版的数据，没起：${bad} 在正式版里。用 node platform/bin/staging.mjs 起一套干净的。`); process.exit(78); }
}
