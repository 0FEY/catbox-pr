// 两个转发（对话服务 term-proxy.mjs、项目服务 svc-proxy.mjs）共用的收尾：上游的回话怎么交给对方，两头哪边先断怎么办。

// 上游的回话转给对方。上游半路断了（进程崩了、被停）不会有正常的结尾：把对方也断开，页面的 EventSource 才会重连、下载才会报错，不一直挂着
export function relayBody(from, res) {
  from.pipe(res);
  onCut(from, () => res.destroy());
}
// 上游没说完就断了
export function onCut(from, cut) {
  let told = false;
  const once = () => { if (!told && !from.complete) { told = true; cut(); } };
  from.on('error', once);
  from.on('close', once);
}
// 对方的请求体转给上游，对方走了就断开上游。
// 上游先回了话（拒收、出错）而对方还在发：上游已经断开，没人读的话对方会一直卡在半路。接着读掉一小会儿让它收到回话，还没发完就断开
export function relayRequest(req, res, up) {
  req.pipe(up);
  res.on('close', () => {
    up.destroy();
    if (req.complete !== false) return;
    req.unpipe(up); req.resume();
    setTimeout(() => { if (!req.complete) req.destroy(); }, 1000).unref();
  });
}
