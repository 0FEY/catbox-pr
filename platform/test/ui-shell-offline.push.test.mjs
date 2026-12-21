// 外壳：连不上主服务（重启、断网）不往错误日志里记「请求失败」，接口真回错才记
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

test('外壳：连不上不记错误，接口回错照记', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-offline-'));
  const home = path.join(top, 'home');
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, 'roots.json'), '[]');
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const reports = [];
  page.on('request', r => { if (r.url().includes('/api/dev/logs/report')) reports.push(r.postDataJSON()); });
  try {
    // 头一回取对话树连不上
    let fail = 'abort';
    await page.route('**/api/tree*', r => (fail === 'abort' ? r.abort('connectionrefused') : fail === '500' ? r.fulfill({ status: 500, json: { error: '坏了' } }) : r.continue()));
    await page.goto(`http://127.0.0.1:${box.server.address().port}/`);
    // 取不到左栏会写「没取到对话列表」；要记错是在那之前、同一拍里发出去的。再从页面发个探针，探针发出时前面要发的早该数到了
    await page.waitForSelector('#tree .treefail');
    await page.evaluate(() => fetch('/api/ping').then(r => r.text()));
    assert.deepEqual(reports.filter(r => r.source === '请求失败'), [], '连不上不记');
    // 接口真回错：照记
    fail = '500';
    await page.reload();
    for (let i = 0; i < 40 && !reports.some(r => r.source === '请求失败'); i++) await page.waitForTimeout(50);
    assert.ok(reports.some(r => r.source === '请求失败' && /坏了/.test(r.message)), '回错照记');
  } finally {
    await page.close();
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
