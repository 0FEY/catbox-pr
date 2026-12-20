// 模板之间的依赖要写明：一个模板的程序引用了别的模板（相对路径跳到别的模板目录），
// 就必须在 template.json 的 requiresTemplates 里写上（或它本来就得放在那个模板下面：requires），
// 有导出清单 oss.json 的，清单里也得带上这些模板，单装或单导出才不会缺件
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const T = process.env.CATBOX_TEMPLATES_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'templates');
const isTpl = d => { try { return statSync(path.join(T, d, 'template.json')).isFile(); } catch { return false; } };

// 一个模板目录里的程序引用到了哪些别的模板 → Map(模板 → 第一处引用的文件)
export function crossRefs(root, id, ids) {
  const hits = new Map();
  const walk = d => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (['node_modules', '.git', '.catbox', '.local'].includes(e.name)) continue;
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else if (/\.(mjs|cjs|js)$/.test(e.name)) {
        for (const m of readFileSync(f, 'utf8').matchAll(/['"`]((?:\.\.\/)+)([\w.-]+)\//g)) {
          const rel = path.relative(path.dirname(root), path.resolve(path.dirname(f), m[1] + m[2])).split(path.sep);
          if (rel.length === 1 && rel[0] !== id && ids.includes(rel[0]) && !hits.has(rel[0])) hits.set(rel[0], path.relative(root, f).split(path.sep).join('/'));
        }
      }
    }
  };
  walk(root);
  return hits;
}

test('模板依赖：程序引用了别的模板就要写进 requiresTemplates，导出清单也要带上', { skip: existsSync(T) ? false : '没有模板目录' }, () => {
  const ids = readdirSync(T).filter(isTpl);
  const bad = [];
  for (const id of ids) {
    const root = path.join(T, id), cfg = JSON.parse(readFileSync(path.join(root, 'template.json'), 'utf8'));
    const declared = new Set([...(Array.isArray(cfg.requiresTemplates) ? cfg.requiresTemplates : []), ...(cfg.requires ? [cfg.requires] : [])]);
    for (const [other, file] of crossRefs(root, id, ids)) if (!declared.has(other)) bad.push(`${id}/${file} 引用了模板 ${other}，template.json 没写 requiresTemplates`);
    const oss = path.join(root, 'oss.json');
    if (existsSync(oss)) {
      const from = new Set((JSON.parse(readFileSync(oss, 'utf8')).include || []).map(x => String(x.from || '').replace(/\/+$/, '')));
      for (const t of cfg.requiresTemplates || []) if (!from.has(`templates/${t}`)) bad.push(`${id}/oss.json 没带上要用的模板 ${t}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('模板依赖：认得出相对路径跳到别的模板，自己目录里的和不是模板的不算', async () => {
  const { mkdtemp, mkdir, writeFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const top = await mkdtemp(path.join(tmpdir(), 'tpl-deps-'));
  for (const d of ['alpha/lib', 'beta', 'notes']) await mkdir(path.join(top, d), { recursive: true });
  await writeFile(path.join(top, 'alpha/lib/a.mjs'), "import x from '../../beta/core.mjs';\nimport y from '../own.mjs';\nconst z = '../../notes/readme.md';\n");
  assert.deepEqual([...crossRefs(path.join(top, 'alpha'), 'alpha', ['alpha', 'beta'])], [['beta', 'lib/a.mjs']]);
});
