// 选了深色（或浅色）皮肤、系统却是另一种时（网页、手机里打开）：等服务页、「需要工具」页、「页面还没生成」页的字色跟皮肤走，不跟系统走
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCatbox } from '../server.mjs';
import { openBrowser } from './_browser.mjs';

const platRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGES = ['/raw/catbox/tabs/wait/index.html?id=catbox&url=http://127.0.0.1:1/', '/raw/catbox/tabs/need/index.html?id=catbox&url=x', '/raw/catbox/tabs/还没有/index.html'];
const INK = { dark: 'rgb(236, 238, 243)', light: 'rgb(20, 21, 26)' };

test('皮肤和系统深浅相反时，平台说明页的字色跟皮肤', async t => {
  const browser = await openBrowser();
  if (!browser) return t.skip('没装 Playwright');
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-theme-')), home = path.join(top, 'home');
  await mkdir(home, { recursive: true });
  const box = createCatbox({ home, selfDir: platRoot, agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}`;
  try {
    for (const [skin, system] of [['dark', 'light'], ['light', 'dark']]) {
      await writeFile(path.join(home, 'theme.json'), JSON.stringify({ mode: skin, lang: 'zh' }));
      const ctx = await browser.newContext({ colorScheme: system });
      // 只看样式：页面自己的脚本（查工具、等服务好了就跳走）不跑
      await ctx.route(/\/(need|wait)\.js(\?|$)/, r => r.abort());
      const page = await ctx.newPage();
      for (const p of PAGES) {
        await page.goto(base + p);
        await page.waitForFunction(() => [...document.styleSheets].some(s => (s.href || '').endsWith('/theme.css')));
        const ink = await page.evaluate(() => getComputedStyle(document.body).color);
        assert.equal(ink, INK[skin], `${skin} 皮肤、系统 ${system}：${p} 字色该跟皮肤`);
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
    await new Promise(r => box.server.close(r));
    await rm(top, { recursive: true, force: true });
  }
});
