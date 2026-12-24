// 对话页消息内网页链接（http/https）后的一键复制小按钮测试：AI Markdown/裸链/代码链与用户消息均生效、本机文件链接不加、中英文与手机端无溢出
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatPageServer, openBrowser } from './_browser.mjs';

const browser = await openBrowser();
test.after(() => browser?.close());

test('对话页网页链接一键复制：点击复制完整 URL、不破坏原链接、本机文件链接不加、适配中英文与手机竖屏', { skip: browser ? false : '这台机器没装 Playwright（装：node platform/bin/tools.mjs install playwright）' }, async () => {
  const items = [
    { k: 'me', text: '看看这个链接 https://example.com/from-user?x=1 谢谢', at: Date.now() - 2000 },
    {
      k: 'ai',
      text: [
        '这里有几个链接：',
        '- Markdown 链接：[示例文档](https://example.com/docs/guide?v=2)',
        '- 裸链接：https://example.org/plain',
        '- 代码链接：`https://example.net/code-link`',
        '- 本机文件：[demo.txt](file:///tmp/demo.txt)',
      ].join('\n'),
      at: Date.now() - 1000,
    },
  ];
  const srv = await chatPageServer(async (_req, res, p) => {
    const json = (body, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (p === '/api/chat/list') return json({ chats: [{ id: 'k', name: '链接测试' }] });
    if (p === '/term/api/open') return json({ kind: 'chat' });
    if (p === '/term/api/agent/stream') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ op: 'reset', items, phase: 'done', now: Date.now() })}\n\n`);
      return new Promise(() => {});
    }
  });

  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  try {
    await page.addInitScript(() => {
      window.__copied = [];
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async t => { window.__copied.push(t); } },
      });
    });

    // 1. 中文界面 + 手机竖屏
    await page.goto(`${srv.base}/term/chat?id=k&lang=zh`);
    await page.waitForSelector('.row.ai .copybtn.linkcopy');

    const info = await page.evaluate(() => {
      const btns = [...document.querySelectorAll('.copybtn.linkcopy')];
      const fileHas = !!document.querySelector('a.filelink + .copybtn.linkcopy');
      const overflow = document.documentElement.scrollWidth > window.innerWidth;
      const styles = btns.map(b => ({
        label: b.getAttribute('aria-label'),
        ws: getComputedStyle(b).whiteSpace,
        prevHref: b.previousElementSibling?.getAttribute('href'),
        prevTarget: b.previousElementSibling?.getAttribute('target'),
      }));
      return { count: btns.length, fileHas, overflow, styles };
    });

    assert.equal(info.count, 4, '用户裸链 + AI 三种网页链接共 4 个复制按钮');
    assert.equal(info.fileHas, false, '本机文件链接不加网页复制按钮');
    assert.equal(info.overflow, false, '手机 390px 竖屏不横向溢出');
    for (const s of info.styles) {
      assert.equal(s.label, '复制链接');
      assert.equal(s.ws, 'nowrap');
      assert.equal(s.prevTarget, '_blank');
    }

    // 逐个点击验证复制内容准确且进入已复制态
    const btns = page.locator('.copybtn.linkcopy');
    for (let i = 0; i < 4; i++) await btns.nth(i).click();
    await page.waitForFunction(() => window.__copied.length === 4);
    assert.deepEqual(await page.evaluate(() => window.__copied), [
      'https://example.com/from-user?x=1',
      'https://example.com/docs/guide?v=2',
      'https://example.org/plain',
      'https://example.net/code-link',
    ]);
    assert.equal(await btns.nth(1).getAttribute('data-copied'), '1');
    assert.equal(await btns.nth(1).getAttribute('aria-label'), '已复制');

    // 2. 英文界面验证提示文案与已复制态均为英文
    await page.goto(`${srv.base}/term/chat?id=k&lang=en`);
    await page.waitForSelector('.row.ai .copybtn.linkcopy');
    const firstAiBtn = page.locator('.row.ai .copybtn.linkcopy').first();
    assert.equal(await firstAiBtn.getAttribute('aria-label'), 'Copy link');
    assert.equal(await firstAiBtn.getAttribute('title'), 'Copy link');
    await firstAiBtn.click();
    await page.waitForFunction(() => document.querySelector('.row.ai .copybtn.linkcopy')?.getAttribute('data-copied') === '1');
    assert.equal(await firstAiBtn.getAttribute('aria-label'), 'Copied');
  } finally {
    await ctx.close();
    srv.close();
  }
});
