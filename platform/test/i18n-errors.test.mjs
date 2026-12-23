// 服务端回给界面的报错（new Error('…') 和 send(..., { error: '…' })）都要有英文：英文界面不冒出一句中文报错
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const plat = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const mjs = d => readdirSync(path.join(plat, d)).filter(f => f.endsWith('.mjs')).map(f => path.join(d, f));

test('服务端报错都有英文', () => {
  const words = readFileSync(path.join(plat, 'web/i18n.js'), 'utf8');
  const files = [...mjs('core'), ...mjs('lib/agent'), ...mjs('lib/term'), 'server.mjs', 'lib/server.mjs'];
  const missing = [];
  for (const f of files) {
    const src = readFileSync(path.join(plat, f), 'utf8');
    for (const m of src.matchAll(/(?:new Error\(|\{ error: )'([^'$`]*[一-鿿][^'$`]*)'/g)) {
      if (!words.includes(`'${m[1]}'`) && !words.includes(`"${m[1]}"`)) missing.push(`${f}：${m[1]}`);
    }
  }
  assert.deepEqual(missing, [], '这几句报错在 web/i18n.js 里没有英文');
});

test('Token 柱状图多行 tooltip 与回收站 aria-label 在 i18n.js 中可正确翻成英文', async () => {
  const vm = await import('node:vm');
  const src = readFileSync(path.join(plat, 'web/i18n.js'), 'utf8');
  const win = {
    location: { search: '?lang=en' },
    localStorage: { getItem: () => null, setItem: () => {} },
    addEventListener: () => {},
    alert: () => {},
    confirm: () => true,
  };
  win.window = win;
  const doc = {
    documentElement: { lang: '' },
    body: null,
    readyState: 'loading',
    addEventListener: () => {},
  };
  vm.runInNewContext(src, { window: win, location: win.location, document: doc, URLSearchParams, MutationObserver: class { observe() {} }, Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 } });
  assert.equal(win.catboxT('2026-12-19\n总计 1.2M · 净消耗 340K\nClaude 1.2M'), '2026-12-19\nTotal 1.2M · Net 340K\nClaude 1.2M');
  assert.equal(win.catboxT('2026-12-19\n总计 500 · 净消耗 100'), '2026-12-19\nTotal 500 · Net 100');
  assert.equal(win.catboxT('把「日志」挪进废纸篓'), 'Move “Logs” to the Trash');
  assert.equal(win.catboxT('出错了：SCHED_ERR_2026'), 'Failed: SCHED_ERR_2026');
  assert.equal(win.catboxT('做完了，结果在对话里'), 'Done; see the chat for the result');
  assert.equal(win.catboxT('跑了太久，收掉了'), 'Ran too long and was stopped');
  assert.equal(win.catboxT('手动停了'), 'Stopped by hand');
  assert.equal(win.catboxT('还没跑过'), 'Hasn’t run yet');
  // 抓来的部分带 $& $' 这类：原样留着，不被当成替换符
  assert.equal(win.catboxT(' 出错了：a$&b$\'c '), ' Failed: a$&b$\'c ');
});

test('英文词典里一个中文只有一条（重复的后一条悄悄盖掉前一条，前面那处的意思就译错了）', async () => {
  const src = readFileSync(path.join(plat, 'web/i18n.js'), 'utf8');
  const body = src.slice(src.indexOf('const WORDS = {'), src.indexOf('const WEEK ='));
  const seen = new Set(), dup = [];
  for (const m of body.matchAll(/'((?:[^'\\]|\\.)*)'\s*:\s*['"`]/g)) {
    if (!/[㐀-鿿]/.test(m[1])) continue;
    if (seen.has(m[1])) dup.push(m[1]); else seen.add(m[1]);
  }
  assert.ok(seen.size > 100, '读到了词典');
  assert.deepEqual(dup, []);
});

test('一行里带条件的报错、发给界面的结论也都有英文', () => {
  const words = readFileSync(path.join(plat, 'web/i18n.js'), 'utf8'), missing = [];
  for (const f of [...mjs('core'), ...mjs('lib/agent'), ...mjs('lib/term'), 'server.mjs', 'lib/server.mjs']) {
    if (f.endsWith('phone-notify.mjs')) continue;   // 自带中英两套
    for (const line of readFileSync(path.join(plat, f), 'utf8').split('\n')) {
      if (!/new Error\(|\berror: |errs\.push\(|userMessage|summary: /.test(line) || line.trim().startsWith('//')) continue;
      for (const [, s] of line.matchAll(/'([^'`$]*[一-鿿]{2}[^'`$]*)'/g)) if (!words.includes(`'${s}'`) && !words.includes(`"${s}"`)) missing.push(`${f}：${s}`);
    }
  }
  assert.deepEqual(missing, [], '这几句在 web/i18n.js 里没有英文');
});
