// 测试不靠定时：按毫秒数等（x.waitForTimeout(300)、sleep(500)、new Promise(r => setTimeout(r, 200))、onload = () => setTimeout(r, 300)）一律不许有，
// 不管单独一行还是夹在别的语句里，假对象里造「慢」也一样；改成等条件、等确定的信号或由测试放行。
// 轮询要把等的那一下和查的条件写在同一行 for / while 里：它等的是条件，超时只是兜底
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WAIT = /\.waitForTimeout\(\d+\)|\bsleep\(\d+\)|setTimeout\(\(?(r|res|resolve|done|ok)\)?, ?\d+\)/;
const LOOP = /\b(for|while) \(/;
const UNCAPPED_CATCH = /\.(?:click|waitFor|waitForSelector|waitForFunction|fill|tap)\(.*\)\.catch\(/;
const fixed = line => (WAIT.test(line) && !LOOP.test(line)) || (UNCAPPED_CATCH.test(line) && !/timeout\s*:/.test(line));

// 平台 test/ 和各模板里所有 test/ 目录下的脚本
function testFiles() {
  const out = [];
  const walk = (d, inTest) => { if (!existsSync(d)) return; for (const n of readdirSync(d)) { if (n === 'node_modules' || n.startsWith('.')) continue; const f = path.join(d, n); if (statSync(f).isDirectory()) walk(f, inTest || n === 'test'); else if (inTest && /\.(mjs|js)$/.test(n)) out.push(f); } };
  walk(path.join(root, 'platform', 'test'), true);
  walk(path.join(root, 'templates'), false);
  return out;
}

test('测试里没有按毫秒数的等待：等条件，不等时间', () => {
  const bad = [];
  for (const f of testFiles()) { if (f === fileURLToPath(import.meta.url)) continue; readFileSync(f, 'utf8').split('\n').forEach((line, i) => { if (fixed(line)) bad.push(`${path.relative(root, f)}:${i + 1}  ${line.trim()}`); }); }
  assert.equal(bad.length, 0, `改成等条件成立（waitForFunction、locator.waitFor、settle、轮询到条件成立）：\n${bad.join('\n')}`);
});

// 顶层 await 夹在测试中间：前面的测试先跑完时，Node 以为整个文件都测完了，提前跑根上的 test.after（删临时目录、关浏览器），后面的测试偶尔成片失败
test('有根收尾钩子的测试文件，顶层 await 都写在第一条测试前面', () => {
  const bad = [];
  for (const f of testFiles()) {
    const lines = readFileSync(f, 'utf8').split('\n'), first = lines.findIndex(l => /^test\(/.test(l));
    if (first < 0 || !lines.some(l => /^(test\.)?after\(/.test(l))) continue;
    lines.forEach((l, i) => { if (i > first && /^((const|let) .*?= *)?await /.test(l)) bad.push(`${path.relative(root, f)}:${i + 1}  ${l.trim().slice(0, 100)}`); });
  }
  assert.equal(bad.length, 0, `挪到第一条测试前面：\n${bad.join('\n')}`);
});
