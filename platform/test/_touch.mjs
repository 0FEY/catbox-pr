// 推送档测试记「碰过哪些文件」用：用 --import 预先载入，把读过的页面文件（html、js、css、svg、json；服务端的 .mjs 不算，那个靠覆盖率按行记）的路径一行一个追加进 CATBOX_TOUCH_LOG。
// 服务端代码靠 NODE_V8_COVERAGE 记，这里补上浏览器要的那些（服务读出来发给页面的静态文件）。
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';

const log = process.env.CATBOX_TOUCH_LOG;
if (log) {
  const seen = new Set();
  const note = p => {
    try {
      const s = typeof p === 'string' ? p : p instanceof URL ? p.pathname : '';
      if (!s || seen.has(s) || !/\.(html|js|css|svg|json)$/.test(s) || s === log) return;
      seen.add(s);
      fs.appendFileSync(log, `${s}\n`);
    } catch { /* 记不下不影响测试 */ }
  };
  const wrap = (obj, name) => {
    const orig = obj[name];
    obj[name] = function (p, ...rest) { note(p); return orig.call(this, p, ...rest); };
  };
  wrap(fs, 'readFileSync'); wrap(fs, 'readFile'); wrap(fs, 'createReadStream'); wrap(fs.promises, 'readFile');
  syncBuiltinESMExports();
}
