// 对话欢迎卡片按模板显示：template.json 的 welcome（英文在 en.welcome），没写用模板说明；对话列表带着它，对话页按界面语言显示，「·」开头的行画成列表
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCatbox } from '../server.mjs';
import { chatPageServer, openBrowser } from './_browser.mjs';

const plat = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const browser = await openBrowser();
test.after(() => browser?.close());

test('对话列表带上模板欢迎词：写了 welcome 用它，没写用说明', async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-welcome-'));
  try {
    const home = path.join(top, 'home'), tpls = path.join(top, 'templates'), a = path.join(top, 'a');
    const tpl = async (id, cfg) => { await mkdir(path.join(tpls, id), { recursive: true }); await writeFile(path.join(tpls, id, 'template.json'), JSON.stringify(cfg)); };
    await tpl('vid', { name: '视频', description: '一条视频', welcome: '这是一条视频。可以：\n· 剪', en: { name: 'Video', description: 'One video', welcome: 'One video:\n· Cut' } });
    await tpl('plain', { name: '普通', description: '普通说明', en: { name: 'Plain', description: 'Plain one' } });
    const chat = async (dir, j) => { await mkdir(path.join(dir, '.catbox'), { recursive: true }); await writeFile(path.join(dir, '.catbox', 'chat.json'), JSON.stringify(j)); };
    await chat(a, { id: 'a', name: '甲', template: 'vid' });
    await chat(path.join(a, 'b'), { id: 'b', name: '乙', template: 'plain' });
    await chat(path.join(a, 'c'), { id: 'c', name: '丙' });
    await mkdir(home, { recursive: true });
    await writeFile(path.join(home, 'roots.json'), JSON.stringify([{ id: 'a', dir: a }]));
    const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), templatesDir: tpls, agentOptions: { models: async () => ({}) } });
    await new Promise(r => box.server.listen(0, '127.0.0.1', r));
    try {
      const j = await (await fetch(`http://127.0.0.1:${box.server.address().port}/api/chat/list`)).json();
      const w = id => j.chats.find(x => x.id === id)?.welcome;
      assert.deepEqual(w('a'), { zh: '这是一条视频。可以：\n· 剪', en: 'One video:\n· Cut' });
      assert.deepEqual(w('a.b'), { zh: '普通说明', en: 'Plain one' }, '没写 welcome 用说明');
      assert.equal(w('a.c'), undefined, '空对话不带');
    } finally { box.server.closeAllConnections?.(); box.server.close(); }
  } finally { await rm(top, { recursive: true, force: true }); }
});

test('对话页欢迎卡片：标题是对话名，正文是模板欢迎词（按界面语言），没有就是原来那句', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const chats = [{ id: 'm.v', name: '第一条', welcome: { zh: '这是一条视频。可以：\n· 写稿\n· 剪辑', en: 'One video:\n· Script\n· Edit' } }, { id: 'm.x', name: '空的' }];
  const srv = await chatPageServer(async (req, res, p) => {
    const u = new URL(req.url, 'http://x');
    if (p === '/api/chat/list') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ chats })); }
    if (p === '/term/api/open') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"kind":"chat"}'); }
    if (p === '/term/api/agent/stream') { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write(`data: ${JSON.stringify({ op: 'reset', items: [], phase: 'idle', now: Date.now() })}\n\n`); return; }
  });
  const server = srv.server;
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  const card = () => page.evaluate(() => { const c = document.querySelector('.welcome'); return c && { h: c.querySelector('h2')?.textContent, lead: [...c.querySelectorAll('.wlead')].map(e => e.textContent), li: [...c.querySelectorAll('.wlist li')].map(e => e.textContent) }; });
  const base = `http://127.0.0.1:${server.address().port}/term/chat`;
  try {
    await page.goto(`${base}?id=m.v`);
    await page.waitForFunction(() => document.querySelector('.welcome .wlist'));
    assert.deepEqual(await card(), { h: '第一条', lead: ['这是一条视频。可以：'], li: ['写稿', '剪辑'] });
    await page.goto(`${base}?id=m.v&lang=en`);
    await page.waitForFunction(() => document.querySelector('.welcome .wlist'));
    assert.deepEqual(await card(), { h: '第一条', lead: ['One video:'], li: ['Script', 'Edit'] });
    await page.goto(`${base}?id=m.x`);
    await page.waitForFunction(() => document.querySelector('.welcome h2')?.textContent === '空的');
    assert.deepEqual((await card()).lead, ['这是一段下级对话，想做什么直接说就行。']);
  } finally {
    await page.close();
    server.closeAllConnections?.(); server.close();
  }
});

test('猫窝欢迎卡：还没装模板时不让用户敲 git clone，给「帮我装上…模板」的芯片，点了填进输入框（跟着界面语言）', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  let templates = [];
  const srv = await chatPageServer(async (req, res, p) => {
    const json = o => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (p === '/api/templates') return json({ templates });
    if (p === '/api/chat/list') return json({ chats: [] });
    if (p === '/term/api/open') return json({ kind: 'chat' });
    if (p === '/term/api/agent/stream') { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write(`data: ${JSON.stringify({ op: 'reset', items: [], phase: 'idle', now: Date.now() })}\n\n`); return; }
  });
  const server = srv.server;
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  const base = `http://127.0.0.1:${server.address().port}/term/chat?id=catbox`;
  const step2 = () => page.evaluate(() => { const s = document.querySelectorAll('.welcome .wstep')[1]; return { code: [...s.querySelectorAll('code')].map(e => e.textContent), chips: [...s.querySelectorAll('.qchip')].map(e => e.textContent), btns: [...s.querySelectorAll('.wbtn')].map(e => e.textContent) }; });
  try {
    await page.goto(base);
    await page.waitForFunction(() => document.querySelectorAll('.welcome .wstep')[1]?.querySelector('.qchip'));
    const s = await step2();
    assert.deepEqual(s.code, [], '不出 git clone');
    assert.equal(s.chips.length, 2);
    assert.match(s.chips[0], /旅游模板.*travelcat/);
    await page.locator('.welcome .wstep').nth(1).locator('.qchip').first().click();
    assert.equal(await page.inputValue('textarea'), s.chips[0], '点了只填进输入框');
    await page.goto(base + '&lang=en');
    await page.waitForFunction(() => document.querySelectorAll('.welcome .wstep')[1]?.querySelector('.qchip'));
    assert.match((await step2()).chips[0], /^Install the Travel template/);
    templates = [{ id: 'trip-planner', name: '旅游' }];
    await page.goto(base);
    await page.waitForFunction(() => document.querySelector('.welcome .wbtn'));
    assert.deepEqual(await step2(), { code: [], chips: [], btns: ['新对话：旅游'] }, '装了就是新建按钮');
  } finally {
    await page.close();
    server.closeAllConnections?.(); server.close();
  }
});

test('猫窝欢迎卡：醒目说明 Agent 默认直接动手，一键切「每步先问」再能切回', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  let ask = false;
  const posts = [];
  const srv = await chatPageServer(async (req, res, p) => {
    const json = o => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (p === '/api/agents' && req.method === 'POST') { let b = ''; for await (const c of req) b += c; posts.push({ body: JSON.parse(b), header: req.headers['x-catbox'] }); ask = !!JSON.parse(b).askBeforeAct; return json({ askBeforeAct: ask }); }
    if (p === '/api/agents') return json({ askBeforeAct: ask });
    if (p === '/api/templates') return json({ templates: [] });
    if (p === '/api/chat/list') return json({ chats: [] });
    if (p === '/term/api/open') return json({ kind: 'chat' });
    if (p === '/term/api/agent/stream') { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write(`data: ${JSON.stringify({ op: 'reset', items: [], phase: 'idle', now: Date.now() })}\n\n`); return; }
  });
  const server = srv.server;
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  const note = () => page.evaluate(() => { const b = document.querySelector('.welcome .wact'); return b && { h: b.querySelector('h3')?.textContent, btn: b.querySelector('button')?.textContent }; });
  try {
    await page.goto(`http://127.0.0.1:${server.address().port}/term/chat?id=catbox`);
    await page.waitForFunction(() => document.querySelector('.welcome .wact'));
    assert.deepEqual(await note(), { h: 'Agent 会直接动手', btn: '改成每步先问' });
    await page.click('.welcome .wact button');
    await page.waitForFunction(() => document.querySelector('.welcome .wact h3')?.textContent === '现在：每一步先问你');
    assert.deepEqual(posts, [{ body: { askBeforeAct: true }, header: '1' }]);
    await page.click('.welcome .wact button');
    await page.waitForFunction(() => document.querySelector('.welcome .wact h3')?.textContent === 'Agent 会直接动手');
    assert.equal(ask, false);
  } finally {
    await page.close();
    server.closeAllConnections?.(); server.close();
  }
});

test('猫窝欢迎卡：/api/agents 尚未返回或失败（askAct=null）时不重复渲染普通对话标题和导语', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const srv = await chatPageServer(async (req, res, p) => {
    const json = o => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (p === '/api/agents') { res.writeHead(500); res.end('err'); return; }
    if (p === '/api/templates') return json({ templates: [] });
    if (p === '/api/chat/list') return json({ chats: [] });
    if (p === '/term/api/open') return json({ kind: 'chat' });
    if (p === '/term/api/agent/stream') { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write(`data: ${JSON.stringify({ op: 'reset', items: [], phase: 'idle', now: Date.now() })}\n\n`); return; }
  });
  const server = srv.server;
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  try {
    await page.goto(`http://127.0.0.1:${server.address().port}/term/chat?id=catbox`);
    await page.waitForFunction(() => document.querySelector('.welcome h2'));
    const info = await page.evaluate(() => ({
      h2s: [...document.querySelectorAll('.welcome h2')].map(e => e.textContent),
      leads: [...document.querySelectorAll('.welcome .wlead')].map(e => e.textContent),
    }));
    assert.deepEqual(info.h2s, ['欢迎来到猫窝']);
    assert.equal(info.leads.length, 1);
  } finally {
    await page.close();
    server.closeAllConnections?.(); server.close();
  }
});
