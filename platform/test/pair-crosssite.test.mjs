// 从别的地方（扫码、聊天软件、短信）点开配对链接：配对 Cookie 是 SameSite=Strict，跨站来的这一跳浏览器不带它，
// 配对其实成功了却落在输码页（码已用掉，再输报「不对或过期」）。配对页自己问一下已配对就换成真页面。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDevices } from '../lib/devices.mjs';
import { createPlatform } from '../lib/server.mjs';
import { selfTls } from '../lib/tls.mjs';
import { openBrowser } from './_browser.mjs';

const platRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('从别的网站点开配对链接：配上后直接进猫窝，不停在输码页', async t => {
  const browser = await openBrowser();
  if (!browser) return t.skip('没有无头浏览器');
  const top = await mkdtemp(path.join(tmpdir(), 'pair-x-')), home = path.join(top, 'home');
  await mkdir(home, { recursive: true });
  const tls = await selfTls(path.join(home, 'tls'));
  const devices = createDevices({ file: path.join(home, 'devices.json') });
  // 配对页照用平台的；真页面用一张最小的，认得出不是配对页就行
  const root = path.join(top, 'root');
  await mkdir(path.join(root, 'web'), { recursive: true });
  for (const f of ['pair.html', 'pair.js']) await copyFile(path.join(platRoot, 'web', f), path.join(root, 'web', f));
  await writeFile(path.join(root, 'web/real.html'), '<!doctype html><title>真页面</title><p id="real">进来了</p>');
  const { site } = createPlatform({
    devices, term: () => {}, root, tls, sitePort: 4599, pairPage: 'web/pair.html',
    open: { '/pair.js': 'web/pair.js' },
    pages: { '/': 'web/real.html' },
    handlers: [ctx => { if (ctx.url.pathname !== '/api/theme') return false; ctx.send(200, { lang: 'zh' }); return true; }],
  });
  await new Promise(r => site.listen(0, '127.0.0.1', r));
  const code = devices.newCode();
  const link = `https://127.0.0.1:${site.address().port}/p/${code}`;
  // 别的网站：localhost 和 127.0.0.1 不是同一个站
  const other = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(`<a id="go" href="${link}">配对</a>`); });
  await new Promise(r => other.listen(0, '127.0.0.1', r));
  try {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await ctx.newPage();
    await page.goto(`http://localhost:${other.address().port}/`);
    await page.click('#go');
    await page.waitForSelector('#real', { timeout: 8000 });
    assert.equal((await devices.list()).length, 1);
  } finally {
    await browser.close();
    other.close(); site.closeAllConnections?.(); site.close();
    await rm(top, { recursive: true, force: true });
  }
});

test('配对页：中文输入法全角模式打的数字（１２３４５６）、粘贴带空格的「123 456」照样认', async t => {
  const browser = await openBrowser();
  if (!browser) return t.skip('没有无头浏览器');
  try {
    const page = await browser.newPage();
    await page.route('**/*', r => {
      const p = new URL(r.request().url()).pathname;
      if (p.startsWith('/api/')) return r.fulfill({ status: 403, contentType: 'application/json', body: '{"error":"未配对"}' });
      return r.fulfill({ path: path.join(platRoot, 'web', p === '/pair.js' ? 'pair.js' : 'pair.html') });
    });
    await page.goto('http://pair.test/');
    await page.fill('#pin', '１２３ ４５６');
    assert.deepEqual(await page.evaluate(() => [document.getElementById('pin').value, document.getElementById('go').disabled]), ['123456', false]);
    await page.fill('#pin', '123 456');
    assert.equal(await page.inputValue('#pin'), '123456');
  } finally { await browser.close(); }
});
