// 浏览器打开不存在的地址（打错了、旧书签）：给说明页和回首页的链接，不露 JSON；接口照旧回 JSON 404
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCatbox } from '../server.mjs';

const plat = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('打开不存在的地址：网页给说明页，接口回 JSON', async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-lost-'));
  const home = path.join(top, 'home');
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, 'roots.json'), '[]');
  const box = createCatbox({ home, selfDir: plat, catboxDir: path.join(top, 'nest'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}`;
  try {
    const page = await fetch(`${base}/tabs/old-bookmark`, { headers: { Accept: 'text/html,application/xhtml+xml' } });
    assert.equal(page.status, 404);
    assert.match(page.headers.get('content-type'), /text\/html/);
    const html = await page.text();
    assert.match(html, /页面不存在/);
    assert.match(html, /href="\/"/);
    assert.doesNotMatch(html, /"error"/);
    const api = await fetch(`${base}/api/nope`, { headers: { Accept: 'text/html' } });
    assert.equal(api.status, 404);
    assert.match(api.headers.get('content-type'), /json/);
    const res = await fetch(`${base}/nope.js`);
    assert.match(res.headers.get('content-type'), /json/, '脚本、资源照旧 JSON');
  } finally {
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
