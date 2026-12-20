import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createFiles } from '../core/files.mjs';
import { createPrint, parseLpstat } from '../core/print.mjs';

test('parseLpstat 解析默认打印机和列表', () => {
  const out = 'printer HP_ENVY_5530_series is idle.  enabled since Sun\nsystem default destination: HP_ENVY_5530_series\n';
  const info = parseLpstat(out);
  assert.equal(info.printer, 'HP_ENVY_5530_series');
  assert.equal(info.printers.length, 1);
  assert.equal(info.printers[0].state, 'idle');
});

test('POST /api/print 校验目录与参数并拼出正确的 lp 参数', { skip: process.platform === 'win32' ? 'Windows 上没有 lp，打印接口直说不支持' : false }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'catbox-print-'));
  mkdirSync(path.join(dir, 'preview', 'pdf'), { recursive: true });
  writeFileSync(path.join(dir, 'preview', 'pdf', 'sheet_1.pdf'), '%PDF-1.4\n');
  writeFileSync(path.join(dir, 'note.txt'), 'not a pdf');

  const files = createFiles({ tree: { find: async id => (id === 'demo' ? { id: 'demo', dir } : null), nodes: async () => [] } });
  const calls = [];
  const p = createPrint({
    files,
    run: async (bin, args) => {
      calls.push([bin, ...args]);
      if (bin === 'lpstat') return { stdout: 'printer HP_ENVY_5530_series is idle.\nsystem default destination: HP_ENVY_5530_series\n', stderr: '' };
      return { stdout: 'request id is HP_ENVY_5530_series-42 (1 file(s))\n', stderr: '' };
    },
  });

  const got = await p.submit({
    id: 'demo',
    path: 'preview/pdf/sheet_1.pdf',
    media: 'Letter',
    sides: 'two-sided-long-edge',
    quality: 'High',
    scaling: 'none',
  });
  assert.equal(got.ok, true);
  assert.equal(got.job, 'HP_ENVY_5530_series-42');
  assert.equal(got.printer, 'HP_ENVY_5530_series');
  assert.equal(calls[0][0], 'lp');
  assert.ok(calls[0].includes('media=Letter'));
  assert.ok(calls[0].includes('sides=two-sided-long-edge'));
  assert.ok(calls[0].includes('cupsPrintQuality=High'));
  assert.ok(calls[0].includes('print-scaling=none'));

  // 拒绝越界路径、非 PDF、非法参数
  await assert.rejects(() => p.submit({ id: 'demo', path: '../etc/passwd' }), /找不到/);
  await assert.rejects(() => p.submit({ id: 'demo', path: 'note.txt' }), /只支持打印 PDF/);
  await assert.rejects(() => p.submit({ id: 'demo', path: 'preview/pdf/sheet_1.pdf', sides: 'bad' }), /双面参数/);
  await assert.rejects(() => p.submit({ id: 'demo', path: 'preview/pdf/sheet_1.pdf', copies: 99 }), /份数/);
});
