// 提交详情弹窗（从「开发 › 代码」点某一条提交在外壳弹窗里打开）：提交说明、元信息、改动文件列表与可折叠代码差异
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const T = s => (window.catboxT ? window.catboxT(s) : s);
new BroadcastChannel('catbox-theme').onmessage = () => { $('theme').href = `/theme.css?t=${Date.now()}`; };
const q = new URLSearchParams(location.search);
const pad2 = n => String(n).padStart(2, '0');
const whenText = t => {
  if (!t) return '';
  const d = new Date(t);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

const pathLabel = f => (f.oldPath ? `${f.oldPath} → ${f.path}` : f.path);

function statBadges(f) {
  const wrap = el('span', 'cm-num');
  if (f.binary) {
    wrap.append(el('span', 'mute', T('二进制')));
    return wrap;
  }
  if (f.added) wrap.append(el('span', 'add', `+${f.added}`));
  if (f.deleted) wrap.append(el('span', 'del', `-${f.deleted}`));
  if (!f.added && !f.deleted) wrap.append(el('span', 'mute', '0'));
  return wrap;
}

function renderDiffBody(f) {
  if (f.binary) return el('div', 'cm-note', T('二进制文件变更'));
  if (!f.diff) return el('div', 'cm-note', T('无文本差异'));
  const pre = el('div', 'cm-code');
  pre.translate = false;
  const frag = document.createDocumentFragment();
  for (const line of f.diff.split('\n')) {
    const cls = line.startsWith('@@') ? 'dl hunk'
      : line.startsWith('+') ? 'dl add'
        : line.startsWith('-') ? 'dl del'
          : 'dl ctx';
    frag.append(el('span', cls, line || ' '));
  }
  pre.append(frag);
  return pre;
}

function draw(c) {
  const box = $('commit');
  box.textContent = '';

  const head = el('header', 'cm-head');
  const subj = el('h1', 'cm-subject', c.subject || c.hash);
  subj.translate = false;
  head.append(subj);
  if (c.body) {
    const body = el('pre', 'cm-body', c.body);
    body.translate = false;
    head.append(body);
  }

  const meta = el('div', 'cm-meta');
  const hwrap = el('span', 'cm-hash-wrap');
  const hashEl = el('code', 'cm-hash', c.hash);
  hashEl.translate = false;
  hashEl.title = c.fullHash || c.hash;
  const copyBtn = el('button', 'cm-copy', T('复制'));
  copyBtn.type = 'button';
  copyBtn.onclick = async () => {
    let ok = true;
    try { await navigator.clipboard.writeText(c.fullHash || c.hash); } catch { ok = false; }
    copyBtn.textContent = T(ok ? '已复制' : '没复制上');
    setTimeout(() => { if (copyBtn.isConnected) copyBtn.textContent = T('复制'); }, 1500);
  };
  hwrap.append(hashEl, copyBtn);
  meta.append(hwrap);
  if (c.unpushed) meta.append(el('span', 'tag', T('未推送')));
  if (c.author) {
    const au = el('span', '', c.author);
    au.translate = false;
    meta.append(au);
  }
  if (c.at) {
    const tm = el('span', 'mono', whenText(c.at));
    tm.translate = false;
    meta.append(tm);
  }
  const st = c.stats || { files: (c.files || []).length, added: 0, deleted: 0 };
  meta.append(el('span', '', T(`${st.files} 个文件`)));
  const tot = el('span', 'cm-num');
  if (st.added) tot.append(el('span', 'add', `+${st.added}`));
  if (st.deleted) tot.append(el('span', 'del', `-${st.deleted}`));
  if (tot.childNodes.length) meta.append(tot);
  head.append(meta);
  box.append(head);

  const files = Array.isArray(c.files) ? c.files : [];
  if (!files.length) {
    box.append(el('div', 'empty', T('无文本差异')));
    return;
  }

  const totalLines = files.reduce((s, f) => s + (f.diff ? f.diff.split('\n').length : 0), 0);
  const defaultOpen = files.length <= 8 && totalLines <= 400;
  const diffEls = [];

  // 改动文件目录：点击跳到对应差异并展开
  const fsec = el('div', 'cm-sec');
  fsec.append(el('h2', '', T('改动文件')), el('small', 'mute', T(`${files.length} 个文件`)));
  box.append(fsec);
  const flist = el('div', 'cm-files');
  files.forEach((f, idx) => {
    const row = el('button', 'cm-file');
    row.type = 'button';
    const badge = el('span', `cm-st ${f.status || 'M'}`, f.status || 'M');
    badge.translate = false;
    const label = pathLabel(f);
    const p = el('span', 'cm-path', label);
    p.translate = false;
    p.title = label;
    row.append(badge, p, statBadges(f));
    row.onclick = () => {
      const target = diffEls[idx];
      if (!target) return;
      target.open = true;
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    flist.append(row);
  });
  box.append(flist);

  // 代码差异区
  const dsec = el('div', 'cm-sec');
  dsec.append(el('h2', '', T('代码差异')));
  const acts = el('div', 'cm-sec-acts');
  const toggleBtn = el('button', 'gact', T(defaultOpen ? '折叠全部' : '展开全部'));
  toggleBtn.type = 'button';
  const syncToggle = () => {
    const allOpen = diffEls.length > 0 && diffEls.every(d => d.open);
    toggleBtn.textContent = T(allOpen ? '折叠全部' : '展开全部');
  };
  toggleBtn.onclick = () => {
    const next = !diffEls.every(d => d.open);
    for (const d of diffEls) d.open = next;
    syncToggle();
  };
  acts.append(toggleBtn);
  dsec.append(acts);
  box.append(dsec);

  const dwrap = el('div', 'cm-diffs');
  for (const f of files) {
    const det = el('details', 'cm-diff');
    if (defaultOpen) det.open = true;
    det.addEventListener('toggle', syncToggle);
    const sum = el('summary');
    const badge = el('span', `cm-st ${f.status || 'M'}`, f.status || 'M');
    badge.translate = false;
    const p = el('span', 'cm-path', pathLabel(f));
    p.translate = false;
    sum.append(badge, p, statBadges(f));
    det.append(sum, renderDiffBody(f));
    if (f.truncated) det.append(el('div', 'cm-note', T('差异过长，已截断显示')));
    diffEls.push(det);
    dwrap.append(det);
  }
  box.append(dwrap);

  if (c.truncated) box.append(el('div', 'cm-banner', T('差异过长，已截断显示')));
}

const hash = q.get('hash') || '';
if (!hash) {
  $('commit').replaceChildren(el('div', 'empty', T('找不到这条提交')));
} else {
  fetch(`/api/dev/commit?hash=${encodeURIComponent(hash)}`)
    .then(async res => {
      const j = await res.json().catch(() => null);
      if (!res.ok) return { error: j?.error || '找不到这条提交' };
      return j;
    }, () => ({ error: '没连上，稍后再试' }))
    .then(r => {
      if (r && !r.error) draw(r);
      else $('commit').replaceChildren(el('div', 'empty', T(r?.error || '找不到这条提交')));
    });
}
