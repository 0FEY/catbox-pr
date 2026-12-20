// 模板一律打开自己的界面（每个模板都有页）：技能说明第一个小节必须是「第一步：打开…（每次都做）」，简介里也要写，
// 这样不管在 CatBox、Claude、Codex 还是别的 Agent App 里用这个技能，Agent 都先把界面开给用户看。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('规范：模板技能的第一步就是打开自己的界面', async (t) => {
  let checked = 0;
  const tplDirs = await readdir(path.join(repo, 'templates')).catch(() => []);
  if (!tplDirs.length) { t.skip('独立导出的 platform 仓库不含 templates/'); return; }
  for (const name of tplDirs) {
    const dir = path.join(repo, 'templates', name);
    const cfg = JSON.parse(await readFile(path.join(dir, 'template.json'), 'utf8').catch(() => 'null'));
    const skill = await readFile(path.join(dir, 'SKILL.md'), 'utf8').catch(() => '');
    if (!cfg || !skill) continue;
    const first = skill.split('\n').find(l => l.startsWith('## '));
    assert.match(first ?? '', /^## 第一步：打开.*（每次都做）/, `templates/${name}/SKILL.md 的第一个小节要写「## 第一步：打开…（每次都做）」，现在是：${first}`);
    const desc = skill.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';
    assert.match(desc, /第一步/, `templates/${name}/SKILL.md 的简介里要写一句第一步先打开界面`);
    const start = skill.indexOf(first), next = skill.indexOf('\n## ', start + 3);
    const section = skill.slice(start, next < 0 ? undefined : next);
    assert.match(section, /CatBox/, `templates/${name}/SKILL.md 第一步要写 CatBox 里怎么打开`);
    assert.match(section, /系统提示/, `templates/${name}/SKILL.md 第一步要写怎么判断是不是在 CatBox 里（看系统提示，不看文件夹名）`);
    const compat = await readFile(path.join(dir, 'compat', 'README.md'), 'utf8').catch(() => '');
    const where = compat ? `templates/${name}/compat/` : `templates/${name}/SKILL.md 第一步`;
    if (compat) assert.match(section, /compat\//, `templates/${name}/SKILL.md 第一步要指向 compat/`);
    assert.doesNotMatch(section, /<仓库目录>\/(?:apps|templates)\//, `templates/${name}/SKILL.md 第一步的命令要写 <本技能目录>/compat/…`);
    const text = compat ? compat + await readFile(path.join(dir, 'compat', 'open-ui.mjs'), 'utf8').catch(() => '') : section;
    for (const [re, what] of [[/preview_start/, 'Claude 桌面 App 用 preview_start 开侧边栏'], [/⇧⌘B/, '提醒 Claude 用户按 ⇧⌘B 打开浏览器栏'], [/present_files/, '豆包用 present_files 开在右栏']]) assert.match(text, re, `${where}要写${what}`);
    checked++;
  }
  if (!checked) { t.skip('独立导出的 platform 仓库不含外部模板'); return; }
  assert.ok(checked >= 1, '至少检查到一个模板');
});
