// 本地模型与本地 Agent（Ollama + Goose）的按需拉起与内存即时回收：
// 1. 仅在打开本地对话时按需拉起 Ollama（OLLAMA_KEEP_ALIVE=5m，空闲 5 分钟自动卸载权重）；
// 2. 切走对话或关闭最后一个本地会话时，立刻通过 keep_alive: 0 将已加载模型从内存清空。
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

export const OLLAMA_URL = 'http://127.0.0.1:11434';
export const LOCAL_AGENTS = new Set(['goose']);
export const LOCAL_IDLE_MS = 10 * 60e3;
export const DEFAULT_LOCAL_MODEL = 'qwen3.5:9b';

const defaultServeScript = () => path.join(homedir(), 'CatBox', 'tools', 'ollama', 'serve.sh');

export async function listOllamaModels({ url = OLLAMA_URL, fetchImpl = fetch } = {}) {
  try {
    const r = await fetchImpl(`${url}/api/tags`, { signal: AbortSignal.timeout(2000) });
    if (!r.ok) return [];
    const j = await r.json().catch(() => ({}));
    return (j.models || [])
      .map(m => String(m?.name || '').trim())
      .filter(Boolean)
      .map(id => ({ id, name: id, efforts: [] }));
  } catch {
    return [];
  }
}

export async function ensureOllama({ url = OLLAMA_URL, serveScript = defaultServeScript(), fetchImpl = fetch } = {}) {
  const alive = async () => {
    try {
      const r = await fetchImpl(`${url}/api/tags`, { signal: AbortSignal.timeout(1500) });
      return r.ok;
    } catch { return false; }
  };
  if (await alive()) return true;
  if (!existsSync(serveScript)) return false;
  try {
    const child = spawn(serveScript, [], { detached: true, stdio: 'ignore' });
    child.on('error', () => {}); // 没有执行权限等：异步报错，不接会把整个对话服务带崩；起不来下面等不到就当没起来
    child.unref();
  } catch { return false; }
  for (let i = 0; i < 20; i++) {
    await new Promise(r => setTimeout(r, 400));
    if (await alive()) return true;
  }
  return false;
}

export async function unloadOllama({ url = OLLAMA_URL, fetchImpl = fetch } = {}) {
  try {
    const r = await fetchImpl(`${url}/api/ps`, { signal: AbortSignal.timeout(2000) });
    if (!r.ok) return [];
    const j = await r.json().catch(() => ({}));
    const names = (j.models || []).map(m => String(m?.name || m?.model || '').trim()).filter(Boolean);
    await Promise.all(names.map(model =>
      fetchImpl(`${url}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, prompt: '', keep_alive: 0 }),
        signal: AbortSignal.timeout(3000),
      }).catch(() => {}),
    ));
    return names;
  } catch {
    return [];
  }
}
