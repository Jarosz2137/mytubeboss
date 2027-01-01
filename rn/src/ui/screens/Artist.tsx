// Artist / channel page like Boss: big photo hero that zooms on pull and drifts on scroll,
// name over a fade, play button, then the artist's sections and the description.
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, Text, View } from 'react-native';
import { useArea } from '../wide';

import { engine } from '../../engine/engine';
import * as player from '../../player/player';
import type { Section, Track } from '../../sources/MusicSource';
import { toTrack } from '../../sources/YouTubeSource';
import { BackBar } from '../BackBar';
import { ErrorNote, Loading, TrackRow } from '../bits';
import { nav } from '../nav';
import { Chips } from './Stats';
import { usePalette } from '../colors';
import { PlayIcon } from '../icons';
import { ResidentMark } from '../Resident';
import { useResident } from '../../store/residents';
import { SectionBlock } from '../SectionBlock';
import { C, sh } from '../theme';

type ArtistData = { title: string; description?: string; thumb?: string; sections: Section[] };

export function Artist({ id }: { id: string }) {
  const [a, setA] = useState<ArtistData | null>(null);
  const [err, setErr] = useState('');
  // Tabs: overview (YouTube's artist page), every song, albums, singles/EPs. Lists load on first open.
  const [tab, setTab] = useState(0);
  const [songs, setSongs] = useState<Track[] | null>(null);
  const [rel, setRel] = useState<(Track & { single?: boolean })[] | null>(null);
  const [subErr, setSubErr] = useState('');
  const [shown, setShown] = useState(100);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    setSubErr('');
    if (tab === 1 && !songs) engine.call<any[]>('artistSongs', id).then((r) => setSongs((r || []).map(toTrack))).catch((e) => setSubErr(e?.message || String(e)));
    if ((tab === 2 || tab === 3) && !rel) engine.call<any[]>('artistReleases', id).then((r) => setRel((r || []).map((x) => ({ ...toTrack(x), kind: 'album' as const, artist: x.subtitle || '', single: !!x.single })))).catch((e) => setSubErr(e?.message || String(e)));
  }, [tab, id, retry]);
  const { height, area: width } = useArea();
  const y = useRef(new Animated.Value(0)).current;
  const load = async () => {
    setErr('');
    try {
      const r = await engine.call<{ title: string; description?: string; thumb?: string; sections: { title: string; items: any[] }[] }>('artist', id);
      setA({ ...r, sections: (r.sections || []).map((s) => ({ title: s.title, items: (s.items || []).map(toTrack) })).filter((s) => s.items.length) });
    } catch (e: any) { setErr(e?.message || String(e)); }
  };
  useEffect(() => { void load(); }, [id]);
  const pal = usePalette(a?.thumb), resident = useResident(a?.title);
  const heroH = Math.min(520, Math.max(320, height * .56));
  const first = a?.sections.find((s) => s.items.some((t) => !t.kind || t.kind === 'song' || t.kind === 'video'));
  const playAll = () => { if (first) void player.playQueue(first.items.filter((t) => !t.kind || t.kind === 'song' || t.kind === 'video'), 0); };
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {!a && !err && <><BackBar /><Loading /></>}
      {!!err && <><BackBar /><ErrorNote msg={err} onRetry={load} /></>}
      {a && (
        <Animated.ScrollView scrollEventThrottle={16} contentContainerStyle={{ paddingBottom: 170 }}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { y } } }], { useNativeDriver: true })}>
          <Animated.View style={{ height: heroH, transform: [
            { translateY: y.interpolate({ inputRange: [-200, 0, heroH], outputRange: [-100, 0, heroH * .45], extrapolate: 'clamp' }) },
            { scale: y.interpolate({ inputRange: [-200, 0], outputRange: [1.5, 1], extrapolateRight: 'clamp' }) }] }}>
            <Image source={a.thumb ? { uri: a.thumb } : undefined} style={{ position: 'absolute', width, height: heroH, backgroundColor: C.card }} contentFit="cover" transition={200} />
            <LinearGradient colors={['transparent', 'rgba(10,10,12,.55)', C.bg]} locations={[.35, .7, 1]} style={{ position: 'absolute', inset: 0 }} />
          </Animated.View>
          <Animated.View style={{ position: 'absolute', left: 16, right: 16, top: heroH - 88 - (resident ? 28 : 0), flexDirection: 'row', alignItems: 'flex-end', gap: 12,
            opacity: y.interpolate({ inputRange: [0, 280], outputRange: [1, 0], extrapolate: 'clamp' }) }}>
            <View style={{ flex: 1, gap: 8 }}>
              <ResidentMark artist={a.title} size={19} word />
              <Text style={{ color: '#fff', fontSize: 40, fontWeight: '900', letterSpacing: -1.2, lineHeight: 42 }} numberOfLines={2}>{a.title}</Text>
            </View>
            {first && (
              <Pressable onPress={playAll} accessibilityLabel={`Odtwórz ${a.title}`}
                style={({ pressed }) => ({ width: 52, height: 52, borderRadius: 26, backgroundColor: pal?.accent || C.accent, alignItems: 'center', justifyContent: 'center', ...sh(pal?.accent || C.accent, .45, 9, 6), transform: [{ scale: pressed ? .94 : 1 }] })}>
                <View style={{ marginLeft: 3 }}><PlayIcon color="#fff" size={26} /></View>
              </Pressable>
            )}
          </Animated.View>
          <View style={{ paddingHorizontal: 16, marginTop: 4 }}>
            <Chips items={[[0, 'Przegląd'], [1, 'Utwory'], [2, 'Płyty'], [3, 'Single i EP']]} value={tab} onChange={(v) => { setTab(v); setShown(100); }} />
          </View>
          {tab === 0 && <>
            {a.sections.map((s, i) => <SectionBlock key={i} s={s} c1={pal?.c1} c2={pal?.c2} />)}
            {!!a.description && <Text style={{ color: C.sub, lineHeight: 21, fontSize: 14, padding: 16, marginTop: 10 }}>{a.description}</Text>}
          </>}
          {tab !== 0 && !!subErr && <ErrorNote msg={subErr} onRetry={() => { setSongs(null); setRel(null); setRetry((x) => x + 1); }} />}
          {tab === 1 && !subErr && (!songs ? <Loading /> : (
            <View style={{ paddingHorizontal: 8, marginTop: 6 }}>
              <Text style={{ color: C.sub, fontSize: 12, paddingHorizontal: 8, marginBottom: 6 }}>{songs.length} utworów</Text>
              {songs.slice(0, shown).map((t, i) => <TrackRow key={t.id + i} t={t} onPress={() => void player.playQueue(songs, i)} />)}
              {songs.length > shown && (
                <Pressable onPress={() => setShown(shown + 100)} style={{ padding: 16, alignItems: 'center' }}><Text style={{ color: C.text, fontWeight: '600' }}>Pokaż więcej ({songs.length - shown})</Text></Pressable>
              )}
            </View>
          ))}
          {(tab === 2 || tab === 3) && !subErr && (!rel ? <Loading /> : (() => {
            const list = rel.filter((r) => (tab === 3) === !!r.single);
            return (
              <View style={{ paddingHorizontal: 8, marginTop: 6 }}>
                {!list.length && <Text style={{ color: C.sub, fontSize: 14, textAlign: 'center', padding: 20 }}>{tab === 2 ? 'Brak płyt.' : 'Brak singli i EP.'}</Text>}
                {list.map((t) => <TrackRow key={t.id} t={t} onPress={() => nav.open({ type: 'collection', id: t.id, title: t.title })} />)}
              </View>
            );
          })())}
        </Animated.ScrollView>
      )}
      {a && <View style={{ position: 'absolute', top: 0, left: 0 }}><BackBar /></View>}
    </View>
  );
}
