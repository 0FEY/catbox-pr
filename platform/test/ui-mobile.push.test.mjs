// 手机界面回归：无头浏览器里按手机尺寸点一遍，拦下修过又坏的界面问题。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCatbox } from '../server.mjs';
import { chatPageServer, openBrowser, phonePage } from './_browser.mjs';

const plat = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const browser = await openBrowser();
const ui = { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' };
test.after(() => browser?.close());

// 对话页单独起：/term/chat 和同目录文件取 lib/agent/，/raw/catbox/ 取平台目录；
// 发出去的话记下来；fail 里写的路径按次数先回 500
async function chatServer({ fail = {} } = {}) {
  const sent = [], hits = {};
  const srv = await chatPageServer(async (req, res, p) => {
    hits[p] = (hits[p] || 0) + 1;
    if (fail[p] && hits[p] <= fail[p]) { res.writeHead(500); return res.end(); }
    if (p === '/term/api/agent/send') {
      let b = ''; for await (const c of req) b += c;
      sent.push(JSON.parse(b || '{}').text);
      res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"ok":true}');
    }
    // 别的接口照原样回 404（对话页按连不上处理）
    if (p.startsWith('/term/api/') || p.startsWith('/api/')) { res.writeHead(404); return res.end(); }
  });
  return { server: srv.server, sent, hits, base: srv.base };
}

test('手机顶上三个主标签：窄屏（320、360）、英文也不压在全屏、刷新钮和左边换电脑钮上；宽一点的照样居中', ui, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-ui-'));
  const home = path.join(top, 'home');
  await mkdir(home, { recursive: true }); await writeFile(path.join(home, 'roots.json'), '[]');
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}`;
  try {
    for (const lang of ['zh', 'en']) for (const width of [320, 360, 375, 414]) {
      const ctx = await browser.newContext({ viewport: { width, height: 700 }, hasTouch: true, isMobile: true });
      const page = await ctx.newPage();
      await page.goto(`${base}/?lang=${lang}`);
      await page.waitForSelector('#mtop [data-pane="right"]');
      await page.click('#mtop [data-pane="right"]');
      await page.waitForSelector('#mtop-full', { state: 'visible' });
      // 安卓壳里左边还有现在连的电脑名
      await page.evaluate(() => { const h = document.getElementById('hostbtn'); h.hidden = false; document.getElementById('hostname').textContent = '一台名字很长的工作电脑'; });
      // 机器忙时量早了钮还没排好（位置是 0）：等排好、不再变了再比（最多 3 秒）
      const measure = () => page.evaluate(() => {
        const tabs = [...document.querySelectorAll('.mtop-tabs button')].map(b => b.getBoundingClientRect());
        const right = Math.min(...['#mtop-full', '#mtop-refresh'].map(s => document.querySelector(s).getBoundingClientRect().left));
        const host = document.getElementById('hostbtn').getBoundingClientRect().right;
        const mid = (tabs[0].left + tabs.at(-1).right) / 2;
        return { right: Math.round(right - Math.max(...tabs.map(t => t.right))), left: Math.round(Math.min(...tabs.map(t => t.left)) - host), off: Math.round(Math.abs(mid - innerWidth / 2)) };
      });
      let r = await measure();
      for (let i = 0, was = ''; i < 60; i++) { await page.waitForTimeout(50); const n = await measure(); if (JSON.stringify(n) === was && n.right >= 4 && n.left >= 0) { r = n; break; } was = JSON.stringify(n); r = n; }
      assert.ok(r.right >= 4, `${lang} ${width}：标签压到右边的钮 ${JSON.stringify(r)}`);
      assert.ok(r.left >= 0, `${lang} ${width}：标签压到换电脑钮 ${JSON.stringify(r)}`);
      if (width >= 414) assert.ok(r.off <= 2, `${lang} ${width}：宽屏照样居中 ${JSON.stringify(r)}`);
      await ctx.close();
    }
  } finally {
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('手机：服务慢、还没起好就点了「页面」或「列表」：起好后停在点的那一栏，不被拽回对话', ui, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-ui-'));
  const home = path.join(top, 'home');
  await mkdir(home, { recursive: true }); await writeFile(path.join(home, 'roots.json'), '[]');
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}`;
  try {
    for (const pane of ['right', 'left']) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true });
      const page = await ctx.newPage();
      let hold; const held = new Promise(r => { hold = r; });
      await page.route('**/api/tree*', async route => { await held; await route.continue(); });
      await page.goto(base + '/');
      await page.waitForSelector(`#mtop [data-pane="${pane}"]`);
      await page.click(`#mtop [data-pane="${pane}"]`);
      await page.waitForTimeout(300);
      const got = page.waitForResponse(r => r.url().includes('/api/tree'));
      hold();
      await got;
      await page.waitForTimeout(1200);
      const at = await page.evaluate(() => { const c = document.getElementById('cols'), w = c.clientWidth; return c.scrollLeft < w * 0.5 ? 'left' : c.scrollLeft > w * 1.5 ? 'right' : 'mid'; });
      assert.equal(at, pane, `点了 ${pane}，起好后被挪到 ${at}`);
      await ctx.close();
    }
  } finally {
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
