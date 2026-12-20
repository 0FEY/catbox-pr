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
import { alive, shellArgv } from '../lib/os.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const sleep = ms => new Promise(r => setTimeout(r, ms));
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
    await sleep(10);
    assert.deepEqual(dead, [{ error: 'Token has been expired or revoked.', groups: ['drive'] }]);
  } finally { await rm(d, { recursive: true, force: true }); }
});

test('后台进程：自己出错退出的报给起它的对话，正常结束的和平台收掉的不报', async () => {
  const home = mkdtempSync(path.join(tmpdir(), 'runs-alert-'));
  const reports = [];
  const runs = createRuns({ home, tree: { nodes: async () => [{ id: 'life', name: '生活' }] }, rootDir: home, shell: shellArgv({ login: false }), rows: async () => [], cwds: async () => new Map(), listeners: async () => new Map(), alerts: { report: async r => { reports.push(r); return {}; } } });
  try {
    const bad = await runs.start({ from: 'life', name: '上传', command: 'sleep 1.2; echo 传不上去; exit 3' });
    await runs.start({ from: 'life', name: '跑完', command: 'exit 0' });
    // 一秒内就退的：catbox-run 当场已经说了，不再报
    await runs.start({ from: 'life', name: '写错了', command: 'exit 5' });
    // 收到 TERM 也以非 0 退出：只要是平台收的就不报
    const kept = await runs.start({ from: 'life', name: '开发服务', command: "trap 'exit 7' TERM; while :; do sleep 0.05; done" });
    await sleep(300);
    await runs.stop({ id: kept.id }, '测试');
    for (let i = 0; i < 40 && alive(kept.pid); i++) await sleep(50);
    for (let i = 0; i < 60 && !reports.length; i++) await sleep(50);
    await sleep(100);
    assert.deepEqual(reports.map(r => r.to), ['life']);
    assert.match(reports[0].text, /^⚠️【后台进程「上传」自己出错退出了（退出码 3）】/);
    assert.ok(reports[0].text.includes(bad.log), '带日志路径');
  } finally { rmSync(home, { recursive: true, force: true }); }
});
