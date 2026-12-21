// 测残留用：每个测试文件跑完全部测试时记下时刻和还挂着的东西，写进 CATBOX_LEAK_OUT（test/leaks.push.test.mjs 拿它跟进程真正退出的时刻比）
import { after } from 'node:test';
import { appendFileSync } from 'node:fs';
if (process.env.CATBOX_LEAK_OUT) after(() => { appendFileSync(process.env.CATBOX_LEAK_OUT, JSON.stringify({ file: process.argv[1], at: Date.now(), res: process.getActiveResourcesInfo() }) + '\n'); });
