// 端口上在听的是不是别人的（另一套猫窝，或碰巧用了这个端口的程序）：停、重启之前先问，别人的不收。
// 主服务看 /api/ping 的标识，对话服务看认不认这一套的口令（运行目录 term.json）；问不出话的（自己的卡死了、或别的程序）看它跑的是不是猫窝的服务脚本。
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { homeTag } from './home-tag.mjs';
import { commandOf, portPids } from './os.mjs';
import { defaultHome } from './home.mjs';

const SCRIPT = { main: /(?:^|[\\/"\s])server\.mjs\b/, chat: /(?:^|[\\/"\s])chat-server\.mjs\b/ };
export async function foreign(port, { home, kind, plat, pids = portPids, command = commandOf, fetchImpl = fetch }) {
  const held = await pids(port).catch(() => []);
  if (!held.length) return false;
  if (kind === 'main') {
    const who = await fetchImpl(`http://127.0.0.1:${port}/api/ping`, { signal: AbortSignal.timeout(3000) }).then(r => r.json()).catch(() => null);
    if (who?.ok && who.tag) return who.tag !== homeTag(home);
  } else {
    let info = null;
    try { info = JSON.parse(readFileSync(path.join(home, 'run', 'term.json'), 'utf8')); } catch { /* 没起过，或记录没了 */ }
    const r = await fetchImpl(`http://127.0.0.1:${port}/api/sessions`, { headers: { Authorization: `Bearer ${info?.token || ''}` }, signal: AbortSignal.timeout(3000) }).catch(() => null);
    if (r?.ok) return false;
    // 回了话但不认口令：是另一套的；默认那一套自己的记录丢了时不算，照旧能收
    if (r && (info?.token || path.resolve(home) !== path.resolve(defaultHome(plat)))) return true;
  }
  for (const pid of held) if (SCRIPT[kind].test(String(await command(pid) || ''))) return false;
  return true;
}
