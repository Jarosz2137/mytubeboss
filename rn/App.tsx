import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import DripAudio from './modules/drip-audio/src/DripAudioModule';
import { engine, EngineHost } from './src/engine/engine';
import { downloadTrack } from './src/engine/download';
import { GoogleLogin } from './src/engine/GoogleLogin';
import type { Track } from './src/sources/MusicSource';
import { YouTubeSource, youtubeAccount } from './src/sources/YouTubeSource';

// Step 2 test screen (docs/NATIVE-PLAN.md): engine up, sign-in, search, download a track to a file.
// Playback comes in step 3; this screen only proves the data path works on the phone.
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

  const download = (t: Track) => run(async () => {
    const started = Date.now();
    const r = await downloadTrack(t.id, (b) => setNote(`Pobieram ${t.title}: ${(b / 1048576).toFixed(1)} MB`));
    setNote(`Pobrano ${t.title}: ${(r.bytes / 1048576).toFixed(2)} MB w ${((Date.now() - started) / 1000).toFixed(1)} s (${r.mime.split(';')[0]})`);
  });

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
        renderItem={({ item }) => (
          <Pressable style={s.item} onPress={() => download(item)} disabled={busy}>
            {item.artworkUrl ? <Image source={{ uri: item.artworkUrl }} style={s.art} /> : <View style={s.art} />}
            <View style={{ flex: 1 }}>
              <Text style={s.title} numberOfLines={1}>{item.title}</Text>
              <Text style={s.sub} numberOfLines={1}>{item.artist}</Text>
            </View>
            <Text style={s.dl}>Pobierz</Text>
          </Pressable>
        )}
      />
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
});
