// Bottom sheets opened from anywhere (Boss TrackMenu, AddSheet, DiscoverySheet). A sheet opened from
// the player lives inside the player's modal (iOS shows one modal stack), the rest in the app root.
import { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { Marquee, MarqueeGroup } from './Marquee';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';

import { downloadTrack } from '../engine/download';
import * as player from '../player/player';
import type { Track } from '../sources/MusicSource';
import { downloadInfo, isDownloaded, pinDownload, removeDownload } from '../store/downloads';
import { SECTION_COLOR, SECTION_LABEL, fillTempo, setTempo, useBeat, sectionAt } from '../store/beat';
import { readHistory } from '../store/history';
import * as playerState from '../player/player';
import { addToLocal, createLocal, removeFromLocal, useLocalLists } from '../store/local';
import { isPinned, togglePin } from '../store/pins';
import { Cover } from './bits';
import { DiscoverySheet } from './Discovery';
import { SwipeDown } from './gestures';
import { promptText } from './dialogs';
import { C, fmt } from './theme';
import { useArea } from './wide';

type Req = { kind: 'menu' | 'add' | 'discovery'; t: Track; fromPlayer?: boolean; inList?: { id: string; index: number } };
const subs = new Set<(r: Req) => void>();
const emit = (r: Req) => subs.forEach((f) => f(r));
export const openTrackMenu = (t: Track, o: { fromPlayer?: boolean; inList?: { id: string; index: number } } = {}) => emit({ kind: 'menu', t, ...o });
export const openAddSheet = (t: Track, fromPlayer = false) => emit({ kind: 'add', t, fromPlayer });
export const openDiscovery = (t: Track, fromPlayer = false) => emit({ kind: 'discovery', t, fromPlayer });

const Ico = ({ d, color = '#fff', size = 23 }: { d: string; color?: string; size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.55} strokeLinecap="round" strokeLinejoin="round"><Path d={d} /></Svg>
);

export function Sheet({ visible, onClose, children, c1 = '#555' }: { visible: boolean; onClose: () => void; children: React.ReactNode; c1?: string }) {
  const { wide, width } = useArea(), edge = wide ? (width - 560) / 2 : 0;
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,.55)' }} onPress={onClose} accessibilityLabel="Zamknij" />
      <SwipeDown capture slide onClose={onClose} style={{ position: 'absolute', left: edge, right: edge, bottom: 0, flex: 0, maxHeight: '86%' }}>
        <LinearGradient colors={[`${c1}22`, '#141418']} locations={[0, .7]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={{ backgroundColor: '#17171c', borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, borderBottomWidth: 0, borderColor: 'rgba(255,255,255,.1)', paddingTop: 10, paddingHorizontal: 20, paddingBottom: 34 }}>
          <View style={{ alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,.35)', marginBottom: 8 }} />
          {children}
        </LinearGradient>
      </SwipeDown>
    </Modal>
  );
}

function TrackMenu({ r, close, c1 }: { r: Req; close: () => void; c1: string }) {
  const t = r.t;
  const [pinned, setPinned] = useState(isPinned(t.id));
  const [details, setDetails] = useState(false);
  const act = (f: () => void) => { close(); setTimeout(f, 250); };
  const dl = isDownloaded(t.id);
  const rows = details ? readHistory().filter((x) => x.id === t.id) : [];
  const media = details ? downloadInfo(t.id) : null;
  const gridBtn = (d: string, label: string, onPress: () => void, on = false) => (
    <Pressable key={label} onPress={onPress} style={({ pressed }) => ({ width: '48.5%', minHeight: 76, padding: 12, gap: 8, justifyContent: 'center', borderWidth: 1, borderRadius: 13, borderColor: on ? c1 : 'rgba(255,255,255,.12)', backgroundColor: pressed ? 'rgba(255,255,255,.1)' : 'rgba(255,255,255,.04)' })}>
      <Ico d={d} color={on ? c1 : '#fff'} /><Text style={{ color: on ? c1 : '#fff', fontSize: 14, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
  const action = (d: string, title: string, sub: string, onPress: () => void) => (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: 56, paddingVertical: 8, paddingHorizontal: 2, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,.08)', backgroundColor: pressed ? 'rgba(255,255,255,.08)' : 'transparent' })}>
      <Ico d={d} />
      <View style={{ flex: 1, gap: 4 }}><Text style={{ color: '#fff', fontSize: 14, fontWeight: '600' }}>{title}</Text><Text style={{ color: C.sub, fontSize: 11 }}>{sub}</Text></View>
      <Ico d="m9 6 6 6-6 6" color="rgba(255,255,255,.5)" size={16} />
    </Pressable>
  );
  return (
    <ScrollView showsVerticalScrollIndicator={false} style={{ flexGrow: 0 }} onScrollEndDrag={(e) => { if (e.nativeEvent.contentOffset.y < -45) close(); }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ color: C.sub, fontSize: 10, fontWeight: '800', letterSpacing: 1.9 }}>DRIPRING / UTWÓR</Text>
        <Pressable onPress={close} hitSlop={10} accessibilityLabel="Zamknij"><Text style={{ color: C.sub, fontSize: 28, lineHeight: 30 }}>×</Text></Pressable>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 15, paddingTop: 8, paddingBottom: 18 }}>
        <Cover uri={t.artworkUrl} size={68} radius={12} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: '#fff', fontSize: 20, fontWeight: '700', marginBottom: 4 }} numberOfLines={2}>{t.title}</Text>
          <Text style={{ color: C.sub, fontSize: 13 }} numberOfLines={1}>{t.artist}</Text>
          {!!t.durationSec && <Text style={{ color: C.sub, fontSize: 13 }}>{fmt(t.durationSec)}</Text>}
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        {gridBtn('M3 5h14M3 10h14M3 15h8m5-2 5 4-5 4z', 'Zagraj następny', () => act(() => player.addNext(t)))}
        {gridBtn('M3 5h18M3 10h18M3 15h9m5-3v8m-4-4h8', 'Dodaj do kolejki', () => act(() => player.addLast(t)))}
        {gridBtn('M4 5h16M4 10h12M4 15h8m6-2v8m-4-4h8', 'Dodaj do playlisty', () => act(() => openAddSheet(t, r.fromPlayer)))}
        {gridBtn('m9 3 12 12-4 1-3 3-4-4-6 6m5-18-1 5-5 5 3 3 5-5', pinned ? 'Odepnij' : 'Przypnij', () => { togglePin(t); setPinned(!pinned); }, pinned)}
      </View>
      {r.inList && action('M5 12h14', 'Usuń z tej playlisty', 'Tylko z playlisty w telefonie', () => act(() => removeFromLocal(r.inList!.id, r.inList!.index)))}
      {action('M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4', dl ? 'Usuń pobranie' : 'Pobierz offline', dl ? 'Zapisane na urządzeniu' : 'Słuchaj bez internetu',
        () => act(() => dl ? removeDownload(t.id) : void downloadTrack(t.id).then((d) => pinDownload(t, d.file)).catch((e) => Alert.alert('Nie udało się pobrać', e?.message || String(e)))))}
      {action('M12 2 15 9l7 3-7 3-3 7-3-7-7-3 7-3z', 'Dripcovery', 'Odkryj podobne utwory', () => act(() => openDiscovery(t, r.fromPlayer)))}
      {action('M4 19V9m5 10V5m6 14v-7m5 7V3', 'Szczegóły i statystyki', details ? 'Zwiń' : 'Audio · Twoje odsłuchy', () => setDetails(!details))}
      {details && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, padding: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,.09)', borderRadius: 12, marginTop: 6 }}>
          {[['Odtworzenia ≥ 30 s', String(rows.filter((x) => x.qualified).length)], ['Czas słuchania', fmt(rows.reduce((n, x) => n + x.sec, 0))],
            ['Format audio', media?.ext ? media.ext.toUpperCase() : 'Brak danych'], ['Rozmiar pliku', media?.size ? `${(media.size / 1048576).toFixed(2)} MB` : 'Brak danych']].map(([k, v]) => (
            <View key={k} style={{ width: '46%', gap: 5 }}><Text style={{ color: C.sub, fontSize: 11 }}>{k}</Text><Text style={{ color: '#fff', fontSize: 15, fontWeight: '700' }}>{v}</Text></View>
          ))}
          <BeatDetails id={t.id} />
        </View>
      )}
    </ScrollView>
  );
}

function BeatDetails({ id }: { id: string }) {
  const b = useBeat(id);
  const [fix, setFix] = useState(false), [taps, setTaps] = useState<number[]>([]);
  useEffect(() => { fillTempo(id); }, [id]);
  const tap = () => {
    const now = Date.now(), t = taps.length && now - taps[taps.length - 1] < 2000 ? [...taps, now].slice(-13) : [now];
    setTaps(t);
    if (t.length < 5) return;
    let v = 60000 / ((t[t.length - 1] - t[0]) / (t.length - 1)); while (v < 75) v *= 2; while (v > 200) v /= 2;
    setTempo(id, v, true);
  };
  const chip = (label: string, on: () => void, down = false) => (
    <Pressable key={label} {...(down ? { onPressIn: on } : { onPress: on })} style={({ pressed }) => ({ flex: down ? 1.6 : 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: pressed ? '#3a3a44' : '#26262d' })}>
      <Text style={{ color: '#fff', fontSize: 13, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
  const st = playerState.getState();
  const playing = st.queue[st.index]?.id === id;
  const active = playing ? sectionAt(b, st.position) : null;
  const p = b?.structure;
  return (
    <View style={{ width: '100%', gap: 8, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,.08)', paddingTop: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: C.sub, fontSize: 10, fontWeight: '800', letterSpacing: 1.6 }}>BEAT / STRUKTURA</Text>
        <Pressable onPress={() => setFix(!fix)} hitSlop={14} disabled={!b} accessibilityLabel="Popraw tempo">
          <Text style={{ color: '#fff', fontSize: 13, fontWeight: '800' }}>{b?.bpm ? `${Math.round(b.bpm)} BPM` : 'BPM —'}{b ? <Text style={{ color: C.sub }}>{fix ? '  ▴' : '  ▾'}</Text> : null}</Text>
        </Pressable>
      </View>
      {!!b?.parts && <Text style={{ color: C.sub, fontSize: 11.5, textAlign: 'right' }}>Zmienia tempo: {b.parts.join(' → ')}</Text>}
      {fix && b && (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {!!b.bpm && b.bpm >= 80 && chip('÷ 2', () => setTempo(id, b.bpm! / 2))}
            {!!b.bpm && b.bpm <= 105 && chip('× 2', () => setTempo(id, b.bpm! * 2))}
            {chip(taps.length && taps.length < 5 ? `Jeszcze ${5 - taps.length}` : 'Wystukaj', tap, true)}
          </View>
          <Text style={{ color: C.dim, fontSize: 10.5 }}>Stukaj w rytm, minimum 5 razy. Twoje tempo zostaje na stałe.</Text>
        </View>
      )}
      {p ? (
        <>
          <View style={{ flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden' }}>
            {p.sections.map((x, i) => <View key={i} style={{ flexGrow: x.end - x.start, backgroundColor: SECTION_COLOR[x.kind] || '#888' }} />)}
            {playing && <View style={{ position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: '#fff', left: `${Math.max(0, Math.min(100, (st.position / p.duration) * 100))}%` }} />}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: '#fff', fontSize: 12 }}>{active ? SECTION_LABEL[active.kind] : 'Mapa energii utworu'}</Text>
            <Text style={{ color: C.sub, fontSize: 11 }}>{p.sections.length} fragmentów{b?.drop ? ` · drop ${fmt(b.drop)}` : ''}</Text>
          </View>
        </>
      ) : <Text style={{ color: C.sub, fontSize: 12 }}>Brak analizy BEAT dla tego utworu. Pojawi się po odtworzeniu.</Text>}
      <Text style={{ color: C.dim, fontSize: 10.5 }}>Szacowana struktura energii, nie rozpoznane zwrotki ani refreny.</Text>
    </View>
  );
}

function AddSheet({ t, close }: { t: Track; close: () => void }) {
  const lists = useLocalLists();
  const [done, setDone] = useState('');
  const add = (id: string, title: string) => { addToLocal(id, t); setDone(title); setTimeout(close, 700); };
  const item = (key: string, left: React.ReactNode, title: string, sub: string | null, onPress: () => void, color = '#fff', check = false) => (
    <Pressable key={key} onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 6, paddingHorizontal: 4, borderRadius: 10, backgroundColor: pressed ? '#222229' : 'transparent' })}>
      {left}
      <View style={{ flex: 1 }}><Text style={{ color, fontSize: 16, fontWeight: color === '#fff' ? '400' : '600' }} numberOfLines={1}>{title}</Text>{!!sub && <Text style={{ color: C.sub, fontSize: 13 }}>{sub}</Text>}</View>
      {check && <Ico d="M5 12.5l4.5 4.5L19 7.5" color={C.accent} size={20} />}
    </Pressable>
  );
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 4, paddingBottom: 12, borderBottomWidth: .5, borderBottomColor: '#2a2a31', marginBottom: 6 }}>
        <Cover uri={t.artworkUrl} size={48} radius={6} />
        <View style={{ flex: 1 }}><MarqueeGroup><Marquee style={{ color: '#fff', fontSize: 15.5 }}>{t.title}</Marquee><Marquee style={{ color: C.sub, fontSize: 13 }}>{t.artist}</Marquee></MarqueeGroup></View>
      </View>
      {done ? (
        <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, paddingVertical: 26 }}>
          <Ico d="M5 12.5l4.5 4.5L19 7.5" color="#7ee2a8" /><Text style={{ color: '#7ee2a8', fontWeight: '600' }}>Dodano do „{done}”</Text>
        </View>
      ) : (
        <ScrollView style={{ flexGrow: 0, maxHeight: 420 }} onScrollEndDrag={(e) => { if (e.nativeEvent.contentOffset.y < -45) close(); }}>
          {item('new', <Ico d="M12 5v14M5 12h14" color={C.accent} size={22} />, 'Nowa playlista', null, () => {
            promptText('Nowa playlista', (n) => { const l = createLocal(n); add(l.id, l.title); }, 'Moja playlista', 'Nazwa playlisty', 'Utwórz');
          }, C.accent)}
          {lists.map((l) => item(l.id, <Cover uri={l.tracks[0]?.artworkUrl} size={44} radius={6} />, l.title, `${l.tracks.length} utw.`, () => add(l.id, l.title), '#fff', l.tracks.some((x) => x.id === t.id)))}
        </ScrollView>
      )}
    </View>
  );
}

/** Renders sheets meant for this place: the app root (inPlayer=false) or the player modal. */
export function SheetHost({ inPlayer = false, c1 = '#555' }: { inPlayer?: boolean; c1?: string }) {
  const [r, setR] = useState<Req | null>(null);
  useEffect(() => { const f = (x: Req) => { if (!!x.fromPlayer === inPlayer) setR(x); }; subs.add(f); return () => { subs.delete(f); }; }, [inPlayer]);
  const close = () => setR(null);
  return (
    <>
      <Sheet visible={!!r && r.kind !== 'discovery'} onClose={close} c1={c1}>
        {r?.kind === 'menu' && <TrackMenu key={r.t.id} r={r} close={close} c1={c1} />}
        {r?.kind === 'add' && <AddSheet key={r.t.id} t={r.t} close={close} />}
      </Sheet>
      <DiscoverySheet seed={r?.kind === 'discovery' ? r.t : null} onClose={close} c1={c1} />
    </>
  );
}
