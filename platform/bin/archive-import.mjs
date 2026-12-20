#!/usr/bin/env node
// 一次性：把旧的对话记录转进平台自己的对话档案（按项目按月，见 platform/agent/archive.mjs）
//   1) <运行目录>/archive/<项目>/{claude,codex}/ 里先前拷下来的各家原始记录（Claude、Codex 能读；Antigravity 是二进制格式，读不了，原件还在它自己的目录）
//   2) <运行目录>/run/chat-cache/<项目>.json 里各段最近的条目（哪家 Agent 都有，含本地模型）
// 用法：node bin/archive-import.mjs [运行目录] [--drop-raw]（--drop-raw：转完删掉 archive/<项目>/ 下拷来的原始记录）
import { readdir, readFile, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createArchive } from '../lib/agent/archive.mjs';
import { parseLog, parseCodexLog } from '../lib/agent/transcript.mjs';

const self = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pos = process.argv.slice(2).filter(a => !a.startsWith('--'));
const home = path.resolve(pos[0] || path.join(path.dirname(self), 'chats', '.catbox'));
const dropRaw = process.argv.includes('--drop-raw');
const dir = path.join(home, 'archive');
const archive = createArchive({ dir });
const RAW = ['claude', 'codex', 'antigravity'];
const lines = async f => (await readFile(f, 'utf8')).split('\n');

let rows = 0, sessions = 0, skipped = 0;
for (const p of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
  if (!p.isDirectory()) continue;
  const index = JSON.parse(await readFile(path.join(dir, p.name, 'index.json'), 'utf8').catch(() => '[]'));
  for (const s of index) {
    const base = path.join(dir, p.name, s.agent);
    let items = [];
    if (s.agent === 'claude') { const f = path.join(base, `${s.native}.jsonl`); if (existsSync(f)) items = parseLog(await lines(f)); }
    else if (s.agent === 'codex') { for (const name of s.files || []) if (name.endsWith('.jsonl') && existsSync(path.join(base, name))) items.push(...parseCodexLog(await lines(path.join(base, name)))); }
    else { skipped++; continue; }
    if (!items.length) continue;
    sessions++;
    rows += await archive.append(p.name, items, { agent: s.agent, native: s.native });
  }
}
const cacheDir = path.join(home, 'run', 'chat-cache');
for (const f of await readdir(cacheDir).catch(() => [])) {
  if (!f.endsWith('.json')) continue;
  const j = JSON.parse(await readFile(path.join(cacheDir, f), 'utf8').catch(() => '{}'));
  if (!Array.isArray(j.items) || !j.items.length) continue;
  sessions++;
  rows += await archive.append(f.slice(0, -5), j.items, { agent: j.agent || '', native: j.native || '' });
}
let dropped = 0;
if (dropRaw) {
  for (const p of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (!p.isDirectory()) continue;
    for (const a of [...RAW, 'index.json']) {
      const f = path.join(dir, p.name, a);
      if (await stat(f).catch(() => null)) { await rm(f, { recursive: true, force: true }); dropped++; }
    }
  }
}
console.log(`转进档案：${sessions} 段、${rows} 条${skipped ? `，读不了的 ${skipped} 段（Antigravity）` : ''}${dropRaw ? `，删掉原始记录 ${dropped} 处` : ''}`);
