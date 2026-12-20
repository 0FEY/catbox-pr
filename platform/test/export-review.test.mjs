// 导出测试的文件级检查：只看会发出去的文件；钥匙、签名、数据库、视频、个人数据目录、大文件拦下；第三方压缩代码里的误报去掉；白名单里的行不报
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { badFiles, publishFiles, realLeaks } from '../core/export-review.mjs';
import { scan } from '../bin/export-oss.mjs';

const put = (dir, rel, text = 'x') => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); };

test('会发出去的文件：Git 忽略的（测试在导出目录里生出来的运行态）不算', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'export-review-'));
  try {
    execFileSync('git', ['init', '-q', dir]);
    put(dir, '.gitignore', '/runtime/\n');
    put(dir, 'a.js');
    put(dir, 'runtime/tls/tls.key', ['-----BEGIN', 'EC PRIVATE KEY-----'].join(' '));
    assert.deepEqual(publishFiles(dir).sort(), ['.gitignore', 'a.js']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('不该带的文件：钥匙、签名口令、数据库、视频、模型、个人数据目录、超过 5 MB 的都拦下，占位 .gitkeep 不算', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'export-review-'));
  try {
    const list = ['ok.js', 'runtime/.gitkeep', 'runtime/devices.json', 'x/.catbox/chat.json', 'signing/README.md', 'a/tls.key', 'a/android-keystore.pass', 'a/.env', 'd/x.sqlite3', 'v/a.mp4', 'm/w.gguf', 'big.bin'];
    for (const f of list) put(dir, f);
    writeFileSync(path.join(dir, 'big.bin'), Buffer.alloc((5 << 20) + 1));
    const bad = badFiles(dir, list).map(x => x.file).sort();
    assert.deepEqual(bad, list.filter(f => !['ok.js', 'runtime/.gitkeep'].includes(f)).sort());
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('密钥扫描：第三方压缩代码里把变量名当密钥的误报去掉，别处的照报，不会发出去的文件不报', () => {
  const publish = ['src/a.js', 'lib/vendor/xterm.js'];
  const list = [
    { File: 'src/a.js', StartLine: 3, RuleID: 'github-pat' },
    { File: 'lib/vendor/xterm.js', StartLine: 1, RuleID: 'generic-api-key' },
    { File: 'lib/vendor/xterm.js', StartLine: 1, RuleID: 'private-key' },
    { File: 'runtime/tls.key', StartLine: 1, RuleID: 'private-key' },
  ];
  assert.deepEqual(realLeaks(list, publish).map(x => `${x.file} ${x.rule}`), ['src/a.js github-pat', 'lib/vendor/xterm.js private-key']);
});

test('本机路径与凭据：只查给的文件，白名单里那一段所在的行不报', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'export-review-'));
  try {
    put(dir, 'a.md', `看 ${homedir()}/x\n`);
    // 拼出来，免得这份测试自己被扫成凭据
    const cred = `{"${'access'}_token": "FAKE-${'1234'}56789"}\n`;
    put(dir, 'b.py', cred);
    put(dir, 'c.py', cred);
    const hits = scan(dir, { files: ['a.md', 'b.py'], ignore: [] });
    assert.deepEqual(hits.map(h => h.split(':')[0]).sort(), ['a.md', 'b.py']);
    assert.deepEqual(scan(dir, { files: ['a.md', 'b.py'], ignore: ['"access_token": "FAKE-'] }).map(h => h.split(':')[0]), ['a.md']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
