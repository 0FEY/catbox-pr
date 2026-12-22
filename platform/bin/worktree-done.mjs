#!/usr/bin/env node
// 工作树收工：一条命令做完「跑提交档测试 → 合回 main → 停这份工作树的试用版 → 收掉还在工作树里跑的进程 → 删工作树和分支」。
// 各测各的：改到 platform/ 的跑平台提交档，改到配了测试的模板的跑那个模板的；这份代码已经全过的不重跑，没过不合。
//   node ~/CatBox/platform/bin/worktree-done.mjs <名>          （<名> 是 .worktrees/<名> 和分支名）
//   node ~/CatBox/platform/bin/worktree-done.mjs <名> --no-merge  不合并，只收进程、删工作树（放弃这次改动时用，分支留着）
//   --no-test   不跑提交档测试（只改了文档、说明这类不影响程序的）
// 合不上（main 上有新提交）时自动无冲突 rebase main 后直接合回，不再重跑已跑过的提交档；有冲突则中止 rebase 停下。
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { alive, ancestors, cwdMap, listeners, processRows, shellArgv } from '../lib/os.mjs';
import { codeStamp, recordTestRun, testHome } from '../core/dev.mjs';
import { COMMIT_GOAL_MS, COMMIT_LIMIT_MS, calmMedian, consumePendingRun, findPendingRun, patchStamp, templateTests } from '../core/test-plan.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const main = (() => { try { return realpathSync(path.resolve(root, execFileSync('git', ['-C', root, 'rev-parse', '--git-common-dir'], { encoding: 'utf8' }).trim(), '..')); } catch { return root; } })();
const [name, ...flags] = process.argv.slice(2);
if (!name || name.startsWith('-')) { console.error('用法：worktree-done.mjs <名> [--no-merge] [--no-test]'); process.exit(2); }
const wt = path.join(main, '.worktrees', name);
if (!existsSync(wt)) { console.error(`没有这个工作树：${wt}`); process.exit(1); }
const git = (...a) => execFileSync('git', ['-C', main, '-c', 'core.quotePath=false', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const real = p => { try { return realpathSync(p); } catch { return p; } };
const norm = p => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '');
const wtReal = real(wt), wtN = norm(wt), wtRealN = norm(wtReal);
const inside = p => { const n = norm(p); return !!n && (n === wtN || n === wtRealN || n.startsWith(`${wtN}/`) || n.startsWith(`${wtRealN}/`)); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// 1. 合回 main
const merge = !flags.includes('--no-merge');
if (merge) {
  if (git('rev-parse', '--abbrev-ref', 'HEAD') !== 'main') { console.error(`${main} 现在不在 main 上，先切回去`); process.exit(1); }
  const checkWorktree = expected => {
    if (git('-C', wt, 'status', '--porcelain')) { console.error('工作树有未提交的改动，请提交后再合回'); process.exit(1); }
    if (git('-C', wt, 'rev-parse', 'HEAD') !== expected || git('rev-parse', `refs/heads/${name}`) !== expected) {
      console.error('工作树的提交已变动，请重新检查和测试后再合回');
      process.exit(1);
    }
  };
  const testedHead = git('rev-parse', `refs/heads/${name}`);
  checkWorktree(testedHead);
  // 提交档测试：各测各的。改到 platform/ 的跑平台的，改到配了测试的模板的跑那个模板的；这份代码最近一次已经全过就不重跑，合回 main 后再入主记录
  const touched = git('diff', '--name-only', `main...${name}`).split('\n').filter(Boolean);
  const toPromote = [];
  let testHomeDir = '';
  if (!flags.includes('--no-test') && existsSync(path.join(wt, 'platform', 'bin', 'test.mjs'))) {
    const wplat = path.join(wt, 'platform'), home = testHome(wplat);
    testHomeDir = home;
    const lastRuns = file => { try { return JSON.parse(readFileSync(path.join(home, file), 'utf8')).runs || []; } catch { return []; } };
    const areas = [];
    if (touched.some(f => f.startsWith('platform/'))) areas.push({ label: '平台', dir: wplat, file: 'dev-tests.json', args: ['bin/test.mjs'] });
    for (const t of templateTests(wt)) if (touched.some(f => f.startsWith(`templates/${t.template}/`))) areas.push({ label: `模板「${t.name}」`, dir: t.dir, file: t.file, args: ['bin/test.mjs', '--template', t.template] });
    for (const a of areas) {
      const stamp = codeStamp(a.dir);
      const patch = patchStamp(a.dir);
      const recorded = lastRuns(a.file).find(r => r.stamp && r.stamp === stamp && r.tier !== 'push');
      let done = recorded?.ok ? recorded : findPendingRun(home, a.file, stamp, { patch });
      if (done?.ok) console.log(`${a.label}提交档测试：这份改动已经全过（${Math.round(done.durationMs / 1000)} 秒）`);
      else {
        console.log(`${a.label}提交档测试：这份代码还没全过，现在跑`);
        const r = spawnSync(process.execPath, a.args, { cwd: wplat, stdio: 'inherit' });
        if (r.status !== 0) { console.error(`${a.label}提交档测试没过：先修好（是测试本身写错或不稳就修测试），再跑一次（什么都没合、没删）`); process.exit(1); }
        checkWorktree(testedHead);
        done = findPendingRun(home, a.file, stamp, { patch }) || lastRuns(a.file)[0];
      }
      if (done?.ok && !recorded?.ok) toPromote.push({ file: a.file, dir: a.dir, entry: done, oldStamp: done.stamp, patch });
      const median = a.label === '平台' ? calmMedian(done && !recorded ? [done, ...lastRuns(a.file)] : lastRuns(a.file)) : null;
      if (median > COMMIT_LIMIT_MS) console.log(`⚠️ 平台提交档核心那批最近不忙时的中位数 ${Math.round(median / 1000)} 秒，超过 ${COMMIT_LIMIT_MS / 1000} 秒：合完照规范优化到 ${COMMIT_GOAL_MS / 1000} 秒以下`);
    }
  }
  const ffMerge = head => { git('merge', '--ff-only', head); console.log(`合回 main：${git('log', '--oneline', '-1')}`); };
  checkWorktree(testedHead);
  try { ffMerge(testedHead); }
  catch (err) {
    const behind = spawnSync('git', ['-C', main, 'merge-base', '--is-ancestor', 'main', name], { stdio: 'ignore' }).status !== 0;
    if (!behind) { console.error(`合不上：${String(err.stderr || err.message || '').trim()}`); process.exit(1); }
    const rb = spawnSync('git', ['-C', wt, 'rebase', 'main'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    if (rb.status !== 0) {
      spawnSync('git', ['-C', wt, 'rebase', '--abort'], { stdio: 'ignore' });
      console.error(`合不上：main 上有冲突，自动 rebase 失败。先在 ${wt} 里手动 git rebase main 解决冲突、重测，再跑一次（什么都没删）`);
      process.exit(1);
    }
    console.log('main 上有新提交，已自动无冲突 rebase，直接合回（不重跑测试）');
    const rebased = git('rev-parse', `refs/heads/${name}`);
    checkWorktree(rebased);
    try { ffMerge(rebased); }
    catch (err2) { console.error(`自动 rebase 后仍合不上：${String(err2.stderr || err2.message || '').trim()}`); process.exit(1); }
  }
  for (const p of toPromote) {
    const dest = path.join(testHomeDir, p.file);
    mkdirSync(path.dirname(dest), { recursive: true });
    const finalEntry = { ...p.entry, stamp: codeStamp(p.dir) || p.entry.stamp };
    delete finalEntry.patch;
    await recordTestRun(dest, finalEntry).catch(() => {});
    consumePendingRun(testHomeDir, p.file, p.oldStamp, p.patch);
  }
}

// 2. 这份工作树起的试用版：4510/4511 上在听的进程在工作树里，就用它自己的脚本停（连同外壳）
const rows = await processRows();
const listen = await listeners();
const stagingPids = [4510, 4511].flatMap(p => listen.get(p) || []);
const cwd0 = await cwdMap(stagingPids);
if (stagingPids.some(p => inside(cwd0.get(p)) || inside(rows.find(r => r.pid === p)?.cmd.split(/\s+/)[1] || ''))) {
  // 停试用版的脚本是 sh：mac/Linux 用系统 shell，Windows 用 Git bash；只有 cmd 的跑不了，交给下面按目录兜底
  const [sh] = shellArgv({ login: false });
  if (!/cmd(\.exe)?$/i.test(sh)) try { execFileSync(sh, [path.join(wt, 'platform', 'scripts', 'staging.sh'), 'stop'], { stdio: 'inherit' }); } catch { /* 下面按目录兜底 */ }
}

// 3. 还在工作树里的进程（工作目录或命令行在里面）：自己和一路上级（跑这个脚本的 shell）不算
const self = new Set([process.pid, ...ancestors(rows, process.pid)]);
// 和自己同一进程组的（同一条管道里的 grep、tail 这些）也不算：收了它们，这个脚本自己的输出就断了
const myGroup = rows.find(r => r.pid === process.pid)?.pgid;
const cand = rows.filter(r => !self.has(r.pid) && !(myGroup && r.pgid === myGroup));
const cwds = await cwdMap(cand.map(r => r.pid));
const hit = cand.filter(r => inside(cwds.get(r.pid)) || r.cmd.split(/\s+/).some(t => inside(t)));
if (hit.length) {
  console.log(`收掉工作树里还在跑的 ${hit.length} 个进程：`);
  for (const r of hit) console.log(`  ${r.pid} ${r.cmd.slice(0, 120)}`);
  for (const r of hit) { try { process.kill(r.pid, 'SIGTERM'); } catch { /* 已经没了 */ } }
  for (let i = 0; i < 30 && hit.some(r => alive(r.pid)); i++) await sleep(150);
  for (const r of hit.filter(x => alive(x.pid))) { try { process.kill(r.pid, 'SIGKILL'); } catch { /* 已经没了 */ } }
}

// 4. 删工作树和分支（工作树里有没提交的改动就停下，不硬删）
try { git('worktree', 'remove', wt); console.log(`删了工作树 ${path.relative(main, wt)}`); }
catch (e) { console.error(`工作树删不掉（多半有没提交的改动）：${String(e.stderr || e.message).trim()}`); process.exit(1); }
if (merge) { try { git('branch', '-d', name); console.log(`删了分支 ${name}`); } catch (e) { console.error(`分支没删：${String(e.stderr || e.message).trim()}`); } }
