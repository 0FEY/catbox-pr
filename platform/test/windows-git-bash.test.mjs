// Windows：不管从哪个环境起，都找得到 Git bash
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { IS_WIN } from '../lib/os.mjs';

const temp = name => mkdtempSync(path.join(tmpdir(), `cb-${name}-`));

test('从 Git Bash 里起的（PATH 里先是 mingw64\\bin 的 git）也找得到 bash，不退回 cmd', { skip: !IS_WIN }, t => {
  const git = temp('git');
  t.after(() => rmSync(git, { recursive: true, force: true }));
  for (const f of ['mingw64/bin/git.exe', 'cmd/git.exe', 'usr/bin/bash.exe']) { mkdirSync(path.dirname(path.join(git, f)), { recursive: true }); writeFileSync(path.join(git, f), ''); }
  const find = dir => execFileSync(process.execPath, ['--input-type=module', '-e', `import { gitBash } from ${JSON.stringify(new URL('../lib/os.mjs', import.meta.url).href)}; process.stdout.write(gitBash({ PATH: ${JSON.stringify(path.join(git, dir))}, PATHEXT: '.EXE' }))`], { encoding: 'utf8' });
  for (const dir of ['cmd', 'mingw64/bin']) assert.equal(find(dir), path.join(git, 'usr', 'bin', 'bash.exe'), dir);
});
