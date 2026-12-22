// 会往控制台输出的 Python 脚本，开头要把标准输出、标准错误换成 UTF-8：Windows 控制台默认编码打不了中文，一打就报错退出（打的可能是数据里的中文，不只是写死的字）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const OUT = /print\(|sys\.std(out|err)\.write|SystemExit\(|sys\.exit\("/;

test('往控制台输出的 Python 脚本都把输出换成了 UTF-8', { skip: !existsSync(path.join(root, '.git')) && '不是 Git 仓库' }, () => {
  const files = execFileSync('git', ['ls-files', '-z', '*.py'], { cwd: root, encoding: 'utf8' }).split('\0').filter(f => f && existsSync(path.join(root, f)));
  const bad = files.filter(f => {
    const text = readFileSync(path.join(root, f), 'utf8');
    return OUT.test(text) && !/reconfigure\(encoding=["']utf-8["']/.test(text);
  });
  assert.deepEqual(bad, [], '开头加上：for s in (sys.stdout, sys.stderr): s.reconfigure(encoding="utf-8", errors="replace")');
});

// 读写文本文件、子进程按文本读输出也要写明 UTF-8：Windows 上默认按系统代码页（常是 cp1252 / GBK），工程里的中文读进来就乱码或直接报错
test('Python 读写文本文件、子进程文本输出都写明 encoding=utf-8', { skip: !existsSync(path.join(root, '.git')) && '不是 Git 仓库' }, () => {
  const files = execFileSync('git', ['ls-files', '-z', '*.py'], { cwd: root, encoding: 'utf8' }).split('\0').filter(f => f && existsSync(path.join(root, f)));
  // 取出一次调用的全部参数（可能跨好几行），看里面写没写编码
  const callArgs = (text, open) => { let d = 0; for (let j = open; j < text.length; j++) { if (text[j] === '(') d++; else if (text[j] === ')' && --d === 0) return text.slice(open + 1, j); } return text.slice(open + 1); };
  const bad = [];
  for (const f of files) {
    const text = readFileSync(path.join(root, f), 'utf8');
    const at = i => `${f}:${text.slice(0, i).split('\n').length}`;
    for (const m of text.matchAll(/\.read_text\(|\.write_text\(|(?<![\w.])open\(|\b(?:subprocess\.run|check_output|sh)\(/g)) {
      const args = callArgs(text, m.index + m[0].length - 1);
      if (/encoding/.test(args)) continue;
      if (m[0] === '.read_text(' && !args.trim()) bad.push(`${at(m.index)} read_text() 没写编码`);
      else if (m[0] === '.write_text(') bad.push(`${at(m.index)} write_text 没写编码`);
      else if (m[0] === 'open(' && args.trim() && !/['"][rwax+]*b[rwax+]*['"]/.test(args)) bad.push(`${at(m.index)} open() 文本模式没写编码`);
      else if (/\btext=True\b/.test(args)) bad.push(`${at(m.index)} 子进程 text=True 没写编码`);
    }
    for (const m of text.matchAll(/\bsys\.stdin\b(?!\.buffer)/g)) bad.push(`${at(m.index)} 标准输入按系统编码读（改用 sys.stdin.buffer 按 UTF-8 解码）`);
  }
  assert.deepEqual(bad, [], "加上 encoding='utf-8'（子进程再加 errors='replace'）");
});
