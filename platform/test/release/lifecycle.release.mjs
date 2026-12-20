// 上线长程：照用户的用法整套起停（bin/start.mjs，各系统各自的起法：Mac/Linux 脱离终端、Windows 经 PowerShell 藏窗口），
// 起来、再起一次不重复起、看状态、停掉、端口都空出来、再起得来。用临时数据目录和没人用的端口，不碰正在用的那份。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { portPids } from '../../lib/os.mjs';
import { freePort } from './_instance.mjs';

const plat = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));

test('起、重复起、看状态、停、再起、再停', { timeout: 300000 }, async () => {
  const top = mkdtempSync(path.join(tmpdir(), 'catbox-life-'));
  const home = path.join(top, 'home'), chats = path.join(top, 'chats');
  const port = await freePort(), chatPort = await freePort(), sitePort = await freePort();
  const env = { ...process.env, CATBOX_HOME: home, CATBOX_DATA: home, CATBOX_CHATS: chats, CATBOX_PORT: String(port), CATBOX_CHAT_PORT: String(chatPort), CATBOX_SITE_PORT: String(sitePort), CATBOX_STAGING: '1', CATBOX_TEST: '' };
  const start = (...args) => new Promise(r => execFile(process.execPath, [path.join(plat, 'bin', 'start.mjs'), ...args], { env, timeout: 120000, windowsHide: true }, (e, out, err) => r({ code: e ? (e.code ?? 1) : 0, out: String(out) + String(err) })));
  const base = `http://127.0.0.1:${port}`;
  const ping = () => fetch(`${base}/api/ping`, { signal: AbortSignal.timeout(3000) }).then(r => r.json(), () => null);
  try {
    writeFileSync(path.join(top, 'roots.json'), '[]');
    const a = await start();
    assert.equal(a.code, 0, a.out);
    assert.ok((await ping())?.ok, '主服务起来了');
    const pids = [...await portPids(port), ...await portPids(chatPort)].sort();
    assert.equal(pids.length >= 2, true, '两个服务都在听');

    const again = await start();
    assert.equal(again.code, 0, again.out);
    assert.deepEqual([...await portPids(port), ...await portPids(chatPort)].sort(), pids, '再起一次不换进程、不多起一份');

    const tree = await fetch(`${base}/api/tree`).then(r => r.json());
    assert.ok(tree.nodes.some(n => n.id === 'catbox'), '列表拿得到');
    const procs = await fetch(`${base}/api/procs`).then(r => r.json());
    assert.ok(procs.services.some(s => s.port === port && s.up), '「后台」里主服务显示在跑');

    const s1 = await start('stop');
    assert.equal(s1.code, 0, s1.out);
    for (let i = 0; i < 30 && ((await portPids(port)).length || (await portPids(chatPort)).length); i++) await sleep(300);
    assert.deepEqual([...await portPids(port), ...await portPids(chatPort)], [], '停了以后两个端口都空出来');
    assert.equal(await ping(), null, '停了就连不上');

    const b = await start();
    assert.equal(b.code, 0, b.out);
    assert.ok((await ping())?.ok, '停了还能再起');
  } finally {
    await start('stop');
    rmSync(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
});
