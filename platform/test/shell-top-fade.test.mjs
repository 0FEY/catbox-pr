// 左栏选中框：顶线在右头淡出，渐变长度跟底线一样（24px），最后一点完全没颜色；选中态背景不加阴影/光晕（仅前台忙时显示流光）
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../web/shell.css', import.meta.url), 'utf8');

const bot = /--bot: linear-gradient\(90deg, #000 (\d+)px, transparent (\d+)px\)/.exec(css);
const span = Number(bot[2]) - Number(bot[1]);

test('选中框顶线在右头淡出，跟底线一样快，最后一点没颜色', () => {
  const top = /--top: linear-gradient\(90deg,[^;]*#000 38px calc\(100% - (\d+)px\), transparent calc\(100% - (\d+)px\)\);/.exec(css);
  assert.ok(top, '一级的顶线在右头淡出');
  assert.equal(Number(top[1]) - Number(top[2]), span, '一级顶线渐变长度跟底线一样');
  assert.ok(Number(top[2]) > 0, '最后一点没颜色');
  const sub = [...css.matchAll(/mask: linear-gradient\(90deg, #000 calc\(100% - (\d+)px\), transparent calc\(100% - (\d+)px\)\) 0 0 \/ 100% 2\.5px/g)];
  assert.equal(sub.length, 2, '下级的顶线（含 -webkit-）同样处理');
  for (const m of sub) { assert.equal(Number(m[1]) - Number(m[2]), span); assert.ok(Number(m[2]) > 0); }
});

test('选中框不给背景加阴影或渐变光晕，仅前台忙时叠加流光', () => {
  assert.doesNotMatch(css, /--selfade:|--endfade:/, '去掉选中背景阴影与光晕');
  assert.match(css, /\[aria-current="true"\]::before[\s\S]{0,200}background: transparent;/, '选中态 ::before 默认透明');
  assert.match(css, /\[aria-current="true"\]\[data-phase="run"\]::before[\s\S]{0,160}background: var\(--glow\) 0 0 \/ var\(--glow-w\) 100% repeat-x fixed;/, '前台忙时显示流光');
});
