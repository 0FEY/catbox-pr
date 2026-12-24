// 猫窝隐藏模式端到端测试：不备份（.catbox-nobackup + 快照计划跳过）、下级自动继承、归档立刻彻底删除不进回收站、左栏一键显隐与搜索隔离
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCatbox } from '../server.mjs';
import { chatDirs, NO_BACKUP_MARK, sizeOf } from '../core/snapshot-plan.mjs';
import { openBrowser } from './_browser.mjs';

const plat = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const browser = await openBrowser();
test.after(() => browser?.close());

test('隐藏模式：不备份标记、下级继承、跳过快照统计，归档时立刻彻底删除且不留归档记录', async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-hidden-core-'));
  const home = path.join(top, 'home');
  const chats = path.join(top, 'chats');
  await mkdir(home, { recursive: true });
  await mkdir(chats, { recursive: true });
  await writeFile(path.join(home, 'roots.json'), '[]');

  const box = createCatbox({ home, selfDir: plat, chatsDir: chats, catboxDir: path.join(chats, '猫窝'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}`;
  try {
    // 1. 新建隐藏顶层对话
    const addRes = await fetch(`${base}/api/tree/add`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Catbox': '1' },
      body: JSON.stringify({ name: '私密箱', hidden: true }),
    }).then(r => r.json());
    assert.ok(addRes.id, '拿到新建隐藏对话编号');

    const rootNode = await box.tree.find(addRes.id);
    assert.equal(rootNode.hidden, true, '节点标为隐藏');
    assert.equal(existsSync(path.join(rootNode.dir, NO_BACKUP_MARK)), true, '目录根自动写入 .catbox-nobackup');

    // 2. 下级对话自动继承隐藏模式
    const childRes = await fetch(`${base}/api/tree/add`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Catbox': '1' },
      body: JSON.stringify({ parent: addRes.id, name: '子私密' }),
    }).then(r => r.json());
    const childNode = await box.tree.find(childRes.id);
    assert.equal(childNode.hidden, true, '下级对话自动继承隐藏模式');
    assert.equal(existsSync(path.join(childNode.dir, NO_BACKUP_MARK)), true, '下级目录同样写入 .catbox-nobackup');

    // 3. 快照计划（chatDirs、sizeOf）跳过隐藏目录
    await writeFile(path.join(rootNode.dir, 'secret.txt'), 'x'.repeat(2048));
    assert.equal(chatDirs(chats).includes(rootNode.dir), false, 'chatDirs 跳过隐藏对话目录');
    assert.equal(await sizeOf(rootNode.dir), 0, 'sizeOf 不把隐藏对话算进本地备份大小');

    // 模拟本机上传附件残留，验证删除时一并抹除
    const upDir = path.join(home, 'uploads', addRes.id);
    await mkdir(upDir, { recursive: true });
    await writeFile(path.join(upDir, 'a.png'), 'png');

    // 4. 归档（remove）隐藏对话 -> 立刻彻底删除，不进归档回收站
    const rmRes = await fetch(`${base}/api/tree/remove`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Catbox': '1' },
      body: JSON.stringify({ id: addRes.id }),
    }).then(r => r.json());
    assert.equal(rmRes.purged, true, '返回 purged=true 表示立刻彻底删除');
    assert.equal(existsSync(rootNode.dir), false, '对话目录已立刻永久删除');
    assert.equal(existsSync(upDir), false, '本机上传附件目录已同步抹除');

    const trash = await fetch(`${base}/api/trash`).then(r => r.json());
    assert.equal((trash.items || []).length, 0, '归档列表不留任何记录');
  } finally {
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('隐藏模式 UI：新建勾选、左栏隐私锁、一键藏起与搜索隔离、彻底删除并清本地缓存', { skip: browser ? false : '这台机器没装 Playwright' }, async () => {
  const top = await mkdtemp(path.join(tmpdir(), 'catbox-hidden-ui-'));
  const home = path.join(top, 'home');
  const chats = path.join(top, 'chats');
  await mkdir(home, { recursive: true });
  await mkdir(chats, { recursive: true });
  await writeFile(path.join(home, 'roots.json'), '[]');

  const box = createCatbox({ home, selfDir: plat, chatsDir: chats, catboxDir: path.join(chats, '猫窝'), agentOptions: { models: async () => ({}) } });
  await new Promise(r => box.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${box.server.address().port}`;
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    await page.goto(`${base}/?lang=zh`);
    await page.waitForSelector('button.addroot');
    assert.equal(await page.isVisible('#toggle-hidden'), false, '没有隐藏对话时不显示藏起按钮');

    // 1. 新建勾选隐藏模式
    await page.click('button.addroot');
    await page.waitForSelector('#ask[open] #ask-yes:not([disabled])', { timeout: 6000 });
    await page.fill('#ask-name', '私密草稿');
    await page.check('#ask-hidden');
    await page.click('#ask-yes');

    await page.waitForSelector('.node.is-hidden .hlock', { timeout: 6000 });
    const hidId = await page.locator('.node.is-hidden').getAttribute('data-id');
    assert.ok(hidId, '拿到隐藏对话编号');
    assert.equal(await page.isVisible('#toggle-hidden'), true, '有隐藏对话后左栏底部出现一键显隐按钮');

    // 写入假本地草稿缓存，稍后验证彻底删除时被清掉
    await page.evaluate(id => { localStorage.setItem(`catbox-draft:${id}`, JSON.stringify({ text: 'secret' })); }, hidId);

    // 2. 一键藏起：左栏和搜索结果里完全消失，且自动切回猫窝
    await page.click('#toggle-hidden');
    await page.waitForFunction(id => !document.querySelector(`.node[data-id="${id}"]`), hidId);
    await page.fill('#treeq', '私密草稿');
    await page.waitForSelector('.noresult');
    await page.fill('#treeq', '');

    // 3. 再点显示隐藏 -> 回来
    await page.click('#toggle-hidden');
    await page.waitForSelector(`.node[data-id="${hidId}"]`);

    // 4. 右键菜单显示「彻底删除」-> 确认后立刻永久删除并清掉本地草稿
    await page.click(`.node[data-id="${hidId}"] button.name`, { button: 'right' });
    await page.waitForSelector('#menu:not([hidden])');
    assert.equal(await page.textContent('#drop'), '彻底删除');
    await page.click('#drop');
    await page.waitForSelector('#notice[open]');
    assert.match(await page.textContent('#notice-msg'), /彻底删除「私密草稿」/);
    await page.click('#notice-yes');
    await page.waitForFunction(id => !document.querySelector(`.node[data-id="${id}"]`), hidId);
    assert.equal(await page.evaluate(id => localStorage.getItem(`catbox-draft:${id}`), hidId), null, '本机 localStorage 草稿已彻底清掉');
  } finally {
    await page.close();
    box.server.closeAllConnections?.(); box.server.close();
    await rm(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
