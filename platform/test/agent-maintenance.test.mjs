import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { claudeLabels, createAgentVersions, installedFileAt, VERSION_INTERVAL } from '../core/agent-versions.mjs';
import { createMaintenance } from '../core/maintenance.mjs';
import { createSwitch, modelVersionName } from '../lib/agent/switch.mjs';

test('Agent 版本缓存记录本机更新时间，定期取渠道版本，手动升级后只刷新本机', async () => {
  const home = await mkdtemp(path.join(tmpdir(), 'catbox-agent-versions-'));
  let clock = 100000000, current = '2.1.337', remoteCalls = 0, failed = false;
  const fileAt = clock - 7200000;
  const version = createAgentVersions({
    home, ids: ['claude'], now: () => clock,
    inspect: async () => ({ current, fileAt, channel: { kind: 'native' }, models: { opus: current === '2.1.337' ? 'Opus 5.5' : 'Opus 5.6' } }),
    latest: async () => {
      remoteCalls++;
      if (failed) throw new Error('测试断网');
      return '2.1.354';
    },
  });
  try {
    await version.check();
    let { agents: { claude: row }, checkedAt } = await version.read();
    assert.equal(checkedAt, clock);
    assert.deepEqual([row.current, row.latest, row.installedAt, row.canUpdate], ['2.1.337', '2.1.354', fileAt, true]);
    clock += VERSION_INTERVAL;
    failed = true;
    await version.check();
    ({ agents: { claude: row }, checkedAt } = await version.read());
    assert.equal(row.latest, '2.1.354');
    assert.equal(row.stale, true);
    assert.equal(row.installedAt, fileAt);
    current = '2.1.354'; clock += 1000;
    await version.refresh('claude');
    ({ agents: { claude: row } } = await version.read());
    assert.deepEqual([row.current, row.installedAt, row.canUpdate, row.models.opus], ['2.1.354', clock, false, 'Opus 5.6']);
    assert.equal(remoteCalls, 2, '读缓存和升级复核都不额外查询远端');
  } finally { await rm(home, { recursive: true, force: true }); }
});

test('共用维护服务按各自周期调度，相同任务没结束时不重入', async () => {
  let now = 1000, next, called = 0;
  const pending = Promise.withResolvers();
  const done = Promise.withResolvers();
  const runner = createMaintenance({
    tasks: [{ id: 'versions', name: '版本', delay: 5, interval: VERSION_INTERVAL, run: () => { called++; return pending.promise; } }],
    now: () => now, schedule: (cb, ms) => (next = { cb, ms }), cancel: () => { next = null; },
    onChange: () => { if (runner.view().tasks[0].finishedAt) done.resolve(); },
  });
  runner.start({}, {});
  assert.equal(next.ms, 5);
  now += next.ms; next.cb();
  assert.equal(called, 1);
  assert.equal(next, null);
  assert.equal(runner.view().tasks[0].running, true);
  pending.resolve({ checked: 3 });
  await done.promise;
  assert.equal(runner.view().tasks[0].result.checked, 3);
  assert.equal(next.ms, VERSION_INTERVAL);
  runner.stop();
  assert.equal(next, null);
});

test('模型保留选择编号，显示 CLI 报告的 Claude 版本和其他模型的明确版本', async () => {
  const labels = claudeLabels([
    { value: 'opus', displayName: 'Opus 5.5', resolvedModel: 'claude-opus-5-5' },
    { value: 'fable', displayName: 'Fable 5.2', resolvedModel: 'claude-fable-5-2' },
    { value: 'default', displayName: 'Default', resolvedModel: 'claude-opus-5-5' },
  ]);
  const sw = createSwitch({
    agents: {
      names: async () => [{ id: 'claude', name: 'Claude' }, { id: 'antigravity', name: 'Antigravity' }],
      choices: async id => ({ models: id === 'claude' ? [{ id: 'opus' }, { id: 'fable' }] : [{ id: 'gemini-4-neon', name: 'Gemini Neon' }] }),
    },
    chat: {}, store: {}, usage: {}, claudeNames: async () => labels,
  });
  assert.deepEqual((await sw.catalog()).map(m => [m.model, m.name]), [
    ['opus', 'Opus 5.5'], ['fable', 'Fable 5.2'], ['gemini-4-neon', 'Gemini 4 Neon'],
  ]);
  assert.equal(modelVersionName('gpt-6.3-astra', 'GPT-6.3-Astra'), 'GPT-6.3-Astra');
  assert.equal(modelVersionName('gemini-helium', 'Gemini Helium'), 'Gemini Helium');
  assert.equal(modelVersionName('kimi-k3-1', 'Kimi-K3'), 'Kimi-K3 · 3.1');
});

test('installedFileAt picks the newer of birthtimeMs and mtimeMs across OS update behaviors', () => {
  assert.equal(installedFileAt({ birthtimeMs: 1000, mtimeMs: 5000 }), 5000);
  assert.equal(installedFileAt({ birthtimeMs: 5000, mtimeMs: 1000 }), 5000);
  assert.equal(installedFileAt({ birthtimeMs: 0, mtimeMs: 3000 }), 3000);
  assert.equal(installedFileAt(null), 0);
});
