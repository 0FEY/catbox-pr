// 外壳窗口的两种样子共用一份页面：Mac 外壳把红绿灯嵌进页面（页面要给它让位置、顶上当拖动条，html 带 .app）；
// Windows 外壳有系统标题栏（浏览器身份多带 CatboxFramed），页面不让位置；普通浏览器两样都不带。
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

test('外壳样式：Mac 外壳给红绿灯让位置，Windows 外壳（有系统标题栏）和浏览器不让', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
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
        try { return await page.evaluate(() => document.documentElement.classList.contains('app')); }
        catch (e) { if (i > 20) throw e; await page.waitForLoadState('load'); }
      }
    } finally { await ctx.close(); }
  };
  try {
    assert.equal(await look(`${chrome} CatboxApp`), true, 'Mac 外壳：让位置');
    assert.equal(await look(`${chrome} CatboxApp CatboxFramed`), false, 'Windows 外壳：系统标题栏，不让');
    assert.equal(await look(chrome), false, '浏览器：不让');
  } finally {
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
