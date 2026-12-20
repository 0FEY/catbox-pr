// 左栏刷新互相顶掉：藏掉、新建这类「等左栏刷新完再换对话」的操作，刷新途中又来了一次刷新（定时刷新、服务器事件、窗口获得焦点），
// 等着的那次不能拿旧数据往下做：藏掉开着的照样换到上级，新建的照样打开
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

// 拦下一次取左栏：放它先回来之前，叫外壳再取一次（模拟窗口获得焦点）；接下来 1 秒里别的取左栏都晚 800 毫秒才回，拦下的那次一定被顶掉
async function raceNextTree(page) {
  let armed = true, slowUntil = 0;
  await page.route('**/api/tree', async route => {
    if (armed) { armed = false; slowUntil = Date.now() + 1000; await page.evaluate(() => window.dispatchEvent(new Event('focus'))); return route.continue(); }
    if (Date.now() < slowUntil) await new Promise(r => setTimeout(r, 800));
    return route.continue().catch(() => {});
  });
  return () => page.unroute('**/api/tree');
}

test('左栏刷新被后一次顶掉：藏掉开着的照样换到上级，新建的照样打开', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-race-'));
  const home = path.join(top, 'home'), life = path.join(top, 'life');
  const chat = async (dir, j) => { await mkdir(path.join(dir, '.catbox'), { recursive: true }); await writeFile(path.join(dir, '.catbox', 'chat.json'), JSON.stringify(j)); };
  await chat(life, { id: 'life', name: '生活' });
  await chat(path.join(life, 'trip'), { id: 'trip', name: '旅行' });
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, 'roots.json'), JSON.stringify([{ id: 'life', dir: life }]));
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}`;
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const current = () => page.evaluate(() => document.querySelector('#tree [aria-current="true"]')?.closest('[data-id]')?.dataset.id || (document.querySelector('#home')?.getAttribute('aria-current') === 'true' ? 'catbox' : ''));
  try {
    await page.route('**/api/events', r => r.abort());   // 不让服务器事件另起刷新，拦下的那次就是操作后等着的那次
    // 挡掉真实额度查询和全盘存储扫描：机器忙时它们占满浏览器 6 条同源连接，左栏刷新排队排到超时
    await page.route('**/api/chat/usage*', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
    await page.route('**/api/inventory*', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"sections":[]}' }));
    await page.goto(base);
    await page.waitForSelector('.node[data-id="life.trip"]');
    await page.click('.node[data-id="life.trip"] .name');
    await page.click('.node[data-id="life"] .name', { button: 'right' });
    await page.waitForSelector('#menu:not([hidden])');
    let done = await raceNextTree(page);
    await page.click('#hide');
    await page.waitForFunction(() => !document.querySelector('.node[data-id="life"]'));
    // 机器忙时晚 800 毫秒的那次可能更晚回来：等它换过去（拿旧数据的话永远不换，照样超时）
    await page.waitForFunction(() => document.querySelector('#home')?.getAttribute('aria-current') === 'true', null, { timeout: 5000 }).catch(() => {});
    await done();
    assert.equal(await current(), 'catbox', '开着的被藏了：换到最近还露着的上级');

    // 新建对话：建好立刻打开它
    await page.click('#veiled'); await page.click('.node[data-id="life"] .name', { button: 'right' }); await page.click('#hide');
    await page.waitForFunction(() => !document.querySelector('.node[data-veiled]'));
    await page.click('.node[data-id="life"] .name');
    await page.click('.node[data-id="life"] .name', { button: 'right' });
    await page.click('#new');
    await page.waitForSelector('#ask[open]:not(:has(.cb-loading))');
    await page.fill('#ask-name', '新的一段');
    done = await raceNextTree(page);
    await page.click('#ask-yes');
    // 机器很忙（几套测试同时跑）时新建加上被拖慢的那几次刷新会超过 30 秒：多给点时间，拿旧数据的话照样永远等不到
    await page.waitForSelector('.node[data-id="life.新的一段"]', { timeout: 60000 });
    await page.waitForTimeout(1200);
    await done();
    assert.equal(await current(), 'life.新的一段', '新建的打开了');
  } finally { await page.close(); box.server.close(); await rm(top, { recursive: true, force: true }); }
});
