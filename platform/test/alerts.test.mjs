// 后台出了问题没人在旁边看着的：报进相关对话（亮黄点）、打不开报进猫窝、同一件事 12 小时只报一次；
// Google 授权真失效、catbox-run 起的进程自己出错退出、备份时 Drive 没授权，都不能静悄悄。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createAlerts } from '../core/alerts.mjs';
import { createRuns } from '../core/runs.mjs';
import { createGoogleAuth, GOOGLE_SCOPES } from '../core/google-auth.mjs';
import { alive, killTree, shellArgv } from '../lib/os.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const sleep = ms => new Promise(r => setTimeout(r, ms));
// 等条件成立（超时只做兜底，等不到就失败并说是在等什么）
const until = async (ok, what, ms = 10000) => { for (const end = Date.now() + ms; !(await ok());) { if (Date.now() > end) assert.fail(`等不到：${what}`); await sleep(20); } };
const fakeChat = (open = () => true) => {
  const sent = [];
  return { sent, ensure: async id => (open(id) ? { ok: true, kind: 'chat' } : { ok: false }), term: async (_p, { id, body }) => { sent.push([id, body.text]); return { ok: true }; } };
};

test('报警：发进那段对话并发通知；打不开改发猫窝；同一件事 12 小时只报一次，换主服务也记得', async () => {
  const home = mkdtempSync(path.join(tmpdir(), 'alerts-'));
  try {
    let clock = 1_000_000;
    const notes = [], chat = fakeChat(id => id !== 'gone');
    const make = () => createAlerts({ home, chat, notify: (t, m) => notes.push([t, m]), now: () => clock });
    const a = make();
    assert.deepEqual(await a.report({ to: 'life', title: 'T', text: '⚠️ 坏了\n细节', key: 'k' }), { sent: 'life' });
    assert.deepEqual(notes, [['T', '坏了']]);
    assert.deepEqual(await a.report({ to: 'life', text: '⚠️ 坏了', key: 'k' }), { skipped: true });
    assert.deepEqual(await make().report({ to: 'life', text: '⚠️ 坏了', key: 'k' }), { skipped: true }, '重起以后也不重报');
    clock += 13 * 3600e3;
    assert.deepEqual(await make().report({ to: 'gone', toName: '旧对话', text: '⚠️ 又坏了', key: 'k' }), { sent: 'catbox' });
    assert.match(chat.sent.at(-1)[1], /^（「旧对话」那段对话打不开，发到这里）\n⚠️ 又坏了/);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test('Google 授权：谷歌说钥匙不能用了才报，断网、服务器出错不报', async () => {
  const d = await mkdtemp(path.join(tmpdir(), 'gdead-'));
  try {
    await writeFile(path.join(d, 'client.json'), JSON.stringify({ installed: { client_id: 'cid', client_secret: 's' } }));
    await writeFile(path.join(d, 'tokens.json'), JSON.stringify([{ refresh_token: 'r', scope: GOOGLE_SCOPES.drive.urls.join(' ') }]));
    let clock = 1_000_000, reply = { ok: false, status: 503, json: async () => ({}) };
    const dead = [];
    const g = createGoogleAuth({ dir: d, now: () => clock, onDead: x => dead.push(x), fetch: async () => { if (!reply) throw new Error('断网'); return reply; } });
    await assert.rejects(g.access(['drive']));
    clock += 3600e3; reply = null; await assert.rejects(g.access(['drive']), /断网/);
    assert.equal(dead.length, 0);
    clock += 3600e3; reply = { ok: false, status: 400, json: async () => ({ error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }) };
    await assert.rejects(g.access(['drive']), /invalid_grant/);
    await until(() => dead.length > 0, '报钥匙不能用了');
    assert.deepEqual(dead, [{ error: 'Token has been expired or revoked.', groups: ['drive'] }]);
  } finally { await rm(d, { recursive: true, force: true }); }
});

test('后台进程：自己出错退出的报给起它的对话，正常结束的和平台收掉的不报', async () => {
  const home = mkdtempSync(path.join(tmpdir(), 'runs-alert-'));
  const reports = [];
  let clock = 10_000;
  const runs = createRuns({ home, tree: { nodes: async () => [{ id: 'life', name: '生活' }] }, rootDir: home, shell: shellArgv({ login: false }), now: () => clock, rows: async () => [], cwds: async () => new Map(), listeners: async () => new Map(), alerts: { report: async r => { reports.push(r); return {}; } } });
  const started = [], start = async o => { const r = await runs.start(o); started.push(r.pid); return r; };
  try {
    // 1.5 秒内就退的（与 catbox-run 1500ms 观察窗对齐）：当场已经说了，不再重复报；用可控时钟避免 Windows CI 起 Git Bash 慢于 1 秒时误报
    const okRun = await start({ from: 'life', name: '跑完', command: 'exit 0' });
    const fast = await start({ from: 'life', name: '写错了', command: 'exit 5' });
    await until(() => !alive(okRun.pid) && !alive(fast.pid), '正常结束和秒退的进程退出');
    // 推进时钟跨过 1500ms 窗口后，再让长期进程出错退出与被平台收掉
    const bad = await start({ from: 'life', name: '上传', command: 'sleep 0.5; echo 传不上去; exit 3' });
    const kept = await start({ from: 'life', name: '开发服务', command: "trap 'exit 7' TERM; echo 装好了; while :; do sleep 0.05; done" });
    await until(() => { try { return readFileSync(kept.log, 'utf8').includes('装好了'); } catch { return false; } }, '开发服务装好 TERM 处理');
    clock += 2000;
    await runs.stop({ id: kept.id }, '测试');
    for (let i = 0; i < 40 && alive(kept.pid); i++) await sleep(50);
    await until(() => reports.length > 0, '上传那个出错退出被报上来');
    assert.deepEqual(reports.map(r => [r.to, r.title]), [['life', '后台进程「上传」出错退出']]);
    assert.match(reports[0].text, /^⚠️【后台进程「上传」自己出错退出了（退出码 3）】/);
    assert.ok(reports[0].text.includes(bad.log), '带日志路径');
  } finally {
    // 整棵收：这里给的进程表是空的，平台只收得到外层；Windows 上 Git Bash 外层只是个启动器，真跑循环的子进程留着会一直空转
    for (const p of started) killTree(p, 'SIGKILL');
    rmSync(home, { recursive: true, force: true });
  }
});

test('后台进程收尾边界：1500ms 起步窗口对齐 catbox-run，且 stop 等待 listeners 期间只核对一次进程并预先标 stopping', async () => {
  const home = mkdtempSync(path.join(tmpdir(), 'runs-edge-'));
  const reports = [];
  let clock = 20_000, bornCalls = 0, changes = 0, pauseListeners = false;
  let releaseListeners = null;
  const runs = createRuns({
    home, tree: { nodes: async () => [{ id: 'life', name: '生活' }] }, rootDir: home,
    shell: shellArgv({ login: false }), now: () => clock,
    onChange: () => { changes++; },
    rows: async () => [], cwds: async () => new Map(),
    born: () => { bornCalls++; return 0; },
    listeners: () => (pauseListeners ? new Promise(resolve => { releaseListeners = () => resolve(new Map()); }) : Promise.resolve(new Map())),
    alerts: { report: async r => { reports.push(r); return {}; } },
  });
  const started = [];
  try {
    // 1200ms 退出（仍在默认 1500ms 窗口内）：不报
    const beforeWithin = changes;
    const within = await runs.start({ from: 'life', name: '刚起就挂', command: 'exit 4' });
    started.push(within.pid);
    clock += 1200;
    await until(() => !alive(within.pid) && changes >= beforeWithin + 2, '1200ms 内退出的进程退出回调跑完');
    assert.deepEqual(reports, [], '1500ms 内退出不重复告警');

    // stop 期间在 await listeners() 之前先记 stopping，且只调一次 born/same；进程在 listeners 返回前已退出也不误报
    const stoppingRun = await runs.start({ from: 'life', name: '中途退出', port: 49199, command: 'sleep 0.2; exit 9' });
    started.push(stoppingRun.pid);
    clock += 2000;
    bornCalls = 0;
    pauseListeners = true;
    const stopDone = runs.stop({ id: stoppingRun.id }, '回归测试');
    await until(() => typeof releaseListeners === 'function', 'stop 进入 listeners 阶段');
    await until(() => !alive(stoppingRun.pid), '进程在 listeners 等待期间自行退出');
    releaseListeners();
    await stopDone;
    assert.equal(bornCalls, 1, 'stopNow 只核对一次 same(r)');
    assert.deepEqual(reports, [], 'stop 过程中退出的进程不误报异常退出');
  } finally {
    for (const p of started) killTree(p, 'SIGKILL');
    rmSync(home, { recursive: true, force: true });
  }
});
