// 归档（左栏底下「+ 新项目」右边的图标打开）：归档的项目和它的对话，能恢复、能马上从本地删；30 天后从本地删掉，留一条「只在备份里有」的记录。数据来自 /api/trash（core/recycle.mjs）
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
new BroadcastChannel('catbox-theme').onmessage = () => { $('theme').href = `/theme.css?t=${Date.now()}`; };
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Catbox': '1' }, body: JSON.stringify(body) }).catch(e => { throw e instanceof TypeError ? new Error('没连上，稍后再试') : e; }).then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || '没成功'); return j; });
// 归档前的确认框点过「不再提醒」后，在这里再打开（跟外壳一样记在这台设备的 localStorage）
const SKIP = 'catbox.skipArchiveConfirm';
const skipped = () => { try { return JSON.parse(localStorage.getItem(SKIP)) === true; } catch { return false; } };
$('askfirst').checked = !skipped();
$('askfirst').onchange = e => { try { if (e.target.checked) localStorage.removeItem(SKIP); else localStorage.setItem(SKIP, 'true'); } catch { /* 存不了就算了 */ } };
window.addEventListener('storage', e => { if (e.key === SKIP) $('askfirst').checked = !skipped(); });
const pad = n => String(n).padStart(2, '0');
const when = at => { const d = new Date(at); return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const left = until => Math.max(0, Math.ceil((until - Date.now()) / 86400e3));

async function draw(err = '') {
  const j = await fetch('/api/trash').then(r => (r.ok ? r.json() : null)).catch(() => null);
  const list = $('list');
  list.replaceChildren();
  if (err) list.append(el('p', 'err', err));
  if (!j) { list.append(el('div', 'empty', '没连上，稍后再试')); return; }
  if (!j.items?.length) { list.append(el('div', 'empty', '归档是空的')); return; }
  for (const it of j.items) {
    const row = el('div', 'item'), what = el('div', 'what'), acts = el('div', 'acts');
    const name = el('b', '', it.name); name.translate = false;
    const sub = it.count > 1 ? ` · 连同 ${it.count - 1} 个下级对话` : '';
    if (it.gone) {
      row.classList.add('gone');
      const from = el('small', 'from', it.from); from.translate = false;
      what.append(name, el('small', '', `${when(it.at)} 归档 · 本地已删除，只在备份里有${sub}`), from);
      const drop = el('button', 'danger', '移出列表'); drop.type = 'button';
      drop.onclick = async () => { drop.disabled = true; try { await post('/api/trash/purge', { tid: it.tid }); await draw(); } catch (e) { await draw(e.message); } };
      acts.append(drop);
      row.append(what, acts);
      list.append(row);
      continue;
    }
    what.append(name, el('small', '', `${when(it.at)} 归档 · 本地还留 ${left(it.until)} 天${sub}`));
    const back = el('button', 'main', '恢复到原处'); back.type = 'button';
    back.onclick = async () => { back.disabled = true; try { await post('/api/trash/restore', { tid: it.tid }); await draw(); } catch (e) { await draw(e.message); } };
    const gone = el('button', 'danger', '从本地删除'); gone.type = 'button';
    // 点两下才删：第一下变红问一句
    gone.onclick = async () => {
      if (!gone.classList.contains('sure')) { gone.classList.add('sure'); gone.textContent = '确认从本地删除'; setTimeout(() => { gone.classList.remove('sure'); gone.textContent = '从本地删除'; }, 4000); return; }
      gone.disabled = true; try { await post('/api/trash/purge', { tid: it.tid }); await draw(); } catch (e) { await draw(e.message); }
    };
    acts.append(back, gone);
    row.append(what, acts);
    list.append(row);
  }
}
draw();
