#!/usr/bin/env node
// 在导出目录里把每个包的全部测试跑一遍：package.json 里的 test 和所有 test:*（test:all 与别的重复；test:push、test:release 归推送档和模拟，单独跑、模拟还花额度，这里都不跑），
// 加上没被哪个包的测试命令管到的 test/ 目录（node --test）。缺依赖的包先 npm ci --ignore-scripts。
// 汇总每一组的通过、失败、跳过；跳过的逐条列出原因（跳过不等于过了，要逐条看是不是该跳）。有失败退出码 1。
// 用法：node test-export.mjs <导出目录>
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const top = path.resolve(process.argv[2] || '');
if (!process.argv[2] || !existsSync(top)) { console.error('用法：node test-export.mjs <导出目录>'); process.exit(2); }
// 导出的仓库不带 tools/（界面测试用的 Playwright 等装在这台机器 CatBox 根目录的 tools/ 里）：指给测试，
// 不然界面测试在导出版里全部跳过、等于没测。已经设了 CATBOX_TOOLS 的照用。
// 在工作树里（<根>/.worktrees/<名>/skills/…）往上找到主目录那份。
const root = path.resolve(import.meta.dirname, '..', '..', '..');
const tools = [path.join(root, 'tools'), path.join(root, '..', '..', 'tools')].find(d => existsSync(d));
const env = { ...process.env, FORCE_COLOR: '0', ...(!process.env.CATBOX_TOOLS && tools ? { CATBOX_TOOLS: tools } : {}) };
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.venv', 'vendor']);

function* walk(dir, depth = 0) {
  if (depth > 6) return;
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    if (!d.isDirectory() || SKIP_DIRS.has(d.name) || d.name.startsWith('.')) continue;
    const p = path.join(dir, d.name);
    yield p; yield* walk(p, depth + 1);
  }
}
const dirs = [top, ...walk(top)];
const pkgs = dirs.filter(d => existsSync(path.join(d, 'package.json')));
const hasTests = d => existsSync(path.join(d, 'test')) && statSync(path.join(d, 'test')).isDirectory() && readdirSync(path.join(d, 'test')).some(f => /\.test\.[cm]?js$/.test(f));

const suites = [];
for (const dir of pkgs) {
  const pkg = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const names = Object.keys(pkg.scripts || {}).filter(k => k === 'test' || (k.startsWith('test:') && !['test:all', 'test:push', 'test:release'].includes(k)));
  if (!names.length) continue;
  const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).length;
  if (deps && !existsSync(path.join(dir, 'node_modules'))) {
    const lock = existsSync(path.join(dir, 'package-lock.json'));
    const r = spawnSync('npm', [lock ? 'ci' : 'install', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: dir, stdio: 'ignore' });
    if (r.status !== 0) { suites.push({ name: `${path.relative(top, dir) || '.'} 装依赖`, fail: 1, pass: 0, skips: [], out: '' }); continue; }
  }
  for (const n of names) suites.push({ dir, name: `${path.relative(top, dir) || '.'} npm run ${n}`, cmd: ['npm', ['run', n, '--silent']] });
}
// 没有 package.json 管着的 test/ 目录（比如只有脚本的模板）
for (const dir of dirs) {
  if (!hasTests(dir) || pkgs.includes(dir)) continue;
  suites.push({ dir, name: `${path.relative(top, dir) || '.'} node --test test/`, cmd: [process.execPath, ['--test', 'test/']] });
}

let failed = 0;
for (const s of suites) {
  if (s.cmd) {
    const r = spawnSync(s.cmd[0], s.cmd[1], { cwd: s.dir, encoding: 'utf8', maxBuffer: 256 << 20, env });
    const out = `${r.stdout || ''}${r.stderr || ''}`;
    // 默认的 spec 输出：最后的「ℹ pass N」等是汇总；跳过的那一行是「﹣ 名字 (耗时) # 原因」
    const num = k => Number([...out.matchAll(new RegExp(`^ℹ ${k} (\\d+)$`, 'gm'))].at(-1)?.[1] || 0);
    Object.assign(s, { pass: num('pass'), fail: num('fail') || (r.status ? 1 : 0), out,
      skips: [...new Set([...out.matchAll(/^\s*﹣ (.*?) \([\d.]+m?s\) # (.*)$/gm)].map(m => `${m[1]}（${m[2]}）`))] });
  }
  failed += s.fail;
  console.log(`${s.fail ? '✖' : '✔'} ${s.name}：过 ${s.pass}，挂 ${s.fail}，跳过 ${s.skips.length}`);
  for (const k of s.skips) console.log(`    跳过：${k}`);
  if (s.fail) for (const m of new Set([...s.out.matchAll(/^\s*✖ (.*?) \([\d.]+m?s\)$/gm)].map(m => m[1]))) console.log(`    挂了：${m}`);
}
if (!suites.length) { console.log('没找到任何测试'); process.exit(1); }
console.log(failed ? `\n有 ${failed} 处失败：回源码修好、重新导出再跑，不在导出目录里改。` : '\n全部通过。跳过的逐条看是不是这个仓库本来就该跳。');
process.exit(failed ? 1 : 0);
