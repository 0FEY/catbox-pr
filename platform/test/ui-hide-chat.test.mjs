// 左栏隐藏对话：右键「隐藏」后它和它下面的从左栏消失（目录不动），底下「已隐藏」带个数；点它淡淡地露出来，能「取消隐藏」；猫窝不能藏。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCatbox } from '../server.mjs';
import { openBrowser } from './_browser.mjs';

const plat = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const browser = await openBrowser();
test.after(() => browser?.close());

test('左栏：隐藏的对话连同下级不显示，「已隐藏」点开淡淡地露出来、能取消隐藏，目录不动', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-hide-'));
  const home = path.join(top, 'home'), life = path.join(top, 'life'), work = path.join(top, 'work');
  const chat = async (dir, j) => { await mkdir(path.join(dir, '.catbox'), { recursive: true }); await writeFile(path.join(dir, '.catbox', 'chat.json'), JSON.stringify(j)); };
  await chat(life, { id: 'life', name: '生活' });
  await chat(path.join(life, 'trip'), { id: 'trip', name: '旅行' });
  await chat(work, { id: 'work', name: '工作' });
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, 'roots.json'), JSON.stringify([{ id: 'life', dir: life }, { id: 'work', dir: work }]));
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}`;
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const rows = () => page.$$eval('#tree .node', l => l.map(e => e.dataset.id + (e.dataset.veiled ? '~' : '')));
  const menuOn = async id => { await page.click(`.node[data-id="${id}"] .name`, { button: 'right' }); await page.waitForSelector('#menu:not([hidden])'); return page.textContent('#hide'); };
  try {
    const bad = await fetch(`${base}/api/tree/hide`, { method: 'POST', headers: { 'X-Catbox': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'catbox', on: true }) });
    assert.equal(bad.status, 400, '猫窝不能藏');
    await page.goto(base);
    await page.waitForSelector('.node[data-id="life.trip"]');
    assert.equal(await page.isVisible('#veiled'), false, '没有隐藏的就不出「已隐藏」');
    await page.click('.node[data-id="life.trip"] .name');
    assert.equal(await menuOn('life'), '隐藏');
    await page.click('#hide');
    await page.waitForFunction(() => !document.querySelector('.node[data-id="life"]'));
    assert.deepEqual(await rows(), ['work'], '藏起来的连同下级都不显示');
    assert.equal(await page.textContent('#veiled-n'), '1');
    assert.equal(await page.isVisible('#veiled'), true);
    await page.waitForFunction(() => document.querySelector('#home').getAttribute('aria-current') === 'true', null, { timeout: 3000 }).catch(() => {});
    assert.equal(await page.evaluate(() => document.querySelector('#home').getAttribute('aria-current')), 'true', '开着的被藏了：换到最近还露着的上级（这里是猫窝）');
    assert.deepEqual(JSON.parse(await readFile(path.join(home, 'hidden.json'), 'utf8')).ids, ['life'], '记在服务器上，手机电脑共用');
    assert.ok(await stat(path.join(life, 'trip', '.catbox', 'chat.json')), '目录不动');
    // 刷新后还是藏着
    await page.reload();
    await page.waitForSelector('.node[data-id="work"]');
    assert.deepEqual(await rows(), ['work']);
    // 点「已隐藏」：淡淡地露出来
    await page.click('#veiled');
    assert.deepEqual(await rows(), ['life~', 'life.trip~', 'work']);
    assert.equal(await page.getAttribute('#veiled', 'aria-pressed'), 'true');
    assert.ok(Number(await page.$eval('.node[data-id="life"] .name', e => getComputedStyle(e).opacity)) < 1, '露出来的是淡的');
    assert.equal(await menuOn('life'), '取消隐藏');
    await page.click('#hide');
    await page.waitForFunction(() => !document.querySelector('.node[data-veiled]'));
    assert.deepEqual(await rows(), ['life', 'life.trip', 'work'], '取消隐藏回到原处');
    // 在最底下一行点右键：菜单整个在屏幕里（底下放不下往上开）
    await page.$eval('.node[data-id="work"]', r => r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 1270, clientY: 797 })));
    const mb = await page.$eval('#menu', m => { const r = m.getBoundingClientRect(); return [r.top, r.bottom, r.left, r.right]; });
    assert.ok(mb[0] >= 0 && mb[1] <= 800 - 8 && mb[2] >= 0 && mb[3] <= 1280 - 8, `菜单出界：${mb}`);
    await page.keyboard.press('Escape');
    await page.mouse.click(700, 400);
    assert.equal(await page.isVisible('#veiled'), false, '没有隐藏的了，「已隐藏」收起来');
    // 连不上（服务在重启、手机网断了）：说「没连上」，不弹浏览器的原始报错（Failed to fetch）
    await page.route('**/api/tree/hide', r => r.abort('failed'));
    await menuOn('work');
    await page.click('#hide');
    await page.waitForSelector('#notice[open]');
    assert.equal((await page.textContent('#notice-msg')).trim(), '没连上，稍后再试');
    await page.keyboard.press('Escape');
    await page.unroute('**/api/tree/hide');
    assert.equal(await menuOn('work'), '隐藏');
    await page.click('#home', { button: 'right' });
    assert.equal(await page.isVisible('#hide'), false, '猫窝的菜单里没有「隐藏」');
  } finally { await page.close(); box.server.close(); await rm(top, { recursive: true, force: true }); }
});
