// 服务型页面连不上时的等待页：点了「启动服务」没起来要写一句为什么，不是点了没反应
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
const ui = { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）', timeout: 60000 };
test.after(() => browser?.close());

test('等待页：点了启动，平台不让起（试用版）就写原因；起了没听上就写「没起来」', ui, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-wait-'));
  const home = path.join(top, 'home');
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, 'roots.json'), '[]');
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}`;
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  let answer = { status: 400, body: { error: '试用版不起模板服务' } };
  await page.route('**/api/procs?*', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ services: [{ owner: 'x', name: '小站', port: 1, managed: true, asleep: false }] }) }));
  await page.route('**/api/procs/start', r => r.fulfill({ status: answer.status, contentType: 'application/json', body: JSON.stringify(answer.body) }));
  try {
    await page.goto(`${base}/raw/catbox/tabs/wait/index.html?id=x&url=${encodeURIComponent('http://127.0.0.1:1/')}&lang=zh&pollMs=20`);
    await page.waitForSelector('#go:not([hidden])');
    await page.click('#go');
    await page.waitForSelector('#why:not([hidden])');
    assert.equal(await page.textContent('#why'), '试用版不起模板服务');
    answer = { status: 200, body: {} };
    await page.click('#go');
    await page.waitForFunction(() => document.getElementById('why').textContent === '没起来');
  } finally { await page.close(); box.server.closeAllConnections?.(); box.server.close(); await rm(top, { recursive: true, force: true }); }
});
