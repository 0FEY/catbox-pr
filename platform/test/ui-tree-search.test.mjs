// 左栏搜索匹配对话和上级，展开收起的分支；回车打开第一个，Esc 清空。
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

test('左栏搜索：过滤、标字、展开收起的分支；回车打开、Esc 清空、没结果说一声', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-tsearch-'));
  const home = path.join(top, 'home');
  const chat = async (dir, j) => { await mkdir(path.join(dir, '.catbox'), { recursive: true }); await writeFile(path.join(dir, '.catbox', 'chat.json'), JSON.stringify(j)); };
  await chat(path.join(top, 'life'), { id: 'life', name: '生活' });
  await chat(path.join(top, 'life', 'a'), { id: 'a', name: '海边旅行' });
  await chat(path.join(top, 'life', 'b'), { id: 'b', name: '山里旅行' });
  await chat(path.join(top, 'work'), { id: 'work', name: 'Weekly Notes' });
  await chat(path.join(top, 'old'), { id: 'old', name: '旧的旅行' });
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, 'roots.json'), JSON.stringify(['life', 'work', 'old'].map(id => ({ id, dir: path.join(top, id) }))));
  await writeFile(path.join(home, 'hidden.json'), JSON.stringify({ ids: ['old'] }));
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const rows = () => page.$$eval('#tree .node', l => l.map(e => e.dataset.id));
  try {
    await page.goto(`http://127.0.0.1:${box.server.address().port}/`);
    await page.waitForSelector('.node[data-id="life.a"]');
    assert.deepEqual(await page.locator('.leftfoot button').allInnerTexts(), ['归档']);
    await page.click('.node[data-id="old"] .name', { button: 'right' });
    assert.ok((await page.locator('#menu button:visible').allInnerTexts()).includes('归档'));
    assert.ok(!(await page.locator('#menu button:visible').allInnerTexts()).includes('隐藏'));
    await page.press('body', 'Escape');
    // 收起「生活」：点右边的小箭头
    await page.click('.node[data-id="life"] .caret');
    await page.waitForFunction(() => !document.querySelector('.node[data-id="life.a"]'));
    assert.deepEqual(await rows(), ['life', 'work', 'old'], '折叠只影响选中的分支');

    await page.fill('#treeq', '旅行');
    await page.waitForFunction(() => document.querySelector('.node[data-id="life.a"]'));
    assert.deepEqual(await rows(), ['life', 'life.a', 'life.b', 'old'], '只留对上的和上级，收起的展开');
    assert.equal(await page.$eval('.node[data-id="life.a"] mark', e => e.textContent), '旅行', '对上的字标出来');
    assert.equal(await page.$$eval('#tree .addroot', l => l.length), 0, '搜的时候不放「新对话」');

    await page.fill('#treeq', 'weekly');
    await page.waitForFunction(() => document.querySelectorAll('#tree .node').length === 1);
    assert.deepEqual(await rows(), ['work'], '不分大小写');

    await page.fill('#treeq', '没有这个');
    await page.waitForSelector('#tree .noresult');

    await page.fill('#treeq', '山里');
    await page.press('#treeq', 'Enter');
    await page.waitForFunction(() => document.querySelector('.node[data-id="life.b"]')?.getAttribute('aria-current') === 'true');

    await page.press('#treeq', 'Escape');
    await page.waitForFunction(() => document.querySelector('#treeq').value === '' && document.querySelector('#tree .addroot'));
    assert.ok((await rows()).includes('old'), '清空后还原列表');
    assert.ok(await page.$eval('#treeq-x', e => e.hidden), '清空后叉子收起');
  } finally {
    await page.close();
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('左栏一次都没取到（/api/tree 一直出错）：不留一片空白，说没取到、给重试，点了取到就画出来', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-tfail-'));
  const home = path.join(top, 'home');
  await mkdir(path.join(top, 'life', '.catbox'), { recursive: true });
  await writeFile(path.join(top, 'life', '.catbox', 'chat.json'), JSON.stringify({ id: 'life', name: '生活' }));
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, 'roots.json'), JSON.stringify([{ id: 'life', dir: path.join(top, 'life') }]));
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    let broken = true;
    await page.route('**/api/tree', r => (broken ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"坏了"}' }) : r.continue()));
    await page.goto(`http://127.0.0.1:${box.server.address().port}/`);
    await page.waitForSelector('#tree .treefail button');
    broken = false;
    await page.click('#tree .treefail button');
    await page.waitForSelector('.node[data-id="life"]');
    assert.equal(await page.$$eval('#tree .treefail', l => l.length), 0, '取到了就不再说没取到');
  } finally {
    await page.close();
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
