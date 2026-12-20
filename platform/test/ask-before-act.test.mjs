import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClaudeDriver } from '../lib/agent/drivers/claude.mjs';

async function makeFakeClaude(dir) {
  const script = path.join(dir, 'fake-claude.mjs');
  await writeFile(script, `#!/usr/bin/env node
import readline from 'node:readline';
const rl = readline.createInterface({ input: process.stdin });
const out = o => process.stdout.write(JSON.stringify(o) + '\\n');
let sent = false;
rl.on('line', line => {
  if (!line.trim()) return;
  const m = JSON.parse(line);
  if (m.type === 'control_request' && m.request?.subtype === 'initialize') {
    out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: {} } });
    out({ type: 'system', subtype: 'init', session_id: 'fake-1' });
  } else if (m.type === 'user' && !sent) {
    sent = true;
    const hasManual = process.argv.includes('--permission-mode') && process.argv.includes('manual');
    out({ type: 'control_request', request_id: 'perm-1', request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'echo hi (manual=' + hasManual + ')' }, permission_suggestions: [{ type: 'allow' }] } });
  } else if (m.type === 'control_response' && m.response?.request_id === 'perm-1') {
    out({ type: 'assistant', message: { content: [{ type: 'text', text: 'DECISION:' + m.response.response.behavior }] } });
    out({ type: 'result', subtype: 'success', is_error: false });
  }
});
`);
  await chmod(script, 0o755);
  return script;
}

test('Claude 驱动：开启「每步先问」时工具调用发权限确认卡片，关闭时自动放行', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'claude-ask-'));
  try {
    const bin = await makeFakeClaude(dir);

    // 1. 默认 askBeforeAct: false → 不弹卡片，自动放行
    const evAuto = [];
    let autoDone;
    const autoWait = new Promise(r => { autoDone = r; });
    const dAuto = createClaudeDriver({ cwd: dir, bin, askBeforeAct: false }, e => {
      evAuto.push(e);
      if (e.t === 'turn' && e.phase === 'done') autoDone();
    });
    await dAuto.start();
    dAuto.send('run');
    await autoWait;
    dAuto.close();
    assert.equal(evAuto.some(e => e.t === 'ask'), false, '默认模式不应弹权限卡片');
    assert.ok(evAuto.some(e => e.t === 'ai' && e.text === 'DECISION:allow'));

    // 2. 开启 askBeforeAct: true → 弹权限确认卡片，点拒绝回传 deny
    const evAsk = [];
    let gotAsk, askDone;
    const askWait = new Promise(r => { gotAsk = r; });
    const doneWait = new Promise(r => { askDone = r; });
    const dAsk = createClaudeDriver({ cwd: dir, bin, askBeforeAct: true }, e => {
      evAsk.push(e);
      if (e.t === 'ask') gotAsk(e.ask);
      if (e.t === 'turn' && e.phase === 'done') askDone();
    });
    await dAsk.start();
    dAsk.send('run');
    const card = await askWait;
    assert.equal(card.kind, 'permission');
    assert.match(card.text, /manual=true/);
    assert.deepEqual(card.options.map(o => o.id), ['allow', 'always', 'deny']);
    dAsk.answer(card.id, { option: 'deny' });
    await doneWait;
    dAsk.close();
    assert.ok(evAsk.some(e => e.t === 'ai' && e.text === 'DECISION:deny'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
