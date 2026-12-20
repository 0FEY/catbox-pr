#!/usr/bin/env node
// 把提示词（技能、规范、安装说明、模板说明、各页说明）里举例和写判例的句子挑出来，逐条人工看有没有拿真实做过的东西当例子。
// 用法：node prompt-examples.mjs <目录>...   不带参数查当前目录。
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const PROMPT = /^(SKILL|AGENTS|CLAUDE|GEMINI|INSTALL|README(\.[a-z]+)?)\.md$|^template\.json$|^oss\.json$|\.prompt\.md$/i;
const UNDER = /(^|\/)(references|docs|prompts)\//;
const EXAMPLE = /例如|比如|举例|例子|示例|例：|（如|如「|如“|像是|e\.g\.|for example|for instance|such as/i;
const CASE = /教训|那次|曾经|之前(出|有)过|踩过|事故|翻车|(?<![\d-])20\d\d-\d\d-\d\d(?![\dT])|\d{1,2}\s*月\s*\d{1,2}\s*日|用户规则|用户原话/;
const SKIP = new Set(['.git', 'node_modules', 'dist', 'build']);
function* walk(p) {
  let st; try { st = statSync(p); } catch { return; }
  if (st.isFile()) { yield p; return; }
  for (const n of readdirSync(p)) if (!SKIP.has(n)) yield* walk(path.join(p, n));
}
let n = 0;
for (const root of process.argv.slice(2).length ? process.argv.slice(2) : ['.']) for (const f of walk(path.resolve(root))) {
  const rel = path.relative(root, f);
  if (!PROMPT.test(path.basename(f)) && !(UNDER.test(rel) && /\.md$/.test(f))) continue;
  readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    const kind = [EXAMPLE.test(line) && '举例', CASE.test(line) && '判例'].filter(Boolean);
    if (kind.length) { n++; console.log(`[${kind.join('+')}] ${rel}:${i + 1}: ${line.trim().slice(0, 200)}`); }
  });
}
console.log(`\n共 ${n} 行。逐行看：例子是虚构的通用例子就留；是真实做过的（项目、作品、人、地点、账号、活动、链接）就换成编的；判例改写成一句规则。`);
