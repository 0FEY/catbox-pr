// 这一轮说完以后，后台命令、Monitor、子 Agent 跑完把 Claude 叫醒、它自己开一轮接着干：这时也算「在干」，
// 不然平台当它闲着，把它起的临时进程按「对话闲了 15 分钟」收掉；在后台还等着东西的对话同样不算闲
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createClaudeDriver } from '../lib/agent/drivers/claude.mjs';
import { createSession } from '../lib/agent/session.mjs';
import { waitingTalks } from '../core/waiting.mjs';
import { fakeCommand } from './_fake.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (ok, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await ok()) return true; await sleep(20); } return false; };

// 假 Claude：第一句话回一句就结束这一轮；过 400 毫秒自己醒来（像后台命令跑完了），干一会儿（600 毫秒）再结束
const FAKE = `const out = m => process.stdout.write(JSON.stringify(m) + '\\n');
let buf = '';
process.stdin.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (!l.trim()) continue; const m = JSON.parse(l);
  if (m.type === 'control_request' && m.request.subtype === 'initialize') out({ type: 'control_response', response: { request_id: m.request_id, subtype: 'success' } });
  else if (m.type === 'user') {
    out({ type: 'assistant', message: { content: [{ type: 'text', text: '先去后台跑着' }] } }); out({ type: 'result', subtype: 'success', is_error: false });
    setTimeout(() => {
      out({ type: 'assistant', message: { content: [{ type: 'text', text: '后台跑完了，接着做' }] } });
      setTimeout(() => { out({ type: 'assistant', message: { content: [{ type: 'text', text: '做完了' }] } }); out({ type: 'result', subtype: 'success', is_error: false }); }, 600);
    }, 400);
  }
} });`;

test('Claude 被后台叫醒自己开一轮：这一轮里算在干，结果来了才算做完', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'catbox-bg-turn-'));
  const bin = await fakeCommand(dir, 'claude', FAKE);
  const s = createSession({ id: 'b1', agent: 'claude', options: { cwd: dir }, drivers: { claude: (o, emit) => createClaudeDriver({ ...o, cwd: dir, bin }, emit) }, log: () => {} });
  const now = () => { let x; s.listen(m => { x = m; })(); return x; };
  try {
    await s.start();
    s.send('跑个长的');
    assert.ok(await until(() => s.phase === 'done' && now().items.some(x => x.text === '先去后台跑着')), '第一轮说完');
    assert.ok(await until(() => now().items.some(x => x.text === '后台跑完了，接着做')), '自己醒了');
    assert.equal(s.phase, 'run', '醒来这一轮算在干');
    assert.ok(await until(() => now().items.some(x => x.text === '做完了')));
    assert.ok(await until(() => s.phase === 'done'), '结果来了算做完');
  } finally { s.close?.(); await rm(dir, { recursive: true, force: true, maxRetries: 3 }); }
});

test('在后台还等着东西的对话算忙（后台命令、子 Agent、定好的回来时间），只等别的对话回话的不算', () => {
  const nodes = [
    { kind: 'talk', id: 'a' }, { kind: 'job', id: 'a-j', parent: 'a', name: '后台命令', task: '跑测试' },
    { kind: 'talk', id: 'b' }, { kind: 'agent', id: 'b-s', parent: 'b', name: 'Explore' },
    { kind: 'talk', id: 'c' }, { kind: 'wake', id: 'c-w', parent: 'c', phase: 'wait', task: '20:30' },
    { kind: 'talk', id: 'd' },
  ];
  assert.deepEqual([...waitingTalks(nodes)].sort(), ['a', 'b', 'c']);
});
