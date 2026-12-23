// 安卓通用原生能力桥客户端（对应 android/src/.../MainActivity.java 的单入口 JSON-RPC 桥）：
//   capabilities() -> { version, keyed, methods: [...] }
//   callSync(method, paramsJson, key) -> { ok, data, error }
//   call(reqId, method, paramsJson, key) -> 异步通过 window.top.__catboxBridgeReply(reqId, resJson) 回调

let seq = 0;

export function androidBridge() {
  try {
    const b = window.CatboxAndroid || window.parent?.CatboxAndroid || window.top?.CatboxAndroid || null;
    return b && (typeof b.callSync === 'function' || typeof b.call === 'function') ? b : null;
  } catch { return null; }
}

function bridgeKey() {
  try { return String(window.__catboxKey || window.top?.__catboxKey || ''); } catch { return ''; }
}

export function nativeCaps() {
  const b = androidBridge();
  if (!b || typeof b.capabilities !== 'function') return null;
  try {
    const j = JSON.parse(b.capabilities() || 'null');
    return j && typeof j === 'object' ? j : null;
  } catch { return null; }
}

export function nativeHas(method) {
  const b = androidBridge();
  if (!b) return false;
  const c = nativeCaps();
  if (!c) return true;
  return Array.isArray(c.methods) ? c.methods.includes(method) : true;
}

export function nativeSync(method, params = {}) {
  const b = androidBridge();
  if (!b || typeof b.callSync !== 'function') return null;
  try {
    const raw = b.callSync(method, JSON.stringify(params || {}), bridgeKey());
    if (!raw) return null;
    const j = JSON.parse(raw);
    return j && j.ok ? j.data : null;
  } catch { return null; }
}

export function nativeCall(method, params = {}, timeoutMs = 30000) {
  const b = androidBridge();
  if (!b) return Promise.reject(new Error('no android bridge'));
  if (typeof b.call !== 'function') {
    const data = nativeSync(method, params);
    return Promise.resolve(data);
  }
  const host = (() => { try { return window.top || window; } catch { return window; } })();
  if (!host.__catboxBridgePending) {
    const pending = new Map();
    host.__catboxBridgePending = pending;
    host.__catboxBridgeReply = (id, raw) => {
      const cb = pending.get(id);
      if (!cb) return;
      pending.delete(id);
      cb(raw);
    };
  }
  const reqId = `cb_${Date.now()}_${++seq}`;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      host.__catboxBridgePending.delete(reqId);
      reject(new Error('bridge timeout'));
    }, timeoutMs);
    host.__catboxBridgePending.set(reqId, raw => {
      clearTimeout(timer);
      try {
        const j = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (j?.ok) resolve(j.data);
        else reject(new Error(j?.error || 'bridge error'));
      } catch (e) { reject(e); }
    });
    try {
      b.call(reqId, method, JSON.stringify(params || {}), bridgeKey());
    } catch (e) {
      clearTimeout(timer);
      host.__catboxBridgePending.delete(reqId);
      reject(e);
    }
  });
}

try {
  window.catboxNative = nativeCall;
  window.catboxNativeSync = nativeSync;
  window.catboxNativeHas = nativeHas;
} catch { /* ignore */ }
