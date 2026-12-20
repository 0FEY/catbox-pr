// 配对的手机、平板新建对话时挑的目录只能在 CatBox 里面：不然把电脑上任何文件夹登记成对话，就能从 /raw 读到那里的文件
import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCatbox } from '../server.mjs';
import { selfTls } from '../lib/tls.mjs';

const plat = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('配对设备新建对话：CatBox 以外的目录不让登记，里面的照常', async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-remdir-'));
  const home = path.join(top, 'home'), chats = path.join(top, 'chats'), secret = path.join(top, 'private');
  await mkdir(home, { recursive: true });
  await mkdir(secret, { recursive: true });
  await writeFile(path.join(secret, 'diary.txt'), 'SECRET-LINE');
  const tls = await selfTls(path.join(home, 'tls'));
  const box = createCatbox({ home, selfDir: plat, chatsDir: chats, tls, agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.site.listen(0, '127.0.0.1', r));
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const go = (port, p, { method = 'GET', headers = {}, body, secure = true } = {}) => new Promise((resolve, reject) => {
    const mod = secure ? https : require_http;
    const r = mod.request({ host: '127.0.0.1', port, path: p, method, headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) }, rejectUnauthorized: false }, s => { let d = ''; s.on('data', c => { d += c; }); s.on('end', () => resolve({ status: s.statusCode, headers: s.headers, body: d })); });
    r.on('error', reject); if (body) r.write(JSON.stringify(body)); r.end();
  });
  const require_http = (await import('node:http')).default;
  const site = box.site.address().port, local = box.server.address().port;
  try {
    const paired = await go(site, `/p/${box.devices.newCode()}`, { headers: { 'User-Agent': 'Android Chrome/120' } });
    const cookie = String(paired.headers['set-cookie']?.[0] || '').split(';')[0];
    const add = body => go(site, '/api/tree/add', { method: 'POST', headers: { Cookie: cookie, 'X-Catbox': '1' }, body });
    const far = await add({ name: '外面', dir: secret });
    assert.equal(far.status, 400, far.body);
    assert.match(JSON.parse(far.body).error, /CatBox 以外的目录只能在电脑上选/);
    const sneaky = await add({ name: '绕路', dir: path.join(chats, '..', 'private') });
    assert.equal(sneaky.status, 400, '用 .. 绕出去也不行');
    assert.notEqual((await go(site, '/raw/%E5%A4%96%E9%9D%A2/diary.txt', { headers: { Cookie: cookie } })).body, 'SECRET-LINE');
    // 不挑目录、挑总目录里面的、给下级挑上级目录里面的：照常
    const plain = await add({ name: '普通' });
    assert.equal(plain.status, 200, plain.body);
    const inChats = await add({ name: '里面', dir: path.join(chats, '挑的') });
    assert.equal(inChats.status, 200, inChats.body);
    const child = await add({ name: '下级', parent: JSON.parse(plain.body).id, dir: 'sub' });
    assert.equal(child.status, 200, child.body);
    const childFar = await add({ name: '下级外面', parent: JSON.parse(plain.body).id, dir: secret });
    assert.equal(childFar.status, 400, '下级也不能挑到外面去');
    // 本机照旧能挑任何目录
    const near = await go(local, '/api/tree/add', { method: 'POST', secure: false, headers: { 'X-Catbox': '1' }, body: { name: '本机挑的', dir: secret } });
    assert.equal(near.status, 200, near.body);
  } finally {
    box.server.closeAllConnections?.(); box.site.closeAllConnections?.();
    await new Promise(r => box.site.close(r));
    await new Promise(r => box.server.close(r));
    await rm(top, { recursive: true, force: true });
  }
});
