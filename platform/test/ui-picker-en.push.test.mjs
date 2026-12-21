// 选模型面板在英文界面：额度那一行（5 小时、每周、多久后恢复、星期几）和 Agent 名字里的「(本地)」都是英文
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { openBrowser } from './_browser.mjs';

const browser = await openBrowser();
test.after(() => browser?.close());
const src = f => readFile(new URL(`../${f}`, import.meta.url), 'utf8');

test('选模型面板英文：额度行和 Agent 名字没有中文', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const page = await browser.newPage();
  try {
    for (const [lang, han] of [['en', false], ['zh', true]]) {
      await page.setContent('<body></body>');
      await page.evaluate(l => { window.CATBOX_LANG = l; }, lang);
      await page.addScriptTag({ content: await src('web/i18n.js') });
      await page.addScriptTag({ content: await src('lib/agent/model-picker.js') });
      const text = await page.evaluate(async () => {
        const P = window.catboxPicker, now = Date.now();
        const lines = P.usageLinesOf([{ key: 'five', label: '5h', left: 69, resetAt: now + 2.7 * 3600e3 }, { key: 'week', label: 'wk', left: 30, resetAt: now + 28 * 3600e3 }, { key: 'image', label: 'img', left: 0, resetAt: now + 30 * 3600e3 }]);
        const card = P.card({ models: [{ agent: 'goose', group: 'Goose (本地)', model: 'q', name: 'qwen', efforts: [] }], draft: { agent: 'goose', model: 'q', effort: '' } });
        document.body.append(lines, card);
        // 额度的名字（5 小时、本地 (Z-Image)）由对话页按对照表换
        const tip = ['five', 'week', 'image'].map(k => P.resetLabel(k, now + 30 * 3600e3)).join(' ');
        return [tip, ...[...lines.querySelectorAll('.mp-qwhen')].map(x => x.textContent), card.querySelector('.mp-name')?.textContent || '', window.catboxT('5 小时'), window.catboxT('本地 (Z-Image)')];
      });
      const hasHan = text.some(t => /[㐀-鿿]/.test(t));
      assert.equal(hasHan, han, `${lang}：${JSON.stringify(text)}`);
    }
  } finally { await page.close(); }
});

test('额度圈英文：模型自己的周额度、生图那一行的悬停提示和读屏文字也是英文', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const page = await browser.newPage();
  try {
    await page.setContent('<body></body>');
    await page.evaluate(() => { window.CATBOX_LANG = 'en'; });
    await page.addScriptTag({ content: await src('web/i18n.js') });
    await page.addScriptTag({ content: await src('lib/agent/model-picker.js') });
    const got = await page.evaluate(async () => {
      const P = window.catboxPicker, now = Date.now();
      const ring = P.ringsOf([{ key: 'five', label: '5 小时', left: 23, resetAt: now + 3600e3 }, { key: 'week', label: '每周', left: 91, resetAt: now + 150 * 3600e3 }, { key: 'model', label: 'Fable 每周', left: 100, resetAt: now + 150 * 3600e3 }])[0];
      const dot = P.dotOf({ key: 'image', label: '生图', left: 50 });
      document.body.append(ring, dot);
      window.__got = () => [ring.getAttribute('aria-label'), ring.dataset.tip, dot.getAttribute('aria-label')];
    }).then(async () => {
      // 放进页面后由翻译换成英文：等到三处都没中文（等不到下面照实报）
      await page.waitForFunction(() => window.__got().every(t => !/[㐀-鿿]/.test(t || '')), null, { timeout: 5000 }).catch(() => {});
      return page.evaluate(() => window.__got());
    });
    for (const t of got) assert.doesNotMatch(t, /[㐀-鿿]/, JSON.stringify(got));
    assert.match(got[0], /Fable weekly: 100% left/);
  } finally { await page.close(); }
});

