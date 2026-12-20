#!/usr/bin/env node
// 推送档测试（npm run test:push）：推私有仓库时 pre-push 钩子自动跑（这份代码已经全过的直接放行），全过才推。
//   1. 提交档（npm test）：这份代码已经测过、全过的不重跑
//   2. 推送档自动测试：全部 test/*.push.test.mjs（bin/test.mjs --push，顺带更新「哪个测试碰过哪些行」的对照表）
//   3. 配了测试的模板各跑自己的推送档（template.json 的 test.push，没写就是 test.command；bin/test.mjs --template <名> --push）
// 英文界面巡检、攻击测试在优化那类里跑（bin/export-checks.mjs），导出的仓库审不审归导出测试（bin/export-review.mjs）。结果记进数据目录的 push-tests.json（测试页「推送」那一档）。
//   node platform/bin/push-test.mjs [unit pushunit tpl-<模板>]   只跑这几步
//   node platform/bin/push-test.mjs --hook   pre-push 钩子用：这份代码已经整档全过就直接放行
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { codeStamp, recordTestRun, TEST_TIERS } from '../core/dev.mjs';
import { setLive, templateTests } from '../core/test-plan.mjs';
import { releaseHome } from '../test/release/_remote.mjs';

const plat = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const home = releaseHome();
const hook = process.argv.includes('--hook');
const only = process.argv.slice(2).filter(a => !a.startsWith('--'));
const started = Date.now(), stamp = codeStamp(plat);
// 模板的代码也算：钩子放行要平台和模板都是测过的那份
const tplStamp = codeStamp(path.join(path.dirname(plat), 'templates'));

// 跑一条命令，输出照样打出来，回 { code, text }
const sh = (cmd, args, opts = {}) => new Promise(resolve => {
  const out = [];
  const c = spawn(cmd, args, { cwd: plat, windowsHide: true, ...opts, stdio: ['ignore', 'pipe', 'pipe'] });
  c.stdout.on('data', d => { process.stdout.write(d); out.push(d); });
  c.stderr.on('data', d => { process.stderr.write(d); out.push(d); });
  c.on('close', code => resolve({ code: code ?? 1, text: Buffer.concat(out).toString('utf8') }));
  c.on('error', e => resolve({ code: 1, text: e.message }));
});

const steps = [
  { id: 'unit', name: '提交档（npm test）', async run() {
    const book = JSON.parse(await readFile(path.join(home, TEST_TIERS[0].file), 'utf8').catch(() => '{}'));
    const last = book.runs?.[0];
    if (last?.ok && last.stamp && last.stamp === stamp) return { ok: true, note: '这份代码已经测过、全过' };
    const r = await sh(process.execPath, ['bin/test.mjs']);
    return { ok: r.code === 0 };
  } },
  { id: 'pushunit', name: '推送档自动测试', async run() {
    const r = await sh(process.execPath, ['bin/test.mjs', '--push']);
    const m = /推送档自动测试：(\d+) 个文件，过了 (\d+)，没过 (\d+)/.exec(r.text);
    return { ok: r.code === 0, note: m ? `${m[1]} 个文件，${m[2]} 条${Number(m[3]) ? `，没过 ${m[3]} 条` : ''}` : '' };
  } },
  ...templateTests(path.dirname(plat)).map(t => ({ id: `tpl-${t.template}`, name: `模板「${t.name}」`, async run() {
    const r = await sh(process.execPath, ['bin/test.mjs', '--template', t.template, '--push']);
    const m = /测试：过了 (\d+)，没过 (\d+)/.exec(r.text);
    return { ok: r.code === 0, note: m ? `${m[1]} 条${Number(m[2]) ? `，没过 ${m[2]} 条` : ''}` : '' };
  } })),
].filter(s => !only.length || only.includes(s.id));

// 钩子：这份代码已经整档全过（不是只跑了几步的）就直接放行
if (hook) {
  const book = JSON.parse(await readFile(path.join(home, 'push-tests.json'), 'utf8').catch(() => '{}'));
  const done = (book.runs || []).find(r => !r.partial);
  if (done?.ok && done.stamp && done.stamp === stamp && (done.tplStamp || '') === tplStamp) { console.log('推送档：这份代码已经测过、全过，放行'); process.exit(0); }
  console.log('推送档测试：这份代码还没整档测过，现在跑（约几分钟）；不想等可以 git push --no-verify 跳过');
}
const results = [];
// 测试页「正在测」：一步一步记着，跑完（含中途出错、被收掉）摘掉
const unlive = () => setLive(home, 'push', null);
process.once('exit', unlive);
for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => process.exit(130));
for (const s of steps) {
  console.log(`\n=== ${s.name} ===`);
  setLive(home, 'push', s.name, { steps: results });
  const t0 = Date.now();
  let r;
  try { r = await s.run(); } catch (e) { r = { ok: false, note: e.message }; }
  results.push({ id: s.id, name: s.name, ok: !r.skip && !!r.ok, skipped: !!r.skip, note: r.skip || r.note || '', durationMs: Date.now() - t0 });
  setLive(home, 'push', s.name, { steps: results });
}
unlive();
const pass = results.filter(r => r.ok).length, fail = results.filter(r => !r.ok && !r.skipped).length, skipped = results.filter(r => r.skipped).length;
// 只跑了其中几步的记成 partial：测试页不拿它算「测的就是这份代码」
const entry = { at: started, stamp, tplStamp, durationMs: Date.now() - started, ok: fail === 0, pass, fail, skipped, ...(only.length ? { partial: true } : {}), steps: results, failed: results.filter(r => !r.ok && !r.skipped).map(r => r.name), platform: process.platform };
await recordTestRun(path.join(home, 'push-tests.json'), entry);
console.log(`\n推送档测试：${results.map(r => `${r.ok ? '✔' : r.skipped ? '﹣' : '✖'} ${r.name}${r.note ? `（${r.note}）` : ''}`).join('\n            ')}\n过了 ${pass}，没过 ${fail}，跳过 ${skipped}，用了 ${Math.round(entry.durationMs / 60000)} 分钟`);
process.exit(fail ? 1 : 0);
