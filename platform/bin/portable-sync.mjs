#!/usr/bin/env node
// 把跨系统兼容层的源头（lib/portable.mjs）拷进各模板、技能自己的目录（清单在 lib/portable.json），导成独立仓库也带着。
//   node platform/bin/portable-sync.mjs           照源头重写全部拷贝
//   node platform/bin/portable-sync.mjs --check   只核对，有不一样的列出来、退出码 1
// 新的模板或技能要用兼容层：把它的拷贝位置加进 portable.json，再跑一遍这个脚本。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const manifest = () => JSON.parse(readFileSync(path.join(root, 'platform', 'lib', 'portable.json'), 'utf8'));
// 拷贝 = 一行说明 + 源头原文
export const copyText = () => `// 由 platform/lib/portable.mjs 同步来的拷贝，别在这里改：改源头后跑 node platform/bin/portable-sync.mjs\n${readFileSync(path.join(root, manifest().source), 'utf8')}`;
// 跟源头不一样（或缺了）的拷贝；只看这个仓库里有的目录（导出的独立仓库只带自己那几份）
export function stale() {
  const want = copyText();
  return manifest().copies.filter(f => existsSync(path.join(root, path.dirname(f).split('/').slice(0, 2).join('/'))))
    .filter(f => !existsSync(path.join(root, f)) || readFileSync(path.join(root, f), 'utf8') !== want);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const bad = stale();
  if (process.argv.includes('--check')) {
    if (bad.length) { console.error(`跟源头不一样：${bad.join('、')}（跑 node platform/bin/portable-sync.mjs）`); process.exit(1); }
    console.log('拷贝都跟源头一样');
  } else {
    for (const f of bad) { mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); writeFileSync(path.join(root, f), copyText()); console.log(`更新 ${f}`); }
    if (!bad.length) console.log('拷贝都跟源头一样');
  }
}
