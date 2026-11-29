// Message bridge between the engine (WebView) and the React Native host.
// Engine -> host:  {k:'call', id, method, args}  |  {k:'res', id, ok, value|error}  |  {k:'evt', name, data}
// Host -> engine:  window.__dripIn(json) with {k:'res', id, ...} for engine calls, {k:'call', id, method, args} for RPC.
let seq = 0;
const pending = new Map();
const post = (m) => window.ReactNativeWebView?.postMessage(JSON.stringify(m));

export function call(method, args) {
  const id = 'e' + (++seq);
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    post({ k: 'call', id, method, args });
  });
}
export const emit = (name, data) => post({ k: 'evt', name, data });

export function serve(methods) {
  window.__dripIn = async (raw) => {
    const m = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (m.k === 'res') {
      const p = pending.get(m.id); if (!p) return;
      pending.delete(m.id);
      m.ok ? p.resolve(m.value) : p.reject(new Error(m.error || 'host error'));
      return;
    }
    if (m.k === 'call') {
      try {
        const fn = methods[m.method];
        if (!fn) throw new Error('unknown method ' + m.method);
        post({ k: 'res', id: m.id, ok: true, value: await fn(...(m.args || [])) });
      } catch (e) {
        post({ k: 'res', id: m.id, ok: false, error: e?.message || String(e) });
      }
    }
  };
  post({ k: 'evt', name: 'ready', data: { at: Date.now() } });
}
