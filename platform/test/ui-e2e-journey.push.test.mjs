// 长程 E2E：用户全旅程（新建对话 → 记待办 → 改名同步 → 归档 → 归档页恢复到原处 → 验证待办与对话完整留存）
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

test('长程用户旅程 E2E：新建对话 → 记待办 → 改名 → 归档 → 恢复到原处，数据完整不丢', { skip: browser ? false : '这台机器没装 Playwright' }, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-journey-e2e-'));
  const home = path.join(top, 'home');
  const chats = path.join(top, 'chats');
  await mkdir(home, { recursive: true });
  await mkdir(chats, { recursive: true });
  await writeFile(path.join(home, 'roots.json'), '[]');

  const box = createCatbox({ home, selfDir: plat, chatsDir: chats, catboxDir: path.join(chats, '猫窝'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}`;
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    await page.goto(`${base}/?lang=zh`);
    await page.waitForSelector('button.addroot');

    // 1. 新建顶层空白对话
    await page.click('button.addroot');
    await page.waitForSelector('#ask[open] #ask-yes:not([disabled])', { timeout: 6000 });
    await page.fill('#ask-name', '长程验收');
    await page.click('#ask-yes');
    await page.waitForSelector('.node button.name:has-text("长程验收")', { timeout: 6000 });
    const chatId = await page.locator('.node:has(button.name:has-text("长程验收"))').getAttribute('data-id');
    assert.ok(chatId, '新建对话拿到编号');

    // 2. 给这段对话加一条待办，并在任务接口里核对可见
    const added = await fetch(`${base}/api/dev/todos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Catbox': '1' },
      body: JSON.stringify({ id: chatId, from: chatId, action: 'add', text: '验收完成后保留此待办' }),
    }).then(r => r.json());
    assert.ok(added?.todos?.some(x => x.text === '验收完成后保留此待办'), '待办写入成功');

    // 3. 改名对话，验证左栏经 SSE 实时同步
    const renamed = await fetch(`${base}/api/tree/rename`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Catbox': '1' },
      body: JSON.stringify({ id: chatId, name: '长程验收改名' }),
    });
    assert.equal(renamed.status, 200);
    await page.waitForSelector(`.node[data-id="${chatId}"] button.name:has-text("长程验收改名")`, { timeout: 6000 });

    // 4. 归档该对话，验证从左栏消失并进入归档列表
    const removed = await fetch(`${base}/api/tree/remove`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Catbox': '1' },
      body: JSON.stringify({ id: chatId }),
    });
    assert.equal(removed.status, 200);
    await page.waitForFunction(id => !document.querySelector(`.node[data-id="${id}"]`), chatId, { timeout: 6000 });

    // 5. 打开归档页点「恢复到原处」，验证对话回到左栏且原待办完好无损
    const trash = await fetch(`${base}/api/trash`).then(r => r.json());
    const entry = (trash.items || []).find(x => x.id === chatId);
    assert.ok(entry?.tid, '归档清单里找得到该对话');

    await page.goto(`${base}/raw/catbox/tabs/trash/index.html?lang=zh`);
    await page.waitForSelector('.item button:has-text("恢复到原处")', { timeout: 6000 });
    await page.click('.item button:has-text("恢复到原处")');
    await page.waitForFunction(() => !document.querySelector('.item'), null, { timeout: 6000 });

    // 回到主界面确认对话回来且原待办完好
    await page.goto(`${base}/?lang=zh`);
    await page.waitForSelector(`.node[data-id="${chatId}"] button.name:has-text("长程验收改名")`, { timeout: 6000 });
    const todosAfter = await fetch(`${base}/api/dev/todos?id=${encodeURIComponent(chatId)}`).then(r => r.json());
    assert.ok((todosAfter.todos || []).some(x => x.text === '验收完成后保留此待办'), '归档恢复后待办完好无损');
  } finally {
    await page.close();
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
