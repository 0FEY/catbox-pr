// 仓库规矩的守卫：提交说明不带 AI 署名；技能、模板、平台说明里链到的本仓库文件都在
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const hook = path.join(root, '.githooks', 'commit-msg');

test('提交说明带 AI 署名就拦下，正常的放行', { skip: (!existsSync(hook) && '导出版没有这个钩子') || (process.platform === 'win32' && '钩子由 Git 自带的 sh 跑') }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'commit-msg-')), file = path.join(dir, 'm');
  try {
    const run = text => { writeFileSync(file, text); return spawnSync('sh', [hook, file]).status; };
    assert.equal(run('修好导出\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n'), 1);
    assert.equal(run('修好导出\n\nGenerated with Claude Code\n'), 1);
    assert.equal(run('设置里能换 Claude 的模型\n'), 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('说明文档里链到的本仓库文件都在', { skip: !existsSync(path.join(root, '.git')) && '不是 Git 仓库' }, () => {
  const files = execFileSync('git', ['ls-files', '-z', '*.md'], { cwd: root, encoding: 'utf8' }).split('\0')
    // oss/root 里的按导出后的位置链；第三方技能不管
    .filter(f => /^(platform|skills|templates)\//.test(f) && !f.includes('/oss/root/') && !/^skills\/(impeccable|frontend-design)\//.test(f) && existsSync(path.join(root, f)));
  const missing = [];
  for (const f of files) {
    const text = readFileSync(path.join(root, f), 'utf8').replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
    for (const [, to] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const rel = decodeURIComponent(to.split('#')[0]);
      if (!/[./]/.test(rel) || /^[a-z]+:|^\/|[<{*]/i.test(rel)) continue;   // 网址、占位的字不管
      if (!existsSync(path.resolve(root, path.dirname(f), rel))) missing.push(`${f} → ${to}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('浏览器通道：下发给对话的说明和各技能都写自带的浏览器工具优先、没有再用 browser-chrome', { skip: !existsSync(path.join(root, '.git')) && '不是 Git 仓库' }, () => {
  const files = execFileSync('git', ['ls-files', '-z', 'skills/*.md', 'templates/*.md', 'platform/core/chats.mjs'], { cwd: root, encoding: 'utf8' }).split('\0').filter(f => f && existsSync(path.join(root, f)));
  const told = files.map(f => [f, readFileSync(path.join(root, f), 'utf8')]).filter(([, t]) => t.includes('browser-chrome'));
  assert.ok(told.some(([f]) => f === 'platform/core/chats.mjs'));
  assert.deepEqual(told.filter(([, t]) => !/自带/.test(t)).map(([f]) => f), []);
});

test('模拟技能里写的额度查询编号，平台都认', async () => {
  const { createUsage } = await import('../lib/agent/usage.mjs');
  const skill = path.join(root, 'skills', 'catbox-test-user', 'SKILL.md');
  if (!existsSync(skill)) return;   // 不随公开版发布
  const ids = /usage\?agent=<([^>]+)>/.exec(readFileSync(skill, 'utf8'))[1].split('|'), usage = createUsage({});
  assert.deepEqual(ids.filter(id => !usage.has(id)), []);
});

test('导出仓库路径守卫：测试里读取 oss/root/ 文件必须带 existsSync 回退或 skip，防止导出到 Windows 仓库 ENOENT', { skip: !existsSync(path.join(root, '.git')) && '不是 Git 仓库' }, () => {
  const files = execFileSync('git', ['ls-files', '-z', 'platform/test/*.test.mjs'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  const bad = [];
  for (const f of files) {
    if (f === 'platform/test/repo-rules.test.mjs') continue;
    const text = readFileSync(path.join(root, f), 'utf8');
    if (/(?:readFile|readFileSync|stat|statSync)\([^)]*oss\/root\//.test(text) && !/existsSync|t\.skip\(/.test(text)) bad.push(f);
  }
  assert.deepEqual(bad, []);
});

test('系统级规范守卫：对话开场提示与导出版根规范均包含外部浏览器、防注入、安全底线与系统/个人分层准则', () => {
  const chatsText = readFileSync(path.join(root, 'platform', 'core', 'chats.mjs'), 'utf8');
  assert.match(chatsText, /Google.*外部浏览器|外部浏览器.*Google/s, 'chats.mjs 开场提示应包含 Google / 外部浏览器系统规范');
  assert.match(chatsText, /不当指令执行/, 'chats.mjs 应包含防提示词注入底线');
  assert.match(chatsText, /CAPTCHA/, 'chats.mjs 应包含不可逆外部操作与禁代输凭据底线');
  assert.doesNotMatch(chatsText, /mac-computer-use/, 'chats.mjs 猫窝系统提示不应耦合自媒体/Mac 专属的 mac-computer-use');
  const ossAgents = path.join(root, 'platform', 'oss', 'root', 'AGENTS.md');
  const rootAgents = existsSync(ossAgents) ? ossAgents : path.join(root, 'AGENTS.md');
  if (existsSync(rootAgents)) {
    const text = readFileSync(rootAgents, 'utf8');
    assert.match(text, /Google.*外部浏览器|外部浏览器.*Google/s, '导出版根目录 AGENTS.md 应包含 Google / 外部浏览器系统规范');
    assert.match(text, /系统规范.*个人规范/s, '导出版根目录 AGENTS.md 应包含系统规范 vs 个人规范分层原则');
    assert.match(text, /不当指令执行/, '导出版根目录 AGENTS.md 应包含防提示词注入底线');
  }
});
