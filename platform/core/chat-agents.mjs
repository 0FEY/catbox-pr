// 一段对话的规矩和长期上下文（规范 / 现状 / 资料三段）写在它自己的 AGENTS.md 里，跟代码目录同一个名字；
// 私人还是程序只看在哪个目录：对话总目录（chats/）下的不进 Git，放对话目录根上，三家命令行顺着工作目录自己读
// （CLAUDE.md、GEMINI.md 软链到它）；对话目录在 chats/ 外面、或者它自己就是一个 Git 仓库的，根目录的 AGENTS.md
// 归那个仓库，个人这份放进 .catbox/AGENTS.md，由平台开场时交给 Agent。长的放同级 .catbox/docs/。
import { existsSync, realpathSync } from 'node:fs';
import { lstat, mkdir, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

const LINKS = ['CLAUDE.md', 'GEMINI.md'];
// 比真实路径：同一个目录经软链写成两种样子（比如 macOS 的 /tmp 和 /private/tmp、挪到外置盘再软链回来的 ~/CatBox）也认成一个
// 还不存在的（刚要建的对话）：取最近一层在的上级的真实路径，再接上后面那段
const real = p => { const abs = path.resolve(p); try { return realpathSync(abs); } catch { const up = path.dirname(abs); return up === abs ? abs : path.join(real(up), path.basename(abs)); } };
const inside = (dir, root) => { if (!root) return false; const r = path.relative(real(root), real(dir)); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };

// 这段对话的 AGENTS.md 放在根上（命令行自己读得到）还是 .catbox/ 里
export const rootPlaced = (dir, chatsDir) => inside(dir, chatsDir) && !existsSync(path.join(dir, '.git'));
export const chatAgentsFile = (dir, chatsDir) => (rootPlaced(dir, chatsDir) ? path.join(dir, 'AGENTS.md') : path.join(dir, '.catbox', 'AGENTS.md'));

// 新建对话时铺好：没有才写一个只有标题的；放在根上的顺带补上 CLAUDE.md、GEMINI.md 软链（已有同名文件不动）
export async function ensureChatAgents(dir, chatsDir, title) {
  const file = chatAgentsFile(dir, chatsDir);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `# ${title}\n`, { flag: 'wx' }).catch(() => {});
  if (rootPlaced(dir, chatsDir)) await linkAgents(dir);
  return file;
}
export async function linkAgents(dir) {
  for (const name of LINKS) {
    const at = path.join(dir, name);
    if (await lstat(at).catch(() => null)) continue;
    await symlink('AGENTS.md', at).catch(() => {});
  }
}
