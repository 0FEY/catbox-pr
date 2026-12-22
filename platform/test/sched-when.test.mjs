// 定时任务列表里时间写成话：工作日、周末、一周几天、每月几号这些常定的也不露 cron；英文界面跟着换
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openBrowser } from './_browser.mjs';
import { whenText } from '../tabs/dev/sched.js';

const plat = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CASES = [
  ['0 9 * * *', '每天 09:00', 'Daily at 09:00'],
  ['30 8 * * 1-5', '工作日 08:30', 'Weekdays at 08:30'],
  ['0 10 * * 0,6', '周末 10:00', 'Weekends at 10:00'],
  ['0 9 * * 5,1,3', '每周一、周三、周五 09:00', 'Monday, Wednesday, Friday at 09:00'],
  ['0 20 * * 0,2', '每周二、周日 20:00', 'Tuesday, Sunday at 20:00'],
  ['15 7 1 * *', '每月 1 日 07:15', 'Monthly on day 1 at 07:15'],
];

const browser = await openBrowser();
test.after(() => browser?.close());
test('定时时间写成话：工作日、周末、一周几天、每月几号', () => {
  for (const [w, zh] of CASES) assert.equal(whenText(w), zh, w);
  assert.equal(whenText('0 9 * 3 *'), '0 9 * 3 *', '认不出的照原样');
});

test('定时时间英文：跟着界面语言换', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const page = await browser.newPage();
  try {
    await page.setContent('<body></body>');
    await page.evaluate(() => { window.CATBOX_LANG = 'en'; });
    await page.addScriptTag({ content: await readFile(path.join(plat, 'web/i18n.js'), 'utf8') });
    const got = await page.evaluate(list => list.map(s => window.catboxT(s)), CASES.map(c => c[1]));
    assert.deepEqual(got, CASES.map(c => c[2]));
  } finally { await page.close(); }
});
