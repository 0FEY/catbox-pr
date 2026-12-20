// 审核第三步「审代码」补齐的回归测试：远程软链建对话拦截、about/readme 隔离、并发 open/limits 串行、Windows 跨平台与 review-tests 监听
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTree } from '../core/tree.mjs';
import { createSkills } from '../core/skills.mjs';
import { createLimits } from '../core/limits.mjs';
import { createAgentHost } from '../lib/agent/host.mjs';

const plat = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('安全：远程 /api/tree/add 通过目录内符号链接指向外部目录必须被 403 拦截', async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'cb-tree-sym-'));
  const home = path.join(top, 'home'), chats = path.join(top, 'chats'), outside = path.join(top, 'outside');
  await mkdir(home, { recursive: true });
  await mkdir(chats, { recursive: true });
  await mkdir(outside, { recursive: true });
  const link = path.join(chats, 'escape');
  await symlink(outside, link);
  const tree = createTree({ home, chatsDir: chats, self: { id: 'catbox', name: '猫窝', dir: path.join(chats, '猫窝') } });
  try {
    await assert.rejects(
      tree.add({ name: 'bad', dir: link, remote: true }),
      e => e?.status === 403 && /CatBox 以外/.test(e.message),
      '指向外部的符号链接目录必须被拒绝',
    );
    await assert.rejects(
      tree.add({ name: 'bad-sub', dir: path.join(link, 'sub'), remote: true }),
      e => e?.status === 403 && /CatBox 以外/.test(e.message),
      '符号链接下尚未创建的子目录同样必须被拒绝',
    );
  } finally {
    await rm(top, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 }); // 关掉的会话还在往 chat-cache 落盘：删目录撞上就重试
  }
});

test('安全：POST /api/about/readme 拦截远端设备与试用版写操作', async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'cb-readme-guard-'));
  const skills = createSkills({ root: top, selfDir: plat });
  const call = async (opts = {}) => {
    let out = null;
    await skills.handle({
      req: { method: 'POST', headers: {} },
      res: {},
      url: new URL('http://127.0.0.1/api/about/readme'),
      send: (code, body) => { out = { code, body }; },
      body: async () => ({ id: 'catbox', lang: 'zh', text: 'x' }),
      remote: !!opts.remote,
    });
    return out;
  };
  const prev = process.env.CATBOX_STAGING;
  try {
    delete process.env.CATBOX_STAGING;
    const rRemote = await call({ remote: true });
    assert.equal(rRemote?.code, 403);
    process.env.CATBOX_STAGING = '1';
    const rStage = await call({ remote: false });
    assert.equal(rStage?.code, 403);
  } finally {
    if (prev == null) delete process.env.CATBOX_STAGING; else process.env.CATBOX_STAGING = prev;
    await rm(top, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 }); // 关掉的会话还在往 chat-cache 落盘：删目录撞上就重试
  }
});

test('并发：host.open() 并发打开同一对话只启动一次底层驱动，不重复拉起孤儿进程', async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'cb-host-race-'));
  let starts = 0;
  const drivers = {
    claude: () => ({
      start: async () => { starts++; await new Promise(r => setTimeout(r, 40)); },
      send: async () => {},
      history: async () => [],
      on: () => {},
      close: () => {},
      native: () => 'sid-1',
    }),
  };
  const host = createAgentHost({
    runtimeDir: top,
    archiveDir: path.join(top, 'archive'),
    drivers,
    ensureLocal: async () => { await new Promise(r => setTimeout(r, 30)); },
  });
  try {
    const where = { cwd: top, spec: { agent: 'claude' } };
    const [a, b] = await Promise.all([host.open('demo', where), host.open('demo', where)]);
    assert.equal(a, b, '并发 open 应返回同一个 session 实例');
    assert.equal(starts, 1, '底层驱动只能启动一次');
    host.close('demo');
  } finally {
    await rm(top, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 }); // 关掉的会话还在往 chat-cache 落盘：删目录撞上就重试
  }
});

test('并发：createLimits 多次并发写盘串行化，不互相覆盖', async () => {
  const limSrc = await readFile(path.join(plat, 'core/limits.mjs'), 'utf8');
  assert.match(limSrc, /saving\s*=\s*saving\.then\(/, 'createLimits.save() 必须串行链式写入');
  const top = await mkdtemp(path.join(tmpdir(), 'cb-limits-race-'));
  const file = path.join(top, 'limit-waits.json');
  const nowAt = Date.now();
  const lim = createLimits({
    file,
    chat: {
      term: async p => (p === 'sessions' ? { ok: true, json: async () => ({ sessions: [
        { id: 'a', agent: 'claude', limit: { at: nowAt, resetAt: nowAt + 120e3 } },
        { id: 'b', agent: 'claude', limit: { at: nowAt, resetAt: nowAt + 120e3 } },
      ] }) } : { ok: true }),
      ensure: async () => {},
    },
    agents: { onLimit: async () => 'wait', quotaPolicy: async () => ({ onLimit: 'wait' }) },
    now: () => nowAt,
  });
  try {
    await lim.check();
    await new Promise(r => setTimeout(r, 80));
    const saved = JSON.parse(await readFile(file, 'utf8'));
    assert.ok(saved.a && saved.b, '两次限额记录应同时保留在 limit-waits.json');
    lim.stop();
  } finally {
    await rm(top, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 }); // 关掉的会话还在往 chat-cache 落盘：删目录撞上就重试
  }
});

test('静态守卫：review-tests 监听、templateDir、os.homedir 脱敏、session.swap gone 守卫与 Windows 跨平台', async () => {
  const devSrc = await readFile(path.join(plat, 'core/dev.mjs'), 'utf8');
  assert.match(devSrc, /review-tests/, 'dev.mjs 文件监听包含 review-tests.json');
  assert.match(devSrc, /\[n\.dir,\s*n\.templateDir\]/, 'resolveTestSpec 使用 n.templateDir 而非废弃的 n.skillDir');
  assert.match(devSrc, /os\.homedir\(\)/, 'integrations 路径脱敏使用 os.homedir()');
  const sessSrc = await readFile(path.join(plat, 'lib/agent/session.mjs'), 'utf8');
  assert.match(sessSrc, /if \(phase === 'gone'\) \{ swapping = null; driver\?\.close\(\); return; \}/, 'swap 收尾守卫 phase === gone');
  const wtSrc = await readFile(path.join(plat, 'bin/worktree-done.mjs'), 'utf8');
  assert.match(wtSrc, /replace\(\/\\\\\/g,\s*'\/'\)/, 'worktree-done inside() 规范化反斜杠');
  const snapSrc = await readFile(path.join(plat, 'bin/snapshot.mjs'), 'utf8');
  assert.match(snapSrc, /if \(!listed\.length\)/, 'snapshot drill 防止空列表 0===0 假阳性');
  const schedSrc = await readFile(path.join(plat, 'core/schedules.mjs'), 'utf8');
  assert.match(schedSrc, /ERRORLEVEL/, 'schedules 兼容 Windows cmd.exe');
});
