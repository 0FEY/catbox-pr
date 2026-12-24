// 归档到期只删备份过的
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRecycle } from '../core/recycle.mjs';

const temp = name => mkdtempSync(path.join(tmpdir(), `cb-${name}-`));
const DAY = 86400e3;

test('归档到期：之后没成功备份过的留着，备份过的才删', async () => {
  const run = async backedUpAt => {
    const dir = temp('arch'), said = [];
    mkdirSync(path.join(dir, 't1', 'a'), { recursive: true });
    writeFileSync(path.join(dir, 't1', 'a', 'x.txt'), 'x');
    writeFileSync(path.join(dir, 'index.json'), JSON.stringify([{ tid: 't1', id: 'a', name: 'a', at: Date.now() - 31 * DAY, ids: ['a'], from: '/x', trashed: '/x/a' }]));
    await createRecycle({ dir, tree: { nodes: async () => [] }, talks: {}, log: () => {}, alerts: { report: async r => said.push(r.key) }, backedUpAt: async () => backedUpAt }).sweep();
    return { kept: existsSync(path.join(dir, 't1', 'a', 'x.txt')), said };
  };
  assert.deepEqual(await run(0), { kept: true, said: ['archive-no-backup'] });
  assert.deepEqual(await run(Date.now() - 40 * DAY), { kept: true, said: ['archive-no-backup'] });
  assert.deepEqual(await run(Date.now() - DAY), { kept: false, said: [] });
});
