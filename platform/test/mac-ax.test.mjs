// mac-computer-use 技能契约测试：mac-ax 调用 ScreenCaptureKit 前初始化 CGS 防 exit 134 崩溃，以及文件选择框说明不误导贴完整文件路径直接回车
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const skillDir = path.join(root, 'skills', 'mac-computer-use');
const hasSkill = existsSync(path.join(skillDir, 'SKILL.md'));

test('mac-ax.swift：ScreenCaptureKit 调用前先初始化 CGS（防 CGS_REQUIRE_INIT / exit 134）并优先正常窗口层', { skip: !hasSkill && '独立导出的 platform 仓库不含 mac-computer-use 技能' }, async () => {
  const src = await readFile(path.join(skillDir, 'scripts', 'mac-ax.swift'), 'utf8');
  assert.match(src, /func ensureCGSInit\(\)[\s\S]{0,200}NSApplication\.shared[\s\S]{0,120}CGMainDisplayID\(\)/);
  assert.match(src, /await ensureCGSInit\(\)\s+let content = try await SCShareableContent/);
  assert.match(src, /windowLayer == 0/);
});

test('mac-computer-use SKILL.md：文件选择框 ⌘⇧G 写明只贴目录路径再选文件，避免贴完整文件路径直接回车关框不跳转', { skip: !hasSkill && '独立导出的 platform 仓库不含 mac-computer-use 技能' }, async () => {
  const doc = await readFile(path.join(skillDir, 'SKILL.md'), 'utf8');
  assert.match(doc, /只贴目录路径/);
  assert.doesNotMatch(doc, /paste '\/Users\/me\/Movies\/a\.mp4'/);
});

test('mac-ax：macOS 下可正常编译运行 --help', { skip: process.platform !== 'darwin' || !hasSkill }, async () => {
  const bin = path.join(skillDir, 'scripts', 'mac-ax');
  const out = await new Promise((resolve, reject) => {
    execFile(bin, ['--help'], { timeout: 60000 }, (err, stdout, stderr) => {
      if (err) reject(new Error(`${err.message}\n${stderr}`));
      else resolve(stdout);
    });
  });
  assert.match(out, /mac-ax/);
});
