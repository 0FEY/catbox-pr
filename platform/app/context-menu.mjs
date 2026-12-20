// 右键菜单：Electron 默认没有，页面（含右栏各页的 iframe）里右键要能复制、存图。
// 页面自己处理了右键（preventDefault，比如左栏对话的菜单）就不会走到这里。
// contextItems 只按右键的位置给出要哪几项（不碰 Electron，好测）；attachContextMenu 把它接到窗口上。

const WORDS = {
  zh: { copyImage: '复制图片', saveImage: '图片存储为…', copyImageUrl: '复制图片地址', copyLink: '复制链接', cut: '剪切', copy: '复制', paste: '粘贴', selectAll: '全选' },
  en: { copyImage: 'Copy Image', saveImage: 'Save Image As…', copyImageUrl: 'Copy Image Address', copyLink: 'Copy Link', cut: 'Cut', copy: 'Copy', paste: 'Paste', selectAll: 'Select All' },
};

// params：Electron context-menu 事件的参数。返回 [{ id, label } | { type: 'separator' }]，空数组就不弹
export function contextItems(params = {}, lang = 'zh') {
  const w = WORDS[lang] || WORDS.zh, groups = [];
  const src = String(params.srcURL || '');
  if (params.mediaType === 'image' && src) {
    groups.push([{ id: 'copyImage', label: w.copyImage }, { id: 'saveImage', label: w.saveImage }, ...(/^https?:/.test(src) ? [{ id: 'copyImageUrl', label: w.copyImageUrl }] : [])]);
  }
  if (/^(https?|mailto):/.test(String(params.linkURL || ''))) groups.push([{ id: 'copyLink', label: w.copyLink }]);
  const f = params.editFlags || {};
  if (params.isEditable) groups.push([{ id: 'cut', label: w.cut, enabled: !!f.canCut }, { id: 'copy', label: w.copy, enabled: !!f.canCopy }, { id: 'paste', label: w.paste, enabled: !!f.canPaste }, { id: 'selectAll', label: w.selectAll }]);
  else if (String(params.selectionText || '').trim()) groups.push([{ id: 'copy', label: w.copy }]);
  return groups.flatMap((g, i) => (i ? [{ type: 'separator' }, ...g] : g));
}

// wc：窗口的 webContents；Menu、clipboard 从 electron 传进来。菜单语言跟外壳页面的界面语言走（i18n.js 写在 <html lang>），读不到按中文
export function attachContextMenu(wc, { Menu, clipboard }) {
  wc.on('context-menu', async (_, params) => {
    const lang = /^en/i.test(await wc.executeJavaScript('document.documentElement.lang').catch(() => '')) ? 'en' : 'zh';
    const items = contextItems(params, lang);
    if (!items.length) return;
    const act = {
      copyImage: () => wc.copyImageAt(params.x, params.y),
      // 没给保存位置时 Electron 弹系统的「存储为」对话框
      saveImage: () => wc.downloadURL(params.srcURL),
      copyImageUrl: () => clipboard.writeText(params.srcURL),
      copyLink: () => clipboard.writeText(params.linkURL),
      cut: () => wc.cut(), copy: () => wc.copy(), paste: () => wc.paste(), selectAll: () => wc.selectAll(),
    };
    Menu.buildFromTemplate(items.map(x => (x.type ? x : { label: x.label, enabled: x.enabled !== false, click: act[x.id] }))).popup();
  });
}
