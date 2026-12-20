// 外壳右键菜单：图片能复制、存到本地，链接能复制地址，选中的字能复制，输入框能剪切粘贴
import test from 'node:test';
import assert from 'node:assert/strict';
import { attachContextMenu, contextItems } from '../app/context-menu.mjs';

const ids = list => list.map(x => x.id || '-');

test('右键菜单：图片、链接、选中的字、输入框各给对应的几项，什么都不是就不弹', () => {
  assert.deepEqual(ids(contextItems({ mediaType: 'image', srcURL: 'http://127.0.0.1:4500/raw/x/a.png' })), ['copyImage', 'saveImage', 'copyImageUrl']);
  assert.deepEqual(ids(contextItems({ mediaType: 'image', srcURL: 'data:image/png;base64,AAAA' })), ['copyImage', 'saveImage'], '内嵌的图不给复制地址');
  assert.deepEqual(ids(contextItems({ mediaType: 'image', srcURL: 'http://h/a.png', linkURL: 'https://example.com/' })), ['copyImage', 'saveImage', 'copyImageUrl', '-', 'copyLink'], '图片带链接');
  assert.deepEqual(ids(contextItems({ selectionText: '一段字' })), ['copy']);
  assert.deepEqual(contextItems({ isEditable: true, editFlags: { canCut: false, canCopy: false, canPaste: true } }).map(x => [x.id, x.enabled !== false]), [['cut', false], ['copy', false], ['paste', true], ['selectAll', true]]);
  assert.deepEqual(contextItems({ mediaType: 'none', selectionText: '  ' }), []);
  assert.deepEqual(contextItems({ linkURL: 'javascript:alert(1)' }), [], '不是网页链接不给复制');
  assert.equal(contextItems({ mediaType: 'image', srcURL: 'http://h/a.png' }, 'en')[1].label, 'Save Image As…');
});

test('右键菜单接到窗口上：点「复制图片」「图片存储为…」调对应的方法；语言跟页面走', async () => {
  const calls = [], handlers = {};
  const wc = { on: (ev, fn) => { handlers[ev] = fn; }, executeJavaScript: async () => 'en', copyImageAt: (x, y) => calls.push(['copyImageAt', x, y]), downloadURL: u => calls.push(['downloadURL', u]) };
  let built;
  const Menu = { buildFromTemplate: t => { built = t; return { popup: () => calls.push(['popup']) }; } };
  attachContextMenu(wc, { Menu, clipboard: { writeText: t => calls.push(['writeText', t]) } });
  await handlers['context-menu']({}, { mediaType: 'image', srcURL: 'http://h/a.png', x: 3, y: 4 });
  assert.deepEqual(built.map(x => x.label), ['Copy Image', 'Save Image As…', 'Copy Image Address']);
  for (const x of built) x.click();
  assert.deepEqual(calls, [['popup'], ['copyImageAt', 3, 4], ['downloadURL', 'http://h/a.png'], ['writeText', 'http://h/a.png']]);
  built = null; await handlers['context-menu']({}, {});
  assert.equal(built, null, '没什么可做的不弹');
});
