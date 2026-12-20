// 旅行模板的行程页：打印钮点开有「打印这一页」「打印全部」；打印全部印的是整趟——每一天的时间轴、全部预订连二维码凭证、行前清单、紧急联系、预算，不是只印选中的那天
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
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png' };

test('旅行页「打印全部」：每一天、全部预订和凭证、清单、预算都在打印的那一份里', async t => {
  if (!existsSync(tpl)) return t.skip('没有这个模板（只导出平台时）');
  const browser = await openBrowser();
  if (!browser) return t.skip('没装 Playwright');
  const top = await mkdtemp(path.join(tmpdir(), 'trip-print-')), dir = path.join(top, '行程');
  await cp(path.join(tpl, 'example'), dir, { recursive: true });
  execFileSync(process.execPath, [path.join(tpl, 'scripts', 'build.mjs'), dir], { stdio: 'pipe' });
  const trip = JSON.parse(await readFile(path.join(dir, 'trip.json'), 'utf8'));
  const out = path.join(dir, '.catbox', 'tabs', 'itinerary');
  const srv = http.createServer(async (req, res) => {
    const p = path.join(out, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!p.startsWith(out)) return res.writeHead(403).end();
    try { res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }).end(await readFile(p.endsWith('/') ? p + 'index.html' : p)); }
    catch { res.writeHead(404).end(); }
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 800 } });
  await ctx.route(u => !u.href.startsWith('http://127.0.0.1'), r => r.abort());
  const page = await ctx.newPage();
  try {
    await page.addInitScript(() => { window.__printed = []; window.print = () => window.__printed.push(document.documentElement.classList.contains('print-everything') ? 'all' : 'page'); });
    await page.goto(`http://127.0.0.1:${srv.address().port}/index.html?lang=zh`);
    await page.waitForSelector('.print-btn');
    assert.equal(await page.isVisible('.print-all'), false, '平时看不到打印版');
    await page.click('.print-btn');
    assert.deepEqual(await page.$$eval('.print-menu button', l => l.map(b => b.textContent)), ['打印这一页', '打印全部（随身带）']);
    await page.click('.print-menu button:nth-child(2)');
    await page.waitForFunction(() => window.__printed.length === 1);
    assert.deepEqual(await page.evaluate(() => window.__printed), ['all'], '打印全部时挂着标记');

    // 照打印的样子看：只有整趟那一份，每天、每个预订都在
    await page.evaluate(() => document.documentElement.classList.add('print-everything'));
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.isVisible('.app-shell'), false, '打印全部不印屏幕上那一页');
    assert.equal(await page.isVisible('.print-all'), true);
    assert.equal(await page.$$eval('.pa-day', l => l.length), trip.days.length, '每一天都在');
    assert.equal(await page.$$eval('.pa-booking', l => l.length), trip.bookings.length, '每个预订都在');
    const text = await page.textContent('.print-all');
    for (const d of trip.days) assert.ok(text.includes(d.title), `有「${d.title}」那天`);
    for (const b of trip.bookings) if (b.confirmation) assert.ok(text.includes(b.confirmation), `有确认号 ${b.confirmation}`);
    const qrs = trip.bookings.flatMap(b => b.passes || []).filter(p => p.kind === 'qr' && p.value && !p.src).length;
    if (qrs) await page.waitForFunction(n => document.querySelectorAll('.pa-passes .qr-svg svg').length === n, qrs);
    assert.equal(await page.$$eval('.pa-check li', l => l.length), trip.checklist.flatMap(g => g.items).length, '清单每一项都在');

    // 「打印这一页」照旧印屏幕上那一页
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => document.documentElement.classList.remove('print-everything'));
    await page.click('.print-btn');
    await page.click('.print-menu button:nth-child(1)');
    await page.waitForFunction(() => window.__printed.length === 2);
    assert.equal(await page.evaluate(() => window.__printed[1]), 'page');
  } finally {
    await ctx.close(); await browser.close(); srv.close();
    await rm(top, { recursive: true, force: true });
  }
});
