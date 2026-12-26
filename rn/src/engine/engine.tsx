// The Dripring data engine: Boss's yt.js (plus lyrics, importer, cover colors) running directly in
// Hermes. No WebView. Screens keep calling `engine.call(name, ...args)` and `engine.on(event, f)`.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';

import * as yt from '../yt/yt.js';
import { coverColors } from '../yt/colors.js';
import { getLyrics } from '../yt/lyrics.js';
import { matchTracks, readPlaylist } from '../yt/importer.js';
import { Preferences } from '../yt/prefs';
import { markBusy } from '../store/log';
import { File, Paths } from 'expo-file-system';
import DripAudio from '../../modules/drip-audio/src/DripAudioModule';

type Listener = (data: any) => void;
const listeners = new Map<string, Set<Listener>>();
const emit = (name: string, data?: unknown) => listeners.get(name)?.forEach((f) => f(data));

const flags = (): Record<string, boolean> => { try { return JSON.parse(Preferences.getSync('features') || '{}'); } catch { return {}; } };

const methods: Record<string, (...a: any[]) => unknown> = {
  ping: () => ({ ok: true }),
  isSignedIn: () => yt.isSignedIn(),
  signInWithCookie: (raw: string) => yt.signInWithCookie(raw),
  signOut: () => yt.signOut(),
  home: (filter?: string) => yt.home(filter),
  search: (q: string) => yt.search(q),
  suggestions: (q: string) => yt.suggestions(q),
  playlist: (id: string) => yt.playlist(id),
  album: (id: string) => yt.album(id),
  artist: (id: string) => yt.artist(id),
  artistSongs: (id: string) => yt.artistSongs(id),
  artistReleases: (id: string) => yt.artistReleases(id),
  findArtist: (name: string) => yt.findArtist(name),
  library: () => yt.library(),
  upNext: (id: string) => yt.upNext(id),
  related: (id: string) => yt.related(id),
  warmup: () => { yt.initPlaybackWarmup(); return true; },
  coverColors: (url: string) => coverColors(url),
  // The Teledysk tab: a song (ATV, a still image as video) plays its music video counterpart when it has one.
  counterpart: (id: string) => yt.counterpartId(id).catch(() => null),
  videoSource: async (id: string, isVideo?: boolean) => {
    const cid = isVideo ? null : await yt.counterpartId(id).catch(() => null);
    if (cid) { try { return await yt.videoSource(cid); } catch { /* the song's own video below */ } }
    return yt.videoSource(id);
  },
  hlsUrl: async (id: string) => { try { return await yt.hlsUrl(id); } catch (e) { const cid = await yt.counterpartId(id).catch(() => null); if (cid) return yt.hlsUrl(cid); throw e; } },
  logs: () => '',
  lyrics: (t: unknown) => getLyrics(t),
  rate: (id: string, like: boolean) => yt.rate(id, like),
  importRead: (link: string) => readPlaylist(link),
  importMatch: (tracks: unknown[]) => matchTracks(tracks, (done: number, total: number, matched: number) => emit('importProgress', { done, total, matched })),
  getFlag: (name: string) => flags()[name] === true,
  toggleFlag: (name: string) => { const f = flags(); f[name] = !f[name]; Preferences.setSync('features', JSON.stringify(f)); return f[name]; },
  // BEAT (Boss computeBeat) in native code on the cached file. Older IPAs without it: no analysis.
  analyse: async (id: string) => {
    const fn = (DripAudio as any).analyseBeat;
    if (typeof fn !== 'function') return null;
    // The re-wrapped plain .m4a first: the SABR download is fragmented MP4, which the iOS decoder reads
    // only partly (curves covered a few seconds, so the wave and the cover pulse stood still).
    for (const name of [`audio-${id}.plain.m4a`, `audio-${id}.pcm.caf`, `audio-${id}.m4a`, `audio-${id}.webm`]) {
      const f = new File(Paths.cache, name);
      if (f.exists) return (f.size ?? 0) > 26e6 ? null : fn.call(DripAudio, f.uri); // half an hour and more: minutes of decoding for nothing
    }
    return null;
  },
};

export const engine = {
  on(name: string, f: Listener) {
    if (!listeners.has(name)) listeners.set(name, new Set());
    listeners.get(name)!.add(f);
    if (name === 'ready') setTimeout(() => f({ at: Date.now() }), 0);
    return () => { listeners.get(name)?.delete(f); };
  },
  async call<T = unknown>(method: string, ...args: unknown[]): Promise<T> {
    const fn = methods[method];
    if (!fn) throw new Error('unknown method ' + method);
    const done = markBusy(`engine.${method}`);
    try { return (await fn(...args)) as T; } finally { done(); }
  },
};

// One-time move of the YouTube sign-in and feature switches out of the old engine's WebView storage.
// Shown only until it has run once, then gone for good.
const OLD = `(function(){try{window.ReactNativeWebView.postMessage(JSON.stringify({c:localStorage.getItem('drip.yt_cookie'),f:localStorage.getItem('drip.features')}))}catch(e){window.ReactNativeWebView.postMessage('{}')}})();true;`;
export function EngineHost() {
  const [need, setNeed] = useState(() => Preferences.getSync('migrated') !== '1');
  useEffect(() => { if (need) { const t = setTimeout(() => { Preferences.setSync('migrated', '1'); setNeed(false); }, 15000); return () => clearTimeout(t); } }, [need]);
  if (!need) return null;
  return (
    <View style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} pointerEvents="none">
      <WebView
        source={{ html: '<html></html>', baseUrl: 'https://localhost/' }}
        originWhitelist={['*']}
        domStorageEnabled
        injectedJavaScript={OLD}
        onMessage={async (e) => {
          try {
            const m = JSON.parse(e.nativeEvent.data || '{}');
            if (m.f && !Preferences.getSync('features')) Preferences.setSync('features', m.f);
            if (m.c && !(await yt.isSignedIn())) await yt.signInWithCookie(m.c).catch(() => {});
          } catch { /* nothing to move */ }
          Preferences.setSync('migrated', '1');
          setNeed(false);
        }}
      />
    </View>
  );
}
