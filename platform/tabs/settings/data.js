// 设置 › 数据：本地需要备份的数据各有多大（GET /api/dev/backup-local，照快照的范围现算）。
// 上面概况，下面按平台数据 / 聊天记录 / 对话里的文件分组（对话里的文件按文件在哪段对话的目录里算），每项一根按组内大小的条，点开看由哪些部分组成。
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const size = n => (n >= 1073741824 ? `${(n / 1073741824).toFixed(1)} GB` : n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n > 0 ? `${Math.max(1, Math.round(n / 1024))} KB` : '0 KB');
const when = iso => { const d = new Date(iso); return Number.isNaN(+d) ? '' : `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const noTr = e => { e.translate = false; return e; };

function stat(label, value, bad = false) {
  const b = el('div', 'bk-stat');
  b.append(el('small', '', label), el('b', bad ? 'bad' : '', value));
  return b;
}

// 一组：rows = [{ name, size, meta, user, parts: [{ name, size, user }] }]
function group(title, rows) {
  const g = el('section', 'bk-group'), h = el('h2', '', title);
  h.append(el('span', '', size(rows.reduce((a, r) => a + r.size, 0))));
  g.append(h);
  const max = Math.max(...rows.map(r => r.size), 1);
  for (const r of rows.sort((a, b) => b.size - a.size)) {
    const parts = r.parts || [];
    const item = el(parts.length ? 'details' : 'div', 'bk-item'), sum = el(parts.length ? 'summary' : 'div', 'bk-sum');
    const label = el('span', 'bk-label', r.name); if (r.user) noTr(label);
    const bar = el('div', 'bk-bar'), fill = el('i'); fill.style.width = `${(r.size / max) * 100}%`; bar.append(fill);
    const right = el('span', 'bk-size', r.self ? '自备份' : size(r.size));
    if (r.meta) right.append(el('small', '', r.meta));
    sum.append(label, bar, right);
    item.append(sum);
    if (parts.length) {
      const list = el('div', 'bk-files');
      for (const p of parts) { const row = el('div'); row.append(p.user ? noTr(el('span', '', p.name)) : el('span', '', p.name), el('span', '', size(p.size))); list.append(row); }
      item.append(list);
    }
    g.append(item);
  }
  return g;
}

let busy = false;
export async function drawData() {
  if (busy) return;
  busy = true;
  // 头一回算要等一会（各对话目录挨个数大小）：还没画过就先转圈
  if (!$('bk-groups').childElementCount) $('bk-groups').dataset.wait = '1';
  try {
    const [d, ig] = await Promise.all([
      fetch('/api/dev/backup-local').then(r => r.json()).catch(() => null),
      fetch('/api/dev/integrations').then(r => r.json()).catch(() => null),
    ]);
    if (!d || d.error) { $('bk-stats').replaceChildren(); $('bk-groups').replaceChildren(el('div', 'bk-empty', '暂时算不出来')); return; }
    const plat = d.platform || [], arch = d.archive || [], proj = d.chats || [];
    const total = [...plat, ...arch, ...proj].reduce((a, x) => a + (x.size || 0), 0);
    const last = ig?.backup?.last;
    $('bk-stats').replaceChildren(
      stat('本地共', size(total)),
      stat(last && !last.ok ? '上次备份失败' : '上次备份', last ? when(last.at) : '还没备份过', !!last && !last.ok),
    );
    const groups = [group('平台数据', plat.map(x => ({ ...x })))];
    if (arch.length) groups.push(group('聊天记录', arch.map(a => ({ name: a.name, user: true, size: a.size, meta: `${a.months} 个月` }))));
    if (proj.length) groups.push(group('对话里的文件', proj.map(p => ({ name: p.name, user: true, size: p.size, self: p.self, parts: (p.parts || []).map(x => ({ name: x.path, size: x.size, user: true })) }))));
    $('bk-groups').replaceChildren(...groups);
  } finally { busy = false; delete $('bk-groups').dataset.wait; }
}
