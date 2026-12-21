// 返回（安卓返回键、边缘返回手势）先一层层关浮层：别的端口的模板页面（嵌了几层都行）开着的弹窗和 popover、
// 外壳自己的弹窗、全局弹窗里页面开着的弹窗，都关完了才翻栏
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCatbox } from '../server.mjs';
import { openBrowser } from './_browser.mjs';

const plat = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const browser = await openBrowser();
test.after(() => browser?.close());

test('返回先关浮层：模板页面和它里面嵌的页面的弹窗、外壳的弹窗、全局弹窗里的弹窗，关完才翻栏', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async t => {
  // 模板页面用的就是模板里那段（media 的 lang.js 末尾）
  const langFile = path.join(plat, '..', 'templates', 'media', 'media', 'web', 'lang.js');
  if (!existsSync(langFile)) { t.skip('独立导出的 platform 仓库不含 templates/'); return; }
  const lang = await readFile(langFile, 'utf8');
  const helper = lang.slice(lang.indexOf('\n// 外壳的返回'));
  assert.ok(helper.includes("catbox: 'overlay'"), '模板里有报浮层的那段');
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-back-'));
  const home = path.join(top, 'home'), proj = path.join(top, 'demo');
  await mkdir(home, { recursive: true });
  await mkdir(path.join(proj, '.catbox'), { recursive: true });
  const page = (body) => `<!doctype html><body>${body}<script>${helper}</script>`;
  const app = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (req.url.startsWith('/inner')) res.end(page('<div id="pp" popover>菜单</div>'));
    else res.end(page('<dialog id="dl">弹窗</dialog><iframe id="in" src="/inner"></iframe>'));
  });
  await new Promise(r => app.listen(0, '127.0.0.1', r));
  await writeFile(path.join(home, 'roots.json'), JSON.stringify([{ id: 'demo', dir: proj }]));
  await writeFile(path.join(proj, '.catbox', 'chat.json'), JSON.stringify({ id: 'demo', name: '演示', tabs: [{ name: '页面', url: `http://127.0.0.1:${app.address().port}/` }] }));
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}/`;
  const tab = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    await tab.goto(base);
    const paneIs = v => tab.waitForFunction(x => document.body.dataset.pane === x, v);
    await tab.tap('.mtop-tabs button[data-pane="left"]');
    await paneIs('left');
    await tab.tap('.node[data-id="demo"] button.name');
    await tab.waitForFunction(() => document.querySelector('.node[data-id="demo"][aria-current="true"]'));
    await tab.tap('.mtop-tabs button[data-pane="right"]');
    await paneIs('right');
    const outer = async () => { for (let i = 0; i < 100; i++) { const f = tab.frames().find(x => x.url().startsWith(`http://127.0.0.1:${app.address().port}/`) && !x.url().includes('/inner')); if (f && await f.evaluate(() => document.readyState === 'complete').catch(() => false)) return f; await tab.waitForTimeout(50); } throw new Error('页面没出来'); };
    const f = await outer();
    const inner = f.childFrames()[0];
    await inner.waitForLoadState();
    const pane = () => tab.evaluate(() => document.body.dataset.pane);
    assert.equal(await pane(), 'right');
    const back = () => tab.evaluate(() => window.catboxBack());
    // 页面开了浮层要发消息报给外壳：从那一框再发一条探针给外壳，探针到了，前面那条报告一定已经处理过（同一来源的消息按先后送到）
    const reported = async fr => {
      await tab.evaluate(() => { window.__probe = 0; addEventListener('message', function h(e) { if (e.data?.probe) { window.__probe = 1; removeEventListener('message', h); } }); });
      await fr.evaluate(() => new Promise(r => setTimeout(() => { window.top.postMessage({ probe: 1 }, '*'); r(); })));
      await tab.waitForFunction(() => window.__probe === 1);
    };
    const until = async (fn, msg) => { for (let i = 0; i < 60; i++) { if (await fn()) return; await tab.waitForTimeout(50); } assert.fail(msg); };

    // 别的端口的页面开着弹窗：返回先关它，不翻栏
    await f.evaluate(() => document.getElementById('dl').showModal());
    await reported(f);
    assert.equal(await back(), true);
    await until(() => f.evaluate(() => !document.getElementById('dl').open), '页面里的弹窗该关了');
    assert.equal(await pane(), 'right', '关弹窗不翻栏');

    // 页面里再嵌的页面开着 popover：同样先关
    await inner.evaluate(() => document.getElementById('pp').showPopover());
    await reported(inner);
    assert.equal(await back(), true);
    await until(() => inner.evaluate(() => !document.getElementById('pp').matches(':popover-open')), '嵌着的页面里的 popover 该关了');
    assert.equal(await pane(), 'right');

    // 外壳自己的弹窗（改名）
    await tab.evaluate(() => document.getElementById('rename-dlg').showModal());
    assert.equal(await back(), true);
    assert.equal(await tab.evaluate(() => document.getElementById('rename-dlg').open), false, '外壳的改名弹窗也关');

    // 全局弹窗里页面开着的弹窗先关，弹窗本身第二下才关
    await tab.evaluate(() => window.postMessage({ catbox: 'popup', title: '测试', url: '/raw/catbox/tabs/settings/index.html' }, location.origin));
    await tab.waitForFunction(() => document.getElementById('popup')?.open === true);
    // 先等到是设置页本身载好（开头那份空白页也是 complete，换页时一下子没有 body）
    await tab.waitForFunction(() => { const d = document.getElementById('popup-frame')?.contentDocument; return !!d?.body && d.readyState === 'complete' && d.location.pathname.endsWith('/tabs/settings/index.html'); });
    await tab.evaluate(() => { const d = document.getElementById('popup-frame').contentDocument; const x = d.createElement('dialog'); x.id = 'inpop'; d.body.append(x); x.showModal(); });
    assert.equal(await back(), true);
    assert.deepEqual(await tab.evaluate(() => [document.getElementById('popup').open, document.getElementById('popup-frame').contentDocument.getElementById('inpop').open]), [true, false], '先关弹窗里页面的弹窗');
    assert.equal(await back(), true);
    assert.equal(await tab.evaluate(() => document.getElementById('popup').open), false, '再关全局弹窗');

    // 都关完了：翻回对话栏
    assert.equal(await back(), true);
    await until(async () => (await pane()) === 'mid', '没有浮层了才翻栏');
  } finally {
    await tab.close();
    box.server.closeAllConnections?.(); box.server.close(); app.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
