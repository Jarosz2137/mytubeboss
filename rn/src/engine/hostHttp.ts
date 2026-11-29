// Native-side HTTP for the engine: same contract as CapacitorHttp.request, so yt.js runs unchanged.
// Requests leave from the app (no CORS, residential IP), exactly like the Capacitor app did.
import { b64ToBytes, bytesToB64 } from './base64';

export type HttpOptions = {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  data?: unknown;
  dataType?: 'file' | string;
  responseType?: 'text' | 'arraybuffer';
};
export type HttpResult = { status: number; headers: Record<string, string>; data: unknown; url: string };

export async function hostHttp(o: HttpOptions): Promise<HttpResult> {
  const method = (o.method || 'GET').toUpperCase();
  let body: BodyInit | undefined;
  if (o.data != null && method !== 'GET' && method !== 'HEAD') {
    if (o.dataType === 'file' && typeof o.data === 'string') body = b64ToBytes(o.data) as unknown as BodyInit;
    else body = typeof o.data === 'string' ? o.data : JSON.stringify(o.data);
  }
  // Cookies are sent explicitly by yt.js (sign-in header); never mix in the system cookie jar.
  const res = await fetch(o.url, { method, headers: o.headers, body, credentials: 'omit' });
  const headers: Record<string, string> = {};
  res.headers.forEach((v, k) => { headers[k] = v; });
  const data = o.responseType === 'arraybuffer'
    ? bytesToB64(new Uint8Array(await res.arrayBuffer()))
    : await res.text();
  return { status: res.status, headers, data, url: res.url || o.url };
}
