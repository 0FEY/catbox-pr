#!/usr/bin/env node
// 让 Agent 逐个文件读一遍要公开的目录，找关键词扫不出来的：真人名字、真实地点和作品、账号、内网地址、本机路径、真密钥，明显的安全漏洞，以及确定的 bug。
// 审核的「审代码」那步跑（花额度）：每个文本文件都给 Agent 看（小文件几个拼一批，大文件按行切段），结果按文件内容记进缓存，没改过的文件下次不再问。
// 用法：node agent-scan.mjs <目录> [--agent claude|codex] [--model <模型>] [--jobs 6] [--cache <缓存.json>] [--ignore <白名单>]... [--cmd <命令>]
//   --cmd 换成别的命令（从标准输入读提示词、往标准输出写回答），测试用。
// 退出码：0 干净；1 有要处理的；2 有文件没扫成（Agent 出错、回的不是 JSON）。
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { command as portableCommand } from './portable.mjs';

const argv = process.argv.slice(2);
const opt = { agent: 'claude', model: '', jobs: 6, cache: '', ignore: [], cmd: '' };
const rest = [];
for (let i = 0; i < argv.length; i++) {
  const k = argv[i].replace(/^--/, '');
  if (argv[i].startsWith('--') && k in opt) { if (Array.isArray(opt[k])) opt[k].push(argv[++i]); else opt[k] = argv[++i]; }
  else rest.push(argv[i]);
}
const target = rest[0] && path.resolve(rest[0]);
if (!target || !existsSync(target)) { console.error('用法：node agent-scan.mjs <目录> [--agent claude|codex] [--model <模型>] [--jobs 6] [--cache <缓存.json>] [--ignore <白名单>]'); process.exit(2); }
const jobs = Math.max(1, Number(opt.jobs) || 6);
const ignore = opt.ignore.flatMap(f => readFileSync(f, 'utf8').split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith('#')));

const VERSION = 'agent-scan-2';
const PROMPT = `你在帮人检查一批马上要公开到开源仓库的文件。逐个文件、逐行看，只找下面五类真问题：
1. 个人信息：真人的名字（作者本人、家人、同事；知名公众人物和开源库作者不算）、住址、学校、所在城市、手机号、私人邮箱、真实的平台账号或编号、真实做过的作品或项目标题、私人链接（网盘分享、内网地址、带个人编号的地址）。
2. 密钥：真的令牌、密码、Cookie、私钥、签名钥匙。测试里一看就是编的（SECRET-1、test-token、xxxx）不算。
3. 本机路径：带真实用户名的绝对路径（/Users/<名>、/home/<名>、C:\\Users\\<名>）。~、$HOME、/Users/me、<用户名> 这类占位不算。
4. 安全：具体、确定的漏洞：不受信的输入拼进命令或路径、没校验就给外网开放读写、关掉证书校验又没有别的校验、把密钥写进日志或返回给前端。泛泛的「最好加个校验」不算。
5. 缺陷：读代码就能确定会出错的 bug：条件写反、变量用错、漏了 await、异常没接住会崩或把原始报错露给用户、资源（进程、定时器、文件句柄）起了不收、竞态下数据被盖掉、跟同文件注释写的行为对不上。要能说出什么情况下会错、错成什么样；「可能」「建议」这类不算。
不要报：一看就是编的示例数据、开源项目和公共服务的名字与公开地址、代码风格、拼写。
每个文件以「=== 文件 <路径> 第 <起>-<止> 行 ===」开头，每行前面是行号。
只回一个 JSON，不要别的字：{"files":[{"file":"<路径>","issues":[{"line":<行号>,"kind":"个人信息|密钥|本机路径|安全|缺陷","text":"<原文片段，不超过 80 字>","why":"<一句话>"}]}]}
没问题的文件 issues 写 []。`;

// ---- 挑文件 ----
const SKIP_DIR = new Set(['.git', 'node_modules', '.venv', '__pycache__', '.worktrees']);
const SKIP_EXT = /\.(png|jpe?g|gif|webp|ico|icns|bmp|tiff?|mp4|mov|webm|mp3|wav|m4a|ogg|woff2?|ttf|otf|eot|pdf|zip|gz|tgz|7z|apk|aab|jar|keystore|jks|sqlite3?|db|exe|dll|so|dylib|bin|wasm)$/i;
const SKIP_NAME = /^(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|Cargo\.lock|poetry\.lock|.*\.min\.(js|css))$/;
const MAX_FILE = 1 << 20, PART_LINES = 600, PART_BYTES = 30_000, BATCH_BYTES = 30_000;
const files = [], skipped = [];
(function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name), rel = path.relative(target, full).split(path.sep).join('/');
    if (e.isDirectory()) { if (!SKIP_DIR.has(e.name)) walk(full); continue; }
    if (!e.isFile() || SKIP_EXT.test(e.name) || SKIP_NAME.test(e.name)) continue;
    if (statSync(full).size > MAX_FILE) { skipped.push(`${rel}（超过 1MB）`); continue; }
    const buf = readFileSync(full);
    if (buf.includes(0)) continue;
    files.push({ rel, text: buf.toString('utf8') });
  }
})(target);

// 大文件按行切段，每段单独记缓存
const parts = [];
for (const f of files) {
  const lines = f.text.split('\n');
  for (let a = 0; a < lines.length;) {
    let b = a, size = 0;
    while (b < lines.length && b - a < PART_LINES && (size += lines[b].length + 8) < PART_BYTES) b++;
    if (b === a) b = a + 1;
    const body = lines.slice(a, b).map((l, i) => `${a + i + 1}\t${l.length > 2000 ? l.slice(0, 2000) + '…' : l}`).join('\n');
    const key = createHash('sha256').update(`${VERSION}\0${opt.agent}\0${opt.model}\0${f.rel.split('/').pop()}\0${a}\0${lines.slice(a, b).join('\n')}`).digest('hex');
    parts.push({ file: f.rel, from: a + 1, to: b, body, key });
    a = b;
  }
}

// ---- 缓存 ----
const cache = opt.cache && existsSync(opt.cache) ? JSON.parse(readFileSync(opt.cache, 'utf8')) : {};
const saveCache = () => { if (!opt.cache) return; mkdirSync(path.dirname(opt.cache), { recursive: true }); writeFileSync(opt.cache, JSON.stringify(cache)); };
const todo = parts.filter(p => !cache[p.key]);
const batches = [];
for (const p of todo) {
  const last = batches.at(-1);
  if (last && last.size + p.body.length < BATCH_BYTES) { last.parts.push(p); last.size += p.body.length; } else batches.push({ parts: [p], size: p.body.length });
}

// ---- 问 Agent ----
const work = mkdtempSync(path.join(tmpdir(), 'agent-scan-'));
const command = () => {
  if (opt.cmd) return { cmd: opt.cmd, args: [], shell: true };
  if (opt.agent === 'codex') return { cmd: 'codex', args: ['exec', '--skip-git-repo-check', '--sandbox', 'read-only', ...(opt.model ? ['-m', opt.model] : []), '-'] };
  return { cmd: 'claude', args: ['-p', '--strict-mcp-config', '--tools', '', '--disable-slash-commands', '--no-session-persistence', '--setting-sources', '', ...(opt.model ? ['--model', opt.model] : [])] };
};
const ask = prompt => new Promise(resolve => {
  const { cmd, args, shell } = command();
  const [file, argv2] = shell ? [cmd, args] : portableCommand(cmd, args);
  const c = spawn(file, argv2, { cwd: work, shell: !!shell, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  const out = [], err = [];
  const timer = setTimeout(() => c.kill(), 10 * 60_000);
  c.stdout.on('data', d => out.push(d)); c.stderr.on('data', d => err.push(d));
  c.on('error', e => { clearTimeout(timer); resolve({ ok: false, text: e.message }); });
  c.on('close', code => { clearTimeout(timer); resolve({ ok: code === 0, text: Buffer.concat(out).toString('utf8'), err: Buffer.concat(err).toString('utf8') }); });
  c.stdin.end(prompt);
});
const parse = text => {
  const s = text.indexOf('{'), e = text.lastIndexOf('}');
  if (s < 0 || e < s) return null;
  try { const j = JSON.parse(text.slice(s, e + 1)); return Array.isArray(j.files) ? j.files : null; } catch { return null; }
};
const failed = [];
let done = 0;
async function runBatch(b) {
  const prompt = `${PROMPT}\n\n${b.parts.map(p => `=== 文件 ${p.file} 第 ${p.from}-${p.to} 行 ===\n${p.body}`).join('\n\n')}`;
  let got = null, last = null;
  for (let t = 0; t < 2 && !got; t++) { last = await ask(prompt); got = last.ok ? parse(last.text) : null; }
  if (!got) { failed.push(`${b.parts.map(p => p.file).join('、')}：${(last.err || last.text || '').trim().split('\n').pop()?.slice(0, 160) || 'Agent 没回 JSON'}`); return; }
  for (const p of b.parts) {
    // 同一个文件切成几段时 Agent 回的是同一个路径：按行号落在哪段分给哪段
    const issues = got.filter(f => f.file === p.file).flatMap(f => f.issues || []).filter(i => !(Number(i.line) >= 1) || (i.line >= p.from && i.line <= p.to));
    cache[p.key] = { file: p.file, issues };
  }
  saveCache();
  done += b.parts.length;
  process.stderr.write(`\r已看 ${done}/${todo.length} 段`);
}
const queue = [...batches];
await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => { while (queue.length) await runBatch(queue.shift()); }));
if (todo.length) process.stderr.write('\n');
rmSync(work, { recursive: true, force: true });

// ---- 报告 ----
const found = [];
for (const p of parts) for (const i of cache[p.key]?.issues || []) {
  const line = `${p.file}:${i.line ?? '?'} [${i.kind || '?'}] ${String(i.text || '').slice(0, 120)} — ${i.why || ''}`;
  if (!ignore.some(x => line.includes(x))) found.push(line);
}
for (const l of [...new Set(found)]) console.log(l);
for (const s of skipped) console.log(`跳过 ${s}`);
for (const f of failed) console.log(`没扫成 ${f}`);
console.log(`\n${path.basename(target)}：${files.length} 个文件（${parts.length} 段，这次问了 ${todo.length} 段，其余用缓存），要处理 ${found.length} 处${failed.length ? `，${failed.length} 批没扫成` : ''}`);
process.exit(failed.length ? 2 : found.length ? 1 : 0);
