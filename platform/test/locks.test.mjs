// 独享资源的锁（core/locks.mjs）：先来先轮、放了轮下一个、占着的进程没了自动放、排队的不来问了去掉、在等的对话算后台忙；
// 脚本用的 withLock 排队等、做完放，连不上平台直接做
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLocks } from '../core/locks.mjs';
import { lockResources, parseAdb } from '../core/lock-resources.mjs';
import { withLock } from '../lib/lock-client.mjs';
import { busyInBackground, waitingOf } from '../core/waiting.mjs';

// 可控的时钟和定时：不真等
function fake() {
  let t = 1000, ticks = [];
  return { now: () => t, add: ms => { t += ms; }, every: fn => { ticks.push(fn); return { unref() {} }; }, stop: () => { ticks = []; }, later: () => 0, cancel: () => {}, tick: () => ticks.forEach(f => f()) };
}

test('锁：第一个拿到，后来的排队并知道谁占着、前面几个；放了轮到下一个；强制放开也轮', async () => {
  const c = fake(), dead = new Set();
  const locks = createLocks({ alive: pid => !dead.has(pid), now: c.now, every: c.every, stop: c.stop, later: c.later, cancel: c.cancel });
  const a = await locks.take({ name: 'windows', chat: 'a', what: '换装', pid: 1 });
  assert.equal(a.ok, true);
  const b = await locks.take({ name: 'windows', chat: 'b', what: '跑测试', pid: 2 });
  const d = await locks.take({ name: 'windows', chat: 'd', pid: 3 });
  assert.deepEqual([b.ok, b.ahead, b.holder.chat, b.holder.what, d.ahead], [false, 1, 'a', '换装', 2]);
  assert.deepEqual(locks.waits().map(w => w.chat), ['b', 'd'], '在等的对话');
  locks.give({ name: 'windows', ticket: a.ticket });
  assert.equal((await locks.take({ name: 'windows', chat: 'b', pid: 2, ticket: b.ticket })).ok, true, '放了轮到下一个');
  locks.give({ name: 'windows', force: true });
  assert.equal((await locks.take({ name: 'windows', chat: 'd', pid: 3, ticket: d.ticket })).ok, true, '强制放开也轮到下一个');
  locks.close();
});

test('锁：占着的进程没了自动放；排队的进程没了、或隔太久没再来问，从队里去掉', async () => {
  const c = fake(), dead = new Set();
  const locks = createLocks({ alive: pid => !dead.has(pid), now: c.now, every: c.every, stop: c.stop, later: c.later, cancel: c.cancel, staleMs: 60e3 });
  await locks.take({ name: 'adb:x', chat: 'a', pid: 1 });
  const b = await locks.take({ name: 'adb:x', chat: 'b', pid: 2 });
  const d = await locks.take({ name: 'adb:x', chat: 'd', pid: 3 });
  dead.add(1); dead.add(2);
  c.tick();
  assert.deepEqual(locks.list()[0].holder.chat, 'd', '占着的和排第一的进程都没了：轮到 d');
  const e = await locks.take({ name: 'adb:x', chat: 'e', pid: 4 });
  c.add(61e3); c.tick();
  assert.equal(locks.list()[0].queue.length, 0, 'e 一分钟没再来问：去掉');
  assert.equal(e.ok, false); assert.ok(b && d);
  dead.add(3); c.tick();
  assert.deepEqual(locks.list(), [], '都没了：锁也没了');
  locks.close();
});

test('锁：等着拿的请求在别人放锁那一刻就拿到，不用等到下一次来问', async () => {
  const c = fake();
  const locks = createLocks({ alive: () => true, now: c.now, every: c.every, stop: c.stop, later: c.later, cancel: c.cancel });
  const a = await locks.take({ name: 'windows', chat: 'a', pid: 1 });
  const pending = locks.take({ name: 'windows', chat: 'b', pid: 2, wait: 25000 });
  locks.give({ name: 'windows', ticket: a.ticket });
  assert.equal((await pending).ok, true);
  locks.close();
});

test('锁：排队会通知资源页，只读查询不抢先授锁，清扫后唤醒等待请求', async () => {
  const c = fake(), dead = new Set();
  let changes = 0, cancelWait;
  const locks = createLocks({ ...c, alive: pid => !dead.has(pid), onChange: () => changes++, later: fn => { cancelWait = fn; } });
  try {
    await locks.take({ name: 'windows', chat: 'a', pid: 1 });
    const pending = locks.take({ name: 'windows', chat: 'b', pid: 2, wait: 25000 });
    const queued = changes;
    dead.add(1);
    const holderBeforeTick = locks.list()[0].holder.chat;
    const waitingBeforeTick = locks.waits().map(e => e.chat);
    c.tick();
    const afterTick = changes;
    cancelWait();
    assert.equal(queued, 2);
    assert.equal(holderBeforeTick, 'a');
    assert.deepEqual(waitingBeforeTick, ['b']);
    assert.equal(afterTick, 3);
    assert.equal((await pending).ok, true);
  } finally { locks.close(); }
});

test('在等资源的对话：左栏算后台忙，任务里列出等的是谁占着的哪个资源', () => {
  const waits = [{ chat: 'b', name: 'windows', holder: { chat: 'a', what: '换装' } }];
  assert.ok(busyInBackground([], [], {}, waits).has('b'));
  assert.deepEqual(waitingOf([], [], 'b', {}, waits), [{ kind: 'lock', name: 'windows', task: 'a 在换装', chat: 'a' }]);
  assert.deepEqual(waitingOf([], [], 'a', {}, waits), []);
});

test('withLock：有人占着就排队、说一声谁占着，轮到了做、做完放；连不上平台直接做', async () => {
  const c = fake();
  const locks = createLocks({ alive: () => true, now: c.now, every: c.every, stop: c.stop, later: c.later, cancel: c.cancel });
  const fetchImpl = async (url, { body }) => {
    // 不挂着等：立即回「还没轮到」，排队的提示和接着问的那一轮由测试一步步走
    const b = JSON.parse(body), r = url.endsWith('/take') ? await locks.take({ ...b, wait: 0 }) : locks.give(b);
    return { ok: true, json: async () => r };
  };
  const first = await locks.take({ name: 'windows', chat: 'a', what: '换装', pid: 1 });
  const said = [], order = [];
  const job = withLock('windows', '跑测试', async () => { order.push('做'); return 7; }, { fetchImpl, chat: 'b', say: m => { said.push(m); if (said.length === 1) locks.give({ name: 'windows', ticket: first.ticket }); } });
  assert.equal(await job, 7);
  assert.deepEqual(order, ['做']);
  assert.match(said[0], /等「windows」：a 在换装/);
  assert.deepEqual(locks.list(), [], '做完放了');
  assert.equal(await withLock('windows', 'x', async () => 'ran', { fetchImpl: async () => { throw new Error('连不上'); } }), 'ran');
  locks.close();
});

test('资源列表：默认含本机主浏览器 chrome，adb 连着的手机按型号、模拟器按编号，没授权或离线的不列', async () => {
  const out = parseAdb('List of devices attached\nABC123  device usb:1 product:x model:Pixel_7_Pro device:y\nemulator-5554  device product:sdk\nZZZ  unauthorized usb:2\n');
  assert.deepEqual(out, [
    { name: 'adb:ABC123', label: 'Pixel 7 Pro', kind: 'phone' },
    { name: 'adb:emulator-5554', label: '模拟器 5554', kind: 'emulator' },
  ]);
  const res = await lockResources({ home: '/nonexistent-catbox-home', adb: async () => out });
  assert.deepEqual(res[0], { name: 'chrome', label: '主浏览器', note: 'Chrome', kind: 'browser' });
  assert.equal(res.length, 3);
});

test('多资源锁防死锁：全有或全无（申请不到全不锁），并发交叉顺序不死锁，放锁整票释放', async () => {
  const c = fake();
  const locks = createLocks({ alive: () => true, now: c.now, every: c.every, stop: c.stop, later: c.later, cancel: c.cancel });
  // B 被占用、A 空闲
  const holdB = await locks.take({ name: 'B', chat: 'h', what: '占着B', pid: 1 });
  assert.equal(holdB.ok, true);
  // 申请 [A, B]：因 B 被占，必须一个都不锁（A 仍空闲）
  const wantAB = await locks.take({ names: ['A', 'B'], chat: 'ab', what: '要AB', pid: 2 });
  assert.equal(wantAB.ok, false);
  assert.equal(locks.list().find(x => x.name === 'A')?.holder, null, '申请不到 AB 时绝不锁住空闲的 A');
  // 别人此时可以立刻拿到空闲的 A
  const holdA = await locks.take({ name: 'A', chat: 'onlyA', what: '单用A', pid: 3 });
  assert.equal(holdA.ok, true, '未被锁住的 A 可被别人立刻拿到');
  // 先放 B：A 仍被占着，ab 还是拿不到（仍不锁 B）
  locks.give({ ticket: holdB.ticket });
  assert.equal(locks.list().find(x => x.name === 'B')?.holder, null, '只放了 B 而 A 仍被占时，不锁 B');
  // 再放 A：A 和 B 同时空闲，ab 立刻一次性原子拿到两把锁
  locks.give({ ticket: holdA.ticket });
  const gotAB = await locks.take({ names: ['A', 'B'], chat: 'ab', pid: 2, ticket: wantAB.ticket });
  assert.equal(gotAB.ok, true);
  assert.deepEqual(gotAB.names, ['A', 'B']);
  // 另一方以相反顺序 [B, A] 申请：排队等，不死锁；ab 放锁后立刻拿到两把锁
  const pendingBA = locks.take({ names: ['B', 'A'], chat: 'ba', pid: 4, wait: 25000 });
  locks.give({ ticket: gotAB.ticket });
  const gotBA = await pendingBA;
  assert.equal(gotBA.ok, true);
  assert.deepEqual(gotBA.names, ['A', 'B']);
  // 强制放开其中一个资源时，同一票持有的全部资源一并放开
  locks.give({ name: 'A', force: true });
  assert.deepEqual(locks.list(), [], '强制放开整票释放');
  locks.close();
});

test('多资源锁防死锁：同一进程已持锁再申请其他锁时直接拒绝', async () => {
  const c = fake();
  const locks = createLocks({ alive: () => true, now: c.now, every: c.every, stop: c.stop, later: c.later, cancel: c.cancel });
  const holdA = await locks.take({ name: 'A', chat: 'a', pid: 10 });
  assert.equal(holdA.ok, true);
  await assert.rejects(
    () => locks.take({ name: 'B', chat: 'a', pid: 10 }),
    /已持有其他资源锁/,
    '禁止拿着 A 再申请 B',
  );
  // withLock 遇到 HTTP 400 拒绝时必须抛错，不能静默绕过锁执行
  const fetch400 = async (url, { body }) => {
    try {
      const b = JSON.parse(body), r = url.endsWith('/take') ? await locks.take({ ...b, wait: 0 }) : locks.give(b);
      return { ok: true, status: 200, json: async () => r };
    } catch (e) {
      return { ok: false, status: 400, json: async () => ({ error: e.message }) };
    }
  };
  await assert.rejects(
    () => withLock('B', '嵌套拿B', async () => 'bad', { fetchImpl: fetch400, chat: 'a', pid: 10 }),
    /已持有其他资源锁/,
  );
  locks.give({ ticket: holdA.ticket });
  locks.close();
});

test('withLock 多资源：一次传数组同时申请，全部拿到后执行并一并释放', async () => {
  const c = fake();
  const locks = createLocks({ alive: () => true, now: c.now, every: c.every, stop: c.stop, later: c.later, cancel: c.cancel });
  const fetchImpl = async (url, { body }) => {
    const b = JSON.parse(body), r = url.endsWith('/take') ? await locks.take({ ...b, wait: 0 }) : locks.give(b);
    return { ok: true, status: 200, json: async () => r };
  };
  const first = await locks.take({ name: 'chrome', chat: 'a', what: '发帖', pid: 1 });
  const said = [];
  const res = await withLock(['chrome', 'windows'], '联调', async () => {
    assert.deepEqual(locks.list().map(x => [x.name, x.holder.chat]).sort(), [['chrome', 'b'], ['windows', 'b']]);
    return 'ok';
  }, { fetchImpl, chat: 'b', pid: 2, say: m => { said.push(m); if (said.length === 1) locks.give({ ticket: first.ticket }); } });
  assert.equal(res, 'ok');
  assert.match(said[0], /等「chrome, windows」：a 在发帖/);
  assert.deepEqual(locks.list(), [], '做完两把锁一起放了');
  locks.close();
});
