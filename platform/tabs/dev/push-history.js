import { pushSummary } from './summary.js';

const list = document.getElementById('push-runs');
const more = document.getElementById('push-more');
const plan = document.getElementById('push-plan');
const T = s => window.catboxT?.(s) || s;
const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text ?? '' });
const date = new Intl.DateTimeFormat(document.documentElement.lang, {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
new BroadcastChannel('catbox-theme').onmessage = () => { document.getElementById('theme').href = `/theme.css?t=${Date.now()}`; };

function inPopup(link, title) {
  link.addEventListener('click', e => {
    if (window.parent === window || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const url = new URL(link.href);
    window.parent.postMessage({ catbox: 'popup', title, url: url.pathname + url.search }, '*');
  });
}
inPopup(plan, `${T('推送')} · ${T('测些什么')}`);

function runRow(run) {
  const row = el('a', 'row push-history-row');
  const time = date.format(run.at);
  row.href = `run.html?tier=push&at=${encodeURIComponent(run.at)}`;
  const seconds = Math.round(run.durationMs / 1000);
  const duration = seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  const result = run.ok ? `${run.pass} ${T('通过')}` : `${run.fail} ${T('失败')}`;
  const meta = el('span', 'push-history-meta');
  if (run.partial) meta.append(el('span', 'tag', T('只跑了一部分')));
  meta.append(el('span', 'mute', duration), el('span', `tag ${run.ok ? 'ok' : 'bad'}`, result));
  row.append(el('time', '', time), meta);
  inPopup(row, `${T('推送')} · ${time}`);
  return row;
}

let cursor;
const observer = new IntersectionObserver(entries => {
  if (entries.some(entry => entry.isIntersecting)) void load();
}, { rootMargin: '160px' });
async function load() {
  observer.unobserve(more);
  more.replaceChildren(el('div', 'cb-loading'));
  const url = '/api/dev/push-history' + (cursor ? `?before=${cursor}` : '');
  const data = await fetch(url).then(r => r.ok ? r.json() : null).catch(() => null);
  if (!Array.isArray(data?.runs)) {
    const retry = el('button', 'btn sm', T('重试'));
    retry.type = 'button';
    retry.onclick = load;
    more.replaceChildren(el('div', 'empty offline', T('没连上，稍后再试')));
    more.firstChild.append(' ', retry);
    return;
  }
  if (!cursor && !data.runs.length) more.replaceChildren(el('div', 'empty', T('还没有推送记录')));
  else more.replaceChildren();
  if (data.overview) document.getElementById('push-overview').replaceChildren(pushSummary(data.overview));
  list.append(...data.runs.map(runRow));
  cursor = data.next;
  if (cursor) observer.observe(more);
}
void load();
