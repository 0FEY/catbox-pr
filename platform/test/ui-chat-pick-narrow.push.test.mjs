// 中栏很窄（拖到最窄、平板竖屏的三栏）：输入框底下那颗模型按钮（连额度圈和生图那一截）不撑出去压住话筒和发送
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatPageServer, openBrowser } from './_browser.mjs';

const browser = await openBrowser();
test.after(() => browser?.close());

test('中栏很窄：模型按钮缩在自己那块里，模型名省略，不压住话筒', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const srv = await chatPageServer(async (req, res, p) => {
    const json = b => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(b)); };
    if (p === '/api/chat/list') return json({ chats: [{ id: 'x', name: 'x' }] });
    if (p === '/term/api/open') return json({ kind: 'chat' });
    if (p === '/term/api/agent/stream') { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write(`data: ${JSON.stringify({ op: 'reset', items: [], phase: 'idle', now: Date.now() })}\n\n`); return; }
  });
  // 电脑上（外壳宽）只是中栏窄：窗口给宽的，页面本身压到 320
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  try {
    await page.goto(`${srv.base}/term/chat?id=x`);
    await page.waitForSelector('#text');
    await page.addStyleTag({ content: 'html { width: 320px; overflow-x: hidden; }' });
    await page.evaluate(() => {
      const d = { catbox: 'tune', agent: 'claude', model: 'opus', effort: 'medium', tunes: {},
        models: [{ agent: 'claude', model: 'opus', name: 'Opus', group: 'Claude', efforts: ['medium', 'high'] }],
        image: { agent: 'codex', name: 'Codex', options: [{ agent: 'codex', name: 'Codex' }] } };
      window.dispatchEvent(new MessageEvent('message', { data: d, source: window.parent }));
      window.dispatchEvent(new MessageEvent('message', { data: { catbox: 'usage', agent: 'claude', model: 'opus', windows: [{ key: 'five', label: '5 小时', left: 60, resetAt: Date.now() + 3600e3 }] }, source: window.parent }));
    });
    await page.waitForSelector('#model-btn .plabel');
    const got = await page.evaluate(() => {
      const r = s => document.querySelector(s).getBoundingClientRect();
      const btn = r('#model-btn'), mic = r('#mic'), under = r('.under');
      const parts = [...document.querySelectorAll('#model-btn > *')].filter(e => e.getClientRects().length).map(e => Math.round(e.getBoundingClientRect().right));
      return { btnRight: Math.round(btn.right), underRight: Math.round(under.right), micLeft: Math.round(mic.left), partsRight: Math.max(...parts) };
    });
    assert.ok(got.btnRight <= got.underRight + 1, `按钮不超出自己那块：${JSON.stringify(got)}`);
    assert.ok(got.partsRight <= got.micLeft, `按钮里的东西不压住话筒：${JSON.stringify(got)}`);
  } finally { await page.close(); srv.close(); }
});
