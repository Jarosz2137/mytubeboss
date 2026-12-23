// Library laid out like Boss: big title, login card (when signed out), the tile grid, phone playlists,
// account sections (rows for track lists, cover shelves for the rest), account buttons, version line.
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import { GoogleLogin } from '../engine/GoogleLogin';
import { applyOta, checkOta, otaBeta, setOtaBeta, useOta } from '../ota';
import type { Section } from '../sources/MusicSource';
import { YouTubeSource, youtubeAccount } from '../sources/YouTubeSource';
import { useLocalLists } from '../store/local';
import { BigTitle } from './BigTitle';
import { ErrorNote, Loading, SectionTitle } from './bits';
import { smartAccentOn, toggleSmartAccent, usePalette } from './colors';
import { Card } from './Card';
import { LibraryTiles } from './LibraryTiles';
import { FeedSection } from './Shelves';
import { nav } from './nav';
import { ImportSheet } from './screens/ImportSheet';
import { C, sh } from './theme';
import { newPlaylistPrompt } from './trackMenu';
import { usePlayer } from './usePlayer';
import { choose } from './dialogs';
import { setQuality, useQuality, type QualitySetting } from '../store/quality';


function Primary({ label, onPress, c1, c2, icon, disabled }: { label: string; onPress: () => void; c1: string; c2: string; icon?: React.ReactNode; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [{ borderRadius: 12, overflow: 'hidden', alignSelf: 'stretch', ...sh(c1, .5, 12, 8) }, pressed && { transform: [{ scale: .96 }] }, disabled && { opacity: .45 }]}>
      <LinearGradient colors={[c1, c2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', paddingVertical: 13, paddingHorizontal: 22 }}>
        {icon}<Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>{label}</Text>
      </LinearGradient>
    </Pressable>
  );
}
const GoogleG = () => (
  <Svg width={18} height={18} viewBox="0 0 24 24"><Path fill="#fff" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3ZM12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22Zm-5.6-8a6 6 0 0 1 0-3.9V7.5H3.1a10 10 0 0 0 0 9.1L6.4 14Zm5.6-8c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.5L6.4 10C7.2 7.7 9.4 6 12 6Z" /></Svg>
);

const QNAME = { high: 'wysoka', medium: 'średnia', low: 'niska' } as const;

export function Library({ ready, active = true }: { ready: boolean; active?: boolean }) {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [sections, setSections] = useState<Section[] | null>(null);
  const [login, setLogin] = useState(false);
  const [manual, setManual] = useState(false);
  const [importing, setImporting] = useState(false);
  const [cookie, setCookie] = useState('');
  const [err, setErr] = useState('');
  const [smart, setSmart] = useState(smartAccentOn);
  const lists = useLocalLists();
  const ota = useOta();
  const q = useQuality();
  const art = usePlayer((s) => s.queue[s.index]?.artworkUrl);
  const pal = usePalette(art);
  const c1 = pal?.c1 || C.c1, c2 = pal?.c2 || C.c2;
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
    try { await youtubeAccount.signInWithCookie(c); setCookie(''); await refresh(); } catch (e: any) { setErr(e?.message || String(e)); }
  };
  const signOut = async () => { await youtubeAccount.signOut(); setSections(null); setSignedIn(false); };
  const openLocal = (id: string) => { const l = lists.find((x) => x.id === id); nav.open({ type: 'collection', id, title: l?.title || 'Playlista' }); };
  const ghost = (label: string, onPress: () => void) => (
    <Pressable onPress={onPress} style={{ paddingVertical: 10, paddingHorizontal: 14 }}><Text style={{ color: C.dim, fontSize: 14 }}>{label}</Text></Pressable>
  );

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 170 }}>
      <BigTitle c1={c1}>Biblioteka</BigTitle>
      {signedIn === null && !err && <Loading />}
      {signedIn === false && (
        <View style={{ marginHorizontal: 16, marginBottom: 16, backgroundColor: C.card, borderRadius: 16, padding: 22, alignItems: 'center', gap: 14 }}>
          <Text style={{ color: C.sub, lineHeight: 21, textAlign: 'center', fontSize: 15 }}>Zaloguj się swoim kontem Google, a apka pokaże twoje playlisty, polubione i spersonalizowaną główną.</Text>
          <Primary label="Zaloguj przez Google" icon={<GoogleG />} c1={c1} c2={c2} onPress={() => setLogin(true)} />
          <Text style={{ color: C.dim, fontSize: 12.5, lineHeight: 18, textAlign: 'center' }}>Logujesz się bezpośrednio w Google. Sesja zostaje tylko w tym telefonie, nikt inny jej nie widzi.</Text>
          <Pressable onPress={() => setManual(!manual)}><Text style={{ color: C.sub, fontSize: 14 }}>{manual ? '▾' : '▸'} Zaloguj ręcznie (wklejenie cookies)</Text></Pressable>
          {manual && (
            <View style={{ alignSelf: 'stretch', gap: 10 }}>
              <TextInput value={cookie} onChangeText={setCookie} placeholder="SAPISID=...; __Secure-3PAPISID=...; ..." placeholderTextColor={C.dim}
                autoCapitalize="none" autoCorrect={false} multiline
                style={{ minHeight: 88, borderRadius: 12, backgroundColor: C.card2, color: C.text, padding: 12, fontSize: 13 }} />
              <Primary label="Zaloguj" c1={c1} c2={c2} disabled={!cookie.trim()} onPress={() => void signIn(cookie.trim())} />
              <Text style={{ color: C.dim, fontSize: 12, textAlign: 'center' }}>Cookies zostają tylko w telefonie. Kto je ma, ten ma dostęp do konta.</Text>
            </View>
          )}
        </View>
      )}
      {!!err && <ErrorNote msg={err} onRetry={refresh} />}
      <LibraryTiles signedIn={!!signedIn} c1={c1} active={active}
        onLiked={() => nav.open({ type: 'collection', id: 'LM', title: 'Polubione' })}
        onDownloads={() => nav.open({ type: 'downloads', id: 'downloads', title: 'Pobrane' })}
        onImport={() => setImporting(true)}
        onNew={() => newPlaylistPrompt(openLocal)}
        onDripped={() => nav.open({ type: 'dripped', id: 'dripped', title: 'Dripped' })}
        onDna={() => nav.open({ type: 'dna', id: 'dna', title: 'Music DNA' })} />
      {lists.length > 0 && (
        <View>
          <SectionTitle c1={c1} c2={c2}>Playlisty w telefonie</SectionTitle>
          <FlatList horizontal data={lists} keyExtractor={(l) => l.id} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingHorizontal: 16 }}
            renderItem={({ item }) => <Card t={{ id: item.id, title: item.title, artist: `${item.tracks.length} utw. · w telefonie`, artworkUrl: item.tracks[0]?.artworkUrl, source: 'youtube', kind: 'playlist' }} list={[]} />} />
        </View>
      )}
      {signedIn && !sections && <Loading />}
      {sections?.map((s, si) => <FeedSection key={s.title + si} s={s} c1={c1} c2={c2} />)}
      {signedIn && (
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', margin: 16, marginTop: 24 }}>
          {ghost('Zmień konto', async () => { await signOut(); setLogin(true); })}
          {ghost('Wyloguj', () => void signOut())}
        </View>
      )}
      <Pressable onPress={() => {
        const opts: [QualitySetting, string][] = [['auto', 'Automatyczna'], ['high', 'Wysoka'], ['medium', 'Średnia'], ['low', 'Niska']];
        choose('Jakość grafiki', opts.map(([, l]) => ({ label: l })), (i) => setQuality(opts[i][0]),
          `Automatyczna dobiera ją do telefonu (ten: ${QNAME[q.device]}) i obniża przy grzaniu lub przycinaniu.`);
      }} style={({ pressed }) => ({ marginHorizontal: 16, marginTop: 24, padding: 14, borderRadius: 16, backgroundColor: pressed ? 'rgba(255,255,255,.08)' : 'rgba(255,255,255,.04)', borderWidth: .5, borderColor: 'rgba(255,255,255,.1)', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' })}>
        <View><Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>Jakość grafiki</Text><Text style={{ color: C.sub, fontSize: 12.5, marginTop: 2 }}>{q.setting === 'auto' ? `Automatyczna · ${QNAME[q.effective]}` : QNAME[q.effective]}</Text></View>
        <Text style={{ color: C.sub, fontSize: 20 }}>›</Text>
      </Pressable>
      <Pressable onPress={() => nav.open({ type: 'diag', id: 'diag', title: 'Diagnostyka' })} style={({ pressed }) => ({ marginHorizontal: 16, marginTop: 24, padding: 14, borderRadius: 16, backgroundColor: pressed ? 'rgba(255,255,255,.08)' : 'rgba(255,255,255,.04)', borderWidth: .5, borderColor: 'rgba(255,255,255,.1)', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' })}>
        <View><Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>Diagnostyka zasilania</Text><Text style={{ color: C.sub, fontSize: 12.5, marginTop: 2 }}>CPU, bateria na godzinę, temperatura</Text></View>
        <Text style={{ color: C.sub, fontSize: 20 }}>›</Text>
      </Pressable>
      <View style={{ alignItems: 'center', marginTop: 22, gap: 8 }}>
        {ota.ready ? (
          <Primary label="Uruchom nową wersję" c1={c1} c2={c2} onPress={() => void applyOta()} />
        ) : (
          <Pressable onPress={() => void checkOta()} disabled={ota.checking} accessibilityRole="button"
            style={({ pressed }) => ({ paddingVertical: 10, paddingHorizontal: 18, borderRadius: 999, borderWidth: .5, borderColor: 'rgba(255,255,255,.14)', backgroundColor: pressed ? 'rgba(255,255,255,.12)' : 'rgba(255,255,255,.07)', opacity: ota.checking ? .6 : 1 })}>
            <Text style={{ color: C.text, fontSize: 14, fontWeight: '600' }}>{ota.checking ? 'Sprawdzam…' : 'Sprawdź aktualizacje'}</Text>
          </Pressable>
        )}
        <Text style={{ color: C.sub, fontSize: 12.5, textAlign: 'center', paddingHorizontal: 24 }}>
          {ota.ready ? `Nowa wersja ${ota.ready} pobrana` : ota.error ? `Nie udało się sprawdzić: ${ota.error}` : ota.upToDate ? 'Masz najnowszą wersję' : ' '}
        </Text>
        <Text onPress={() => setOtaBeta(!otaBeta())} accessibilityRole="button" style={{ color: otaBeta() ? '#ffd23f' : C.dim, fontSize: 12, marginTop: 6, paddingVertical: 4 }}>
          {otaBeta() ? 'Kanał testowy (dotknij, by wrócić na stabilny)' : 'Kanał stabilny · dotknij, by testować nowe wersje'}
        </Text>
      </View>
      <Text onPress={tap} style={{ color: C.dim, fontSize: 11, lineHeight: 16, fontFamily: 'Menlo', textAlign: 'center', marginTop: 8, paddingVertical: 8, paddingHorizontal: 16 }}>
        Dripring · {audio} · silnik {ready ? 'gotowy' : 'startuje'}{smart ? ' · akcent+' : ''}{'\n'}wersja {ota.running}
      </Text>
      <GoogleLogin visible={login}
        onDone={(c) => { setLogin(false); void signIn(c); }}
        onCancel={(e) => { setLogin(false); if (e && e.message !== 'cancelled') setErr(e.message); }} />
      <ImportSheet visible={importing} onClose={() => setImporting(false)} onDone={(id) => { setImporting(false); openLocal(id); }} />
    </ScrollView>
  );
}
