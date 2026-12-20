// 导出用的只读 git 镜像：编码过的 ../ 穿不出放仓库的目录
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url)))), 'skills', 'catbox-export', 'scripts', 'git-mirror.mjs');
const freePort = () => new Promise(r => { const s = createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });

test('git 镜像：%2e%2e%2f 解开后带 .. 的请求一律 403', async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-mirror-'));
  const root = path.join(top, 'repos'); await mkdir(root);
  const port = await freePort();
  const child = spawn(process.execPath, [script, root, '--port', String(port), '--host', '127.0.0.1'], { stdio: 'ignore' });
  try {
    let r;
    for (let i = 0; i < 50; i++) { try { r = await fetch(`http://127.0.0.1:${port}/%2e%2e%2fother/info/refs?service=git-upload-pack`); break; } catch { await new Promise(x => setTimeout(x, 100)); } }
    assert.equal(r?.status, 403);
    assert.equal((await fetch(`http://127.0.0.1:${port}/x/..%2f..%2fother/info/refs`)).status, 403);
  } finally {
    child.kill();
    await rm(top, { recursive: true, force: true });
  }
});
