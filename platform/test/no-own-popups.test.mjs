// 右栏页面不自己画弹窗：盖满整页的遮罩（position: fixed + inset: 0）不许出现，一律发 { catbox: 'popup' } 交给外壳
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const plat = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));

test('右栏页面不自己画盖满整页的弹窗（不用 fixed+inset:0，也不用 <dialog>/showModal）', () => {
  const bad = [];
  for (const f of walk(path.join(plat, 'tabs')).filter(f => /\.(css|html|js)$/.test(f))) {
    const text = readFileSync(f, 'utf8');
    for (const block of text.match(/\{[^{}]*\}/g) || []) if (/position:\s*fixed/.test(block) && /inset:\s*0\b/.test(block)) bad.push(`${path.relative(plat, f)}: ${block.slice(0, 80)}`);
    if (/\.(html|js)$/.test(f) && (/<dialog\b/i.test(text) || /\.showModal\s*\(/.test(text))) bad.push(`${path.relative(plat, f)}: 自己画了 <dialog>/showModal`);
  }
  assert.deepEqual(bad, []);
});
