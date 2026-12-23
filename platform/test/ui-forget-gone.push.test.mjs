// 归档、删掉的对话：这台设备上按编号存的草稿、离线记录、模型选择跟着清掉；以后建个同名的（编号一样）不冒出旧对话没发的话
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

test('左栏清单里已经没有的对话：这台设备上存的草稿、离线记录、模型选择清掉，还在的不动', { skip: browser ? false : '这台机器没装 Playwright' }, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-forget-'));
  const home = path.join(top, 'home'), chats = path.join(top, 'chats');
  await mkdir(home, { recursive: true });
  await mkdir(path.join(chats, '旅行', '.catbox'), { recursive: true });
  await writeFile(path.join(chats, '旅行', '.catbox', 'chat.json'), JSON.stringify({ id: 'trip', name: '旅行' }));
  await writeFile(path.join(home, 'roots.json'), JSON.stringify([{ id: 'trip', dir: path.join(chats, '旅行') }]));
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}`;
  const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
  try {
    await page.goto(`${base}/raw/catbox/tabs/trash/index.html`);
    await page.evaluate(() => {
      for (const id of ['trip', 'catbox', 'gone', 'trip.gone']) {
        localStorage.setItem(`catbox-draft:${id}`, JSON.stringify({ text: `${id} 的草稿` }));
        localStorage.setItem(`catbox-said:${id}`, JSON.stringify([`${id} 发过的`]));
        localStorage.setItem(`catbox-items:${id}`, '[]');
        localStorage.setItem(`catbox.tune.${id}`, '{}');
      }
      localStorage.setItem('catbox-other', 'x');
    });
    await page.goto(`${base}/`);
    await page.waitForSelector('.node[data-id="trip"]');
    await page.waitForFunction(() => !localStorage.getItem('catbox-draft:gone'));
    const left = await page.evaluate(() => Object.keys(localStorage).filter(k => /^catbox(-draft:|-said:|-items:|\.tune\.)/.test(k)).sort());
    assert.deepEqual(left, ['catbox-draft:catbox', 'catbox-draft:trip', 'catbox-items:catbox', 'catbox-items:trip', 'catbox-said:catbox', 'catbox-said:trip', 'catbox.tune.catbox', 'catbox.tune.trip']);
    assert.equal(await page.evaluate(() => localStorage.getItem('catbox-other')), 'x', '别的不动');
  } finally {
    await page.close();
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
