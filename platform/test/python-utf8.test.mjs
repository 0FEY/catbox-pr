// 会往控制台打中文的 Python 脚本，开头要把标准输出、标准错误换成 UTF-8：Windows 控制台默认编码打不了中文，一打就报错退出
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const OUT = /print\(|sys\.std(out|err)\.write|SystemExit\(|sys\.exit\("/;

test('打中文的 Python 脚本都把输出换成了 UTF-8', { skip: !existsSync(path.join(root, '.git')) && '不是 Git 仓库' }, () => {
  const files = execFileSync('git', ['ls-files', '*.py'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
  const bad = files.filter(f => {
    const text = readFileSync(path.join(root, f), 'utf8');
    return text.split('\n').some(l => OUT.test(l) && /[^\x00-\x7f]/.test(l)) && !/reconfigure\(encoding=["']utf-8["']/.test(text);
  });
  assert.deepEqual(bad, [], '开头加上：for s in (sys.stdout, sys.stderr): s.reconfigure(encoding="utf-8", errors="replace")');
});
