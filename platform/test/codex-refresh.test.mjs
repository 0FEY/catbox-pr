// Codex 令牌过期：查额度头一回撞上 401 先等它自己续期再问一次，不马上判成未登录；别的错照常抛
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readCodexLimits } from '../lib/agent/usage.mjs';

const fakeRpc = answers => {
  const calls = [];
  return {
    calls,
    notify() {},
    async call(method) {
      calls.push(method);
      if (method === 'initialize') return {};
      const a = answers.shift();
      if (a instanceof Error) throw a;
      return a;
    },
  };
};

test('Codex 令牌过期：等续期后再问一次就拿到额度', async () => {
  const rpc = fakeRpc([new Error('401 Unauthorized: token_expired'), { rateLimits: { primary: { usedPercent: 10 } } }]);
  let waited = 0;
  const r = await readCodexLimits(rpc, { wait: async ms => { waited = ms; } });
  assert.equal(r.primary.usedPercent, 10);
  assert.ok(waited > 0, '先等了一会儿');
  assert.equal(rpc.calls.filter(m => m === 'account/rateLimits/read').length, 2);
});

test('Codex 续期后还是过期：照样抛出，交给上层判未登录；别的错不重试', async () => {
  await assert.rejects(readCodexLimits(fakeRpc([new Error('token_expired'), new Error('token_expired')]), { wait: async () => {} }), /expired/);
  const rpc = fakeRpc([new Error('网络断了')]);
  await assert.rejects(readCodexLimits(rpc, { wait: async () => {} }), /网络断了/);
  assert.equal(rpc.calls.filter(m => m === 'account/rateLimits/read').length, 1);
});
