// 离线：开过、刷新过的页面在这台设备上存一份，连不上电脑（出门在外没网、家里电脑关了）时照样能打开。
// 同源 GET 一律先问电脑，拿到就存下来（旧的换掉）；电脑连不上就拿存着的（页面和静态文件等 4 秒、接口等 12 秒没回音也拿存着的，手机说没网或已经离线了就直接拿）。
// 生成型页面（对话 .catbox/tabs/<页>/ 里的，比如旅行的行程页）开过一次，就把那一页文件夹里的东西整个存下（登机牌、票没点开过也有）。
// 不存：实时推送（SSE）、视频音频（分段取）、没配对或出错的回应、「页面还没生成」的占位页。
// 外壳（web/shell.js）只在用名字连进来的设备上注册（手机、iPad），本机桌面不用。
const CACHE = 'catbox-offline-v1';
const WAIT_MS = 4000, API_WAIT_MS = 12000;
// 安卓 App 一打开带 ?boot=1：有存货直接 0ms 先给人看，后台同时问电脑刷新缓存（连电脑的事在右上角和离线浮层显示，不再闪错误页或整屏连接页）
const BOOT_WAIT_MS = 0;
let doubt = false;
const SKIP_PATH = /^\/(api\/events|term\/api\/agent\/stream|api\/offline\/files)\b/;
const SKIP_PARAMS = ['_cb', 'v', 't', '_', 'boot'];
// 对话页 HTML 静态内容与 id/tone/phone 无关，统一按 /term/chat 存一份，离线切换任何对话或深浅色都不漏缓存
const CHAT_PARAMS = ['id', 'tone', 'phone', 'lang'];
// 装好时只预存主服务上的核心外壳静态文件（并行 + 短超时），不碰 /term/ 以免对话服务未起时卡住 install
const CORE_URLS = ['/', '/shell.css', '/shell.js', '/android-bridge.js', '/i18n.js', '/theme.css', '/logo.svg'];
const NOISY_MS = 30000;   // 外壳每 1.5 秒取一次的接口：最多 30 秒存一次，别一直写
const PREFETCH_MS = 10 * 60e3;
const lastPut = new Map(), lastPrefetch = new Map();
// 存货有上限：条数超过 MAX_KEYS、或这台设备上占的超过 MAX_BYTES，先删最早存的（再存一遍的算新的），不然几个月下来越积越多（归档了的对话的页也一直留着）
const MAX_KEYS = 1500, MAX_BYTES = 400 * 1048576, TRIM_MS = 60e3;
let trimAt = 0;
async function trim() {
  if (Date.now() - trimAt < TRIM_MS) return;
  trimAt = Date.now();
  const cache = await caches.open(CACHE), keys = await cache.keys();
  let extra = keys.length - MAX_KEYS;
  const est = await self.navigator.storage?.estimate?.().catch(() => null);
  if (est?.usage > MAX_BYTES) extra = Math.max(extra, Math.ceil(keys.length / 5));
  const core = new Set(CORE_URLS.map(u => new URL(u, self.location.origin).href));
  for (const k of keys) {
    if (extra <= 0) break;
    if (core.has(k.url)) continue;
    await cache.delete(k).catch(() => {});
    extra--;
  }
}

// 安装阶段立刻 skipWaiting，避免页面刚注册完立刻刷新时撞上 installing 态漏掉接管；激活后先 clients.claim() 接管页面，再并行预存核心外壳文件
self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim().then(() => keep(CORE_URLS.map(u => new URL(u, self.location.origin).href)))));

// 存的时候去掉防缓存的参数（?_cb=时间），离线时才认得出是同一页
function keyOf(url) {
  const u = new URL(url);
  for (const p of SKIP_PARAMS) u.searchParams.delete(p);
  if (u.pathname === '/term/chat') for (const p of CHAT_PARAMS) u.searchParams.delete(p);
  u.hash = '';
  return u.href;
}
// 连没连上电脑不归这里判断：外壳只看心跳（/api/ping），判定了发过来（{ catbox: 'net', off }），这里只用它决定离线时不再干等。
// 这里拿了存着的内容顶上时，只提醒外壳马上问一次心跳（每秒最多一次），自己不喊离线
// down：这里自己看到的（刚有请求没等到电脑、拿了存货，之后任何一个请求通了就清掉），只用来决定有存货时还等不等，不拿去显示
let offline = false, down = false, hintAt = 0;
async function hint() {
  if (Date.now() - hintAt < 1000) return;
  hintAt = Date.now();
  for (const c of await self.clients.matchAll()) c.postMessage({ catbox: 'net-hint' });
}
const cacheable = res => res && res.ok && res.status === 200 && res.type === 'basic' && !res.headers.get('X-Catbox-Missing') && !/^(video|audio)\//.test(res.headers.get('Content-Type') || '') && !/text\/event-stream/.test(res.headers.get('Content-Type') || '');

// 补存：页面在接管前就打开了（首页、已经开着的对话页和页面），外壳接管后把这些地址发过来；并行加短超时，单项不通不阻塞其余
async function keep(urls) {
  const cache = await caches.open(CACHE);
  await Promise.allSettled(urls.map(async u => {
    const url = new URL(u, self.location.origin);
    if (url.origin !== self.location.origin || SKIP_PATH.test(url.pathname)) return;
    const res = await fetch(url.href, { credentials: 'same-origin', signal: AbortSignal.timeout(3000) }).catch(() => null);
    if (!cacheable(res)) return;
    await cache.put(keyOf(url.href), res.clone()).catch(() => {});
    // 生成型页面在接管前就开着：它那一页文件夹也得跟着存，不然离线只剩个空架子
    if (/text\/html/.test(res.headers.get('Content-Type') || '')) await prefetchPage(url.href);
  }));
}
self.addEventListener('message', e => { if (e.data?.catbox === 'net') offline = !!e.data.off; });
self.addEventListener('message', e => { if (e.data?.catbox === 'keep' && Array.isArray(e.data.urls)) e.waitUntil(keep(e.data.urls.slice(0, 40))); });

async function save(key, res) {
  const now = Date.now();
  // 左栏清单一有变就存（新建的对话马上断网也在里面），别的接口太频繁的隔一阵存一次
  if (/\/api\//.test(new URL(key).pathname) && new URL(key).pathname !== '/api/tree' && now - (lastPut.get(key) || 0) < NOISY_MS) return;
  lastPut.set(key, now);
  const cache = await caches.open(CACHE);
  await cache.put(key, res);
  await trim();
}
// 生成型页面开过一次：把它那一页文件夹里的都存下
async function prefetchPage(url) {
  const u = new URL(url);
  if (!/^\/raw\/[^/]+\/.*\.catbox\/tabs\//.test(decodeURIComponent(u.pathname))) return;
  if (Date.now() - (lastPrefetch.get(u.pathname) || 0) < PREFETCH_MS) return;
  lastPrefetch.set(u.pathname, Date.now());
  const r = await fetch(`/api/offline/files?page=${encodeURIComponent(u.pathname)}`, { credentials: 'same-origin' }).catch(() => null);
  const files = r?.ok ? (await r.json().catch(() => ({}))).files || [] : [];
  const cache = await caches.open(CACHE);
  for (const f of files) {
    const res = await fetch(f, { credentials: 'same-origin' }).catch(() => null);
    if (cacheable(res)) await cache.put(keyOf(new URL(f, self.location.origin).href), res).catch(() => {});
  }
  await trim();
}

// 没存过的页面离线时的说明页：语言跟外壳给的 ?lang=，深浅色跟系统
function notSaved(url) {
  const en = url.searchParams.get('lang') === 'en';
  const text = en ? "This page isn't saved on this device yet. Open it again once you're connected to your computer." : '这个页面还没存到这台设备上，连上电脑后再打开。';
  const html = `<!doctype html><html lang="${en ? 'en' : 'zh-CN'}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>:root{color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;box-sizing:border-box;font:15px/1.6 -apple-system,"PingFang SC",sans-serif;color:#7b7f8c;text-align:center}</style><p id="catbox-not-saved">${text}</p></html>`;
  return new Response(html, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

// 存着的左栏清单打上记号：外壳不拿旧清单判断哪些对话没了
async function stale(url, res) {
  if (url.pathname !== '/api/tree') return res;
  const j = await res.clone().json().catch(() => null);
  if (!j || typeof j !== 'object') return res;
  const headers = new Headers(res.headers); headers.delete('Content-Length'); headers.delete('Content-Encoding');
  return new Response(JSON.stringify({ ...j, kept: true }), { status: 200, headers });
}

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  // ?probe=1：外壳「重试」要真问电脑，不拿存着的
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.searchParams.has('probe') || SKIP_PATH.test(url.pathname) || req.headers.has('range') || /text\/event-stream/.test(req.headers.get('accept') || '')) return;
  e.respondWith((async () => {
    const key = keyOf(req.url);
    if (req.mode === 'navigate' && url.searchParams.get('boot') === '1') doubt = true;
    const rawNet = fetch(req);
    const net = rawNet.then(async res => {
      // 页面和静态文件：服务端重启等瞬时 5xx 不覆盖缓存，有存货时优先用存货。
      // 接口：电脑明明回了出错，照实给页面（页面自己说没读到），不拿旧数据冒充现在的
      if (res.status >= 500) return /\/api\//.test(url.pathname) ? res : null;
      doubt = false; down = false;
      if (cacheable(res)) {
        // 存和顺带存整页文件夹都放后台，不拖慢这次回应（回应先拿了存着的那份时事件已经结束，就不再延寿）
        const later = Promise.all([save(key, res.clone()), /text\/html/.test(res.headers.get('Content-Type') || '') ? prefetchPage(req.url) : null]).catch(() => {});
        try { e.waitUntil(later); } catch { /* 事件已结束：照样在跑 */ }
      }
      return res;
    });
    // 电脑那边回了就用它；连不上、返回 5xx 或等太久用存着的；都没有就照旧报错（页面自己显示连不上）
    // 接口（/api/）慢一点也等它（12 秒），在线时不拿旧数据充数；手机自己说没网或冷启动（?boot=1）且有存货时直接拿存货，后台刷新
    const kept = caches.match(key);
    const has = !!(await kept);
    const instant = self.navigator.onLine === false || ((offline || down) && has) || (doubt && has && BOOT_WAIT_MS === 0);
    if (instant && has) {
      // 后台仍继续刷新缓存；如果这次不是冷启动而是明确离线/失败，提醒外壳查心跳
      try { e.waitUntil(net.catch(() => null)); } catch { /* 忽略 */ }
      if (!doubt) void hint();
      return stale(url, await kept);
    }
    const wait = doubt && has ? BOOT_WAIT_MS : /\/api\//.test(url.pathname) ? API_WAIT_MS : WAIT_MS;
    const late = new Promise(r => setTimeout(() => r(null), wait));
    const got = await Promise.race([net.catch(() => null), late]);
    if (got) return got;
    if (has) { down = true; void hint(); return stale(url, await kept); }
    // 打开页面（含右栏框里的）连不上又没存过：给一张说明页，不露浏览器自己的错误页
    return req.mode === 'navigate' ? rawNet.catch(() => notSaved(url)) : rawNet;
  })());
});
