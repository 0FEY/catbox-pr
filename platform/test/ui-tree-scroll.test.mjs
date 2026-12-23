// 手机左栏往下滚：滚过去的行不露在「猫窝」那一行上面；停在顶上时第一行的猫耳照样伸得上去
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCatbox } from '../server.mjs';
import { openBrowser } from './_browser.mjs';

const plat = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const browser = await openBrowser();
test.after(() => browser?.close());

test('左栏滚动：列表的字不盖到「猫窝」那一行', { skip: browser ? false : '这台机器没装 Playwright' }, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-tree-scroll-')), home = path.join(top, 'home'), roots = [];
  for (let i = 0; i < 24; i++) {
    const dir = path.join(top, `c${i}`);
    await mkdir(path.join(dir, '.catbox'), { recursive: true });
    await writeFile(path.join(dir, '.catbox', 'chat.json'), JSON.stringify({ id: `c${i}`, name: `对话${i}` }));
    roots.push({ id: `c${i}`, dir });
  }
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, 'roots.json'), JSON.stringify(roots));
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), templatesDir: path.join(top, 'templates'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const page = await browser.newPage({ viewport: { width: 411, height: 600 } });
  page.setDefaultTimeout(10000);
  try {
    await page.goto(`http://127.0.0.1:${box.server.address().port}/`);
    await page.waitForSelector('.node[data-id="c23"]', { state: 'attached' });
    await page.click('#mtop [data-pane="left"]');
    await page.waitForFunction(() => { const r = document.getElementById('home').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1; });
    // 「猫窝」那一行底边往上 4px，点到的是谁：列表里的行就是盖上来了
    const over = () => page.evaluate(() => { const r = document.getElementById('home').getBoundingClientRect(); return !!document.elementsFromPoint(r.left + 80, r.bottom - 4).find(e => e.closest('.tree')); });
    await page.evaluate(() => { document.getElementById('tree').scrollTop = 57; });
    await page.waitForSelector('#tree[data-scrolled]', { state: 'attached' });
    assert.equal(await over(), false, '滚下去以后，猫窝那一行上没有列表的东西');
    await page.evaluate(() => { document.getElementById('tree').scrollTop = 0; });
    await page.waitForSelector('#tree:not([data-scrolled])', { state: 'attached' });
    assert.equal(await page.$eval('#tree', e => getComputedStyle(e).clipPath), 'none', '回到顶上不裁，猫耳伸得上去');
    assert.equal(await over(), true, '列表确实伸进了那一行（不伸就不用裁，这条测试也没意义了）');
  } finally {
    await page.close();
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
