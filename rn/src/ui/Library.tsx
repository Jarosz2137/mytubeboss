import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import { GoogleLogin } from '../engine/GoogleLogin';
import type { Section } from '../sources/MusicSource';
import { YouTubeSource, youtubeAccount } from '../sources/YouTubeSource';
import { ErrorNote, Loading, SectionTitle, TrackRow, st } from './bits';
import { otaStatus } from '../ota';
import { smartAccentOn, toggleSmartAccent } from './colors';
import { openItem } from './open';
import { C } from './theme';

export function Library({ ready }: { ready: boolean }) {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [sections, setSections] = useState<Section[] | null>(null);
  const [login, setLogin] = useState(false);
  const [cookie, setCookie] = useState('');
  const [err, setErr] = useState('');
  const [smart, setSmart] = useState(smartAccentOn);
  const taps = useRef<number[]>([]);
  const tap = () => {
    const now = Date.now();
    taps.current = [...taps.current.filter((x) => now - x < 2000), now];
    if (taps.current.length >= 5) { taps.current = []; void toggleSmartAccent().then(setSmart); }
  };
  const audio = (() => { try { const i = DripAudio.info(); return `${i.engine} · ${Math.round(i.sampleRate)} Hz`; } catch { return 'brak modułu'; } })();

  const refresh = async () => {
    setErr('');
    try {
      const s = await youtubeAccount.isSignedIn();
      setSignedIn(s);
      if (s && YouTubeSource.library) setSections(await YouTubeSource.library());
    } catch (e: any) { setErr(e?.message || String(e)); }
  };
  useEffect(() => { if (ready) void refresh(); }, [ready]);

  const signIn = async (c: string) => {
    setErr('');
    try { await youtubeAccount.signInWithCookie(c); await refresh(); } catch (e: any) { setErr(e?.message || String(e)); }
  };

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 160 }}>
      <Text style={[st.section, { fontSize: 30, marginTop: 12 }]}>Biblioteka</Text>
      {signedIn === null && !err && <Loading />}
      {signedIn === false && (
        <View style={{ paddingHorizontal: 16, gap: 12 }}>
          <Text style={{ color: C.sub }}>Zaloguj się kontem YouTube, żeby mieć swoje playlisty, polubione i pełne utwory.</Text>
          <Pressable style={st.btn} onPress={() => setLogin(true)}><Text style={st.btnT}>Zaloguj przez Google</Text></Pressable>
          <TextInput value={cookie} onChangeText={setCookie} placeholder="albo wklej cookie" placeholderTextColor={C.sub}
            autoCapitalize="none" autoCorrect={false} onSubmitEditing={() => cookie && signIn(cookie.trim())}
            style={{ minHeight: 44, borderRadius: 12, backgroundColor: C.card, color: C.text, paddingHorizontal: 14 }} />
        </View>
      )}
      {!!err && <ErrorNote msg={err} onRetry={refresh} />}
      {signedIn && !sections && <Loading />}
      {sections?.map((s, si) => (
        <View key={s.title + si}>
          <SectionTitle>{s.title}</SectionTitle>
          {s.items.map((t, i) => <TrackRow key={t.id + i} t={t} onPress={() => openItem(t, s.items)} />)}
        </View>
      ))}
      {signedIn && (
        <Pressable onPress={async () => { await youtubeAccount.signOut(); setSections(null); setSignedIn(false); }} style={{ padding: 16 }}>
          <Text style={{ color: C.sub }}>Wyloguj</Text>
        </Pressable>
      )}
      <Text onPress={tap} style={{ color: C.line, fontSize: 12, textAlign: 'center', marginTop: 24, paddingVertical: 8 }}>Dripring · {audio} · silnik {ready ? 'gotowy' : 'startuje'}{smart ? ' · akcent+' : ''}{'\n'}wersja {otaStatus().running}{otaStatus().ready ? ` · nowa ${otaStatus().ready} po restarcie` : ''}</Text>
      <GoogleLogin visible={login}
        onDone={(c) => { setLogin(false); void signIn(c); }}
        onCancel={(e) => { setLogin(false); if (e && e.message !== 'cancelled') setErr(e.message); }} />
    </ScrollView>
  );
}
