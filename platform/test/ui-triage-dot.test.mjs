// 新的待议：「系统」页签和子菜单「待办」挂黄点；看了「待办」就灭；又来新的待议（下级对话的也算）再亮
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

test('新的待议：系统页签和「待办」挂黄点，看过就灭，下级再来新的又亮', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-triage-dot-'));
  const home = path.join(top, 'home'), life = path.join(top, 'life'), trip = path.join(life, 'trip');
  for (const d of [home, path.join(life, '.catbox'), path.join(trip, '.catbox')]) await mkdir(d, { recursive: true });
  await writeFile(path.join(life, '.catbox', 'chat.json'), JSON.stringify({ id: 'life', name: '生活' }));
  await writeFile(path.join(trip, '.catbox', 'chat.json'), JSON.stringify({ id: 'trip', name: '旅行' }));
  await writeFile(path.join(life, '.catbox', 'todos.json'), JSON.stringify({ items: [{ id: 't_1', kind: 'triage', status: 'todo', text: '选哪家酒店？选项：A 近地铁；B 便宜。推荐 A。', at: Date.now() }] }));
  await writeFile(path.join(home, 'roots.json'), JSON.stringify([{ id: 'life', dir: life }]));
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}`;
  const page = await browser.newPage({ viewport: { width: 1300, height: 860 } });
  const sysDot = () => page.$eval('#tabs [data-tkey="settings"]', b => b.hasAttribute('data-new'));
  try {
    await page.goto(base);
    await page.waitForSelector('.node[data-id="life"]');
    await page.click('.node[data-id="life"] .name');
    // 没挂模板的对话只有「系统」一页，默认停在「待办」：看着待办，就不亮
    await page.waitForFunction(() => [...document.querySelectorAll('.setnav')].some(n => n.offsetParent));
    // 外壳取到这段的待议、算过黄点：看着待办时会把「看过」记到这台设备上
    await page.waitForFunction(() => localStorage.getItem('catbox.todoSeen.life'));
    assert.equal(await sysDot(), false, '正看着待办，不亮');
    // 切到「开发」，下级对话来了新的待议：亮
    await page.locator('.setnav [data-skey="dev"]:visible').click();
    const addTriage = text => fetch(`${base}/api/dev/todos`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Catbox': '1' }, body: JSON.stringify({ id: 'life.trip', from: 'life.trip', action: 'add', kind: 'triage', text }) });
    const r = await addTriage('订哪天的票？选项：A 周五；B 周六。推荐 B。');
    assert.equal(r.status, 200);
    await page.waitForFunction(() => document.querySelector('#tabs [data-tkey="settings"]')?.hasAttribute('data-new'), null, { timeout: 5000 });
    assert.equal(await page.locator('.setnav [data-skey="todo"]:visible').evaluate(b => b.hasAttribute('data-new')), true, '子菜单「待办」也亮');
    // 去看「待办」：灭
    await page.locator('.setnav [data-skey="todo"]:visible').click();
    await page.waitForFunction(() => !document.querySelector('#tabs [data-tkey="settings"]')?.hasAttribute('data-new'));

    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#mtop button[data-pane="mid"]').click();
    await page.waitForFunction(() => document.body.dataset.pane === 'mid');
    const seenAt = await page.evaluate(() => localStorage.getItem('catbox.todoSeen.life'));
    assert.equal((await addTriage('确认集合时间。')).status, 200);
    await page.waitForFunction(() => document.querySelector('#tabs [data-tkey="settings"]')?.hasAttribute('data-new'), null, { timeout: 5000 });
    assert.equal(await page.evaluate(() => localStorage.getItem('catbox.todoSeen.life')), seenAt);
    await page.locator('#mtop button[data-pane="right"]').click();
    await page.waitForFunction(() => !document.querySelector('#tabs [data-tkey="settings"]')?.hasAttribute('data-new'));
  } finally { await page.close(); box.server.closeAllConnections?.(); box.server.close(); await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
