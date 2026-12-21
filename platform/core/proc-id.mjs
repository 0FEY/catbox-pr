// 登记过的进程号还是不是当初那个进程：进程号会被系统复用，按号收之前先核对，免得收错别的程序。
// 认的办法：进程还在，而且是在登记（at）之前、或登记后一分钟内起的。登记以后才起的，是别的程序拿到了这个号。
// 没有登记时间的旧登记不认（宁可不收，收工时还会按服务端口再收一遍）。
import { alive, etimeMs as etimeOf, startedAt } from '../lib/os.mjs';

export const SLACK_MS = 60e3;
export function sameProc(entry, { alive, startedAt }) {
  const pid = Number(entry?.pid) || 0, at = Number(entry?.at) || 0;
  if (!(pid > 1) || !at || !alive(pid)) return false;
  const born = startedAt(pid);
  return !born || born <= at + SLACK_MS;
}
// 拿一份进程表（processRows）核对，不用一个个去问；表是空的（没拿到：总有自己这个进程）就一个个去问
export const rowsCheck = (rows, now = Date.now()) => {
  if (!rows?.length) return { alive, startedAt: pid => startedAt(pid, now) };
  const by = new Map(rows.map(r => [r.pid, r]));
  return { alive: pid => by.has(pid), startedAt: pid => { const r = by.get(pid); const e = r ? etimeOf(r.etime) : -1; return e < 0 ? 0 : now - e; } };
};
