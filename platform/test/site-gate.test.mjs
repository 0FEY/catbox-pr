// 外面的口按需开：没配过设备、没开网页版、没有在等的配对码时不监听
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createDevices } from '../lib/devices.mjs';
import { createSiteGate } from '../lib/site-gate.mjs';

const listening = port => new Promise(r => { const s = net.connect(port, '127.0.0.1'); s.once('connect', () => { s.destroy(); r(true); }); s.once('error', () => r(false)); });
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });

test('外面的口：没设备不开；有配对码、网页版、配过的设备就开；都没了就关', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'catbox-sitegate-'));
  let t = 1e12;
  const server = http.createServer((q, r) => r.end('ok'));
  let gate;
  const devices = createDevices({ file: path.join(dir, 'devices.json'), now: () => t, onChange: () => void gate.sync(), onCode: () => void gate.sync() });
  const port = await freePort();
  gate = createSiteGate({ server, port, host: '127.0.0.1', need: () => devices.needSite() });
  try {
    assert.equal(await gate.sync(), false);
    assert.equal(await listening(port), false, '新装：没设备不监听');
    const code = devices.newCode();
    assert.equal(await gate.sync(), true);
    assert.equal(await listening(port), true, '生成配对码就开');
    t += 11 * 60e3;
    assert.equal(await gate.sync(), false, '配对码过期、没人配上就关');
    assert.equal(await devices.pair(code, 'x'), '', '过期的码配不上');
    const token = await devices.pair(devices.newCode(), '手机');
    assert.ok(token);
    assert.equal(await gate.sync(), true, '配过对的设备在就开着');
    const [d] = await devices.list();
    await devices.remove(d.id);
    assert.equal(await gate.sync(), false, '最后一台移除就关');
    await devices.setWeb({ enabled: true });
    assert.equal(await gate.sync(), true, '开网页版就开');
    await devices.setWeb({ enabled: false });
    assert.equal(await gate.sync(), false);
    assert.equal(await listening(port), false);
  } finally { server.close(); await rm(dir, { recursive: true, force: true }); }
});

test('外面的口：端口被占时只记日志、不让主服务挂', async () => {
  const port = await freePort();
  const busy = net.createServer().listen(port, '127.0.0.1');
  await new Promise(r => busy.once('listening', r));
  const logs = [];
  const gate = createSiteGate({ server: http.createServer(), port, host: '127.0.0.1', need: () => true, log: m => logs.push(m) });
  try {
    assert.equal(await gate.sync(), false);
    assert.match(logs.join(), /开不了/);
  } finally { busy.close(); }
});
