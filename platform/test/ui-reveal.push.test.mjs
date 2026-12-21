// 左栏很长时：打开、刷新、从别处跳过来（待办「去对话」、后台在等、外壳 catboxGo）、新建，选中那一段都滚到眼前；收起的上级先展开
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

test('左栏：跳到、刷新后、新建的对话在很长的列表下面，也滚到眼前；收起的上级展开', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-reveal-'));
  const home = path.join(top, 'home'), proj = path.join(top, 'proj');
  const chat = async (dir, j) => { await mkdir(path.join(dir, '.catbox'), { recursive: true }); await writeFile(path.join(dir, '.catbox', 'chat.json'), JSON.stringify(j)); };
  await chat(proj, { id: 'proj', name: '一大串' });
  for (let i = 1; i <= 60; i++) await chat(path.join(proj, `e${i}`), { id: `e${i}`, name: `第${i}期` });
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, 'roots.json'), JSON.stringify([{ id: 'proj', dir: proj }]));
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const page = await browser.newPage({ viewport: { width: 1280, height: 700 } });
  // 选中那一行在左栏里看得见
  const seen = id => page.evaluate(i => { const t = document.getElementById('tree').getBoundingClientRect(), row = document.querySelector(`.node[data-id="${i}"]`); if (!row) return 'none'; const r = row.getBoundingClientRect(); return r.top >= t.top - 1 && r.bottom <= t.bottom + 1; }, id);
  try {
    await page.goto(`http://127.0.0.1:${box.server.address().port}/`);
    await page.waitForSelector('.node[data-id="proj.e60"]');
    assert.equal(await seen('proj.e60'), false, '一开始在下面看不见');
    // 从别处跳过来（右栏页面发 go）
    await page.evaluate(() => window.postMessage({ catbox: 'go', id: 'proj.e60' }, '*'));
    await page.waitForFunction(() => document.querySelector('.node[data-id="proj.e60"]')?.getAttribute('aria-current') === 'true');
    assert.equal(await seen('proj.e60'), true, '跳过来滚到眼前');
    // 刷新：还停在它，滚到眼前
    await page.evaluate(() => { document.getElementById('tree').scrollTop = 0; });
    await page.reload();
    await page.waitForFunction(() => document.querySelector('.node[data-id="proj.e60"]')?.getAttribute('aria-current') === 'true');
    // 滚到眼前是选中之后才做的：等它滚到（等不到下面照实报）
    await page.waitForFunction(() => { const t = document.getElementById('tree').getBoundingClientRect(), r = document.querySelector('.node[data-id="proj.e60"]').getBoundingClientRect(); return r.top >= t.top - 1 && r.bottom <= t.bottom + 1; }, null, { timeout: 5000 }).catch(() => {});
    assert.equal(await seen('proj.e60'), true, '刷新后滚到眼前');
    // 上级收起了再跳到下面的：上级展开
    await page.evaluate(() => window.catboxGo('proj'));
    await page.click('.node[data-id="proj"] .caret');
    await page.waitForFunction(() => !document.querySelector('.node[data-id="proj.e30"]'));
    await page.evaluate(() => window.catboxGo('proj.e30'));
    await page.waitForSelector('.node[data-id="proj.e30"]');
    assert.equal(await seen('proj.e30'), true, '收起的上级展开、滚到眼前');
  } finally {
    await page.close();
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
