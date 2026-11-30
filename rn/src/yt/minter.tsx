// PO token from YouTube's BotGuard, which only runs in a browser engine. A tiny WebView (7 KB page)
// is mounted only while one token is minted (~2 s), then removed. The token is bound to the account
// (or the visitor) and kept on the phone until it expires, so this happens about once in hours.
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';

import minterHtml from './minterHtml';
import { WEB_UA } from './yt.js';

type Job = { binding: string; resolve: (v: { token: string; ttl: number }) => void; reject: (e: Error) => void };
let job: Job | null = null;
const subs = new Set<() => void>();

export function mintPoToken(binding: string): Promise<{ token: string; ttl: number }> {
  if (job) job.reject(new Error('replaced'));
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => finish(new Error('BotGuard: timeout')), 25000);
    const finish = (e: Error | null, v?: { token: string; ttl: number }) => {
      clearTimeout(t);
      if (job?.binding === binding) { job = null; subs.forEach((f) => f()); }
      e ? reject(e) : resolve(v!);
    };
    job = { binding, resolve: (v) => finish(null, v), reject: (e) => finish(e) };
    subs.forEach((f) => f());
  });
}

/** Mount once near the app root: renders nothing unless a token is being minted. */
export function MinterHost() {
  const [, bump] = useState(0);
  const web = useRef<{ injectJavaScript(js: string): void } | null>(null);
  useEffect(() => { const f = () => bump((x) => x + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  const j = job;
  if (!j) return null;
  return (
    <View style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} pointerEvents="none">
      <WebView
        key={j.binding}
        ref={(w: any) => { web.current = w; }}
        source={{ html: minterHtml, baseUrl: 'https://www.youtube.com/' }}
        originWhitelist={['*']}
        javaScriptEnabled
        incognito
        userAgent={WEB_UA}
        onMessage={(e) => {
          let m: any; try { m = JSON.parse(e.nativeEvent.data); } catch { return; }
          if (m.ready) { web.current?.injectJavaScript(`window.__mint(${JSON.stringify(j.binding)});true;`); return; }
          if (m.ok && typeof m.token === 'string') j.resolve({ token: m.token, ttl: Number(m.ttl) || 3600 });
          else j.reject(new Error('BotGuard: ' + (m.error || 'brak tokenu')));
        }}
        onContentProcessDidTerminate={() => j.reject(new Error('BotGuard: WebKit zamknięty'))}
      />
    </View>
  );
}
