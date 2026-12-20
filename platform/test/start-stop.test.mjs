// start.mjs stop：连模板起的按需服务、对话起的临时进程一起收，不只停主服务和对话服务
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { alive, portPids } from '../lib/os.mjs';

const start = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../bin/start.mjs');

test('start.mjs stop 把登记过的按需服务和临时进程也收掉', async () => {
  const home = await mkdtemp(path.join(tmpdir(), 'start-stop-'));
  const kid = () => spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  const svc = kid(), run = kid();
  try {
    const at = Date.now();
    await writeFile(path.join(home, 'procs.json'), JSON.stringify({ media: { pid: svc.pid, at } }));
    await writeFile(path.join(home, 'runs.json'), JSON.stringify({ dev: { pid: run.pid, at } }));
    const env = { ...process.env, CATBOX_HOME: home, CATBOX_PORT: '4697', CATBOX_CHAT_PORT: '4698', CATBOX_TEMPLATES: home };
    const r = await new Promise(res => execFile(process.execPath, [start, 'stop'], { env }, (err, out) => res({ code: err?.code ?? 0, out })));
    assert.equal(r.code, 0);
    for (let i = 0; i < 30 && (alive(svc.pid) || alive(run.pid)); i++) await new Promise(x => setTimeout(x, 100));
    assert.equal(alive(svc.pid), false, '按需服务收了');
    assert.equal(alive(run.pid), false, '临时进程收了');
  } finally { svc.kill('SIGKILL'); run.kill('SIGKILL'); await rm(home, { recursive: true, force: true }); }
});

test('另一套（数据目录不是默认的）stop 不收模板声明的端口上别人起的服务', async () => {
  const home = await mkdtemp(path.join(tmpdir(), 'start-stop-'));
  const tpl = path.join(home, 'tpl', 'demo');
  // 正在用的那份起着模板服务：子进程自己挑个空端口占住、报回来（不拿「空端口 + 1」猜，整套测试并发时那个号可能被别人占着）
  const svc = spawn(process.execPath, ['-e', `const s = require('net').createServer().listen(0, '127.0.0.1', () => console.log(s.address().port)); setInterval(() => {}, 1000)`], { stdio: ['ignore', 'pipe', 'ignore'] });
  const port = await new Promise(r => svc.stdout.once('data', d => r(Number(String(d).trim()))));
  try {
    await mkdir(tpl, { recursive: true });
    await writeFile(path.join(tpl, 'template.json'), JSON.stringify({ name: 'demo', services: [{ name: 'x', port, command: 'true' }] }));
    for (let i = 0; i < 30 && !(await portPids(port)).length; i++) await new Promise(x => setTimeout(x, 100));
    const env = { ...process.env, CATBOX_HOME: home, CATBOX_PORT: '4697', CATBOX_CHAT_PORT: '4698', CATBOX_TEMPLATES: path.join(home, 'tpl') };
    const r = await new Promise(res => execFile(process.execPath, [start, 'stop'], { env }, (err, out) => res({ code: err?.code ?? 0, out })));
    assert.equal(r.code, 0);
    assert.equal(alive(svc.pid), true, '别人起的模板服务没被收');
  } finally { svc.kill('SIGKILL'); await rm(home, { recursive: true, force: true }); }
});
