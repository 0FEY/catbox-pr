// 猫窝「开发 › 代码」的测试：标题「测试」，提交、推送、审核、模拟一框四排，点档名弹窗看这一档测些什么，写着测的是不是现在这份代码和最近一次；一根柱子一次，点了在外壳弹窗里看那一次的详情（没过的、找到的问题）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openBrowser } from './_browser.mjs';

const plat = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const browser = await openBrowser();
test.after(() => browser?.close());

test('测试页：四类一框四排，一根柱子一次，点了弹窗看详情', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };
  const at = new Date(2026, 11, 17, 3, 5).getTime();
  const run = (i, more) => ({ at: at - i * 86400e3, ok: true, pass: 291, fail: 0, durationMs: 200000 + i * 1000, ...more });
  let detail = null;
  const dev = { tests: { configured: true, command: 'npm test', runs: [], e2e: {}, tiers: [
    { id: 'commit', name: '提交', command: 'npm test', current: true, last: run(0), runs: Array.from({ length: 8 }, (_, i) => run(i)) },
    { id: 'push', name: '推送', command: 'npm run test:push', current: false, live: { at, doing: ['推送档自动测试'] }, last: run(0, { ok: false, pass: 2, fail: 1, skipped: 1, durationMs: 600000, failed: ['推送档自动测试'] }),
      runs: [run(0, { ok: false, pass: 2, fail: 1, skipped: 1, durationMs: 600000, failed: ['推送档自动测试'] }), run(1, { durationMs: 3725000, partial: true })] },
    { id: 'review', name: '优化', command: 'catbox-test-optimize', current: false, last: null, runs: [] },
    { id: 'tester', name: '模拟', command: 'catbox-test-user', current: false, live: { at, stopWhen: '额度剩一成', doing: ['设备两两互测'] }, last: null,
      runs: [run(0, { pass: 1, fail: 1, durationMs: 3600e3 }), run(1, { pass: 3, fail: 1, durationMs: 3600e3 }), run(2, { pass: 4, fail: 0, bugs: 8, durationMs: 3600e3 })] },
  ] }, uncommitted: { files: 0, list: [] }, unpushed: { commits: 1, list: [] }, recent: [{ hash: 'a1b2c3d', at, message: '修复提交历史弹窗', unpushed: true }] };
  let commitInfo = null;
  const server = http.createServer(async (req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    if (p === '/api/dev') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(dev)); }
    if (p === '/api/dev/test-tier') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ tier: { id: 'tester', name: '模拟', command: 'catbox-test-user' }, sections: [{ title: '规定动作', note: '先做完', items: [{ name: '推送档', note: '跑 npm run test:push' }] }, { title: '核心那批', items: [{ name: 'test/a.test.mjs', ms: 4200 }] }] })); }
    if (p === '/api/dev/test-run') { res.writeHead(detail ? 200 : 404, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(detail || {})); }
    if (p === '/api/dev/commit') { res.writeHead(commitInfo ? 200 : 404, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(commitInfo || { error: '找不到这条提交' })); }
    if (p.startsWith('/api/')) { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{}'); }
    let file = '';
    if (p.startsWith('/raw/catbox/')) file = path.join(plat, decodeURIComponent(p.slice(12)));
    else if (p === '/i18n.js') file = path.join(plat, 'web/i18n.js');
    else if (p === '/loading.svg') file = path.join(plat, 'web/loading.svg');
    else if (p === '/theme.css') { res.writeHead(200, { 'Content-Type': 'text/css' }); return res.end(''); }
    const body = file && await readFile(file).catch(() => null);
    if (!body) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const page = await browser.newPage({ viewport: { width: 900, height: 900 } });
  try {
    await page.goto(`http://127.0.0.1:${server.address().port}/raw/catbox/tabs/dev/index.html?id=catbox#tests`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.tier[data-tier="tester"]', { timeout: 5000 });
    const tiers = await page.$$eval('.tier', gs => gs.map(g => ({ id: g.dataset.tier, name: g.querySelector('.tier-name').textContent, head: g.querySelector('.tier-head').textContent,
      bars: g.querySelectorAll('.bar').length, empty: g.querySelector('.empty')?.textContent || '' })));
    assert.equal(await page.$$eval('.tiers', g => g.length), 1, '四类在一个框里');
    assert.equal(await page.$eval('.tiers > .gname', g => g.textContent.trim()), '测试', '框顶标题写「测试」');
    assert.deepEqual(tiers.map(t => t.id), ['commit', 'push', 'review', 'tester'], '一类一排');
    assert.deepEqual(tiers.map(t => t.name), ['提交', '推送', '优化', '模拟']);
    assert.deepEqual(await page.$$eval('#body .group:not(.tiers) > .gname', gs => gs.map(g => g.querySelector('.gname-left > span')?.textContent.trim())), ['提交历史'], '测试只有这四排：没有覆盖矩阵、耗时趋势，下面接提交历史');
    assert.equal(await page.$eval('#cards', c => c.hidden || !c.children.length), true, '上面没有卡片');
    assert.equal(await page.$('#runtest'), null, '不放「跑测试」按钮');
    assert.equal(tiers[0].bars, 8, '每跑一次一根');
    assert.match(tiers[0].head, /测的就是它.*12-17 03:05 · 3m 20s.*291 通过/, '写着最近一次哪天几点、跑了多久、结果');
    assert.match(tiers[1].head, /正在跑.*推送档自动测试.*10m 0s.*1 失败/, '正在跑的一档写着正在测什么');
    assert.match(await page.$eval('.tier[data-tier="tester"] .tier-now', e => e.textContent), /停止条件：额度剩一成/, '模拟的停止条件写在正在跑那一行');
    const liveH = await page.$eval('.tier[data-tier="push"] .tier-now', e => e.getBoundingClientRect().height);
    assert.ok(liveH > 0 && liveH < 28, `正在测信息单行显示不撑高（实际 ${liveH}px）`);
    assert.equal(tiers[1].bars, 3, '正在跑的这次还没记进历次：最右边先放一根闪着的');
    assert.equal(await page.$$eval('.tier[data-tier="push"] .bar.running', b => b.length), 1);
    assert.equal(await page.$$eval('.tier[data-tier="commit"] .tier-now', b => b.length), 0, '没在跑的不写');
    assert.match(tiers[2].empty, /未跑过/);
    // 柱子颜色都按通过率：全过绿、没过就黄到红（按没过的比例）；提交、推送没过一成全红，优化、模拟没过一半才全红，找到多少问题不影响
    const hues = async id => page.$$eval(`.tier[data-tier="${id}"] .bar:not(.running)`, bs => bs.map(b => Number(/oklch\([^ ]+ [^ ]+ (\d+)/.exec(b.style.getPropertyValue('--c'))?.[1])));
    assert.ok((await hues('commit')).every(h => h === 145), '全过的是绿');
    assert.deepEqual(await hues('push'), [145, 25], '没过三分之一：红；全过：绿（老的在左）');
    assert.deepEqual(await hues('tester'), [145, 58, 25], '全过（找到八个问题也算）绿、没过四分之一橙、没过一半红');
    // 点柱子：历史柱子和正在跑的柱子、正在跑标签都能打开详情弹窗
    await page.evaluate(() => { window.__pop = []; Object.defineProperty(window, 'parent', { value: { postMessage: m => window.__pop.push(m) } }); });
    await page.click('.tier[data-tier="push"] button.bar.running');
    const livePop = await page.evaluate(() => window.__pop[0]);
    assert.equal(livePop?.catbox, 'popup');
    assert.match(livePop.url, /^\/raw\/catbox\/tabs\/dev\/run\.html\?tier=push&at=\d+$/);
    await page.click('.tier[data-tier="push"] button.tag.run');
    assert.equal((await page.evaluate(() => window.__pop[1]))?.url, livePop.url, '点「正在跑」标签也能点开弹窗');
    await page.click('.tier[data-tier="push"] .tier-now');
    assert.equal((await page.evaluate(() => window.__pop[2]))?.url, livePop.url, '点正在测的内容也能点开弹窗');
    await page.locator('.tier[data-tier="push"] button.bar:not(.running)').last().click();
    const pop = await page.evaluate(() => window.__pop[3]);
    assert.equal(pop?.catbox, 'popup');
    assert.match(pop.url, /^\/raw\/catbox\/tabs\/dev\/run\.html\?tier=push&at=\d+$/);
    assert.match(pop.title, /推送 · 12-17 03:05/);
    // 点档名：弹窗看这一档测些什么
    await page.click('.tier[data-tier="tester"] .tier-title');
    const plan = await page.evaluate(() => window.__pop[4]);
    assert.equal(plan?.catbox, 'popup');
    assert.equal(plan.url, '/raw/catbox/tabs/dev/tier.html?tier=tester');
    assert.match(plan.title, /模拟 · 测些什么/);
    // 点提交历史里的提交：外壳弹窗打开提交详情
    await page.click('.commit-row[data-hash="a1b2c3d"]');
    const cpop = await page.evaluate(() => window.__pop[5]);
    assert.equal(cpop?.catbox, 'popup');
    assert.equal(cpop.url, '/raw/catbox/tabs/dev/commit.html?hash=a1b2c3d');
    assert.equal(cpop.title, '提交详情 · a1b2c3d');
    commitInfo = {
      hash: 'a1b2c3d',
      fullHash: 'a1b2c3d4e5f67890a1b2c3d4e5f67890a1b2c3d4',
      at,
      author: 'Dev',
      subject: '修复提交历史弹窗',
      body: '补充改动文件与代码差异',
      unpushed: true,
      stats: { files: 2, added: 3, deleted: 1 },
      files: [
        { path: 'platform/tabs/dev/dev.js', status: 'M', added: 3, deleted: 1, binary: false, diff: '@@ -1,2 +1,4 @@\n-old\n+new\n+more' },
        { path: 'platform/web/icon.png', status: 'A', added: 0, deleted: 0, binary: true, diff: '' },
      ],
    };
    await page.goto(`http://127.0.0.1:${server.address().port}${cpop.url}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.cm-diff');
    const cmText = await page.textContent('#commit');
    for (const w of ['修复提交历史弹窗', '补充改动文件与代码差异', 'a1b2c3d', '未推送', 'platform/tabs/dev/dev.js', '+new', '-old', '二进制文件变更']) assert.ok(cmText.includes(w), `提交弹窗里有「${w}」`);
    assert.equal(await page.$$eval('.cm-diff[open]', l => l.length), 2, '小提交默认展开差异');
    await page.click('.cm-sec-acts button');
    assert.equal(await page.$$eval('.cm-diff[open]', l => l.length), 0, '点折叠全部收起');
    await page.click('.cm-file:first-child');
    assert.equal(await page.$$eval('.cm-diff[open]', l => l.length), 1, '点文件列表自动展开对应差异');
    // 英文模式下提交弹窗界面文案不留中文（提交说明等用户数据照原样）
    await page.goto(`http://127.0.0.1:${server.address().port}${cpop.url}&lang=en`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.cm-diff');
    const cmHan = await page.evaluate(() => [...document.querySelectorAll('#commit *')].filter(e => !e.closest('[translate="no"]') && [...e.childNodes].some(n => n.nodeType === 3 && /[\u4e00-\u9fff]/.test(n.nodeValue))).map(e => e.textContent));
    assert.deepEqual(cmHan, [], '英文界面提交弹窗不剩中文');
    await page.goto(`http://127.0.0.1:${server.address().port}${plan.url}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.plan-list');
    const planText = await page.textContent('#plan');
    for (const w of ['catbox-test-user', '规定动作', '先做完', '推送档', 'npm run test:push', '核心那批', 'test/a.test.mjs', '4s']) assert.ok(planText.includes(w), `测些什么里有「${w}」`);
    // 详情页：各步、没过的、找到的问题
    detail = { tier: { id: 'push', name: '推送' }, at, ok: false, pass: 2, fail: 1, durationMs: 600000, steps: [{ name: '推送档自动测试', ok: false, note: '两条没过', durationMs: 1000 }, { name: '提交档（npm test）', ok: true, durationMs: 2000 }],
      bugs: [{ title: '甲页面报错', status: 'fixed', commit: 'abc123' }, { title: '要不要改乙', status: 'triage' }] };
    await page.goto(`http://127.0.0.1:${server.address().port}${pop.url}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.run-list');
    const text = await page.textContent('#run');
    assert.match(text, /600000|10m 0s/);
    for (const w of ['推送档自动测试', '两条没过', '提交档（npm test）', '甲页面报错', '已修', 'abc123', '要不要改乙', '待议']) assert.ok(text.includes(w), `详情里有「${w}」`);
    await page.goto(`http://127.0.0.1:${server.address().port}/raw/catbox/tabs/dev/index.html?id=catbox&lang=en#tests`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.tier[data-tier="tester"]', { timeout: 5000 });
    await page.waitForFunction(() => document.querySelector('.tier .tier-name')?.textContent === 'Commit');
    assert.deepEqual(await page.$$eval('.tier .tier-name', ns => ns.map(n => n.textContent.trim())), ['Commit', 'Push', 'Optimize', 'Simulate'], '英文界面也是四排');
    const han = await page.$$eval('.tier', gs => gs.flatMap(g => [...g.querySelectorAll('*')].filter(e => !e.closest('[translate="no"]') && [...e.childNodes].some(n => n.nodeType === 3 && /[\u4e00-\u9fff]/.test(n.textContent))).map(e => e.textContent)));
    assert.deepEqual(han, [], '英文界面四排里不剩中文');
    await page.screenshot({ path: path.join(process.env.CATBOX_SHOT_DIR || '/tmp', 'tiers-en.png') }).catch(() => {});
  } finally {
    await page.close();
    server.closeAllConnections?.(); server.close();
  }
});
