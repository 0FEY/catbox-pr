// 审核的导出前检查和模拟的长程脚本共用：导出各公开仓库、扫个人信息。要用私有总仓库里的导出技能脚本和本机私人词表，没有的（导出的公开仓库里）跳过。
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findManifests } from '../../bin/export-oss.mjs';

export const plat = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const root = path.dirname(plat);
export const scripts = path.join(root, 'skills', 'catbox-export', 'scripts');
// 私人词表、本机导出的仓库是个人数据和本机的东西，不在工作树里：在工作树（<根>/.worktrees/<名>）里跑时去主目录找
export const mainRoot = path.basename(path.dirname(root)) === '.worktrees' ? path.dirname(path.dirname(root)) : root;
const docs = path.join(mainRoot, 'chats', '猫窝', '.catbox', 'docs');
export const words = path.join(docs, '私人词.txt');
export const ignoreFile = path.join(docs, '导出白名单.txt');
export const ignoreArgs = () => (existsSync(ignoreFile) ? ['--ignore', ignoreFile] : []);
export const missing = () => (!existsSync(path.join(scripts, 'leak-scan.mjs')) || !existsSync(words) ? '没有导出技能脚本或私人词表（公开仓库里不跑）' : '');

// 跑一条命令，输出照样打出来（quiet 时不打），回 { code, text }
export const sh = (cmd, args, { quiet = false, ...opts } = {}) => new Promise(resolve => {
  const out = [];
  const c = spawn(cmd, args, { cwd: plat, windowsHide: true, ...opts, stdio: ['ignore', 'pipe', 'pipe'] });
  c.stdout.on('data', d => { if (!quiet) process.stdout.write(d); out.push(d); });
  c.stderr.on('data', d => { if (!quiet) process.stderr.write(d); out.push(d); });
  c.on('close', code => resolve({ code: code ?? 1, text: Buffer.concat(out).toString('utf8') }));
  c.on('error', e => resolve({ code: 1, text: e.message }));
});

// 按各 oss.json 全部导到一个临时目录，回 { dir, repos }
export async function exportAll(opts) {
  const dir = mkdtempSync(path.join(tmpdir(), 'catbox-export-check-'));
  const r = await sh(process.execPath, ['bin/export-oss.mjs', dir], opts);
  if (r.code !== 0) throw new Error(`导出失败：${r.text.trim().split('\n').pop()}`);
  return { dir, repos: readdirSync(dir).filter(n => !n.startsWith('.')) };
}

// 各 oss.json 里的仓库名
export const repoNames = () => [...new Set(findManifests().map(m => m.repo).filter(Boolean))];

// 本机准备推上去的各公开仓库（runtime/oss/<仓库>，带 .git）：全部历史要干净。
// 作者只认 GitHub 给的 noreply 地址（仓库主人的账号名本来就在仓库地址里）；别的作者名、邮箱照私人词和个人邮箱查。
export async function historyScan(repos, opts) {
  const results = [];
  for (const repo of repos) {
    const dir = path.join(mainRoot, 'runtime', 'oss', repo);
    if (!existsSync(path.join(dir, '.git'))) { results.push({ repo, skipped: '本机没有这个仓库的克隆' }); continue; }
    const url = (await sh('git', ['-C', dir, 'remote', 'get-url', 'origin'], { quiet: true })).text.trim();
    const owner = /github\.com[:/]([^/]+)\//.exec(url)?.[1];
    const allow = owner ? ['--allow-author', `${owner} <${owner}@users.noreply.github.com>`] : [];
    const r = await sh(process.execPath, [path.join(scripts, 'history-scan.mjs'), dir, '--words', words, ...ignoreArgs(), ...allow], opts);
    results.push({ repo, ok: r.code === 0, text: r.text });
  }
  return results;
}
