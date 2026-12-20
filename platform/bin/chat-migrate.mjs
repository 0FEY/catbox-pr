#!/usr/bin/env node
// 给现有的对话补上或迁移 .catbox/chat.json（{ id, template?, name? }），编号不变；顺手把旧 .catbox/talk.json 迁成 chat.json。
// 用法：node bin/chat-migrate.mjs            空跑：列出要补/要迁哪些，不写
//       node bin/chat-migrate.mjs --write    真写，记进数据目录的 chat-migrate.json
//       node bin/chat-migrate.mjs --undo     按记录回退
//       --api <地址>                          从哪个主服务读对话树（默认这一套：CATBOX_API，没有就本机 4500）
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { homeDir } from '../lib/home.mjs';

const here = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const root = path.dirname(here);
const home = homeDir(here);
const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log('用法：node platform/bin/chat-migrate.mjs [--write | --undo] [--api <地址>]');
  process.exit(0);
}
const api = args.includes('--api') ? args[args.indexOf('--api') + 1] : (process.env.CATBOX_API || `http://127.0.0.1:${process.env.CATBOX_PORT || 4500}`);
const record = path.join(home, 'chat-migrate.json');
const chatOf = dir => path.join(dir, '.catbox', 'chat.json');
const oldTalkOf = dir => path.join(dir, '.catbox', 'talk.json');
const fmt = obj => `${JSON.stringify(obj, null, 2)}\n`;

if (args.includes('--undo')) {
  const list = existsSync(record) ? JSON.parse(readFileSync(record, 'utf8')) : [];
  let n = 0;
  for (const item of list) {
    if (existsSync(item.file) && readFileSync(item.file, 'utf8') === item.written) {
      if (item.prevChat != null) writeFileSync(item.file, item.prevChat);
      else rmSync(item.file);
      if (item.oldTalk && item.oldContent) writeFileSync(item.oldTalk, item.oldContent);
      n++;
    } else if (existsSync(item.file)) console.log(`改过了，留着：${item.file}`);
  }
  rmSync(record, { force: true });
  console.log(`回退了 ${n} 个 chat.json`);
  process.exit(0);
}

const j = await fetch(`${api}/api/tree`).then(r => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))).catch(() => {
  console.error(`连不上主服务（${api}），请先启动 CatBox 或通过 --api 指定地址`);
  process.exit(1);
});
const todo = j.nodes.filter(n => n.id !== 'catbox' && !n.missing && (!existsSync(chatOf(n.dir)) || existsSync(oldTalkOf(n.dir))));
for (const n of todo) console.log(`${n.id}\t${n.template || '-'}\t${chatOf(n.dir)}`);
if (!args.includes('--write')) { console.log(`空跑：要处理 ${todo.length} 个（加 --write 真写）`); process.exit(0); }
const done = [];
for (const n of todo) {
  const file = chatOf(n.dir), oldTalk = oldTalkOf(n.dir);
  const prevChat = existsSync(file) ? readFileSync(file, 'utf8') : null;
  const oldContent = existsSync(oldTalk) ? readFileSync(oldTalk, 'utf8') : '';
  const prev = prevChat != null ? JSON.parse(prevChat) : (oldContent ? JSON.parse(oldContent) : {});
  const id = prev.id || n.id.split('.').at(-1);
  const obj = { ...prev, id, ...(n.template && !prev.template ? { template: n.template } : {}) };
  const written = fmt(obj);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, written);
  if (existsSync(oldTalk)) rmSync(oldTalk);
  done.push({ file, written, prevChat, oldTalk: oldContent ? oldTalk : '', oldContent });
}
writeFileSync(record, fmt(done));
console.log(`处理了 ${done.length} 个，记在 ${record}`);
