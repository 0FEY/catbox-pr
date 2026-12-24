// 一档测些什么（测试页点档名在外壳弹窗里打开）：分几组列出这一档包含的测试和检查，测试文件带上次花了多久
import { commitsSinceLabel, commitsSincePushLabel } from './summary.js';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const T = s => (window.catboxT ? window.catboxT(s) : s);
new BroadcastChannel('catbox-theme').onmessage = () => { $('theme').href = `/theme.css?t=${Date.now()}`; };
const q = new URLSearchParams(location.search);
const durText = ms => { const s = Math.round((ms || 0) / 1000); if (s < 60) return `${s}s`; if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`; return `${Math.floor(s / 3600)}h ${Math.round((s % 3600) / 60)}m`; };

function draw(r) {
  const box = $('plan'); box.textContent = '';
  const cmd = el('code', 'plan-cmd', r.tier.command); cmd.translate = false;
  const stat = Object.hasOwn(r, 'commitsSinceTest') ? commitsSinceLabel(r.commitsSinceTest) : Object.hasOwn(r, 'commitsSincePush') ? commitsSincePushLabel(r.commitsSincePush) : '';
  if (stat) {
    const head = el('div', 'tier-titleline');
    head.append(cmd, el('span', 'mute tier-stat', T(stat)));
    box.append(head);
  } else box.append(cmd);
  for (const s of r.sections) {
    const head = el('div', 'plan-sec', T(s.title));
    if (s.items.length) head.append(el('small', 'mono', String(s.items.length)));
    if (s.note) { const n = el('small', '', T(s.note)); n.translate = false; head.append(n); }
    box.append(head);
    if (!s.items.length) continue;
    const ul = el('ul', 'plan-list');
    for (const it of s.items) {
      const li = el('li');
      // 测试文件、模板名和技能里的条目是内容，不翻译；平台自己的检查项照词典翻
      const what = el('span', 'what', T(it.name)); what.translate = false;
      li.append(what, el('span', 'mute mono', it.ms != null ? durText(it.ms) : ''));
      if (it.note) { const n = el('div', 'note', T(it.note)); n.translate = false; li.append(n); }
      ul.append(li);
    }
    box.append(ul);
  }
}

fetch(`/api/dev/test-tier?tier=${encodeURIComponent(q.get('tier') || '')}${q.get('id') ? `&id=${encodeURIComponent(q.get('id'))}` : ''}`)
  .then(res => (res.ok ? res.json().catch(() => ({ off: true })) : res.status === 404 ? null : { off: true }), () => ({ off: true }))
  .then(r => { if (r && !r.off) draw(r); else $('plan').replaceChildren(el('div', 'empty', T(r?.off ? '没连上，稍后再试' : '没有这一档'))); });
