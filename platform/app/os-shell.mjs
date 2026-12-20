// 外壳里各系统不一样的地方只在这里（macOS / Windows / Linux），main.mjs 不分系统写：
//   起停服务用哪个 node、窗口样式、页面看到的浏览器身份、菜单最前面那一栏、外面的网址怎么开、托盘（没有程序坞的系统关了窗口从这里找回来）
// 服务的起停只有一份做法：bin/start.mjs（Mac 命令行的 scripts/start.sh 也只是转给它）。
import { spawn } from 'node:child_process';
import { closeSync, existsSync, openSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const IS_MAC = process.platform === 'darwin';
const IS_WIN = process.platform === 'win32';

// 打包时记下的（Resources/repo.json）：程序在哪、用哪个 node 跑服务
export function packed(resourcesPath) {
  try { return JSON.parse(readFileSync(path.join(resourcesPath, 'repo.json'), 'utf8')); } catch { return {}; }
}
// 跑服务的 node：打包时记下的那个还在就用它；否则在常见位置找（Mac 从程序坞打开时 PATH 里没有 Homebrew），最后交给 PATH
export function nodeBin(recorded) {
  const home = process.env.HOME || process.env.USERPROFILE || '';
  const spots = [recorded,
    ...(IS_WIN ? [path.join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs', 'node.exe')] : ['/opt/homebrew/bin/node', '/usr/local/bin/node', path.join(home, '.local', 'bin', 'node')])];
  return spots.find(p => p && existsSync(p)) || 'node';
}
// 起停服务：node bin/start.mjs <命令>，输出接在 log 后面；返回子进程（等它退出就知道收完、起好了）
export function runStart({ repo, node, args = [], log }) {
  const fd = openSync(log, 'a');
  try {
    const env = { ...process.env };
    if (!IS_WIN) env.PATH = [path.isAbsolute(node) ? path.dirname(node) : '', '/opt/homebrew/bin', '/usr/local/bin', env.PATH || ''].filter(Boolean).join(':');
    const child = spawn(node, [path.join(repo, 'bin', 'start.mjs'), ...args.filter(Boolean)], { detached: true, stdio: ['ignore', fd, fd], windowsHide: true, env });
    child.on('error', () => {});
    child.unref();
    return child;
  } finally {
    try { closeSync(fd); } catch { /* ignore */ }
  }
}

// 页面看到的浏览器身份：跟这台电脑上正常的 Chrome 一样（平台网页登录认这个）；末尾的 CatboxApp 让页面知道自己在外壳里，
// CatboxFramed 是窗口有系统标题栏（不是 Mac 那种把红绿灯嵌进页面的），页面不用给红绿灯让位置、顶上也不用当拖动条
export function userAgent(chromeMajor) {
  const sys = IS_MAC ? 'Macintosh; Intel Mac OS X 10_15_7' : IS_WIN ? 'Windows NT 10.0; Win64; x64' : 'X11; Linux x86_64';
  return `Mozilla/5.0 (${sys}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeMajor}.0.0.0 Safari/537.36`;
}
export const appToken = IS_MAC ? 'CatboxApp' : 'CatboxApp CatboxFramed';

// 窗口样式：Mac 把红绿灯嵌进页面；别的系统用系统标题栏，菜单栏平时藏着（按 Alt 出来）
export function windowStyle(icon) {
  if (IS_MAC) return { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 15 } };
  return { autoHideMenuBar: true, ...(icon && existsSync(icon) ? { icon } : {}) };
}
// 菜单最前面那一栏：Mac 是应用菜单；别的系统是「文件 › 退出」
export function menuHead(quit) {
  if (IS_MAC) return [{ role: 'appMenu' }];
  return [{ label: '文件', submenu: [{ label: '退出 CatBox', accelerator: 'Ctrl+Q', click: quit }] }];
}

// 外面的网址：Mac 上装了 Google Chrome 就交给它（平台后台在那边登着）；别的交给系统默认浏览器
const CHROME_APP = '/Applications/Google Chrome.app';
export function openExternal(url, shell) {
  if (!/^https?:\/\//i.test(url)) return;
  if (IS_MAC && existsSync(CHROME_APP)) {
    try {
      const p = spawn('/usr/bin/open', ['-a', 'Google Chrome', url], { detached: true, stdio: 'ignore' });
      p.on('error', () => { void shell.openExternal(url); });
      p.unref();
      return;
    } catch { /* 回退系统默认浏览器 */ }
  }
  void shell.openExternal(url);
}

// 托盘：没有程序坞的系统，关窗口只是收进托盘（服务和项目的网页照常跑），点托盘图标或再开一次 CatBox 就回来；退出也在这里
// 第一次收进去时弹一句提示，免得以为关掉了
export function makeTray({ Tray, Menu, nativeImage, icon, open, quit }) {
  if (IS_MAC) return { hidden() {} };
  let img = nativeImage.createEmpty();
  try { if (icon && existsSync(icon)) img = nativeImage.createFromPath(icon).resize({ width: 16, height: 16 }); } catch { /* 没图标也能用 */ }
  const tray = new Tray(img);
  tray.setToolTip('CatBox');
  tray.setContextMenu(Menu.buildFromTemplate([{ label: '打开 CatBox', click: open }, { type: 'separator' }, { label: '退出 CatBox', click: quit }]));
  tray.on('click', open);
  let told = false;
  return {
    hidden() {
      if (told || !IS_WIN) return;
      told = true;
      try { tray.displayBalloon({ title: 'CatBox 还在运行', content: '在托盘里，点图标打开；退出在右键菜单里' }); } catch { /* 系统不支持就算了 */ }
    },
  };
}
