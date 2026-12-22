import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCatbox } from '../server.mjs';
import { chatPageServer, openBrowser } from './_browser.mjs';

const plat = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const browser = await openBrowser();
test.after(() => browser?.close());

test('跨对话切换厂商时，最近确认的模型排首位并带上强度', { skip: !browser }, async () => {
  const home = await mkdtemp(path.join(tmpdir(), 'catbox-agent-defaults-'));
  const roots = ['alpha', 'beta'].map(id => ({ id, dir: path.join(home, id) }));
  let ui, box, page;
  try {
    for (const { id, dir } of roots) {
      await mkdir(path.join(dir, '.catbox'), { recursive: true });
      await writeFile(path.join(dir, '.catbox', 'chat.json'), JSON.stringify({ id, name: id }));
    }
    const oldCodex = { model: 'model-one', effort: 'low' };
    const oldClaude = { model: 'sonnet', effort: 'low' };
    const sharedClaude = { model: 'opus', effort: 'medium' };
    await writeFile(path.join(home, 'roots.json'), JSON.stringify(roots));
    await writeFile(path.join(home, 'chats.json'), JSON.stringify({
      alpha: { agent: 'codex', tunes: { codex: oldCodex } },
      beta: { agent: 'claude', tunes: { codex: oldCodex, claude: oldClaude } },
    }));
    await writeFile(path.join(home, 'agents.json'), JSON.stringify({
      current: 'codex', tune: { codex: oldCodex, claude: sharedClaude },
    }));
    await mkdir(path.join(home, 'run'));
    await writeFile(path.join(home, 'run', 'term.json'), JSON.stringify({ port: 1, token: 'test' }));
    const json = data => Response.json(data);
    box = createCatbox({
      home, selfDir: plat, catboxDir: path.join(home, 'nest'),
      agentOptions: {
        has: a => a.id === 'claude' || a.id === 'codex',
        models: async () => ({ codex: [
          { id: 'model-one', name: 'Model One', efforts: ['low', 'high'] },
          { id: 'model-two', name: 'Model Two', efforts: ['high', 'xhigh'] },
        ] }),
      },
      fetchImpl: async url => new URL(url).pathname === '/api/sessions' ? json({ sessions: [] }) : json({}),
    });
    await new Promise(resolve => box.server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${box.server.address().port}`;
    ui = await chatPageServer((req, res, pathname) => {
      if (pathname === '/term/api/open') res.end(JSON.stringify({ kind: 'chat' }));
      if (pathname === '/term/api/agent/stream') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.end(`data: ${JSON.stringify({ op: 'reset', items: [], phase: 'idle', now: Date.now() })}\n\n`);
      }
    });
    page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'zh-CN' });
    page.setDefaultTimeout(5000);
    await page.route('**/term/**', async route => {
      const url = new URL(route.request().url());
      const response = await route.fetch({ url: ui.base + url.pathname + url.search });
      await route.fulfill({ response });
    });
    await page.route('**/api/chat/usage?*', route => route.fulfill({ json: { windows: [], byModel: {} } }));
    await page.goto(`${base}/?lang=zh`);

    const openPicker = async (id, currentModel) => {
      await page.locator(`.node[data-id="${id}"] button.name`).click();
      const frame = page.frameLocator(`#talks iframe[src*="id=${id}"]`);
      await frame.locator('#model-btn').filter({ hasText: currentModel }).click();
      return frame;
    };
    const options = (frame, col) => frame.locator('.menu.mpicker .mp-card').first().locator('.mp-col').nth(col).locator('.mp-opt');
    const picked = (frame, col) => options(frame, col).and(frame.locator('[aria-selected="true"]'));

    const alpha = await openPicker('alpha', 'Model One');
    await options(alpha, 1).getByText('Model Two', { exact: true }).click();
    await options(alpha, 2).getByText('超高', { exact: true }).click();
    const saved = page.waitForResponse(r => r.url() === `${base}/api/chat/model` && r.request().method() === 'POST');
    await alpha.getByRole('button', { name: '确认', exact: true }).click();
    assert.equal((await saved).ok(), true);

    const beta = await openPicker('beta', 'Sonnet');
    assert.equal(await picked(beta, 1).innerText(), 'Sonnet', '打开选择器仍显示这段对话当前的模型');
    const betaModel = await fetch(`${base}/api/chat/model?id=beta`).then(r => r.json());
    assert.deepEqual([betaModel.agent, betaModel.model, betaModel.effort], ['claude', 'sonnet', 'low']);
    assert.deepEqual([betaModel.tunes.codex.model, betaModel.tunes.codex.effort], ['model-two', 'xhigh']);

    await options(beta, 0).getByText('Codex', { exact: true }).click();
    assert.equal(await options(beta, 1).first().innerText(), 'Model Two');
    assert.equal(await picked(beta, 1).innerText(), 'Model Two');
    assert.equal(await picked(beta, 2).innerText(), '超高');

    await options(beta, 0).getByText('Claude', { exact: true }).click();
    assert.equal(await picked(beta, 1).innerText(), 'Opus');
    assert.equal(await picked(beta, 2).innerText(), '中');
    assert.deepEqual((await box.talks.ownTunes('beta')).codex, oldCodex, '预览时保留原来存过的配置');
  } finally {
    await page?.close();
    ui?.close();
    box?.server.closeAllConnections();
    box?.server.close();
    await rm(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
