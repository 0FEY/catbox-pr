// 对话改名后开着的地方跟着换：对话页欢迎卡的标题、右栏还没生成的页（模板默认空白页上写着对话名）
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
const skip = browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）';

test('改名：外壳把新名字告诉开着的对话页，右栏空白页换成新名字', { skip }, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-rename-'));
  const home = path.join(top, 'home'), tpls = path.join(top, 'templates'), trip = path.join(top, 'trip');
  await mkdir(path.join(tpls, 'trip'), { recursive: true });
  await writeFile(path.join(tpls, 'trip', 'template.json'), JSON.stringify({ name: '旅行', description: '一趟旅行', en: { name: 'Trip', description: 'A trip' }, tabs: [{ id: 'plan', name: '行程', file: 'site/index.html', empty: 'empty.html' }] }));
  await writeFile(path.join(tpls, 'trip', 'empty.html'), '<html><body><h1 id="t">{{name}}</h1></body></html>');
  await mkdir(path.join(trip, '.catbox'), { recursive: true });
  await writeFile(path.join(trip, '.catbox', 'chat.json'), JSON.stringify({ id: 'trip', name: '旧名字', template: 'trip' }));
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, 'roots.json'), JSON.stringify([{ id: 'trip', dir: trip }]));
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), templatesDir: tpls, agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}`;
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  // 对话页换成一张只记收到什么的小页
  await page.route('**/term/chat**', r => r.fulfill({ contentType: 'text/html', body: '<script>addEventListener("message",e=>{if(e.data&&e.data.catbox==="name")(parent.__names||(parent.__names=[])).push(e.data.name)})</script>' }));
  const plan = () => page.frames().find(f => /\/raw\/trip\/site\/index\.html/.test(f.url()));
  try {
    await page.goto(base);
    await page.click('#tree .node[data-id="trip"] .name');
    await page.waitForFunction(() => document.querySelector('iframe[src*="/raw/trip/site/index.html"]'));
    await page.waitForFunction(() => true);
    for (let i = 0; i < 50 && (await plan()?.evaluate(() => document.getElementById('t')?.textContent).catch(() => '')) !== '旧名字'; i++) await page.waitForTimeout(100);
    assert.equal(await plan().evaluate(() => document.getElementById('t').textContent), '旧名字');
    const r = await fetch(`${base}/api/tree/rename`, { method: 'POST', headers: { 'X-Catbox': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'trip', name: '新名字' }) });
    assert.equal(r.status, 200);
    await page.waitForFunction(() => (window.__names || []).includes('新名字'), null, { timeout: 5000 });
    let shown = '';
    for (let i = 0; i < 50 && shown !== '新名字'; i++) { await page.waitForTimeout(100); shown = await plan()?.evaluate(() => document.getElementById('t')?.textContent).catch(() => '') || ''; }
    assert.equal(shown, '新名字', '右栏空白页换成新名字');
  } finally {
    await page.close();
    await new Promise(r => box.server.close(r)); await box.stop?.();
    await rm(top, { recursive: true, force: true });
  }
});

test('对话页收到新名字：欢迎卡标题跟着换', { skip }, async () => {
  const srv = await chatPageServer(async (req, res, p) => {
    if (p === '/api/chat/list') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ chats: [{ id: 'm.v', name: '旧名字' }] })); }
    if (p === '/term/api/open') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"kind":"chat"}'); }
    if (p === '/term/api/agent/stream') { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write(`data: ${JSON.stringify({ op: 'reset', items: [], phase: 'idle', now: Date.now() })}\n\n`); return; }
  });
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  try {
    await page.goto(`http://127.0.0.1:${srv.server.address().port}/term/chat?id=m.v`);
    await page.waitForFunction(() => document.querySelector('.welcome h2')?.textContent === '旧名字');
    await page.evaluate(() => window.postMessage({ catbox: 'name', name: '新名字' }, '*'));
    await page.waitForFunction(() => document.querySelector('.welcome h2')?.textContent === '新名字', null, { timeout: 3000 });
  } finally { await page.close(); srv.server.closeAllConnections?.(); srv.server.close(); }
});
