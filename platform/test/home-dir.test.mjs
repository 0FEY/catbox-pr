// 运行数据目录默认放哪只在 lib/home.mjs 算：整套目录用根下的 runtime/，工作树归回主目录，单独跑才用 ~/.catbox；别处不许再抄一份。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { catboxRoot, defaultHome, homeDir } from '../lib/home.mjs';

test('数据目录：整套用根下 runtime/，工作树归回主目录，单独跑用 ~/.catbox，CATBOX_HOME 优先', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-home-'));
  try {
    fs.mkdirSync(path.join(root, 'runtime'));
    const wt = path.join(root, '.worktrees', 'x', 'platform');
    fs.mkdirSync(wt, { recursive: true });
    assert.equal(catboxRoot(path.join(root, 'platform')), root);
    assert.equal(defaultHome(path.join(root, 'platform')), path.join(root, 'runtime'));
    assert.equal(defaultHome(wt), path.join(root, 'runtime'), '工作树里跑的脚本用主目录的 runtime/，不跑到 ~/.catbox');
    assert.equal(defaultHome(path.join(root, 'elsewhere')), path.join(os.homedir(), '.catbox'));
    fs.rmSync(path.join(root, 'runtime'), { recursive: true });
    assert.equal(defaultHome(path.join(root, 'platform')), path.join(os.homedir(), '.catbox'));
    const was = process.env.CATBOX_HOME;
    process.env.CATBOX_HOME = '/somewhere';
    try { assert.equal(homeDir(wt), '/somewhere'); } finally { if (was === undefined) delete process.env.CATBOX_HOME; else process.env.CATBOX_HOME = was; }
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('数据目录的默认算法只有 lib/home.mjs 一份', () => {
  const plat = fileURLToPath(new URL('..', import.meta.url));
  const hits = [];
  for (const dir of ['bin', 'core', 'lib', 'app', 'scripts', '.']) {
    for (const name of fs.readdirSync(path.join(plat, dir))) {
      if (!/\.m?js$/.test(name)) continue;
      const rel = path.join(dir, name);
      if (rel === path.join('lib', 'home.mjs')) continue;
      const src = fs.readFileSync(path.join(plat, rel), 'utf8');
      if (/homedir\(\)\s*,\s*['"]\.catbox['"]/.test(src) || /join\([^)]*['"]runtime['"]\)\s*\)\s*\?/.test(src)) hits.push(rel);
    }
  }
  assert.deepEqual(hits, []);
});
