// 旅行模板的行程页：手机上「预订」表当天那一列整列放得下（时间不被屏幕边截断），跨天的列接在右边露出一截、能往右滑；页脚日期不拆成两行；宽屏不出横向滚动
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, cp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openBrowser } from './_browser.mjs';

const tpl = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../templates/trip-planner');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.json': 'application/json' };

test('旅行页预订表：手机上当天那列放得下、跨天列露一截，宽屏不横滑', async t => {
  if (!existsSync(tpl)) return t.skip('没有这个模板（只导出平台时）');
  const browser = await openBrowser();
  if (!browser) return t.skip('没装 Playwright');
  const dir = path.join(await mkdtemp(path.join(tmpdir(), 'trip-narrow-')), '行程');
  await cp(path.join(tpl, 'example'), dir, { recursive: true });
  execFileSync(process.execPath, [path.join(tpl, 'scripts', 'build.mjs'), dir], { stdio: 'pipe' });
  const out = path.join(dir, '.catbox', 'tabs', 'itinerary');
  const srv = http.createServer(async (req, res) => {
    const p = path.join(out, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!p.startsWith(out)) return res.writeHead(403).end();
    try { res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }).end(await readFile(p.endsWith('/') ? p + 'index.html' : p)); }
    catch { res.writeHead(404).end(); }
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}/index.html?lang=zh`;
  try {
    for (const width of [320, 390]) {
      const ctx = await browser.newContext({ viewport: { width, height: 760 }, hasTouch: true, isMobile: true });
      await ctx.route(u => !u.href.startsWith('http://127.0.0.1'), r => r.abort());
      const page = await ctx.newPage();
      await page.goto(url);
      // 行程页的时长：中文界面不混英文单位（3h、2h 10m），一行写完、不出那一栏
      const durs = await page.$$eval('.v-time small', els => els.map(e => { const p = e.parentElement.getBoundingClientRect(), r = e.getBoundingClientRect(); return { t: e.textContent, lines: e.getClientRects().length, out: r.right > p.right + 1 }; }));
      assert.ok(durs.length > 0);
      for (const d of durs) {
        assert.doesNotMatch(d.t, /\d\s*[hm]\b/, `${width} 宽：中文界面时长混了英文单位「${d.t}」`);
        assert.ok(d.lines === 1 && !d.out, `${width} 宽：时长「${d.t}」折行或出了那一栏`);
      }
      await page.locator('[role=tab]', { hasText: '预订' }).first().click();
      const r = await page.locator('.booking-matrix').evaluate(tb => {
        const vw = innerWidth;
        const daily = [...tb.querySelectorAll('.is-daily .m-top, .is-daily .m-title')].map(e => e.getBoundingClientRect().right);
        const lane = tb.querySelector('.is-lane')?.getBoundingClientRect();
        return { vw, dailyRight: Math.max(...daily), laneLeft: lane?.left, wrap: tb.parentElement.scrollWidth > tb.parentElement.clientWidth };
      });
      assert.ok(r.dailyRight <= r.vw, `${width} 宽：当天那列被屏幕边截断 ${JSON.stringify(r)}`);
      assert.ok(r.laneLeft < r.vw - 12 && r.laneLeft > r.vw - 60, `${width} 宽：跨天列该露出一截 ${JSON.stringify(r)}`);
      assert.ok(r.wrap, '跨天列在右边、能往右滑');
      const date = JSON.parse(await readFile(path.join(dir, 'trip.json'), 'utf8')).updatedAt;
      const lines = await page.locator('.app-footer').evaluate((f, d) => {
        const w = document.createTreeWalker(f, NodeFilter.SHOW_TEXT); let n;
        while ((n = w.nextNode())) { const i = n.data.indexOf(d); if (i < 0) continue; const rg = document.createRange(); rg.setStart(n, i); rg.setEnd(n, i + d.length); return new Set([...rg.getClientRects()].map(x => Math.round(x.top))).size; }
        return 0;
      }, date);
      assert.equal(lines, 1, `${width} 宽：页脚的更新日期 ${date} 被拆成两行`);
      await ctx.close();
    }
    // 外壳说浅色皮肤、系统却是深色：catboxTone 和 postMessage 两条路都得变浅，不能把 data-mode 删掉落回系统深色
    for (const via of ['hook', 'message']) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 700 }, colorScheme: 'dark' });
      await ctx.route(u => !u.href.startsWith('http://127.0.0.1'), r => r.abort());
      const page = await ctx.newPage();
      await page.goto(url);
      await page.locator('[role=tab]').first().waitFor();
      await page.evaluate(v => v === 'hook' ? window.catboxTone('light') : window.postMessage({ catbox: 'tone', tone: 'light' }, '*'), via);
      await page.waitForFunction(() => document.documentElement.dataset.mode === 'light', null, { timeout: 3000 }).catch(() => {});
      const got = await page.evaluate(() => ({ mode: document.documentElement.dataset.mode, bg: getComputedStyle(document.body).backgroundColor }));
      assert.deepEqual(got, { mode: 'light', bg: 'rgb(255, 255, 255)' }, `浅色皮肤（${via}）`);
      await ctx.close();
    }
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 800 } });
    await ctx.route(u => !u.href.startsWith('http://127.0.0.1'), r => r.abort());
    const page = await ctx.newPage();
    await page.goto(url);
    await page.locator('[role=tab]', { hasText: '预订' }).first().click();
    const wide = await page.locator('.matrix-wrap').evaluate(w => w.scrollWidth - w.clientWidth);
    assert.ok(wide <= 1, `宽屏预订表不该横滑：多出 ${wide}px`);
    await ctx.close();
  } finally {
    srv.close();
    await browser.close();
    await rm(path.dirname(dir), { recursive: true, force: true });
  }
});
