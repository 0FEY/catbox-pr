// 手机上「列表」页签的黄点跟列表里的黄点一致：点开干完没看的那段（原地换选中、不重画整棵树）后，那一行的点没了，页签上的也跟着灭。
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

test('手机：点开干完没看的对话，「列表」页签的黄点跟着灭', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-badge-'));
  const home = path.join(top, 'home'), life = path.join(top, 'life');
  const chat = async (dir, j) => { await mkdir(path.join(dir, '.catbox'), { recursive: true }); await writeFile(path.join(dir, '.catbox', 'chat.json'), JSON.stringify(j)); };
  await chat(life, { id: 'life', name: '生活' });
  await chat(path.join(life, 'trip'), { id: 'trip', name: '旅行' });
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, 'roots.json'), JSON.stringify([{ id: 'life', dir: life }]));
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}`;
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  // 「旅行」刚干完、还没看
  const doneAt = Date.now();
  await page.route('**/api/tree', async r => {
    const res = await r.fetch(), j = await res.json();
    for (const n of j.nodes) if (n.id === 'life.trip') Object.assign(n, { phase: 'done', doneAt, seenAt: 0 });
    await r.fulfill({ response: res, json: j });
  });
  await page.route('**/api/chat/seen', r => r.fulfill({ json: { ok: true } }));
  try {
    await page.goto(base);
    await page.waitForSelector('.node[data-id="life.trip"][data-phase="done"]');
    assert.equal(await page.isHidden('#navbadge'), false, '有干完没看的：页签亮黄点');
    await page.tap('.node[data-id="life.trip"] .name');
    await page.waitForFunction(() => document.querySelector('.node[data-id="life.trip"]')?.getAttribute('aria-current') === 'true');
    assert.equal(await page.getAttribute('.node[data-id="life.trip"]', 'data-phase'), null, '那一行的点没了');
    assert.equal(await page.isHidden('#navbadge'), true, '页签上的黄点也跟着灭');
  } finally { await page.close(); box.server.close(); await rm(top, { recursive: true, force: true }); }
});
