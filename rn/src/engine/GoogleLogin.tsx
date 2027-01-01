// In-app Google sign-in, ported from MyTube Boss (src/googleLogin.js + native MTBBrowser).
// A private-ish WebView shows Google's normal login; we read its cookies from WebKit's store
// (HttpOnly included) and hand the youtube.com session to the engine. Nothing leaves the phone.
import { cookies as CookieManager } from './cookies';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { isMac } from '../ui/wide';

const START = 'https://accounts.google.com/ServiceLogin?service=youtube&passive=true&continue=https%3A%2F%2Fmusic.youtube.com%2F';
// Google's passive sign-in for YouTube: copies the Google session to youtube.com (SetSID).
const HANDOFF = 'https://accounts.google.com/ServiceLogin?service=youtube&passive=true&uilel=3&continue=https%3A%2F%2Fwww.youtube.com%2Fsignin%3Faction_handle_signin%3Dtrue%26next%3Dhttps%253A%252F%252Fmusic.youtube.com%252F';
// Google refuses sign-in in obvious embedded browsers; look like Safari, as Boss did.
// Google refuses sign-in in embedded browsers it recognises; each platform shows its own normal browser.
const CHROME_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const SAFARI_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
// On a Mac the page sees a computer (no touch, a Mac's screen), so calling it an iPhone got the sign-in refused.
const MAC_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
// Passkeys can't work here (no keychain access), so hide WebAuthn and Google offers the password.
const NO_PASSKEY = `(() => { try {
  Object.defineProperty(window, 'PublicKeyCredential', { value: undefined, configurable: true });
  if (navigator.credentials) { const deny = () => Promise.reject(new DOMException('Not allowed', 'NotAllowedError'));
    navigator.credentials.get = deny; navigator.credentials.create = deny; }
} catch (e) {} })(); true;`;

const setConsent = () => Promise.all(['https://www.youtube.com', 'https://accounts.google.com'].flatMap((url) => [
  CookieManager.set(url, { name: 'SOCS', value: 'CAI', domain: url.includes('youtube') ? '.youtube.com' : '.google.com', path: '/' }),
  CookieManager.set(url, { name: 'CONSENT', value: 'PENDING+987', domain: url.includes('youtube') ? '.youtube.com' : '.google.com', path: '/' }),
])).catch(() => {});

type Props = { visible: boolean; onDone: (cookie: string) => void; onCancel: (err?: Error) => void };

export function GoogleLogin({ visible, onDone, onCancel }: Props) {
  const web = useRef<any>(null);
  const [url, setUrl] = useState(START);
  const [cover, setCover] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const state = useRef({ handoffs: 0, busy: false, done: false, current: '' });

  // Fresh cookie jar each time: easy account switching, no stale half-sessions.
  useEffect(() => {
    if (!visible) return;
    state.current = { handoffs: 0, busy: false, done: false, current: '' };
    setUrl(START); setCover(null); setReady(false);
    CookieManager.clearAll().catch(() => {}).then(setConsent).then(() => setReady(true));
  }, [visible]);

  const finish = (cookie?: string, err?: Error) => {
    if (state.current.done) return;
    state.current.done = true;
    cookie ? onDone(cookie) : onCancel(err);
  };

  const step = async () => {
    const s = state.current;
    if (s.done || s.busy) return;
    s.busy = true;
    try {
      // Per-URL reads (getAll is keyed by name, so same-named cookies of other domains would collide).
      const yt = await CookieManager.get('https://www.youtube.com/');
      if (yt.SAPISID) return finish(Object.values(yt).map((c) => `${c.name}=${c.value}`).join('; '));
      const g = await CookieManager.get('https://accounts.google.com/');
      const googleIn = !!(g.SAPISID || g.SID);
      let host = '', path = '';
      try { const u = new URL(s.current); host = u.host; path = u.pathname; } catch { /* about:blank */ }
      const signingIn = host === 'accounts.google.com' && /signin|ServiceLogin|challenge|identifier|pwd/i.test(path + s.current);
      const consent = /^consent\.(youtube|google)\.com$/.test(host);
      const parked = googleIn && !signingIn && (consent || host.endsWith('google.com') || host.endsWith('youtube.com'));
      if (parked && s.handoffs < 3) {
        s.handoffs++;
        setCover('Łączę z YouTube…');
        await setConsent();
        setUrl(HANDOFF + '&n=' + s.handoffs);
      } else if (parked) {
        setCover(null);
        finish(undefined, new Error('Google zalogował, ale YouTube nie przyjął sesji. Spróbuj jeszcze raz.'));
      }
    } catch { /* next tick */ } finally { s.busy = false; }
  };

  useEffect(() => {
    if (!visible) return;
    const t = setInterval(step, 1500);
    return () => clearInterval(t);
  }, [visible]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => finish(undefined, new Error('cancelled'))}>
      <View style={st.root}>
        <View style={st.bar}>
          <Text style={st.title}>Zaloguj przez Google</Text>
          <Pressable onPress={() => finish(undefined, new Error('cancelled'))} hitSlop={12}><Text style={st.close}>Zamknij</Text></Pressable>
        </View>
        {ready ? (
          <WebView
            ref={web}
            source={{ uri: url }}
            userAgent={Platform.OS === 'android' ? CHROME_UA : isMac ? MAC_UA : SAFARI_UA}
            sharedCookiesEnabled
            thirdPartyCookiesEnabled
            injectedJavaScriptBeforeContentLoaded={NO_PASSKEY}
            onNavigationStateChange={(n) => { state.current.current = n.url; setTimeout(step, 300); }}
            onLoadEnd={() => setTimeout(step, 300)}
          />
        ) : <ActivityIndicator style={{ marginTop: 40 }} color="#ff2e88" />}
        {cover && <View style={st.cover}><ActivityIndicator color="#ff2e88" /><Text style={st.coverT}>{cover}</Text></View>}
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#fff' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 52, backgroundColor: '#0d0820' },
  title: { color: '#fff6e8', fontWeight: '700', fontSize: 16 },
  close: { color: '#ff2e88', fontWeight: '700', fontSize: 16 },
  cover: { position: 'absolute', left: 0, right: 0, bottom: 0, top: 52, backgroundColor: '#0d0820', alignItems: 'center', justifyContent: 'center', gap: 12 },
  coverT: { color: '#fff6e8' },
});
