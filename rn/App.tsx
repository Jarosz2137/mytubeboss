import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import DripAudio from './modules/drip-audio/src/DripAudioModule';
import { engine, EngineHost } from './src/engine/engine';
import { GoogleLogin } from './src/engine/GoogleLogin';
import type { Track } from './src/sources/MusicSource';
import * as player from './src/player/player';
import { YouTubeSource, youtubeAccount } from './src/sources/YouTubeSource';

// Test screen for steps 2-3 (docs/NATIVE-PLAN.md): engine, sign-in, search, then native playback
// with a queue, lock screen and headphone controls. The real Boss-style UI comes in step 4.
export default function App() {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [cookie, setCookie] = useState('');
  const [login, setLogin] = useState(false);
  const [q, setQ] = useState('');
  const [items, setItems] = useState<Track[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const audio = (() => { try { const i = DripAudio.info(); return `${i.engine} · ${Math.round(i.sampleRate)} Hz`; } catch (e) { return String(e); } })();

  useEffect(() => engine.on('ready', () => {
    setReady(true);
    youtubeAccount.isSignedIn().then(setSignedIn).catch((e) => setNote(String(e?.message || e)));
  }), []);

  const run = async (f: () => Promise<void>) => {
    setBusy(true); setNote('');
    try { await f(); } catch (e: any) { setNote(e?.message || String(e)); }
    setBusy(false);
  };

  const signIn = () => run(async () => {
    await youtubeAccount.signInWithCookie(cookie.trim());
    setCookie('');
    setSignedIn(await youtubeAccount.isSignedIn());
  });

  const search = () => run(async () => {
    const sections = await YouTubeSource.search(q);
    setItems(sections.flatMap((s) => s.items).filter((t) => /^[\w-]{11}$/.test(t.id)));
  });

  const [ps, setPs] = useState(player.getState());
  useEffect(() => player.subscribe(setPs), []);
  const play = (i: number) => { void player.playQueue(items, i); };
  const now = player.current();
  const fmt = (x: number) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;

  return (
    <View style={s.root}>
      <EngineHost />
      <Text style={s.logo}>drip<Text style={s.accent}>ring</Text></Text>
      <Text style={s.meta}>Audio: {audio} · Silnik danych: {ready ? 'gotowy' : 'startuje…'} · Konto: {signedIn == null ? '…' : signedIn ? 'zalogowany' : 'brak'}</Text>

      {signedIn === false && (
        <Pressable style={[s.btn, { alignSelf: 'stretch', alignItems: 'center' }]} onPress={() => setLogin(true)} disabled={busy || !ready}>
          <Text style={s.btnT}>Zaloguj przez Google</Text>
        </Pressable>
      )}
      <GoogleLogin
        visible={login}
        onDone={(c) => { setLogin(false); run(async () => { await youtubeAccount.signInWithCookie(c); setSignedIn(await youtubeAccount.isSignedIn()); }); }}
        onCancel={(e) => { setLogin(false); if (e && e.message !== 'cancelled') setNote(e.message); }}
      />

      {signedIn === false && (
        <View style={s.row}>
          <TextInput style={s.input} value={cookie} onChangeText={setCookie} placeholder="albo wklej cookie" placeholderTextColor="#8d84a3" autoCapitalize="none" autoCorrect={false} />
          <Pressable style={s.btn} onPress={signIn} disabled={busy || !cookie}><Text style={s.btnT}>Zaloguj</Text></Pressable>
        </View>
      )}

      <View style={s.row}>
        <TextInput style={s.input} value={q} onChangeText={setQ} placeholder="Szukaj" placeholderTextColor="#8d84a3" onSubmitEditing={search} returnKeyType="search" />
        <Pressable style={s.btn} onPress={search} disabled={busy || !ready || !q}><Text style={s.btnT}>Szukaj</Text></Pressable>
      </View>

      {busy && <ActivityIndicator color="#ff2e88" />}
      {!!note && <Text style={s.note}>{note}</Text>}

      <FlatList
        style={{ alignSelf: 'stretch' }}
        data={items}
        keyExtractor={(t, i) => t.id + i}
        renderItem={({ item, index }) => (
          <Pressable style={s.item} onPress={() => play(index)}>
            {item.artworkUrl ? <Image source={{ uri: item.artworkUrl }} style={s.art} /> : <View style={s.art} />}
            <View style={{ flex: 1 }}>
              <Text style={s.title} numberOfLines={1}>{item.title}</Text>
              <Text style={s.sub} numberOfLines={1}>{item.artist}</Text>
            </View>
            <Text style={s.dl}>{now?.id === item.id ? (ps.loading ? '…' : ps.playing ? '▶' : '❚❚') : 'Graj'}</Text>
          </Pressable>
        )}
      />
      {now && (
        <View style={s.bar}>
          <View style={{ flex: 1 }}>
            <Text style={s.title} numberOfLines={1}>{now.title}</Text>
            <Text style={s.sub}>{ps.loading ? `Pobieram ${(ps.progress / 1048576).toFixed(1)} MB` : ps.error ? ps.error : `${fmt(ps.position)} / ${fmt(ps.duration)}`}</Text>
          </View>
          <Pressable style={s.ctl} onPress={() => void player.previous()}><Text style={s.ctlT}>⏮</Text></Pressable>
          <Pressable style={s.ctl} onPress={() => void player.toggle()}><Text style={s.ctlT}>{ps.playing ? '⏸' : '▶'}</Text></Pressable>
          <Pressable style={s.ctl} onPress={() => void player.next()}><Text style={s.ctlT}>⏭</Text></Pressable>
        </View>
      )}
      <StatusBar style="light" />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0d0820', alignItems: 'center', paddingTop: 70, paddingHorizontal: 16, gap: 12 },
  logo: { color: '#fff6e8', fontSize: 40, fontWeight: '900', letterSpacing: -1 },
  accent: { color: '#ff2e88' },
  meta: { color: '#b9abd6', fontSize: 12, textAlign: 'center' },
  row: { flexDirection: 'row', gap: 8, alignSelf: 'stretch' },
  input: { flex: 1, minHeight: 44, borderRadius: 12, backgroundColor: '#1c1436', color: '#fff6e8', paddingHorizontal: 14 },
  btn: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, backgroundColor: '#ff2e88', justifyContent: 'center' },
  btnT: { color: '#0d0820', fontWeight: '800' },
  note: { color: '#fff6e8', fontSize: 13, textAlign: 'center' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  art: { width: 48, height: 48, borderRadius: 8, backgroundColor: '#1c1436' },
  title: { color: '#fff6e8', fontSize: 15, fontWeight: '700' },
  sub: { color: '#b9abd6', fontSize: 13 },
  dl: { color: '#ff2e88', fontWeight: '700' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'stretch', padding: 10, marginBottom: 28, borderRadius: 16, backgroundColor: '#1c1436' },
  ctl: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  ctlT: { color: '#fff6e8', fontSize: 22 },
});
