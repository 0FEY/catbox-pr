// 左栏选中框：顶线在右头淡出，渐变长度跟底线一样（24px），最后一点完全没颜色；下面的光晕横着一起淡掉；猫耳里填光晕的颜色，不是空的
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

test('选中框光晕右头淡掉、猫耳里填光晕色', () => {
  assert.match(css, /--endfade: linear-gradient\(90deg, transparent calc\(100% - \d+px\), var\(--sel\) calc\(100% - \d+px\)\);/, '光晕横着要淡回底色');
  assert.match(css, /background: var\(--endfade\), var\(--selfade\);/, '选中时叠上横向淡出');
  assert.match(css, /--glow-w\) 100% repeat-x fixed, var\(--endfade\), var\(--selfade\)/, '忙的时候也叠上横向淡出');
  assert.match(css, /--selfade: linear-gradient\(180deg, color-mix\(in oklab, var\(--honey\) 30%, var\(--sel\)\) 0 var\(--fadeat\)/, '猫耳那一截填光晕最浓的颜色');
});
