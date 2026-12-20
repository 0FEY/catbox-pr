// 设置里的重启：「重启猫窝」让电脑上的 App 退出再打开（桌面外壳里自己做，手机、浏览器里通知电脑上开着的那个，没开着就只重启服务）；手机、浏览器里另有「重启服务」。点了都先问，确认了才动手
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCatbox } from '../server.mjs';
import { openBrowser } from './_browser.mjs';

const plat = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const browser = await openBrowser();
test.after(() => browser?.close());

test('设置里的重启：手机和浏览器也能让电脑上的猫窝退出再打开，也能只重启服务，都先问再重启', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-relaunch-'));
  const home = path.join(top, 'home');
  await mkdir(home, { recursive: true });
  let restarts = 0;
  const box = createCatbox({ restartServices: () => { restarts++; }, home, selfDir: plat, catboxDir: path.join(top, 'nest'), templatesDir: path.join(top, 't'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}/`;
  const settings = async page => {
    await page.goto(base);
    await page.click('#home');
    await page.locator('.setnav [data-skey="general"]:visible').click();
    for (let i = 0; i < 100; i++) {
      const f = page.frames().find(x => x.url().includes('/tabs/settings/'));
      if (f && await f.evaluate(() => document.readyState === 'complete' && !!document.getElementById('sec-relaunch')).catch(() => false)) return f;
      await page.waitForTimeout(50);
    }
    throw new Error('设置页没出来');
  };
  try {
    const ask = async (page, frame, sel, yes) => {
      await frame.click(sel);
      await page.waitForFunction(() => document.getElementById('notice')?.open);
      const msg = await page.textContent('#notice-msg');
      await page.click(yes ? '#notice-yes' : '#notice-no');
      return msg;
    };
    const until = async (page, fn) => { for (let i = 0; i < 60 && !fn(); i++) await page.waitForTimeout(50); };
    // 手机、浏览器里：「重启猫窝」和「重启服务」两个；都先问，取消不动
    const plain = await browser.newPage();
    const f = await settings(plain);
    await f.waitForFunction(() => !document.getElementById('sec-relaunch').hidden);
    assert.equal(await f.textContent('#relaunch'), '重启猫窝');
    assert.equal(await f.evaluate(() => document.getElementById('relaunch-svc-row').hidden), false, '手机、浏览器里还有「重启服务」');
    assert.match(await ask(plain, f, '#relaunch-svc', false), /重启服务/);
    await plain.waitForTimeout(500);
    assert.equal(restarts, 0, '取消了不重启');
    await ask(plain, f, '#relaunch-svc', true);
    await until(plain, () => restarts === 1);
    assert.equal(restarts, 1, '确认了让电脑重起服务');
    // 电脑上的 App 没开着：「重启猫窝」退回只重启服务
    assert.match(await ask(plain, f, '#relaunch', true), /重启电脑上的猫窝/);
    await until(plain, () => restarts === 2);
    assert.equal(restarts, 2, '电脑上没开 App 就只重启服务');

    // 桌面外壳里：只有「重启猫窝」；先问，取消不重启，确认了自己退出再打开
    const appCtx = await browser.newContext({ userAgent: `${await plain.evaluate(() => navigator.userAgent)} CatboxApp` });
    try {
      const app = await appCtx.newPage();
      await app.addInitScript(() => { if (window.top === window) { window.__relaunch = 0; window.catbox = { relaunch: async () => { window.__relaunch++; return { ok: true }; } }; } });
      const g = await settings(app);
      await g.waitForFunction(() => !document.getElementById('sec-relaunch').hidden);
      assert.equal(await g.textContent('#relaunch'), '重启猫窝');
      assert.equal(await g.evaluate(() => document.getElementById('relaunch-svc-row').hidden), true, '桌面外壳里没有单独的「重启服务」');
      assert.match(await ask(app, g, '#relaunch', false), /重启猫窝/);
      await app.waitForTimeout(100);
      assert.equal(await app.evaluate(() => window.__relaunch), 0, '取消了不重启');
      await ask(app, g, '#relaunch', true);
      await app.waitForFunction(() => window.__relaunch === 1);
      assert.equal(restarts, 2, '桌面外壳里是退出再打开，不走重启服务');
      // 电脑上的 App 开着：手机、浏览器里点「重启猫窝」，那边不再问、直接退出再打开，服务不另外重启
      await ask(plain, f, '#relaunch', true);
      await app.waitForFunction(() => window.__relaunch === 2, null, { timeout: 5000 });
      assert.equal(await app.evaluate(() => document.getElementById('notice')?.open || false), false, '电脑那边不再弹窗问');
      assert.equal(restarts, 2, '交给电脑上的 App 重启，不另外重启服务');
    } finally { await appCtx.close(); await plain.close(); }
  } finally {
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true });
  }
});

test('确认框还开着又来一个：前一个当「否」了结，新的照常等点；前一个迟到的关闭不会把新的当「否」关掉', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-notice2-'));
  const home = path.join(top, 'home');
  await mkdir(home, { recursive: true });
  let restarts = 0;
  const box = createCatbox({ restartServices: () => { restarts++; }, home, selfDir: plat, catboxDir: path.join(top, 'nest'), templatesDir: path.join(top, 't'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const page = await browser.newPage();
  try {
    await page.goto(`http://127.0.0.1:${box.server.address().port}/`);
    await page.waitForFunction(() => typeof window.catboxRelaunch === 'function');
    await page.evaluate(() => { window.first = window.catboxRelaunch('svc'); });
    await page.waitForFunction(() => document.getElementById('notice')?.open);
    await page.evaluate(() => { window.second = window.catboxRelaunch('svc'); });
    assert.equal(await page.evaluate(() => Promise.race([window.first, new Promise(r => setTimeout(() => r('还在等'), 2000))])), false, '前一个当「否」了结');
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => document.getElementById('notice').open), true, '新的还开着');
    await page.click('#notice-yes', { timeout: 3000 });
    assert.equal(await page.evaluate(() => Promise.race([window.second, new Promise(r => setTimeout(() => r('还在等'), 2000))])), true);
    for (let i = 0; i < 60 && restarts < 1; i++) await page.waitForTimeout(50);
    assert.equal(restarts, 1);
  } finally {
    await page.close();
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
