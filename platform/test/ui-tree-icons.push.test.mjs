// 左栏：下级对话也在名字左边显示模板图标（和一级一样大），没模板的显示空纸箱；草稿、定时、已发布在图标右下角挂角标，别的分组是这一行最右边的小字。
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
const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8"/></svg>';

test('左栏：下级对话有模板图标、和一级一样大，分组挂角标或在最右边写小字', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-treeicon-'));
  const home = path.join(top, 'home'), tpls = path.join(top, 'templates'), media = path.join(top, 'media');
  for (const [id, cfg] of Object.entries({ media: { name: '自媒体', childrenIn: 'videos', groups: ['草稿', '定时', '备选'], list: `node -e "console.log(JSON.stringify([{ name: '一期', dir: 'videos/a', group: '备选', template: 'vibecut' }, { name: '二期', dir: 'videos/b', group: '草稿', template: 'vibecut' }]))"` }, vibecut: { name: '剪辑', requires: 'media' } })) {
    await mkdir(path.join(tpls, id), { recursive: true });
    await writeFile(path.join(tpls, id, 'template.json'), JSON.stringify({ ...cfg, icon: 'icon.svg', tabs: [{ id: 'a', name: '页面', url: 'http://127.0.0.1:1/' }] }));
    await writeFile(path.join(tpls, id, 'icon.svg'), ICON);
  }
  const chat = async (dir, j) => { await mkdir(path.join(dir, '.catbox'), { recursive: true }); await writeFile(path.join(dir, '.catbox', 'chat.json'), JSON.stringify(j)); };
  await chat(media, { id: 'media', name: '自媒体', template: 'media' });
  await chat(path.join(media, 'videos', 'a'), { id: 'a', name: '一期', template: 'vibecut' });
  await chat(path.join(media, 'videos', 'b'), { id: 'b', name: '二期', template: 'vibecut' });
  await chat(path.join(media, 'plain'), { id: 'plain', name: '随手' });
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, 'roots.json'), JSON.stringify([{ id: 'media', dir: media }]));
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), templatesDir: tpls, agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    await page.goto(`http://127.0.0.1:${box.server.address().port}/`);
    await page.waitForSelector('.node[data-id="media.一期"] .tag');
    const got = await page.evaluate(() => {
      const box = s => document.querySelector(s)?.getBoundingClientRect();
      const top = box('.node[data-id="media"] .picon'), sub = box('.node[data-id="media.一期"] img.picon'), gap = box('.node[data-id="media.plain"] img.picon'), gapSrc = document.querySelector('.node[data-id="media.plain"] img.picon')?.getAttribute('src');
      const row = document.querySelector('.node[data-id="media.一期"] .name'), kids = [...row.children].map(e => e.className.split(' ')[0]);
      const tag = box('.node[data-id="media.一期"] .tag'), name = document.querySelector('.node[data-id="media.一期"]').getBoundingClientRect();
      const lab = (id) => box(`.node[data-id="${id}"] .label`).left;
      const ic = box('.node[data-id="media.二期"] img.picon'), badge = document.querySelector('.node[data-id="media.二期"] .gbadge'), bb = badge?.getBoundingClientRect();
      const corner = !!bb && bb.right > ic.right && bb.bottom > ic.bottom && bb.left > ic.left + ic.width / 2 && bb.top > ic.top + ic.height / 2;
      const draft = { kind: badge?.dataset.group, corner, tag: !!document.querySelector('.node[data-id="media.二期"] .tag'), label: document.querySelector('.node[data-id="media.二期"] .name').getAttribute('aria-label') };
      return { draft, top: top && [top.width, top.height], sub: sub && [sub.width, sub.height], gap: gap && gap.width, gapSrc, kids, tagRight: name.right - tag.right, aligned: lab("media.一期") === lab('media.plain') };
    });
    assert.deepEqual(got.sub, got.top, '下级图标和一级一样大');
    assert.equal(got.gap, got.top[0], '没模板的下级也有图标、一样大');
    assert.equal(got.gapSrc, '/cat-default.svg', '没模板的下级显示空纸箱');
    assert.ok(got.aligned, '有图标没图标的名字对齐');
    assert.ok(got.kids.indexOf('tag') > got.kids.indexOf('label'), '分组小字在名字后面');
    assert.ok(got.tagRight < 30, `分组小字靠这一行右边，留出状态点的位置（离右边 ${got.tagRight}px）`);
    assert.equal(got.draft.kind, 'draft', '草稿挂铅笔角标');
    assert.ok(got.draft.corner, '角标在图标右下角');
    assert.equal(got.draft.tag, false, '挂了角标就不再写小字');
    assert.match(got.draft.label, /^草稿：二期/, '读屏照样读出分组');
    // 下级图标悬停、点中都不动；一级的悬停照样抖一下
    const moving = sel => page.$eval(sel, e => e.getAnimations().length);
    await page.hover('.node[data-id="media.一期"] .name');
    assert.equal(await moving('.node[data-id="media.一期"] img.picon'), 0, '下级图标悬停不动');
    await page.click('.node[data-id="media.一期"] .name');
    assert.equal(await moving('.node[data-id="media.一期"] img.picon'), 0, '下级图标点中不动');
    // 抖一下很短，机器忙时查的时候已经抖完了：先听着动画开始，再悬停
    await page.$eval('.node[data-id="media"] .picon', e => { window.__perk = false; e.addEventListener('animationstart', () => { window.__perk = true; }); e.parentElement?.addEventListener('animationstart', () => { window.__perk = true; }); });
    await page.hover('.node[data-id="media"] .name');
    const perked = await page.waitForFunction(() => window.__perk || document.querySelector('.node[data-id="media"] .picon')?.getAnimations({ subtree: true }).length > 0, null, { timeout: 3000 }).then(() => true, () => false);
    assert.ok(perked, '一级图标悬停照样动');
  } finally {
    await page.close();
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
