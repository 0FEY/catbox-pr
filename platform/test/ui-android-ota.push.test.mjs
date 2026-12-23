// 长程 E2E：安卓无线原地更新全链路（外壳 SSE → BroadcastChannel 转发 → 设置页无刷新出现「有新版本」→ 校验 SHA-256 下载 → 升级后变「已是最新」）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCatbox } from '../server.mjs';
import { openBrowser } from './_browser.mjs';

const plat = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const browser = await openBrowser();
test.after(() => browser?.close());

test('安卓无线更新 E2E：外壳 SSE 实时推送更新事件给设置页，认证下载校验通过，升级后切为已是最新', { skip: browser ? false : '这台机器没装 Playwright' }, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-ota-e2e-'));
  const home = path.join(top, 'home');
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, 'roots.json'), '[]');

  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}`;
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  try {
    // 1. 模拟已配对的新版安卓 App 载入完整外壳（桥只在顶层 window 上，和真实安卓 WebView 一致；此时本地还没有 APK）
    await page.addInitScript(() => {
      if (window !== window.top) return;
      window.__catboxKey = 'e2e-bridge-key';
      window.__ver = 200000100;
      window.__calls = [];
      window.__state = { state: 'idle', progress: 0, error: '', canInstall: true };
      window.CatboxAndroid = {
        capabilities: () => JSON.stringify({ version: 2, keyed: true, methods: ['app.info', 'update.state', 'update.install', 'update.allowInstall'] }),
        callSync: (m, p, k) => {
          const j = JSON.parse(p || '{}');
          if (m === 'app.info') return JSON.stringify({ ok: true, data: { packageName: 'local.catbox.workbench', versionCode: window.__ver, versionName: '2026.12.22', canInstall: true } });
          if (m === 'update.state') return JSON.stringify({ ok: true, data: window.__state });
          if (m === 'update.install') {
            window.__calls.push({ url: j.url, sha: j.sha256, k });
            window.__state = { state: 'downloading', progress: 60, error: '', canInstall: true };
            window.dispatchEvent(new Event('catbox-update'));
            return JSON.stringify({ ok: true, data: true });
          }
          if (m === 'update.allowInstall') return JSON.stringify({ ok: true, data: true });
          return JSON.stringify({ ok: false, error: 'unknown' });
        },
      };
    });
    await page.goto(`${base}/?lang=zh`);
    // 打开顶部「猫窝」→ 切到「设置」子页（iframe）
    await page.waitForSelector('#home');
    await page.waitForFunction(() => typeof window.catboxGo === 'function');
    await page.evaluate(() => window.catboxGo('catbox', 'settings'));
    await page.waitForSelector('#views iframe[src*="tabs/settings/"]', { timeout: 6000 });
    const frame = await (await page.$('#views iframe[src*="tabs/settings/"]')).contentFrame();
    await frame.waitForSelector('#sec-app-update:not([hidden])');
    await frame.waitForFunction(() => /还没有打好安装包/.test(document.querySelector('#app-update')?.textContent || ''));

    // 2. 电脑本地产出最新正式 APK 并经 SSE 发出 android-update 事件 -> 外壳经 BroadcastChannel 自动刷新设置页
    const apkBytes = Buffer.from('PK\x03\x04e2e-signed-release-apk-v2');
    const sha = createHash('sha256').update(apkBytes).digest('hex');
    await writeFile(path.join(home, 'CatBox.apk'), apkBytes);
    await writeFile(path.join(home, 'CatBox.apk.json'), JSON.stringify({
      packageName: 'local.catbox.workbench',
      versionCode: 200000500,
      versionName: '2026.12.23',
      sha256: sha,
      size: apkBytes.length,
      builtAt: Date.now(),
    }));
    box.events.emit('android-update');

    // 设置页无需刷新自动出现「有新版本」和「更新」按钮
    await frame.waitForSelector('#app-update button.ag-update:has-text("更新")', { timeout: 6000 });
    assert.match(await frame.textContent('#app-update'), /有新版本/);

    // 3. 点击「更新」，核对桥参数并真实下载校验 /api/android/apk
    await frame.click('#app-update button.ag-update:has-text("更新")');
    await frame.waitForFunction(() => /60%/.test(document.querySelector('#app-update')?.textContent || ''));
    const call = (await page.evaluate(() => window.__calls))[0];
    assert.equal(call.sha, sha);
    assert.equal(call.k, 'e2e-bridge-key');
    const dl = await fetch(call.url);
    assert.equal(dl.status, 200);
    assert.equal(dl.headers.get('x-catbox-sha256'), sha);
    assert.deepEqual(Buffer.from(await dl.arrayBuffer()), apkBytes);

    // 4. 模拟原地升级完成后版本升到 200000500，切回 idle -> 设置页变为「已是最新」
    await page.evaluate(() => {
      window.__ver = 200000500;
      window.__state = { state: 'idle', progress: 0, error: '', canInstall: true };
      window.dispatchEvent(new Event('catbox-update'));
    });
    await frame.waitForFunction(() => /已是最新/.test(document.querySelector('#app-update')?.textContent || ''));
  } finally {
    await page.close();
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
