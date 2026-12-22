// 外壳窗口的几种样子共用一份页面：Mac 外壳把红绿灯嵌进页面（页面要给它让位置、顶上当拖动条，html 带 .app）；
// Windows 外壳没有系统标题栏、三个按钮浮在右上角（浏览器身份带 CatboxOverlay，html 带 .wco，页面最顶上垫一条拖动条，爪印挪上去）；
// 别的系统有系统标题栏（CatboxFramed），页面不让位置；普通浏览器都不带。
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

test('外壳样式：Mac 外壳给红绿灯让位置，Windows 外壳顶上垫一条拖动条，有系统标题栏的外壳和浏览器都不让', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-frame-'));
  const home = path.join(top, 'home');
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, 'roots.json'), '[]');
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}/`;
  const chrome = 'Mozilla/5.0 (X11) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
  const look = async ua => {
    const ctx = await browser.newContext({ userAgent: ua, viewport: { width: 1280, height: 800 } });
    try {
      const page = await ctx.newPage();
      await page.goto(base);
      // 外壳页刚起来时还会换一次页，撞上就等新页面载完再取
      for (let i = 0; ; i++) {
        try {
          return await page.evaluate(() => {
            const strip = document.querySelector('.wtop'), r = strip && getComputedStyle(strip);
            return { app: document.documentElement.classList.contains('app'), strip: !!r && r.display !== 'none' ? { h: strip.getBoundingClientRect().height, top: strip.getBoundingClientRect().top, drag: r.getPropertyValue('-webkit-app-region'), same: r.backgroundColor === getComputedStyle(document.querySelector('.bar')).backgroundColor, paws: getComputedStyle(document.querySelector('.grip .paws')).display } : null };
          });
        }
        catch (e) { if (i > 20) throw e; await page.waitForLoadState('load'); }
      }
    } finally { await ctx.close(); }
  };
  try {
    assert.deepEqual(await look(`${chrome} CatboxApp`), { app: true, strip: null }, 'Mac 外壳：让位置');
    assert.deepEqual(await look(`${chrome} CatboxApp CatboxOverlay`), { app: false, strip: { h: 36, top: 0, drag: 'drag', same: true, paws: 'none' } }, 'Windows 外壳：最顶上一条 36 高、能拖、和顶栏同色的条（跟 os-shell 的 TITLE_H 一样高），爪印挪到条上');
    assert.deepEqual(await look(`${chrome} CatboxApp CatboxFramed`), { app: false, strip: null }, '有系统标题栏的外壳：不让');
    assert.deepEqual(await look(chrome), { app: false, strip: null }, '浏览器：不让');
  } finally {
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('Windows 外壳：右上角三个按钮的高度跟页面顶上那条一样，底色跟顶栏同色、深浅各一套', async () => {
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(path.join(plat, 'app', 'os-shell.mjs'), 'utf8'), css = await readFile(path.join(plat, 'web', 'shell.css'), 'utf8');
  const h = Number(/export const TITLE_H = (\d+)/.exec(src)[1]);
  assert.match(css, new RegExp(`\\.wco \\.wtop \\{[^}]*height: ${h}px`), '页面那条和按钮同高');
  const bar = (re) => re.exec(css)[1].toLowerCase();
  const dark = bar(/^:root \{[^}]*--bar: (#[0-9a-f]+)/m), light = bar(/prefers-color-scheme: light\) \{ :root \{[^}]*--bar: (#[0-9a-f]+)/);
  assert.match(src, new RegExp(`dark \\? \\{ color: '${dark}'[^}]*\\} : \\{ color: '${light}'`), '按钮底色和顶栏同色');
});
