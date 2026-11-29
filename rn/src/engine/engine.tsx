// Host side of the Dripring data engine: one hidden WebView that runs the proven yt.js/po.js
// (BotGuard needs a browser environment). It renders nothing; screens call `engine.call(...)`.
import { useRef } from 'react';
import { Platform, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import engineHtml from './engineHtml';
import { hostHttp, type HttpOptions } from './hostHttp';

type Msg =
  | { k: 'call'; id: string; method: string; args: unknown }
  | { k: 'res'; id: string; ok: boolean; value?: unknown; error?: string }
  | { k: 'evt'; name: string; data: any };

type Listener = (data: any) => void;

class EngineClient {
  private web: { injectJavaScript(js: string): void } | null = null;
  private seq = 0;
  private pending = new Map<string, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  private listeners = new Map<string, Set<Listener>>();
  private queue: string[] = [];
  private ready = false;
  private cookies = new Map<string, string>(); // in-memory jar for the engine (sign-in comes later)

  attach(web: { injectJavaScript(js: string): void } | null) { this.web = web; }

  on(name: string, f: Listener) {
    if (!this.listeners.has(name)) this.listeners.set(name, new Set());
    this.listeners.get(name)!.add(f);
    return () => { this.listeners.get(name)?.delete(f); };
  }

  /** Call a method exported by rn/engine/engine.js. Queued until the engine says it is ready. */
  call<T = unknown>(method: string, ...args: unknown[]): Promise<T> {
    const id = 'h' + (++this.seq);
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ k: 'call', id, method, args });
    });
  }

  private send(m: object) {
    const js = `window.__dripIn(${JSON.stringify(JSON.stringify(m))});true;`;
    if (!this.ready || !this.web) { this.queue.push(js); return; }
    this.web.injectJavaScript(js);
  }

  private reply(id: string, ok: boolean, value?: unknown, error?: string) {
    this.send({ k: 'res', id, ok, value, error });
  }

  async handle(e: WebViewMessageEvent) {
    let m: Msg;
    try { m = JSON.parse(e.nativeEvent.data); } catch { return; }
    if (m.k === 'evt') {
      if (m.name === 'ready') {
        this.ready = true;
        const q = this.queue; this.queue = [];
        q.forEach((js) => this.web?.injectJavaScript(js));
      }
      this.listeners.get(m.name)?.forEach((f) => f(m.data));
      return;
    }
    if (m.k === 'res') {
      const p = this.pending.get(m.id); if (!p) return;
      this.pending.delete(m.id);
      m.ok ? p.resolve(m.value) : p.reject(new Error(m.error || 'engine error'));
      return;
    }
    // The engine asks the host for something only native code can do.
    try {
      const a = m.args as any;
      let value: unknown;
      switch (m.method) {
        case 'http': value = await hostHttp(a as HttpOptions); break;
        case 'cookies.get': value = Object.fromEntries(this.cookies); break;
        case 'cookies.set': this.cookies.set(a.key, a.value); value = null; break;
        case 'cookies.clear': this.cookies.clear(); value = null; break;
        default: throw new Error('host: unknown method ' + m.method);
      }
      this.reply(m.id, true, value);
    } catch (err: any) {
      this.reply(m.id, false, undefined, err?.message || String(err));
    }
  }

  /** Called when the WebView reloads (e.g. iOS killed its process): calls in flight fail, new ones queue. */
  reset() {
    this.ready = false;
    this.pending.forEach((p) => p.reject(new Error('engine restarted')));
    this.pending.clear();
  }
}

export const engine = new EngineClient();

/** Mount once near the app root. Invisible; keeps the engine alive. */
export function EngineHost() {
  const ref = useRef<{ reload(): void } | null>(null);
  return (
    <View style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} pointerEvents="none">
      <WebView
        ref={(w: any) => { ref.current = w; engine.attach(w); }}
        source={{ html: engineHtml, baseUrl: 'https://localhost/' }}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        injectedJavaScriptBeforeContentLoaded={`window.__DRIP_PLATFORM__=${JSON.stringify(Platform.OS)};true;`}
        onMessage={(e) => { void engine.handle(e); }}
        onContentProcessDidTerminate={() => { engine.reset(); ref.current?.reload(); }}
        onRenderProcessGone={(): void => { engine.reset(); ref.current?.reload(); }}
      />
    </View>
  );
}
