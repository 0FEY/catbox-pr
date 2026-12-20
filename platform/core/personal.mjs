// 平台自己的个人数据（不可再生、随快照备份）放对话目录的 .catbox/ 里：最上面一层的对话清单 roots.json、归档的对话 trash/、
// 已经没了的对话的聊天档案 archive/。runtime/ 只放这台机器自己的（钥匙、会话编号、日志、缓存），不备份。
// 以前这几样在 runtime/：起来时搬一次（目标没有才搬；目录按下一层逐个并过去，已有的不动）。
import { existsSync } from 'node:fs';
import { mkdir, readdir, rename, rmdir } from 'node:fs/promises';
import path from 'node:path';

export const PERSONAL = ['roots.json', 'trash', 'archive'];

export async function movePersonal(home, data, log = line => console.error(line)) {
  if (!home || !data || path.resolve(home) === path.resolve(data)) return [];
  const moved = [];
  await mkdir(data, { recursive: true });
  for (const name of PERSONAL) {
    const from = path.join(home, name), to = path.join(data, name);
    if (!existsSync(from)) continue;
    if (!existsSync(to)) { await rename(from, to); moved.push(name); continue; }
    if (name.endsWith('.json')) { log(`${name} 两边都有，留着 runtime 里的旧份没动：${from}`); continue; }
    for (const child of await readdir(from).catch(() => [])) {
      if (existsSync(path.join(to, child))) { if (child !== 'index.json') log(`${name}/${child} 两边都有，留着旧份没动：${path.join(from, child)}`); continue; }
      await rename(path.join(from, child), path.join(to, child));
      moved.push(`${name}/${child}`);
    }
    await rmdir(from).catch(() => {});
  }
  return moved;
}
