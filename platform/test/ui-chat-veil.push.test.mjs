// 对话页「正在加载记录」遮罩：Agent 还在起（warming）、记录先到了（被打断的提示、刚说的话），就该揭开，不能一直盖到 Agent 起完。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatPageServer, openBrowser } from './_browser.mjs';

const browser = await openBrowser();
test.after(() => browser?.close());

test('对话页：Agent 还在起时来了记录，揭开「正在加载记录」', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  let push = null;
  const srv = await chatPageServer(async (req, res, p) => {
    if (p === '/term/api/open') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"kind":"chat","warming":true}'); }
    if (p === '/term/api/agent/stream') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
      const say = m => res.write(`data: ${JSON.stringify(m)}\n\n`);
      say({ op: 'reset', items: [], phase: 'run', warming: true, hasResume: true, now: Date.now() });
      push = say;
      return;
    }
  });
  const server = srv.server;
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  try {
    await page.goto(`http://127.0.0.1:${server.address().port}/term/chat?id=demo`);
    await page.waitForFunction(() => !document.getElementById('cover').hidden);
    assert.ok(push, '连上了记录流');
    push({ op: 'put', i: 0, item: { k: 'note', text: '上次退出时这一轮被打断了，接着做', at: Date.now() } });
    await page.waitForFunction(() => document.getElementById('cover').hidden, null, { timeout: 3000 });
  } finally {
    await page.close();
    server.closeAllConnections?.(); server.close();
  }
});

test('对话页：连不上电脑或服务重启返回 502/503 时，显示存在这台设备上的上次记录，不盖遮罩', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  let mode = 'ok';
  const srv = await chatPageServer(async (req, res, p) => {
    if (mode === 'hang' && p.startsWith('/term/api/')) return new Promise(() => {});   // 断了：一直挂着不回
    if ((mode === '502' || mode === '503') && p === '/term/api/open') {
      res.writeHead(Number(mode), { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ proxy: true, error: '对话服务正在重启' }));
    }
    if (p === '/term/api/open') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"kind":"chat"}'); }
    if (p === '/term/api/agent/stream') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
      res.write(`data: ${JSON.stringify({ op: 'reset', items: [{ k: 'me', text: '行程排好了吗', at: Date.now() }, { k: 'ai', text: '排好了，第一天去 贝伦塔', at: Date.now() }], phase: 'idle', now: Date.now() })}\n\n`);
      return;
    }
  });
  const server = srv.server;
  const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
  const url = `http://127.0.0.1:${server.address().port}/term/chat?id=trip`;
  try {
    await page.goto(url);
    await page.waitForFunction(() => document.body.innerText.includes('第一天去 贝伦塔'));
    await page.waitForTimeout(1200);   // 存进这台设备
    for (const m of ['hang', '502', '503']) {
      mode = m;
      await page.goto(url);
      await page.waitForFunction(() => document.body.innerText.includes('第一天去 贝伦塔'), null, { timeout: 3000 });
      await page.waitForTimeout(600);
      assert.equal(await page.evaluate(() => document.getElementById('cover').hidden), true, `${m} 时已有本地缓存不能盖「对话服务重连中…」遮罩`);
    }
    // 别的对话不串
    mode = 'hang';
    await page.goto(url.replace('trip', 'other'));
    await page.waitForTimeout(800);
    assert.equal(await page.evaluate(() => document.body.innerText.includes('贝伦塔')), false);
  } finally {
    await page.close();
    server.closeAllConnections?.(); server.close();
  }
});

test('对话页：离线时输入框写「离线中，连上后再发」，点发送不发、字留着；连上了照常发', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const sent = [];
  const srv = await chatPageServer(async (req, res, p) => {
    if (p === '/term/api/agent/send') { let b = ''; for await (const c of req) b += c; sent.push(JSON.parse(b || '{}').text); res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{}'); }
    if (p === '/term/api/agent/stream') { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write(`data: ${JSON.stringify({ op: 'reset', items: [], phase: 'idle', now: Date.now() })}\n\n`); return; }
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
  try {
    await page.goto(`${srv.base}/term/chat?id=trip`);
    await page.waitForFunction(() => document.getElementById('cover').hidden);
    await page.evaluate(() => postMessage({ catbox: 'offline', on: true }, '*'));   // 外壳转来的
    await page.waitForFunction(() => document.getElementById('text').placeholder === '离线中，连上后再发');
    await page.fill('#text', '明天几点出发');
    await page.click('#go');
    await page.waitForTimeout(500);
    assert.deepEqual(sent, [], '离线不发');
    assert.equal(await page.inputValue('#text'), '明天几点出发', '字留着');
    await page.evaluate(() => postMessage({ catbox: 'offline', on: false }, '*'));
    await page.click('#go');
    for (let i = 0; i < 30 && !sent.length; i++) await page.waitForTimeout(100);
    assert.deepEqual(sent, ['明天几点出发'], '连上了照常发');
  } finally { await page.close(); srv.close(); }
});

test('对话页：这段对话已经不在了（清单里没有）：说一声，不一直显示「正在打开」、不每两秒重开', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  let opens = 0;
  const srv = await chatPageServer(async (req, res, p) => {
    if (p === '/term/api/open') { opens++; res.writeHead(404, { 'Content-Type': 'application/json' }); return res.end('{"error":"清单里没有这一条"}'); }
  });
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  try {
    await page.goto(`${srv.base}/term/chat?id=gone`);
    await page.waitForFunction(() => /不在了/.test(document.getElementById('cover')?.textContent || ''), null, { timeout: 5000 });
    const n = opens;
    await page.waitForTimeout(4500);
    assert.equal(opens, n, `不该自己一直重开：又开了 ${opens - n} 次`);
  } finally { await page.close(); srv.close(); }
});
