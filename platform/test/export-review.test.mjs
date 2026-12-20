// 导出测试的文件级检查：只看会发出去的文件；钥匙、签名、数据库、视频、个人数据目录、大文件拦下；第三方压缩代码里的误报去掉；白名单里的行不报
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { badFiles, ownRepo, publishFiles, realLeaks } from '../core/export-review.mjs';
import { findManifests, scan } from '../bin/export-oss.mjs';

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

test('导出目录自成仓库：不再借用外面总仓库的 .gitignore', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'export-review-'));
  try {
    execFileSync('git', ['init', '-q', dir]);
    put(dir, '.gitignore', '*.sqlite3\n');
    const sub = path.join(dir, 'out', 'repo');
    put(sub, 'a.js');
    const ignored = () => { try { execFileSync('git', ['check-ignore', '-q', '--no-index', 'x/a.sqlite3'], { cwd: sub }); return true; } catch { return false; } };
    assert.equal(ignored(), true);
    ownRepo(sub);
    assert.equal(ignored(), false, '导出的仓库自己没写这条规则，就该查得出来');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// 各公开仓库根上的 .gitignore（清单里导到仓库根的那一份）兜底拦着数据库、视频原片、大模型和钥匙
const roots = findManifests().filter(m => m.repo).map(m => ({ repo: m.repo, from: (m.include || []).find(i => i.to === '.')?.from })).filter(r => r.from);
test('每个公开仓库的 .gitignore 都拦着数据库、视频原片、大模型、钥匙和 Python 缓存', { skip: !roots.length && '没有导出清单（导出的公开版）' }, () => {
  const root = path.resolve(import.meta.dirname, '..', '..');
  for (const { repo, from } of roots) {
    const dir = mkdtempSync(path.join(tmpdir(), 'export-ignore-'));
    try {
      execFileSync('git', ['init', '-q', dir]);
      let rules = '';
      try { rules = readFileSync(path.join(root, from, '.gitignore'), 'utf8'); } catch { /* 没有 */ }
      put(dir, '.gitignore', rules);
      for (const f of ['x/a.sqlite3', 'x/a.db', 'x/a.mp4', 'x/a.mov', 'x/a.gguf', 'x/a.safetensors', 'x/a.keystore', 'x/.env', 'x/__pycache__/a.pyc', 'x/.venv/bin/python']) {
        let ignored = true;
        try { execFileSync('git', ['check-ignore', '-q', '--no-index', f], { cwd: dir }); } catch { ignored = false; }
        assert.ok(ignored, `${repo} 的 .gitignore（${from}）该拦着 ${f}`);
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
});
