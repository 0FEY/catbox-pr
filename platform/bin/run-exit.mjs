#!/usr/bin/env node
// 套在平台任务外面的一层（core/runs.mjs 的 keepExit）：命令跑完把退出码写进文件，主服务中途重启了也知道结果。
//   node bin/run-exit.mjs <退出码文件> <命令> [参数…]
import { writeFileSync } from 'node:fs';
import { renameRetrySync } from '../lib/agent/jsonfile.mjs';
import { spawnCommand } from '../lib/os.mjs';

const [file, bin, ...args] = process.argv.slice(2);
const done = code => { writeFileSync(`${file}.tmp`, String(code)); renameRetrySync(`${file}.tmp`, file); process.exit(code); };
const child = spawnCommand(bin, args, { stdio: 'inherit' });
child.on('error', e => { console.error(e.message); done(127); });
child.on('close', code => done(code ?? 1));
