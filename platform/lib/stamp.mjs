// 进程日志逐行带上时间：主服务、对话服务的 stdout/stderr 直接写进 runtime/logs/*.log，没时间的话「开发 › 日志」只能拿文件修改时间顶上，旧记录会全挤到同一刻
const STAMPED = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;
export function stampConsole(target = console) {
  for (const k of ['log', 'info', 'warn', 'error']) {
    const raw = target[k].bind(target);
    target[k] = (first, ...rest) => (typeof first === 'string' && STAMPED.test(first) ? raw(first, ...rest) : raw(new Date().toISOString(), first, ...rest));
  }
}
