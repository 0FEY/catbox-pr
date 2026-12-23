#!/usr/bin/env node
// 把猫窝更新到公开仓库的最新版本（「设置 › 通用」的「更新」，core/self-update.mjs）：
//   node platform/bin/self-update.mjs apply    换代码：猫窝和装过的官方模板、技能一起。先全部查一遍，有本地改动或合不上的就一个都不动
//   node platform/bin/self-update.mjs finish   apply 之后做：等对话空下来重启服务、模板服务换新、外壳代码变了重新打包（由主服务脱开自己起，这时跑的已经是新代码）
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { contains, git, latestTag, OFFICIAL, officialRemote, runFile } from '../core/self-update.mjs';
import { readJson, writeJson } from '../lib/agent/jsonfile.mjs';
import { homeDir } from '../lib/home.mjs';
import { desktopAppDir, IS_WIN, processRows, spawnCommand } from '../lib/os.mjs';
import { command } from '../lib/portable.mjs';

const plat = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const say = text => console.log(`【进度】${text}`);
const real = p => { try { return realpathSync.native(p); } catch { return ''; } };
const inside = (p, dir) => p === dir || p.startsWith(dir + path.sep);

// 装过的官方模板、技能所在的仓库（一个仓库可能链进来好几个目录，只算一次）；用户自己的仓库不碰
export async function installedRepos(root) {
  const owner = OFFICIAL.split('/')[0], out = new Map();
  for (const kind of ['templates', 'skills']) {
    const base = path.join(root, kind);
    if (!existsSync(base)) continue;
    for (const name of readdirSync(base)) {
      const at = real(path.join(base, name)), top = at && await git(at, ['rev-parse', '--show-toplevel']).then(t => t && real(t));
      if (!top || top === real(root) || out.has(top)) continue;
      const remote = await officialRemote(top, slug => slug.startsWith(`${owner}/`));
      if (remote) out.set(top, { dir: top, ...remote });
    }
  }
  return [...out.values()];
}

// 全部查好再动手：回要换的 [{ dir, slug, from, sha, tag }]；有拦着的抛错，这时哪个仓库都没动
export async function plan(root) {
  const main = await officialRemote(root);
  if (!main) throw new Error('这是开发版，没有连着公开仓库');
  const todo = [], bad = [];
  for (const r of [{ dir: root, ...main }, ...await installedRepos(root)]) {
    const found = await latestTag(r.dir, r.name);
    if (!found) { bad.push(`${r.slug}：连不上 GitHub`); continue; }
    if (!found.sha || await contains(r.dir, found.sha)) continue;
    if (await git(r.dir, ['status', '--porcelain', '--untracked-files=no']) !== '') { bad.push(`${r.slug}：有本地改动没提交（${r.dir}）`); continue; }
    if (await git(r.dir, ['fetch', '--quiet', r.name, `refs/tags/${found.tag}:refs/tags/${found.tag}`], { timeout: 10 * 60e3 }) == null) { bad.push(`${r.slug}：没下载下来`); continue; }
    // 本机有自己的提交：先试合一遍（不动工作区），有冲突就不做
    const from = await git(r.dir, ['rev-parse', 'HEAD']);
    if (await git(r.dir, ['merge-base', '--is-ancestor', 'HEAD', found.sha]) == null && await git(r.dir, ['merge-tree', '--write-tree', 'HEAD', found.sha]) == null) { bad.push(`${r.slug}：本机的提交和新版有冲突（${r.dir}）`); continue; }
    todo.push({ dir: r.dir, slug: r.slug, from, sha: found.sha, tag: found.tag });
  }
  if (bad.length) throw new Error(bad.join('；'));
  return todo;
}

export async function apply({ root, home }) {
  say('检查新版本');
  const todo = await plan(root);
  // 上次换了代码、收尾没做完的也留着，这次一起收尾；换好一个记一个，半路出错下次还知道从哪换过来的
  const last = await readJson(runFile(home), null), repos = last?.phase && last.phase !== 'done' ? last.repos || [] : [];
  for (const r of todo) {
    if (await git(r.dir, ['-c', 'commit.gpgsign=false', 'merge', '--quiet', '--no-edit', r.sha], { timeout: 5 * 60e3 }) == null) {
      await git(r.dir, ['merge', '--abort']);
      throw new Error(`${r.slug}：没合上（${r.dir}）`);
    }
    if (!repos.some(o => o.dir === r.dir)) repos.push(r);
    await writeJson(runFile(home), { phase: 'applied', at: Date.now(), repos });
    say(`${r.slug.split('/')[1]} 已换成 ${r.tag}`);
  }
  if (!todo.length) {
    say('代码已是最新');
    // 代码早换好了、上次收尾没做完（外壳没换、安装脚本没跑）：这次接着收尾
    if (repos.length) await writeJson(runFile(home), { phase: 'applied', at: Date.now(), repos });
  }
  return repos;
}

// 跑一条命令，输出进日志；回退出码
const run = (bin, args, opts = {}) => new Promise(resolve => {
  const child = spawnCommand(bin, args, { stdio: 'inherit', ...opts });
  child.once('error', e => { console.error(e.message); resolve(127); });
  child.once('close', code => resolve(code ?? 1));
});
const node = (args, opts) => run(process.execPath, args, opts);

async function finish({ root, home }) {
  const api = `http://127.0.0.1:${process.env.CATBOX_PORT || 4500}`;
  const call = (p, body) => fetch(api + p, { signal: AbortSignal.timeout(60000), ...(body ? { method: 'POST', headers: { 'X-Catbox': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) }).then(r => (r.ok ? r.json() : null)).catch(() => null);
  const { repos = [], tries = 0 } = await readJson(runFile(home), {}) || {};
  const mark = (phase, error = '') => writeJson(runFile(home), { phase, tries, pid: process.pid, at: Date.now(), error, repos: phase === 'done' ? [] : repos });
  await mark('restart');
  try {
    // 装在猫窝外面、靠安装脚本链进来的：重跑一次它的安装（可以重复跑）
    for (const r of repos) {
      const script = path.join(r.dir, 'install.mjs');
      if (!inside(r.dir, real(root)) && existsSync(script) && await node([script, root, '--api', api], { cwd: r.dir }) !== 0) throw new Error(`${r.slug} 的安装脚本没跑成`);
    }
    if (await node([path.join(plat, 'bin', 'start.mjs'), 'all', '--wait'], { cwd: root }) !== 0) throw new Error('服务没重启（可能还有对话在忙），重启后才用上新版');
    await restartTemplates({ root, call, repos });
    await refreshApp({ root, call, repos, done: () => mark('done') });
    await mark('done');
  } catch (e) {
    console.error(e.message);
    await mark('failed', e.message);
    process.exitCode = 1;
  }
  await call('/api/update/finished', {});
}

// 更新过的模板，正在跑的服务换成新代码；在直播、导出的由平台拒绝，留着等它自己睡下再起
async function restartTemplates({ root, call, repos }) {
  const dirs = repos.map(r => r.dir).filter(d => d !== real(root));
  if (!dirs.length) return;
  const nodes = (await call('/api/tree'))?.nodes || [], services = (await call('/api/procs?id=catbox'))?.services || [];
  for (const s of services.filter(x => x.managed && x.up)) {
    const template = nodes.find(n => n.id === s.owner)?.template, at = template && real(path.join(root, 'templates', template));
    if (at && dirs.some(d => inside(at, d))) await call('/api/procs/restart', { owner: s.owner, name: s.name });
  }
}

// 桌面外壳：代码变了、这台装过才重新打；开着的退出再打开
async function refreshApp({ root, call, repos, done }) {
  const me = repos.find(r => r.dir === root || r.dir === real(root)), dest = desktopAppDir();
  if (!me || !dest || !existsSync(dest)) return;
  // 装着的外壳得是这一套的（它自己记着程序在哪）：试装的另一套不去动它
  const packed = await readJson(path.join(dest, ...(IS_WIN ? ['resources'] : ['Contents', 'Resources']), 'repo.json'), null);
  if (!(packed?.dir || []).some(d => real(d) === real(plat))) return;
  const changed = async (...paths) => await git(root, ['diff', '--quiet', me.from, 'HEAD', '--', ...paths]) == null;
  if (!await changed('platform/app', 'platform/scripts/build-app.mjs', 'platform/scripts/build-app.sh', 'platform/scripts/icon.swift', 'platform/scripts/app-info.plist', 'platform/web/logo.svg')) return;
  const appDir = path.join(plat, 'app');
  if (await changed('platform/app/package.json') && existsSync(path.join(appDir, 'node_modules')) && await run(...command('npm', ['install', '--no-audit', '--no-fund', '--no-package-lock']), { cwd: appDir }) !== 0) throw new Error('外壳要的依赖没装上');
  const isOpen = async () => (await processRows()).some(r => String(r.cmd || '').toLowerCase().includes((dest + path.sep).toLowerCase()));
  const open = await isOpen(), build = () => node([path.join(plat, 'scripts', 'build-app.mjs')], { cwd: root });
  // 在直播、导出：外壳先不动，关了会断
  if (open && ((await call('/api/busy'))?.busy || []).length) throw new Error('有对话正在直播或导出，外壳还没换新');
  if (!IS_WIN || !open) {
    if (await build() !== 0) throw new Error('桌面外壳没打成');
    await done();   // 外壳重开时会把这个脚本一起收掉，先记下
    if (open) await call('/api/system/restart', { what: 'app' });
    return;
  }
  // Windows 上外壳开着换不了文件：请它退出（服务不停），打好再打开；没打成也把原来的打开
  const exe = path.join(dest, 'CatBox.exe');
  await run(exe, ['--quit-for-update']);
  for (let i = 0; i < 100 && await isOpen(); i++) await sleep(300);
  const code = await build();
  if (code === 0) await done();
  if (existsSync(exe)) spawn(exe, [], { detached: true, stdio: 'ignore' }).unref();
  if (code !== 0) throw new Error('桌面外壳没打成');
}

if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  const at = { root: path.dirname(plat), home: homeDir(plat) }, job = { apply, finish }[process.argv[2]];
  if (!job) { console.error('用法：node platform/bin/self-update.mjs <apply|finish>'); process.exit(2); }
  await job(at).catch(e => { console.error(`【出错】${e.message}`); process.exitCode = 1; });
}
