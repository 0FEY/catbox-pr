// 测试里的假命令行：写一段 node 脚本当命令。Windows 上 PATH 只认带扩展名的，再配一个同名 .cmd 转给 node；返回能直接起的那个路径
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

export async function fakeCommand(dir, name, js = '') {
  const file = path.join(dir, name);
  await writeFile(file, `#!/usr/bin/env node\n${js}\n`, { mode: 0o755 });
  if (process.platform !== 'win32') return file;
  await writeFile(`${file}.cmd`, `@"${process.execPath}" "%~dp0${name}" %*\r\n`);
  return `${file}.cmd`;
}
