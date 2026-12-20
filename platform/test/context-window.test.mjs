import test from 'node:test';
import assert from 'node:assert/strict';
import { tuneFlags, windowFlags, windowOf, okWindow } from '../lib/agent/agents.mjs';

test('上下文窗口：通用值按各家上限截断', () => {
  assert.equal(okWindow(0), 0);
  assert.equal(okWindow(50000), 0);
  assert.equal(windowOf('claude', 5000000), 0);
  assert.equal(windowOf('claude', 2000000), 1000000);
  assert.equal(windowOf('claude', 300000), 300000);
  assert.equal(windowOf('antigravity', 300000), 0);
  assert.equal(windowFlags('goose', 300000), '');
});

test('Claude：超过 20 万用 [1m] 并带 --autocompact', () => {
  assert.equal(tuneFlags('claude', { model: 'opus', window: 300000 }, ''), "--model 'opus[1m]' --autocompact 300000");
  assert.equal(tuneFlags('claude', { model: 'opus[1m]'.slice(0, 4), window: 200000 }, 'opus[1m]'), '--model opus --autocompact 200000');
  assert.equal(tuneFlags('claude', { model: 'sonnet' }, ''), '--model sonnet');
});

test('Codex：带窗口和九成压缩线', () => {
  const f = tuneFlags('codex', { model: 'no-such-model', window: 200000 });
  assert.match(f, /-c model_context_window=200000 -c model_auto_compact_token_limit=180000/);
});
