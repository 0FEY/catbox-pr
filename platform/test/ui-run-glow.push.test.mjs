// 左栏「在干活」的光波：几行先后亮起（含选中那行、猫窝那行），光带一直同步在同一个位置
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

test('左栏光波：先后亮起、宽窄不同的几行，光带相位一致、在窗口里对齐', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-glow-'));
  const home = path.join(top, 'home'), a = path.join(top, 'a');
  const chat = async (dir, j) => { await mkdir(path.join(dir, '.catbox'), { recursive: true }); await writeFile(path.join(dir, '.catbox', 'chat.json'), JSON.stringify(j)); };
  await chat(a, { id: 'a', name: '甲' });
  await chat(path.join(a, 'b'), { id: 'b', name: '乙' });
  await chat(path.join(a, 'c'), { id: 'c', name: '丙' });
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, 'roots.json'), JSON.stringify([{ id: 'a', dir: a }]));
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), templatesDir: path.join(top, 'templates'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    await page.goto(`http://127.0.0.1:${box.server.address().port}/`);
    await page.waitForSelector('.node[data-id="a.c"]');
    await page.click('.node[data-id="a.b"] .name');
    // 一行一行先后亮起：等上一行的光带真的流起来了再亮下一行（选中那行走 runsel、别的走 runmove）。
    // 先后差多少不重要：外壳在每行流起来时把它拨到同一个起点（startTime = 0），下面直接看起点
    for (const sel of ['.home', '.node[data-id="a"]', '.node[data-id="a.b"]', '.node[data-id="a.c"]']) {
      await page.$eval(sel, e => e.setAttribute('data-phase', 'run'));
      await page.waitForFunction(sel => { const e = document.querySelector(sel); return document.getAnimations().some(a => a.effect?.target === e && ['runmove', 'runsel'].includes(a.animationName) && a.playState === 'running'); }, sel);
    }
    // 等动画起点与行偏移都已同步，再在同一帧取样。
    const sample = await page.waitForFunction(() => {
      const anims = document.getAnimations().filter(x => ['runmove', 'runsel'].includes(x.animationName));
      if (anims.length !== 4 || anims.some(x => x.pending || x.startTime !== 0 || !x.effect.target.style.getPropertyValue('--gx'))) return null;
      const cycle = anims[0]?.effect.getTiming().duration || 1;
      // 光带在窗口里的位置：每行把动画停在同一刻，看第一层背景格子的起点和格子宽。
      // 选中那行挪背景（fixed 按窗口算）；别的行是伸出去的 ::before 整块平移，起点 = 行左边 + ::before 的 left（几行平移的量相同）
      const starts = anims.map(x => x.startTime);   // 停之前记起点（停了就没有起点了）
      for (const x of anims) x.pause();
      // 平移的量读 ::before 当下真正的 transform（光带一步一步跳，拿连续的时间去算，跨一步就差 3px）
      const shift = x => { const m = new DOMMatrixReadOnly(getComputedStyle(x, '::before').transform); return m.m41; };
      const bands = [...document.querySelectorAll('.home, .tree .node[data-depth]')].filter(e => e.dataset.phase === 'run').map(e => {
        const cs = getComputedStyle(e, '::before');
        const w = parseFloat(cs.backgroundSize.split(',')[0]) || 0;
        const px = parseFloat(cs.backgroundPositionX.split(',')[0]) || 0;
        const fixed = cs.backgroundAttachment.split(',')[0].trim() === 'fixed';
        // 背景位置是百分比时换成像素（行宽减格子宽乘百分比），这里只为对比相对位置
        const r = e.getBoundingClientRect(), pct = /%/.test(cs.backgroundPositionX.split(',')[0]);
        const x0 = pct ? (r.width - w) * px / 100 : px;
        const moving = cs.animationName === 'runmove';
        const at = moving ? r.left + parseFloat(cs.left) + shift(e) : fixed ? x0 : r.left + x0;
        return { w, at: Math.round((at % w + w) % w) };
      });
      return { starts, names: anims.map(x => x.animationName).sort(), phases: anims.map(x => x.currentTime % cycle), cycle, bands };
    }, null, { timeout: 5000 });
    const got = await sample.jsonValue();
    await sample.dispose();
    assert.deepEqual(got.names, ['runmove', 'runmove', 'runmove', 'runsel'], '四行都在流光，选中那行用 runsel');
    assert.deepEqual(got.starts, got.starts.map(() => 0), `几行光带拨到同一个起点（${got.starts.join(' / ')}）`);
    const spread = Math.max(...got.phases) - Math.min(...got.phases);
    assert.ok(spread < 20 || spread > got.cycle - 20, `几行光带相位一致（差 ${Math.round(spread)}ms）`);
    const ws = got.bands.map(b => b.w), ats = got.bands.map(b => b.at);
    assert.equal(new Set(ws).size, 1, `几行光带格子一样宽，走得一样快（${ws.join(' / ')}）`);
    const off = Math.max(...ats) - Math.min(...ats);
    assert.ok(off <= 2 || off >= ws[0] - 2, `几行光带在窗口里对齐在同一个位置（${ats.join(' / ')}）`);
  } finally {
    await page.close();
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
