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
