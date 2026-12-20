// 提问卡片的「其他」框：输入法按回车确认选字（Safari 报的是 keyCode 229、isComposing 已经是 false）不提交，平常回车才提交
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatPageServer, openBrowser } from './_browser.mjs';

const browser = await openBrowser();
test.after(() => browser?.close());

test('提问卡片「其他」框：输入法确认选字的回车不提交，平常回车提交', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const answers = [];
  const ask = { k: 'ask', kind: 'question', id: 'q1', at: Date.now(), questions: [{ q: '去哪？', options: [{ label: '海边' }, { label: '山里' }] }] };
  const srv = await chatPageServer(async (req, res, p) => {
    const json = b => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(b)); };
    if (p === '/api/chat/list') return json({ chats: [{ id: 'x', name: 'x' }] });
    if (p === '/term/api/open') return json({ kind: 'chat' });
    if (p === '/term/api/agent/answer') { let b = ''; for await (const c of req) b += c; answers.push(JSON.parse(b).reply); return json({}); }
    if (p === '/term/api/agent/stream') { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write(`data: ${JSON.stringify({ op: 'reset', items: [ask], phase: 'ask', now: Date.now() })}\n\n`); return; }
  });
  const page = await browser.newPage();
  try {
    await page.goto(`${srv.base}/term/chat?id=x`);
    await page.waitForSelector('.qask input');
    await page.fill('.qask input', 'gu');
    await page.evaluate(() => document.querySelector('.qask input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, isComposing: false, bubbles: true, cancelable: true })));
    await page.waitForTimeout(300);
    assert.deepEqual(answers, [], '确认选字的回车不提交');
    await page.fill('.qask input', '古镇');
    await page.press('.qask input', 'Enter');
    for (let i = 0; i < 30 && !answers.length; i++) await page.waitForTimeout(50);
    assert.deepEqual(answers, [{ answers: [['古镇']] }]);
  } finally { await page.close(); srv.close(); }
});
