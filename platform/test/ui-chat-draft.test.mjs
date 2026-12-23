// 输入框里的话存在这台设备上：网络不好发了没回音时刷新页面，话还在；对话里已经有这句了就不再放回；服务器确认收到就删
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatPageServer, openBrowser } from './_browser.mjs';

const browser = await openBrowser();
test.after(() => browser?.close());

test('对话页草稿：发了没回音刷新还在，送到了就清掉', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const state = { items: [{ k: 'ai', text: '你好' }], sendOk: false, sent: [] };
  const srv = await chatPageServer(async (req, res, p) => {
    const json = body => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (p === '/api/chat/list') return json({ chats: [{ id: 'k', name: '京都' }] });
    if (p === '/term/api/open') return json({ kind: 'chat' });
    if (p === '/term/api/agent/stream') { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write(`data: ${JSON.stringify({ op: 'reset', items: state.items, phase: 'done', now: Date.now() })}\n\n`); return; }
    if (p === '/term/api/agent/send') {
      let body = ''; for await (const c of req) body += c;
      state.sent.push(JSON.parse(body).text);
      if (state.sendOk) return json({});
      return new Promise(() => {}); // 网络不好：一直没回音
    }
  });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const box = () => page.evaluate(() => document.getElementById('text').value);
  const stored = () => page.evaluate(() => localStorage.getItem('catbox-draft:k'));
  try {
    await page.goto(`${srv.base}/term/chat?id=k`);
    await page.waitForFunction(() => document.querySelector('.row.ai'));
    await page.fill('#text', '网络不好时打的一段话');
    await page.click('#go');   // 手机上回车是换行，点发送钮
    await page.waitForFunction(() => !document.getElementById('text').value);
    assert.deepEqual(state.sent, ['网络不好时打的一段话']);
    // 发了没回音就刷新：话放回输入框
    await page.reload();
    await page.waitForFunction(() => document.querySelector('.row.ai'));
    assert.equal(await box(), '网络不好时打的一段话', '刷新以后话还在');
    // 其实送到了：对话里有这句（送出之后的「我」），刷新后不再放回、草稿删掉
    state.items = [...state.items, { k: 'me', text: '网络不好时打的一段话', at: Date.now() }];
    await page.reload();
    await page.waitForFunction(() => document.querySelector('.row.me'));
    assert.equal(await box(), '', '对话里已经有了：输入框不再放回');
    assert.equal(await stored(), null, '草稿删掉');
    // 网络好：服务器确认收到就删
    state.sendOk = true;
    await page.fill('#text', '这句能送到');
    assert.match(await stored(), /这句能送到/, '打字时就存下');
    await page.click('#go');   // 手机上回车是换行，点发送钮
    await page.waitForFunction(() => !localStorage.getItem('catbox-draft:k'));
    assert.equal(await box(), '');
  } finally { await ctx.close(); srv.close(); }
});

test('这台设备存满了（别段的离线记录占着）：草稿照样存下，腾掉的是最旧的离线记录', { skip: browser ? false : '这台机器没装 Playwright' }, async () => {
  const srv = await chatPageServer(async (req, res, p) => {
    const json = body => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (p === '/api/chat/list') return json({ chats: [{ id: 'k', name: '京都' }] });
    if (p === '/term/api/open') return json({ kind: 'chat' });
    if (p === '/term/api/agent/stream') { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write(`data: ${JSON.stringify({ op: 'reset', items: [{ k: 'ai', text: '你好' }], phase: 'done', now: Date.now() })}\n\n`); return; }
  });
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  try {
    await page.goto(`${srv.base}/term/chat?id=k`);
    await page.waitForFunction(() => document.querySelector('.row.ai'));
    const filled = await page.evaluate(() => {
      const keys = [], chunk = 'x'.repeat(256 * 1024);
      for (let i = 0; i < 200; i++) {
        const k = `catbox-items:old${i}`;
        try { localStorage.setItem(k, chunk); keys.push(k); } catch { break; }
      }
      localStorage.setItem('catbox-items', JSON.stringify(keys.slice(0, -1)));
      // 剩下的零头也占满
      let pad = 0;
      for (let n = 128 * 1024; n >= 1;) { try { localStorage.setItem(`catbox-items:pad${pad++}`, 'y'.repeat(n)); } catch { n = Math.floor(n / 2); } }
      try { localStorage.setItem('probe', 'z'.repeat(64)); localStorage.removeItem('probe'); return false; } catch { return keys.length; }
    });
    assert.ok(filled, '存满了');
    await page.fill('#text', '存满了也要记住这句话');
    await page.waitForFunction(() => /记住这句话/.test(localStorage.getItem('catbox-draft:k') || ''), null, { timeout: 5000 });
    assert.equal(await page.evaluate(() => localStorage.getItem('catbox-items:old0')), null, '腾掉的是最旧的');
  } finally { await ctx.close(); srv.close(); }
});

test('草稿带附件和技能刷新后放回；提问卡片选了一半遇到重画不丢', { skip: browser ? false : '这台机器没装 Playwright' }, async () => {
  const items = [
    { k: 'me', text: '开始', at: 1 },
    { k: 'ask', id: 'ask-1', kind: 'question', questions: [
      { q: '第一题', options: [{ label: '选A' }, { label: '选B' }] },
      { q: '第二题', options: [{ label: '选C' }, { label: '选D' }] },
    ] },
  ];
  let sendSkills = null;
  const srv = await chatPageServer(async (req, res, p) => {
    const json = body => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (p === '/api/chat/list') return json({ chats: [{ id: 'k', name: '京都' }] });
    if (p === '/term/api/open') return json({ kind: 'chat' });
    if (p === '/term/api/agent/stream') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ op: 'reset', items, phase: 'wait', now: Date.now() })}\n\n`);
      sendSkills = () => res.write(`data: ${JSON.stringify({ op: 'skills', skills: [{ name: 'demo', desc: '测试技能' }] })}\n\n`);
      return;
    }
  });
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  try {
    await page.addInitScript(() => {
      if (!localStorage.getItem('catbox-draft:k')) {
        localStorage.setItem('catbox-draft:k', JSON.stringify({
          text: '',
          at: Date.now(),
          files: [{ file: 'uploads/a.txt', kind: 'file', name: 'a.txt' }],
          skill: 'demo',
        }));
      }
    });
    await page.goto(`${srv.base}/term/chat?id=k`);
    await page.waitForSelector('.row.qask .qchip');
    assert.match(await page.textContent('#pics'), /a\.txt/, '草稿里的附件放回来了');
    assert.match(await page.textContent('.skillchip'), /\/demo/, '草稿里的技能放回来了');
    // 选第一题的「选A」，再触发技能列表到达引起重画：第一题仍应保持选中
    await page.click('.row.qask .qchip:has-text("选A")');
    assert.equal(await page.getAttribute('.row.qask .qchip:has-text("选A")', 'aria-pressed'), 'true');
    sendSkills?.();
    await page.waitForFunction(() => document.querySelector('.row.qask .qchip')?.getAttribute('aria-pressed') === 'true');
    assert.equal(await page.getAttribute('.row.qask .qchip:has-text("选A")', 'aria-pressed'), 'true', '重画后已选状态不丢');
  } finally { await ctx.close(); srv.close(); }
});
