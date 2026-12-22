// 脚本拿独享资源的锁（平台 core/locks.mjs）：withLock(名字或名字数组, 在干什么, 要做的事)。
// 同时要多个资源时一次全传，原子全拿或全不拿防死锁；有人占着就排队等，拿到了做完再放。连不上 CatBox（脱离平台单独跑）就不排队直接做。
// 哪段对话：环境变量 CATBOX_EDIT_ID；平台地址 CATBOX_API（默认本机 CATBOX_PORT 端口，没设是 4500）。
export async function withLock(nameOrNames, what, job, { api = (process.env.CATBOX_API || `http://127.0.0.1:${process.env.CATBOX_PORT || 4500}`).replace(/\/$/, ''), chat = process.env.CATBOX_EDIT_ID || '', pid = process.pid, say = m => console.error(m), fetchImpl = fetch } = {}) {
  const names = (Array.isArray(nameOrNames) ? nameOrNames : String(nameOrNames || '').split(',')).map(s => String(s || '').trim()).filter(Boolean);
  const label = names.join(', ');
  const call = async (p, b) => {
    let r;
    try { r = await fetchImpl(`${api}${p}`, { method: 'POST', headers: { 'X-Catbox': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); } catch { return null; }
    if (!r) return null;
    if (r.status === 400) {
      const err = await r.json().catch(() => null);
      throw new Error(err?.error || '申请资源锁失败');
    }
    return r.ok ? r.json().catch(() => null) : null;
  };
  let st = await call('/api/locks/take', { names, chat, what, pid, wait: 25000 });
  if (!st) return job();   // 没有平台：没人跟它抢
  let told = '';
  while (!st.ok) {
    const who = st.holder ? `${st.holder.chat || '别的进程'}${st.holder.what ? ` 在${st.holder.what}` : ''}` : '';
    const line = `等「${label}」：${who || '前面还有人'}${st.ahead > 1 ? `，前面还有 ${st.ahead - 1} 个在等` : ''}`;
    if (line !== told) { say(line); told = line; }
    const next = await call('/api/locks/take', { names, chat, what, pid, ticket: st.ticket, wait: 25000 });
    if (!next) return job();   // 平台中途没了：锁也跟着没了
    st = next;
  }
  try { return await job(); } finally { await call('/api/locks/give', { names, ticket: st.ticket }).catch(() => {}); }
}
