// 对话页干的活那一行灰字（「跑命令 …」「看 文件名」）：界面是英文时前面的动作换成英文，后面的命令、文件名原样不翻
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatPageServer, openBrowser } from './_browser.mjs';

const browser = await openBrowser();
test.after(() => browser?.close());

test('对话页步骤：动作按界面语言换，内容不翻', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const items = [{ k: 'me', text: '改一下周日' }, { k: 'tools', list: ['看 trip.json', '跑命令 重建行程页', '搜 天龙寺 开放时间'], n: 3 }, { k: 'ai', text: '好了' }];
  const srv = await chatPageServer(async (req, res, p) => {
    if (p === '/api/chat/list') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ chats: [{ id: 'k', name: '京都' }] })); }
    if (p === '/term/api/open') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"kind":"chat"}'); }
    if (p === '/term/api/agent/stream') { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write(`data: ${JSON.stringify({ op: 'reset', items, phase: 'idle', now: Date.now() })}\n\n`); return; }
  });
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  const steps = () => page.evaluate(() => { const d = document.querySelector('details'); return d && { sum: d.querySelector('summary span').textContent, li: [...d.querySelectorAll('li')].map(e => e.textContent) }; });
  try {
    await page.goto(`${srv.base}/term/chat?id=k&lang=en`);
    await page.waitForFunction(() => document.querySelector('details li'));
    assert.deepEqual(await steps(), { sum: 'Search 天龙寺 开放时间', li: ['Read trip.json', 'Run 重建行程页', 'Search 天龙寺 开放时间'] }, '英文：动作换成英文，命令和关键词原样');
    await page.goto(`${srv.base}/term/chat?id=k&lang=zh`);
    await page.waitForFunction(() => document.querySelector('details li'));
    assert.deepEqual(await steps(), { sum: '搜 天龙寺 开放时间', li: ['看 trip.json', '跑命令 重建行程页', '搜 天龙寺 开放时间'] }, '中文照旧');
  } finally { await page.close(); srv.close(); }
});

test('对话页英文：Agent 提问卡片的「其他」框、回答下面的复制钮、输入框的提示都是英文，不留中文', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const ask = { k: 'ask', kind: 'question', id: 'q1', at: Date.now(), questions: [{ q: 'Which one?', multi: true, options: [{ label: 'A' }, { label: 'B' }] }] };
  const srv = await chatPageServer(async (req, res, p) => {
    if (p === '/api/chat/list') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ chats: [{ id: 'k', name: 'k' }] })); }
    if (p === '/term/api/open') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"kind":"chat"}'); }
    if (p === '/term/api/agent/stream') { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write(`data: ${JSON.stringify({ op: 'reset', items: [{ k: 'me', text: 'go' }, { k: 'ai', at: Date.now(), text: '回答里的字照原样\n\n```\nx\n```' }, ask], phase: 'ask', now: Date.now() })}\n\n`); return; }
  });
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  try {
    await page.goto(`${srv.base}/term/chat?id=k&lang=en`);
    await page.waitForSelector('.qask input');
    assert.equal(await page.$eval('.qask input', e => e.placeholder), 'Other');
    const han = await page.evaluate(() => [...document.querySelectorAll('*')].flatMap(e => ['title', 'aria-label', 'placeholder'].map(a => e.getAttribute(a)).filter(v => v && /[\u4e00-\u9fff]/.test(v))));
    assert.deepEqual(han, [], '提示里还有中文');
    assert.match(await page.textContent('.ai'), /回答里的字照原样/, '回答本身不翻');
  } finally { await page.close(); srv.close(); }
});
