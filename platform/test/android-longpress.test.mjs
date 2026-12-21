// 安卓 App 长按存图：内嵌浏览器的命中检测认不出右栏嵌着的页面里的图，App 按手指位置跑 PICK_IMAGE_JS 到页面里找。
// 这里把那段脚本从 MainActivity.java 原样抽出来，放进无头浏览器照真页面的样子（外壳页里嵌同源的框）跑
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openBrowser } from './_browser.mjs';

const plat = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const browser = await openBrowser();
test.after(() => browser?.close());

// Java 里是几段 "..." 用 + 接起来的字符串：按 Java 的转义还原成 JS
async function pickJs() {
  const src = await readFile(path.join(plat, 'android/src/local/catbox/workbench/MainActivity.java'), 'utf8');
  const body = /PICK_IMAGE_JS\s*=\s*([\s\S]*?);\n/.exec(src)[1];
  return [...body.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(m => JSON.parse(`"${m[1].replace(/\\'/g, "'")}"`)).join('');
}

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
const page = (body, style = '') => `<!doctype html><html><head><style>html,body{margin:0}${style}</style></head><body>${body}</body></html>`;
const pages = {
  '/shell': page('<p style="height:100px;margin:0">外壳</p><iframe src="/tab" style="position:absolute;left:20px;top:100px;width:400px;height:500px;border:2px solid #000"></iframe>'),
  '/tab': page('<iframe src="/note" style="position:absolute;left:0;top:0;width:300px;height:300px;border:0"></iframe><div style="position:absolute;left:0;top:320px;width:200px;height:100px">一段字</div>'),
  '/note': page('<figure style="margin:0"><img src="/a.png" style="width:200px;height:150px;display:block"></figure><img src="/b.png" style="position:absolute;left:0;top:160px;width:200px;height:100px"><div style="position:absolute;left:0;top:160px;width:200px;height:100px"></div><canvas id="c" width="10" height="10" style="position:absolute;left:220px;top:0;width:50px;height:50px"></canvas><script>c.getContext("2d").fillRect(0,0,10,10)</script>'),
};

test('安卓长按找图：按手指位置找到外壳里嵌两层同源框里的 <img>、被透明层盖住的图、canvas；字和空白找不到；跨源的框不进去', { skip: !browser && '没有无头浏览器' }, async () => {
  const js = await pickJs();
  const srv = http.createServer((req, res) => {
    if (req.url.endsWith('.png')) { res.writeHead(200, { 'Content-Type': 'image/png' }); return res.end(PNG); }
    res.writeHead(pages[req.url] ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(pages[req.url] || '');
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const p = await browser.newPage({ viewport: { width: 500, height: 700 } });
  try {
    await p.goto(`${base}/shell`);
    await p.waitForFunction(() => document.querySelector('iframe')?.contentDocument?.querySelector('iframe')?.contentDocument?.querySelector('canvas'));
    const at = (x, y) => p.evaluate(`${js}(${x},${y})`);
    // 外壳框在 (20,100)、边框 2px；里面的框在 (0,0)
    assert.equal(await at(22 + 50, 102 + 50), `${base}/a.png`, '嵌两层的 <img>');
    assert.equal(await at(22 + 50, 102 + 200), `${base}/b.png`, '上面盖了一层透明的 div 也认得出');
    assert.match(await at(22 + 240, 102 + 20), /^data:image\/png;base64,/, 'canvas 给画面');
    assert.equal(await at(22 + 50, 102 + 350), '', '一段字不算');
    assert.equal(await at(50, 50), '', '外壳上的字不算');
    assert.equal(await at(480, 680), '', '空白不算');
    // 跨源的框：进不去，就算没有（不拿框后面的东西充数）
    // 换成跨源的框，等它真载完（load 事件）再试
    await p.evaluate(port => new Promise(r => { const f = document.querySelector('iframe'); f.addEventListener('load', r, { once: true }); f.src = `http://localhost:${port}/note`; }), srv.address().port);
    assert.equal(await at(22 + 50, 102 + 50), '');
  } finally { await p.close(); srv.close(); }
});
