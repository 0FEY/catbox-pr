// 对话里表格的长英文词：窄屏（手机）上不拆成两行，放得下就整词显示，表格宽了整张左右滑
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatPageServer, openBrowser } from './_browser.mjs';

const browser = await openBrowser();
test.after(() => browser?.close());

// 词在单元格里占几行：把词包成 range，量它的包围盒有几段
const linesOf = word => {
  const cell = [...document.querySelectorAll('.ai td')].find(td => td.textContent.includes(word));
  if (!cell) return 0;
  const node = [...cell.childNodes].find(n => n.nodeType === 3 && n.data.includes(word)) || cell.firstChild;
  const text = node?.data ?? '', at = text.indexOf(word);
  if (!node || at < 0) return 0;
  const r = document.createRange(); r.setStart(node, at); r.setEnd(node, at + word.length);
  return [...r.getClientRects()].filter(x => x.width > 0 && x.height > 0).length;
};

test('窄屏表格：长英文词（YouTube）不拆成两行', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  // 第二列内容长，浏览器会把首列压到最小宽度；首列的长英文词放不下时不该被拆成两行
  const table = '| 平台 | 结果 |\n|---|---|\n| 视频号 | 页面提示「已取消置顶」，那条已不在列表最前面 |\n| YouTube | 没有置顶功能，「精选视频」没碰 |\n| TikTok | 本来就没有置顶 |';
  const items = [{ k: 'ai', at: Date.now(), text: `四家的置顶都撤掉了。\n\n${table}` }];
  const srv = await chatPageServer(async (req, res, p) => {
    if (p === '/api/chat/list') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ chats: [{ id: 'k', name: 'k' }] })); }
    if (p === '/term/api/open') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"kind":"chat"}'); }
    if (p === '/term/api/agent/stream') { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write(`data: ${JSON.stringify({ op: 'reset', items, phase: 'idle', now: Date.now() })}\n\n`); return; }
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
  try {
    await page.goto(`${srv.base}/term/chat?id=k&lang=zh`);
    await page.waitForSelector('.ai td');
    const lines = await page.evaluate(linesOf, 'YouTube');
    assert.equal(lines, 1, `窄屏表格里「YouTube」应整词一行，实际拆成了 ${lines} 行`);
  } finally { await page.close(); srv.close(); }
});
