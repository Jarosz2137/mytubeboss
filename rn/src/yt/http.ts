// Stand-in for Boss's CapacitorHttp (lyrics, importer): plain React Native fetch, no cookies.
type Opts = { url: string; method?: string; headers?: Record<string, string>; responseType?: 'json' | 'text'; connectTimeout?: number; readTimeout?: number };
async function request(o: Opts) {
  const ctrl = new AbortController();
  const ms = (o.connectTimeout || 0) + (o.readTimeout || 0);
  const t = ms ? setTimeout(() => ctrl.abort(), ms) : null;
  try {
    const r = await fetch(o.url, { method: o.method || 'GET', headers: o.headers, signal: ctrl.signal, credentials: 'omit' });
    const text = await r.text();
    let data: unknown = text;
    if (o.responseType === 'json') { try { data = JSON.parse(text || 'null'); } catch { /* keep text */ } }
    const headers: Record<string, string> = {};
    r.headers.forEach((v, k) => { headers[k] = v; });
    return { status: r.status, data, headers, url: r.url || o.url };
  } finally { if (t) clearTimeout(t); }
}
export const CapacitorHttp = { request, get: (o: Opts) => request({ ...o, method: 'GET' }) };
