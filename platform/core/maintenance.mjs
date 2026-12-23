// 平台共用的维护任务，按各自周期执行并公开最近和下次运行时间。
export function createMaintenance({ tasks, now = Date.now, schedule = setTimeout, cancel = clearTimeout, onChange = () => {}, streak = () => null }) {
  const rows = tasks.map(task => ({ task, nextAt: 0, startedAt: 0, finishedAt: 0, running: false, error: '', result: null }));
  // 查版本这类断网就会失败的（offline）不报，别的连着几次不成就报
  const watch = new Map(tasks.filter(t => !t.offline).map(t => [t.id, streak(t)]));
  let enabled = false, timer;
  const view = () => ({
    enabled,
    tasks: rows.map(({ task, ...row }) => ({ id: task.id, name: task.name, interval: task.interval, ...row })),
  });
  function arm() {
    if (timer) cancel(timer);
    timer = null;
    if (!enabled) return;
    const times = rows.filter(row => !row.running).map(row => row.nextAt);
    if (times.length) {
      timer = schedule(tick, Math.max(0, Math.min(...times) - now()));
      timer?.unref?.();
    }
  }
  async function run(row, at) {
    Object.assign(row, { startedAt: at, nextAt: at + row.task.interval, running: true, error: '' });
    onChange();
    try { row.result = await row.task.run() || null; watch.get(row.task.id)?.ok(); }
    catch (e) {
      row.result = null;
      row.error = String(e?.message || e).slice(0, 200);
      console.error(`维护服务 · ${row.task.name}：${row.error}`);
      watch.get(row.task.id)?.fail(e);
    } finally {
      row.running = false;
      row.finishedAt = now();
      onChange();
      arm();
    }
  }
  function tick() {
    if (!enabled) return;
    const at = now();
    for (const row of rows) if (!row.running && row.nextAt <= at) void run(row, at);
    arm();
  }
  return {
    view,
    start(delays = {}, last = {}) {
      if (enabled) return;
      enabled = true;
      const at = now();
      for (const row of rows) {
        row.nextAt = at + (delays[row.task.id] ?? row.task.delay);
        row.finishedAt = last[row.task.id] || 0;
      }
      arm();
    },
    stop() { enabled = false; arm(); },
  };
}
