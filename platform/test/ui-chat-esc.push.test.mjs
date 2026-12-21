// 对话页的 Esc：Agent 在干活时按 Esc 打断；但先关上面盖着的（看大图），输入法选字时按的 Esc 不打断
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatPageServer, openBrowser } from './_browser.mjs';

const browser = await openBrowser();
test.after(() => browser?.close());

test('Agent 在干活：看大图时按 Esc 只关大图；输入法选字时的 Esc 不打断；平常按 Esc 才打断', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  let stops = 0;
  const srv = await chatPageServer(async (req, res, p) => {
    const json = b => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(b)); };
    if (p === '/api/chat/list') return json({ chats: [{ id: 'x', name: 'x' }] });
    if (p === '/term/api/open') return json({ kind: 'chat' });
    if (p === '/term/api/agent/image') { res.writeHead(200, { 'Content-Type': 'image/png' }); return res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64')); }
    if (p === '/term/api/agent/stop') { stops++; return json({ phase: 'run' }); }
    if (p === '/term/api/agent/stream') { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write(`data: ${JSON.stringify({ op: 'reset', items: [{ k: 'ai', at: Date.now(), text: `看图：\n\n![图](/tmp/截图.png)` }], phase: 'run', now: Date.now() })}\n\n`); return; }
  });
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  // 页面发出的「打断」按发出的先后记下：前两次 Esc 要是误发了打断，会排在最后那次真打断前面
  const sent = [];
  page.on('request', r => { if (r.url().includes('/term/api/agent/stop')) sent.push(r.url()); });
  try {
    await page.goto(`${srv.base}/term/chat?id=x`);
    await page.waitForSelector('.ai img.pic');
    // 看大图
    await page.click('.ai img.pic');
    await page.waitForSelector('#viewer:not([hidden])');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#viewer', { state: 'hidden' });
    // 输入法选字时按 Esc（取消候选）
    await page.focus('#text');
    await page.evaluate(() => {
      const t = document.getElementById('text');
      t.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 229, isComposing: true, bubbles: true }));
    });
    await page.evaluate(() => document.getElementById('text').dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '' })));
    // 平常按 Esc：打断
    await page.keyboard.press('Escape');
    for (let i = 0; i < 100 && !stops; i++) await page.waitForTimeout(50);
    assert.equal(stops, 1, '平常按 Esc 打断');
    assert.equal(sent.length, 1, '看大图时、输入法选字时按的 Esc 都没发打断，只有最后这次');
  } finally { await page.close(); srv.close(); }
});
