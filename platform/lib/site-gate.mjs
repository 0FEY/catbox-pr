// 外面的口（4502）按需开：有配过对的设备、开着网页版、或有没过期的配对码时才监听，都没有就关掉，局域网里扫不到它。
// need()：现在要不要开；sync() 在设备、网页版、配对码变了时调，另外每分钟兜底调一次（配对码过期）。
export function createSiteGate({ server, port, host = '0.0.0.0', need, log = console.error, watch = null }) {
  let chain = Promise.resolve();
  const open = () => new Promise(resolve => {
    const done = e => { server.off('listening', ok); if (e) { log(`外面的口开不了：${e.message}`); watch?.fail(e); } resolve(); };
    const ok = () => { server.off('error', done); watch?.ok(); resolve(); };
    server.once('error', done).once('listening', ok);
    server.listen(port, host);
  });
  const shut = () => new Promise(resolve => { server.close(() => resolve()); server.closeIdleConnections?.(); });
  const sync = () => (chain = chain.then(async () => {
    const want = await Promise.resolve().then(need).catch(() => true);
    if (want && !server.listening) await open();
    else if (!want && server.listening) await shut();
    return server.listening;
  }));
  return { sync, get open() { return server.listening; } };
}
