#!/usr/bin/env node
// 发布：把要公开的仓库从一个锁定的提交导出、审完、推上 GitHub。人只做两件事：说「上线」（锁哪个提交）和确认推送。
//   node platform/bin/release.mjs [status] [--json]      本机导出克隆和 GitHub 上各到哪一版、最近一次导出锁的哪个提交、正在导出没有
//   node platform/bin/release.mjs export [--at <提交>]    锁住那个提交（默认 main 现在的样子）在独立工作树里导出到 runtime/oss/<仓库>，
//                                                        跑完整导出测试（export-review.mjs），结果记进 runtime/release/state.json；
//                                                        之后 main 再多出来的提交不追。--no-ai 不让 Agent 逐文件读；
//                                                        导出测试含 Windows 实机自测（win-check.mjs，没配就跳过，--no-windows 不跑）
//   node platform/bin/release.mjs publish [--version vX.Y.Z] [--notes <说明>] [--yes]
//                                                        上次导出整轮全过才往下：线上有本机没有的提交就停；有改动的仓库提交、打附注标签
//                                                        （每个有改动的仓库按自己的上一版加 0.0.1，没改动的不发）、推送、核对标签；带安卓 App 的打同一把钥匙签的
//                                                        CatBox.apk 传到 Release；最后从 GitHub 全新克隆再扫一遍。不带 --yes 只列要做什么
// 导出克隆缺了就从 GitHub 克隆（origin 照别的克隆的 owner 推）；克隆里的提交身份用 GitHub noreply。
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { githubSlug, nextVersion, parseVersion, prepareClone, releaseStatus } from '../core/release.mjs';
import { findManifests } from './export-oss.mjs';
import { mainRoot, scripts, words, ignoreArgs, missing } from '../test/release/_export.mjs';
import { releaseHome } from '../test/release/_remote.mjs';

const plat = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const cmd = argv[0] && !argv[0].startsWith('--') ? argv[0] : 'status';
const flag = f => argv.includes(f);
const opt = f => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : undefined; };
const home = releaseHome();
const stateFile = path.join(home, 'release', 'state.json');
const clones = path.join(mainRoot, 'runtime', 'oss');
const freeze = path.join(mainRoot, '.worktrees', 'release-freeze');
const repos = [...new Set(findManifests(mainRoot).map(m => m.repo).filter(Boolean))];

const readState = () => { try { return JSON.parse(readFileSync(stateFile, 'utf8')); } catch { return {}; } };
const writeState = s => { mkdirSync(path.dirname(stateFile), { recursive: true }); writeFileSync(stateFile, JSON.stringify(s, null, 2) + '\n'); };
const git = (dir, ...args) => execFileSync('git', ['-C', dir, '-c', 'core.quotePath=false', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const tryGit = (dir, ...args) => { try { return git(dir, ...args); } catch { return null; } };
// 跑一条命令，输出照样打出来
const sh = (c, args, opts = {}) => new Promise(resolve => {
  const p = spawn(c, args, { stdio: opts.quiet ? ['ignore', 'pipe', 'pipe'] : 'inherit', windowsHide: true, ...opts });
  let text = '';
  p.stdout?.on('data', d => { text += d; }); p.stderr?.on('data', d => { text += d; });
  p.on('close', code => resolve({ code: code ?? 1, text }));
  p.on('error', e => resolve({ code: 1, text: e.message }));
});
const die = msg => { console.error(msg); process.exit(1); };

// 锁定提交的独立工作树：导出和打安卓包都从它来，main 之后再怎么变都不影响
function openFreeze(commit) {
  closeFreeze();
  git(mainRoot, 'worktree', 'add', '-q', '--detach', freeze, commit);
  const nm = path.join(mainRoot, 'platform', 'node_modules');
  if (existsSync(nm)) symlinkSync(nm, path.join(freeze, 'platform', 'node_modules'));
}
function closeFreeze() {
  if (existsSync(freeze)) tryGit(mainRoot, 'worktree', 'remove', '--force', freeze);
  rmSync(freeze, { recursive: true, force: true });
  tryGit(mainRoot, 'worktree', 'prune');
}

// 缺克隆的从 GitHub 克隆；owner 照已有克隆的 origin 推，一个都没有就问 gh 当前登录的账号
function ensureClones() {
  const owner = repos.map(r => githubSlug(tryGit(path.join(clones, r), 'remote', 'get-url', 'origin'))).find(Boolean)?.split('/')[0]
    || (() => { try { return execFileSync('gh', ['api', 'user', '-q', '.login'], { encoding: 'utf8' }).trim(); } catch { return ''; } })();
  for (const r of repos) {
    const dir = path.join(clones, r);
    if (existsSync(path.join(dir, '.git'))) continue;
    if (!owner) die(`本机没有 ${r} 的克隆，也不知道 GitHub 账号（先 gh auth login）`);
    mkdirSync(clones, { recursive: true });
    const url = `https://github.com/${owner}/${r}.git`;
    if (tryGit(clones, 'ls-remote', url) != null) git(clones, 'clone', '-q', url, r);
    else { mkdirSync(dir, { recursive: true }); git(dir, 'init', '-q', '-b', 'main'); git(dir, 'remote', 'add', 'origin', url); }
    console.log(`${r}：建了克隆 ${dir}`);
  }
  for (const r of repos) {
    const dir = path.join(clones, r), slug = githubSlug(tryGit(dir, 'remote', 'get-url', 'origin'));
    const login = slug.split('/')[0];
    // 只看克隆自己的设置（--local）：不然读到本机全局的邮箱就不设了，提交带着真邮箱推上公开仓库
    if (login && !tryGit(dir, 'config', '--local', 'user.email')) { git(dir, 'config', 'user.name', login); git(dir, 'config', 'user.email', `${login}@users.noreply.github.com`); }
  }
}

async function status() {
  const s = await releaseStatus({ root: mainRoot, home, repos, clones });
  if (flag('--json')) { console.log(JSON.stringify(s)); return; }
  const f = s.export.frozen;
  if (s.export.live) console.log(`正在导出：${s.export.live.doing.join('、')}`);
  if (f) console.log(`上次导出锁在 ${f.commit.slice(0, 7)}（${f.subject.slice(0, 40)}）：${f.ok == null ? '没跑完' : f.ok ? '整轮全过' : '没全过'}${f.mainAhead ? `；之后 main 又多了 ${f.mainAhead} 个提交（这次不发）` : ''}`);
  for (const r of s.repos) {
    const L = r.local, R = r.remote;
    const syncText = { same: '跟线上一样', pending: `导出了 ${L.pending} 处改动还没发`, ahead: '本机提交了还没推', behind: '线上有本机没有的提交', unknown: '连不上线上', none: '本机没有克隆' }[r.sync];
    console.log(`${r.name.padEnd(10)} 线上 ${R.version || '—'}${R.visibility ? `（${R.visibility === 'public' ? '公开' : '私有'}）` : ''}  本机 ${L.version || '—'}  ${syncText}${r.next ? `，下一版 ${r.next}` : ''}`);
  }
}

async function exportCmd() {
  const at = opt('--at') || 'main';
  const commit = tryGit(mainRoot, 'rev-parse', '--verify', `${at}^{commit}`) || die(`没有这个提交：${at}`);
  if (tryGit(mainRoot, 'status', '--porcelain', '--untracked-files=no')) console.log('提醒：总仓库有没提交的改动，这次不带（只发锁定的提交）');
  ensureClones();
  writeState({ ...readState(), commit, at: Date.now(), ok: null });
  console.log(`锁定 ${commit.slice(0, 7)} ${tryGit(mainRoot, 'log', '-1', '--format=%s', commit)?.slice(0, 60)}`);
  openFreeze(commit);
  let code;
  try {
    ({ code } = await sh(process.execPath, [path.join(freeze, 'platform', 'bin', 'export-review.mjs'), clones, ...['--no-ai', '--no-windows'].filter(flag)], { cwd: freeze }));
  } finally { closeFreeze(); }
  writeState({ ...readState(), commit, ok: code === 0, done: Date.now() });
  if (code !== 0) die('导出测试没全过（含 Windows 实机自测）：回源码修好合回 main，再从新的提交导出（或只把修复补到锁定的提交上：release.mjs export --at <补好的提交>）');
  for (const r of repos) {
    const n = (tryGit(path.join(clones, r), 'status', '--porcelain') || '').split('\n').filter(Boolean).length;
    console.log(`${r}：${n ? `${n} 处改动待发` : '没有改动'}`);
  }
  console.log('整轮全过。确认后跑 release.mjs publish --yes 推上去');
}

async function publish() {
  const st = readState();
  if (!st.commit || st.ok !== true) die('上次导出没整轮全过（或还没导出）：先跑 release.mjs export');
  const ver = opt('--version') || null;
  ensureClones();
  // 每个仓库先取线上最新的：线上有本机没有的提交（在网页上或别的电脑改的）发之前先合进来，不强推、不丢线上的改动
  const plan = [];
  for (const r of repos) {
    const dir = path.join(clones, r);
    tryGit(dir, 'fetch', '-q', '--tags', 'origin');
    const tags = (tryGit(dir, 'tag', '--list', 'v*') || '').split('\n').filter(Boolean);
    const remote = tryGit(dir, 'rev-parse', '--verify', '-q', 'origin/main');
    const merging = existsSync(path.join(dir, '.git', 'MERGE_HEAD'));
    const dirty = !!tryGit(dir, 'status', '--porcelain');
    const behind = remote && tryGit(dir, 'merge-base', '--is-ancestor', remote, 'HEAD') == null;
    // 线上比上次发布多改了哪些文件：合进来以后要搬回源码，不然以后每次都要再合
    const online = behind ? (tryGit(dir, 'diff', '--name-only', tryGit(dir, 'merge-base', 'HEAD', remote) || remote, remote) || '').split('\n').filter(Boolean) : [];
    const ahead = !remote || tryGit(dir, 'rev-parse', 'HEAD') !== remote;
    // 没改动的仓库不发、不涨号；有改动的按它自己上一版加 0.0.1（--version 指定的话都用它）
    if (dirty || merging || behind || ahead) plan.push({ r, dir, remote, dirty, merging, behind, online, version: ver || nextVersion(tags) });
  }
  if (!plan.length) die('导出的仓库都没有改动，不用发');
  for (const x of plan) if (!parseVersion(x.version)) die(`版本号要写成 v主.次.修订：${x.version}`);
  const notes = opt('--notes') || '';
  console.log(`要发（锁定提交 ${st.commit.slice(0, 7)}）：${plan.map(x => `${x.r} ${x.version}`).join('、')}`);
  for (const x of plan.filter(x => x.online.length)) console.log(`  ${x.r}：线上改过 ${x.online.length} 个文件，先合进来（${x.online.slice(0, 6).join('、')}${x.online.length > 6 ? ' 等' : ''}）`);
  if (!flag('--yes')) { console.log('只列了要做什么；确认推送加 --yes'); return; }

  const pushed = [], conflicts = [];
  for (const x of plan) {
    const { r, dir, version } = x;
    const prep = prepareClone(dir, version);
    if (prep.conflicts.length) { conflicts.push(`${r}：${prep.conflicts.join('、')}`); continue; }
    if (prep.online.length) console.log(`${r}：合进了线上改的 ${prep.online.join('、')}——记得搬回源码`);
    if (!prep.push) continue;
    if (tryGit(dir, 'rev-parse', '-q', '--verify', `refs/tags/${version}`)) die(`${r} 已经有 ${version} 标签了：换个版本号（--version）`);
    git(dir, 'tag', '-a', version, '-m', version);
    const p = await sh('git', ['-C', dir, 'push', '-q', 'origin', 'HEAD:main', version]);
    if (p.code !== 0) die(`${r} 推送失败`);
    if (!tryGit(dir, 'ls-remote', 'origin', `refs/tags/${version}`)) die(`${r} 的标签 ${version} 没上去`);
    pushed.push({ name: r, version });
    console.log(`${r}：推上 ${version}`);
  }
  if (conflicts.length) console.log(`这几个仓库合并有冲突，没推：\n  ${conflicts.join('\n  ')}\n在 runtime/oss/<仓库> 里解决冲突（git add），再跑 release.mjs publish --yes`);
  // Release：带安卓 App 的（导出里有 platform/android）用同一把签名钥匙打 CatBox.apk 附上
  const tmp = mkdtempSync(path.join(tmpdir(), 'catbox-release-'));
  try {
    for (const { name: r, version } of pushed) {
      const dir = path.join(clones, r), slug = githubSlug(tryGit(dir, 'remote', 'get-url', 'origin'));
      const assets = [];
      if (existsSync(path.join(dir, 'platform', 'android'))) {
        openFreeze(st.commit);
        try {
          const apk = path.join(tmp, 'CatBox.apk');
          const b = await sh('zsh', [path.join(freeze, 'platform', 'scripts', 'build-android.sh'), '--apk-only', apk], { cwd: freeze });
          if (b.code !== 0 || !existsSync(apk)) die(`${r}：安卓包没打出来，Release 先没建（标签已推上去，修好后补：gh release create ${version} -R ${slug} CatBox.apk）`);
          assets.push(apk);
        } finally { closeFreeze(); }
      }
      const g = await sh('gh', ['release', 'create', version, '-R', slug, '--title', version, '--notes', notes || version, ...assets]);
      if (g.code !== 0) die(`${r} 的 Release 没建成`);
    }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  writeState({ ...readState(), published: { at: Date.now(), commit: st.commit, repos: pushed } });
  if (pushed.length) await verify(pushed.map(p => p.name));
  if (conflicts.length) process.exit(1);
}

// 推完从 GitHub 全新克隆再扫一遍：私人词、全部历史、自带测试，测的是别人拿到的那一份
async function verify(list = repos) {
  if (missing()) { console.log(`没复查：${missing()}`); return; }
  const tmp = mkdtempSync(path.join(tmpdir(), 'catbox-verify-'));
  const bad = [];
  try {
    for (const r of list) {
      const slug = githubSlug(tryGit(path.join(clones, r), 'remote', 'get-url', 'origin'));
      const dir = path.join(tmp, r);
      if ((await sh('git', ['clone', '-q', `https://github.com/${slug}.git`, dir], { quiet: true })).code !== 0) { bad.push(`${r} 克隆不下来`); continue; }
      const env = { ...process.env, GIT_CEILING_DIRECTORIES: tmp };
      const owner = slug.split('/')[0];
      const checks = [
        ['私人词', [path.join(scripts, 'leak-scan.mjs'), dir, '--words', words, ...ignoreArgs()]],
        ['历史', [path.join(scripts, 'history-scan.mjs'), dir, '--words', words, ...ignoreArgs(), '--allow-author', `${owner} <${owner}@users.noreply.github.com>`]],
        ['自带测试', [path.join(scripts, 'test-export.mjs'), dir]],
      ];
      for (const [name, args] of checks) {
        const c = await sh(process.execPath, args, { quiet: true, env });
        console.log(`${c.code === 0 ? '✔' : '✖'} ${r} ${name}`);
        if (c.code !== 0) { bad.push(`${r} ${name}`); console.log(c.text.split('\n').slice(-15).join('\n')); }
      }
    }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  if (bad.length) die(`从 GitHub 复查没过：${bad.join('、')}`);
  console.log('从 GitHub 全新克隆复查全过');
}

const cmds = { status, export: exportCmd, publish, verify: () => verify(argv.slice(1).filter(a => repos.includes(a)).length ? argv.slice(1).filter(a => repos.includes(a)) : repos) };
if (!cmds[cmd]) die(`不认识的命令：${cmd}（status / export / publish / verify）`);
await cmds[cmd]();
