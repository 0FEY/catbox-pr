// 用 Electron 自己把标志（web/logo.svg）画成外壳要的图标，macOS / Windows 通用（scripts/build-app.mjs 调它）：
//   electron app/icon-render.mjs <logo.svg> <输出目录>
// 出两样：icon.png（512，托盘和窗口用）、icon.ico（16–256 几种尺寸，Windows 程序和快捷方式用；ico 里每个尺寸直接装一张 PNG）
// 底是和 Mac 程序坞、网页、安卓图标同色的蜂蜜黄渐变圆角方块（上 #F8F1DC 下 #F0E4BE），Windows 图标不留 Mac 那么宽的版心
import { app, BrowserWindow } from 'electron';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const [svgFile, outDir] = process.argv.slice(-2);
const SIZES = [16, 24, 32, 48, 64, 128, 256];

function page(svg, size) {
  const box = Math.round(size * 0.94), r = Math.round(box * 0.225), pad = (size - box) / 2;
  const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  return `<!doctype html><html><body style="margin:0;background:transparent;width:${size}px;height:${size}px;overflow:hidden">
<div style="position:absolute;left:${pad}px;top:${pad}px;width:${box}px;height:${box}px;border-radius:${r}px;background:linear-gradient(#F8F1DC,#F0E4BE);display:grid;place-items:center">
<img src="${src}" style="width:${box * 0.98}px;height:${box * 0.98}px"></div></body></html>`;
}
async function render(svg, size) {
  const w = new BrowserWindow({ width: size, height: size, show: false, frame: false, transparent: true, useContentSize: true, webPreferences: { offscreen: true } });
  w.webContents.setZoomFactor(1);
  await w.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(page(svg, size))}`);
  await new Promise(r => setTimeout(r, 150));
  const img = await w.webContents.capturePage({ x: 0, y: 0, width: size, height: size });
  w.destroy();
  return img.resize({ width: size, height: size, quality: 'best' });
}
// ico：6 字节头 + 每张 16 字节目录 + 各张 PNG（Vista 以后的 Windows 都认 PNG 装在 ico 里）
function ico(pngs) {
  const head = Buffer.alloc(6); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  const dirs = [], bodies = [];
  let at = 6 + 16 * pngs.length;
  for (const { size, png } of pngs) {
    const d = Buffer.alloc(16);
    d.writeUInt8(size >= 256 ? 0 : size, 0); d.writeUInt8(size >= 256 ? 0 : size, 1);
    d.writeUInt16LE(1, 4); d.writeUInt16LE(32, 6); d.writeUInt32LE(png.length, 8); d.writeUInt32LE(at, 12);
    dirs.push(d); bodies.push(png); at += png.length;
  }
  return Buffer.concat([head, ...dirs, ...bodies]);
}

app.disableHardwareAcceleration();
app.dock?.hide();
app.whenReady().then(async () => {
  try {
    mkdirSync(outDir, { recursive: true });
    // 画一张大的，小尺寸从它缩
    const big = await render(readFileSync(svgFile, 'utf8'), 512);
    writeFileSync(path.join(outDir, 'icon.png'), big.toPNG());
    const pngs = SIZES.map(size => ({ size, png: big.resize({ width: size, height: size, quality: 'best' }).toPNG() }));
    writeFileSync(path.join(outDir, 'icon.ico'), ico(pngs));
    app.exit(0);
  } catch (e) { console.error(`图标没画出来：${e.message}`); app.exit(1); }
});
