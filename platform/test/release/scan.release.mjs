// 审核：让 Agent 逐个文件读一遍要公开的仓库，找关键词扫不出来的个人信息、密钥、本机路径和安全漏洞；再查一遍要推的仓库的全部历史。
// 结果按文件内容记进数据目录 release/scan-cache.json，没改过的文件下次不再问 Agent。
// 环境变量：CATBOX_RELEASE_SCAN_AGENT=claude|codex（默认 claude）、CATBOX_RELEASE_SCAN_MODEL（默认 sonnet）。
// 查出来的逐条看：真的回源码改；确认没问题的（有意为之的设计）把那一行里的片段加进导出白名单。
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { exportAll, historyScan, ignoreArgs, missing, repoNames, scripts, sh } from './_export.mjs';
import { releaseHome } from './_remote.mjs';

const agent = process.env.CATBOX_RELEASE_SCAN_AGENT || 'claude';
const model = process.env.CATBOX_RELEASE_SCAN_MODEL || (agent === 'claude' ? 'sonnet' : '');
const skip = missing() || (existsSync(path.join(scripts, 'agent-scan.mjs')) ? false : '没有 agent-scan.mjs');

test('逐文件 Agent 扫描：导出的每个仓库、每个文件都让 Agent 看过，没有个人信息、密钥、本机路径和安全漏洞', { skip }, async () => {
  const { dir, repos } = await exportAll({ quiet: true });
  try {
    const bad = [];
    for (const repo of repos) {
      const r = await sh(process.execPath, [path.join(scripts, 'agent-scan.mjs'), path.join(dir, repo), '--agent', agent, ...(model ? ['--model', model] : []),
        '--cache', path.join(releaseHome(), 'release', 'scan-cache.json'), ...ignoreArgs()]);
      if (r.code !== 0) bad.push(`${repo}（${r.code === 2 ? '有文件没扫成' : '有要处理的'}）`);
    }
    assert.deepEqual(bad, [], `看上面列出的：${bad.join('、')}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('历史扫描：本机准备推上去的各公开仓库，全部分支、标签、作者和提交说明都没有私人词和密钥', { skip: missing() || false }, async t => {
  const res = await historyScan(repoNames());
  for (const r of res.filter(r => r.skipped)) t.diagnostic(`${r.repo}：${r.skipped}`);
  assert.deepEqual(res.filter(r => !r.skipped && !r.ok).map(r => r.repo), [], '历史里有要处理的：照 catbox-export 技能改写历史（只在还没公开时）');
});
