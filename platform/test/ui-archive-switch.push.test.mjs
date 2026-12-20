// 归档当前对话后，自动切到的目标对话必须真正打开并显示聊天内容，不能出现中栏空白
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
const SKIP = browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）';

test('归档当前对话（右键归档与外部 SSE 触发）：切到上级或猫窝后中栏对话框可见并加载内容', { skip: SKIP }, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-archive-switch-'));
  const home = path.join(top, 'runtime'), nest = path.join(top, 'chats', '猫窝');
  const lifeDir = path.join(top, 'chats', 'life'), subDir = path.join(lifeDir, 'sub'), soloDir = path.join(top, 'chats', 'solo');
  for (const d of [home, path.join(nest, '.catbox'), path.join(lifeDir, '.catbox'), path.join(subDir, '.catbox'), path.join(soloDir, '.catbox')]) {
    await mkdir(d, { recursive: true });
  }
  await writeFile(path.join(lifeDir, '.catbox', 'chat.json'), JSON.stringify({ id: 'life', name: '生活' }));
  await writeFile(path.join(subDir, '.catbox', 'chat.json'), JSON.stringify({ id: 'sub', name: '子对话' }));
  await writeFile(path.join(soloDir, '.catbox', 'chat.json'), JSON.stringify({ id: 'solo', name: '独行' }));
  await writeFile(path.join(home, 'roots.json'), JSON.stringify([{ id: 'life', dir: lifeDir }, { id: 'solo', dir: soloDir }]));

  const box = createCatbox({ home, selfDir: plat, catboxDir: nest, chatsDir: path.join(top, 'chats'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}`;
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    // 拦截对话框，渲染带对话编号的内容便于断言中栏非空且是目标对话；同时挡掉外部额度查询与全盘存储扫描，避免占满浏览器 6 条同源连接拖慢树刷新
    await page.route('**/api/chat/usage*', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
    await page.route('**/api/inventory*', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{"sections":[]}' }));
    await page.route('**/term/chat*', async route => {
      const id = new URL(route.request().url()).searchParams.get('id') || '';
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><meta charset="utf-8"><div id="msg">CHAT:${id}</div>`,
      });
    });

    const visibleChatText = async expectedId => {
      try {
        await page.waitForFunction(want => {
          const fs = [...document.querySelectorAll('#talks iframe')];
          const vis = fs.filter(f => !f.hasAttribute('data-off'));
          if (vis.length !== 1) return false;
          const id = new URL(vis[0].src, location.origin).searchParams.get('id');
          if (id !== want) return false;
          return vis[0].contentDocument?.getElementById('msg')?.textContent === `CHAT:${want}`;
        }, expectedId, { timeout: 15000 });
      } catch (e) {
        const snap = await page.evaluate(() => [...document.querySelectorAll('#talks iframe')].map(f => ({ src: f.src, off: f.hasAttribute('data-off'), msg: f.contentDocument?.getElementById('msg')?.textContent || '' }))).catch(() => null);
        throw new Error(`等待对话 ${expectedId} 显示超时：${JSON.stringify(snap)} (${e.message})`);
      }
    };

    await page.goto(`${base}/?lang=zh`);
    await visibleChatText('catbox');

    // 1. 切到子对话 life.sub，再右键「归档」它：应跳回上级 life 且中栏显示 CHAT:life（不空白）
    await page.waitForSelector('.node[data-id="life.sub"] button.name', { timeout: 5000 });
    await page.click('.node[data-id="life.sub"] button.name');
    await visibleChatText('life.sub');

    await page.click('.node[data-id="life.sub"] button.name', { button: 'right' });
    await page.waitForSelector('#drop', { state: 'visible', timeout: 3000 });
    await page.click('#drop');
    await page.waitForSelector('#notice[open] #notice-yes', { timeout: 3000 });
    await page.click('#notice-yes');
    await visibleChatText('life');
    assert.equal(await page.locator('#talks iframe:not([data-off])').count(), 1, '中栏应恰好有一个可见对话框');

    // 2. 切到顶层对话 solo，由外部 API 直接归档（模拟另一端归档经 SSE 推送）：中栏应自动切回猫窝并显示 CHAT:catbox
    await page.click('.node[data-id="solo"] button.name');
    await visibleChatText('solo');
    const rmRes = await fetch(`${base}/api/tree/remove`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Catbox': '1' }, body: JSON.stringify({ id: 'solo' }) });
    assert.equal(rmRes.status, 200);
    await visibleChatText('catbox');
    assert.equal(await page.locator('#talks iframe:not([data-off])').count(), 1, '外部归档后中栏也应自动切到猫窝且可见');
  } finally {
    await page.close();
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
