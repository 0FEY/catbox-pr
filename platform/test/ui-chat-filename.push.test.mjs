// 对话里自己贴的文件：卡片上写的是看得出来的名字——不带存的时候加的「时间-随机码-」前缀，Windows 路径（反斜杠）也只显示文件名
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatPageServer, openBrowser } from './_browser.mjs';

const browser = await openBrowser();
test.after(() => browser?.close());

test('对话页：贴的文件卡片显示原来的名字，不露存盘前缀和整条路径', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const items = [
    { k: 'me', text: '看看这两个\n（贴了一个文件：/home/u/uploads/play/20261218-042159-8dd8-购物清单.txt）\n（贴了一个文件：C:\\Users\\u\\CatBox\\uploads\\play\\20261218-042201-0a1f-报价单.xlsx）' },
    { k: 'ai', text: '好' },
  ];
  const srv = await chatPageServer(async (req, res, p) => {
    if (p === '/api/chat/list') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ chats: [{ id: 'k', name: '测试' }] })); }
    if (p === '/term/api/open') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"kind":"chat"}'); }
    if (p === '/term/api/agent/stream') { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write(`data: ${JSON.stringify({ op: 'reset', items, phase: 'idle', now: Date.now() })}\n\n`); return; }
  });
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  try {
    await page.goto(`${srv.base}/term/chat?id=k&lang=zh`);
    await page.waitForFunction(() => document.querySelectorAll('.thumb .fname').length === 2);
    assert.deepEqual(await page.$$eval('.thumb .fname', e => e.map(x => x.textContent)), ['购物清单.txt', '报价单.xlsx']);
    assert.deepEqual(await page.$$eval('.thumb .badge', e => e.map(x => x.textContent)), ['TXT', 'XLSX']);
  } finally { await page.close(); srv.close(); }
});
