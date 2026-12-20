// 左栏取一次要一秒半以上（电脑忙、网慢、树大）：轮询不能一份顶一份、一份都画不上；别处改的名字、归档照样跟上，同一时间只有一份在取
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCatbox } from '../server.mjs';
import { openBrowser } from './_browser.mjs';

const plat = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const browser = await openBrowser();
test.after(() => browser?.close());

test('左栏取得慢：别处改名照样画上，同时只有一份在取；归档后点了别的不被拽回', { skip: browser ? false : '这台机器没装 Playwright' }, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-slowtree-'));
  const home = path.join(top, 'home'), proj = path.join(top, 'proj');
  await mkdir(path.join(proj, '.catbox'), { recursive: true });
  await writeFile(path.join(proj, '.catbox', 'chat.json'), JSON.stringify({ id: 'proj', name: '原来的名字' }));
  for (const sub of ['甲', '乙']) { await mkdir(path.join(proj, sub, '.catbox'), { recursive: true }); await writeFile(path.join(proj, sub, '.catbox', 'chat.json'), JSON.stringify({ id: sub === '甲' ? 'a' : 'b', name: sub })); }
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, 'roots.json'), JSON.stringify([{ id: 'proj', dir: proj }]));
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}`;
  const page = await browser.newPage({ viewport: { width: 1280, height: 700 } });
  let inFlight = 0, most = 0, hits = 0;
  try {
    await page.goto(`${base}/`);
    await page.waitForSelector('.node[data-id="proj"]');
    // 从这里起每份左栏都要两秒才回来
    await page.route(u => u.pathname === '/api/tree', async r => {
      inFlight++; hits++; most = Math.max(most, inFlight);
      await new Promise(res => setTimeout(res, 2000));
      inFlight--;
      // 自己取回来再交给页面：电脑很忙时 route.continue() 放行的请求偶尔一直不回，测的就成了测试工具
      try { const resp = await r.fetch(); await r.fulfill({ response: resp }); } catch { await r.abort().catch(() => {}); }
    });
    const ren = await fetch(`${base}/api/tree/rename`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Catbox': '1' }, body: JSON.stringify({ id: 'proj', name: '别处改的名字' }) });
    assert.equal(ren.status, 200);
    await page.waitForFunction(() => document.querySelector('.node[data-id="proj"] button.name')?.textContent.includes('别处改的名字'), null, { timeout: 30000 });
    assert.ok(most <= 1, `同一时间只该有一份左栏在取，最多时有 ${most} 份`);
    // 右键归档开着的这段，等左栏的工夫点去了别的对话：不能被拽回上级
    await page.evaluate(() => window.catboxGo('proj.a'));
    await page.waitForFunction(() => document.querySelector('.node[data-id="proj.a"]')?.getAttribute('aria-current') === 'true');
    await page.click('.node[data-id="proj.a"] button.name', { button: 'right' });
    await page.waitForSelector('#drop', { state: 'visible' });
    await page.click('#drop');
    await page.waitForSelector('#notice[open] #notice-yes');
    await page.click('#notice-yes');
    await page.waitForFunction(() => !document.querySelector('#notice[open]'));
    await page.waitForTimeout(300);
    await page.click('.node[data-id="proj.b"] button.name');
    const hits0 = hits;
    await page.waitForFunction(() => !document.querySelector('.node[data-id="proj.a"]'), null, { timeout: 30000 }).catch(async e => {
      const st = await page.evaluate(() => ({ vis: document.visibilityState, focus: document.hasFocus(), pick: document.querySelector('.node[aria-current="true"]')?.dataset.id, notice: document.querySelector('#notice[open]')?.textContent, nodes: [...document.querySelectorAll('.node')].map(x => x.dataset.id) }));
      const tree = await fetch(`${base}/api/tree`).then(r => r.json()).then(j => j.nodes.map(n => n.id)).catch(x => x.message);
      throw new Error(`${e.message} 页面：${JSON.stringify(st)} 服务端：${JSON.stringify(tree)} 在取：${inFlight} 等的时候取了 ${hits - hits0} 份`);
    });
    // 归档那边自己还要再等一份左栏（两秒）才收尾：等到连着 2.5 秒没有左栏在取（电脑忙时比两秒久得多，不能只等固定几秒）
    for (let quiet = 0, t0 = Date.now(); quiet < 5 && Date.now() - t0 < 60000; ) { await page.waitForTimeout(500); quiet = inFlight ? 0 : quiet + 1; }
    assert.equal(await page.evaluate(() => document.querySelector('.node[aria-current="true"]')?.dataset.id), 'proj.b', '归档后点了别的对话，不该被拽回上级');
  } finally {
    await page.close();
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('左栏那份一直不回（网络半断）：到点放掉再取，别处改的名照样画上，不永远卡住', { skip: browser ? false : '这台机器没装 Playwright' }, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-hungtree-'));
  const home = path.join(top, 'home'), proj = path.join(top, 'proj');
  await mkdir(path.join(proj, '.catbox'), { recursive: true });
  await writeFile(path.join(proj, '.catbox', 'chat.json'), JSON.stringify({ id: 'proj', name: '原来的名字' }));
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, 'roots.json'), JSON.stringify([{ id: 'proj', dir: proj }]));
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}`;
  const page = await browser.newPage({ viewport: { width: 1280, height: 700 } });
  try {
    await page.goto(`${base}/`);
    await page.waitForSelector('.node[data-id="proj"]');
    // 下一份左栏一直挂着不回（不放行也不断开），之后的照常
    let held = 0;
    await page.route(u => u.pathname === '/api/tree', r => { if (held++ === 0) return; void r.continue().catch(() => {}); });
    // 别处改名：事件叫外壳来取，这一份被挂住；到点放掉后自己再取一次，不等兜底的慢轮询
    const ren = await fetch(`${base}/api/tree/rename`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Catbox': '1' }, body: JSON.stringify({ id: 'proj', name: '别处改的名字' }) });
    assert.equal(ren.status, 200);
    for (let i = 0; i < 40 && !held; i++) await page.waitForTimeout(100);
    assert.equal(held, 1, '要有一份被挂住');
    await page.waitForFunction(() => document.querySelector('.node[data-id="proj"] button.name')?.textContent.includes('别处改的名字'), null, { timeout: 25000 });
  } finally {
    await page.close();
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
