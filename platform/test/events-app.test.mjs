// 「重启猫窝」的事件只发给本机的桌面外壳：UA 带 CatboxApp、走本机那个口；配对设备经 4502 进来的、普通浏览器都不算
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createEvents } from '../core/events.mjs';

const conn = (events, ua, remote) => {
  const req = Object.assign(new EventEmitter(), { method: 'GET', headers: { 'user-agent': ua } });
  const res = { got: '', writeHead() {}, write(s) { this.got += s; } };
  events.handle({ req, res, url: new URL('http://x/api/events'), remote });
  return res;
};

test('重启猫窝只发给本机桌面外壳', () => {
  const events = createEvents();
  const local = conn(events, 'Mozilla/5.0 Chrome CatboxApp', false);
  const paired = conn(events, 'Mozilla/5.0 Chrome CatboxApp', true);
  const plain = conn(events, 'Mozilla/5.0 Chrome', false);
  assert.equal(events.emitApp('relaunch'), 1);
  assert.match(local.got, /event: relaunch/);
  assert.doesNotMatch(paired.got, /relaunch/, '配对设备经 4502 进来的不算');
  assert.doesNotMatch(plain.got, /relaunch/, '普通浏览器不算');
  const none = createEvents();
  conn(none, 'Mozilla/5.0 Chrome', false);
  assert.equal(none.emitApp('relaunch'), 0, '电脑上没开 App：一个都没发到');
});
