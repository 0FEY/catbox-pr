// 打桌面外壳时装 Electron 和打包器不留 package-lock.json：用户的仓库里不该多出一个没人管的文件（升级 pull 时 git status 不干净）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const plat = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('打外壳装依赖不写 package-lock.json，万一写了 git 也不管', () => {
  const src = readFileSync(path.join(plat, 'scripts/build-app.mjs'), 'utf8');
  const installs = [...src.matchAll(/npm\(\[\s*'install'[^\]]*\]/g)].map(m => m[0]);
  assert.ok(installs.length > 0, '找得到装依赖那一步');
  for (const c of installs) assert.match(c, /'--no-package-lock'/, `装依赖要带 --no-package-lock：${c}`);
  assert.match(readFileSync(path.join(plat, 'app/.gitignore'), 'utf8'), /^package-lock\.json$/m, 'app/.gitignore 写了 package-lock.json');
  // 在 Git 仓库里再让 git 自己认一遍（导出到临时目录、还没 git init 的不查）：check-ignore 认了退出码 0，不认会抛错
  let inGit = true;
  try { execFileSync('git', ['rev-parse', '--git-dir'], { cwd: plat, stdio: 'ignore' }); } catch { inGit = false; }
  if (inGit) assert.doesNotThrow(() => execFileSync('git', ['check-ignore', '-q', 'app/package-lock.json'], { cwd: plat, stdio: 'ignore' }), 'app/package-lock.json 被 git 忽略');
});

test('os-shell：node 为相对命令名时不把当前目录 "." 拼进 PATH 首位', () => {
  const src = readFileSync(path.join(plat, 'app/os-shell.mjs'), 'utf8');
  assert.match(src, /path\.isAbsolute\(node\)\s*\?\s*path\.dirname\(node\)\s*:\s*''/);
});

test('交叉打包桌面外壳不把宿主机路径写进 repo.json，并忽略 .gitignore 与 .package-lock.json', () => {
  const src = readFileSync(path.join(plat, 'scripts/build-app.mjs'), 'utf8');
  assert.match(src, /if \(!cross\) writeFileSync\([^)]*repo\.json/);
  assert.match(src, /cross \? \[\] : \[path\.join\(tmp, 'repo\.json'\)\]/);
  assert.match(src, /\\\.gitignore\$/);
  assert.match(src, /\\\.package-lock\\\.json\$/);
});

// 外壳只把 app/ 这一个文件夹打进 app.asar（devDependencies 也被 --prune 剪掉）：app/ 里的程序引到 app/ 外面的文件、
// 或引了没写进 dependencies 的包，开发时 electron . 照样能跑，打包后的 App 一启动就崩（ERR_MODULE_NOT_FOUND）
test('外壳自包含：app/ 里的程序只引 app/ 里有的文件、node 自带模块、electron 和 dependencies 里的包', async () => {
  const { readdirSync, existsSync } = await import('node:fs');
  const { builtinModules } = await import('node:module');
  const appDir = path.join(plat, 'app');
  const pkg = JSON.parse(readFileSync(path.join(appDir, 'package.json'), 'utf8'));
  const deps = new Set(['electron', ...Object.keys(pkg.dependencies || {})]);
  const builtins = new Set(builtinModules);
  const files = [];
  const walk = dir => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(mjs|cjs|js)$/.test(e.name)) files.push(p);
    }
  };
  walk(appDir);
  assert.ok(files.length > 0, '找得到外壳程序');
  const bad = [];
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    const specs = [
      ...src.matchAll(/^\s*(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/gm),
      ...src.matchAll(/^\s*import\s*['"]([^'"]+)['"]/gm),
      ...src.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g),
      ...src.matchAll(/\brequire\(\s*['"]([^'"]+)['"]\s*\)/g),
    ].map(m => m[1]);
    const rel = path.relative(plat, f);
    for (const s of specs) {
      if (s.startsWith('.') || s.startsWith('/')) {
        const to = path.resolve(path.dirname(f), s);
        if (path.relative(appDir, to).startsWith('..') || path.isAbsolute(path.relative(appDir, to))) bad.push(`${rel} 引了 app/ 外面的 ${s}`);
        else if (!existsSync(to)) bad.push(`${rel} 引的 ${s} 不存在`);
      } else {
        const name = s.startsWith('@') ? s.split('/').slice(0, 2).join('/') : s.split('/')[0];
        if (!s.startsWith('node:') && !builtins.has(name) && !deps.has(name)) bad.push(`${rel} 引的包 ${s} 不在 app/package.json 的 dependencies 里`);
      }
    }
  }
  assert.deepEqual(bad, [], `打包后的 App 会找不到这些：\n${bad.join('\n')}`);
});
