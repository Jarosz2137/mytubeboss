import { useCallback, useEffect, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { Dimensions, FlatList, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';

import type { Section, Track } from '../sources/MusicSource';
import { YouTubeSource } from '../sources/YouTubeSource';
import { Cover, ErrorNote, Loading, SectionTitle, TrackRow, st } from './bits';
import { usePalette } from './colors';
import { Emblem } from './Emblem';
import { openItem } from './open';
import { Wordmark } from './Wordmark';
import { C } from './theme';
import { usePlayer } from './usePlayer';

export function Card({ t, list }: { t: Track; list: Track[] }) {
  return (
    <Pressable onPress={() => openItem(t, list)} style={({ pressed }) => [{ width: 150 }, pressed && { transform: [{ scale: .94 }] }]} accessibilityRole="button" accessibilityLabel={t.title}>
      <View style={{ shadowColor: '#000', shadowOpacity: .55, shadowRadius: 12, shadowOffset: { width: 0, height: 10 } }}>
        <Cover uri={t.artworkUrl} size={150} radius={t.kind === 'artist' ? 75 : 16} />
      </View>
      <Text style={[st.title, { fontSize: 14, fontWeight: '600', marginTop: 10 }]} numberOfLines={1}>{t.title}</Text>
      <Text style={[st.sub, { fontSize: 13 }]} numberOfLines={1}>{t.kind === 'artist' ? 'Wykonawca' : t.artist}</Text>
    </Pressable>
  );
}

const PAGE_W = Math.round(Dimensions.get('window').width * .86);
// Boss quick picks: glass pages of four rows, swiped sideways.
function QuickPicks({ items }: { items: Track[] }) {
  const pages: Track[][] = [];
  for (let i = 0; i < Math.min(items.length, 16); i += 4) pages.push(items.slice(i, i + 4));
  return (
    <FlatList horizontal data={pages} keyExtractor={(_, i) => String(i)} showsHorizontalScrollIndicator={false}
      snapToInterval={PAGE_W + 16} decelerationRate="fast" contentContainerStyle={{ gap: 16, paddingHorizontal: 16 }}
      renderItem={({ item }) => (
        <View style={{ width: PAGE_W, backgroundColor: 'rgba(255,255,255,.04)', borderWidth: .5, borderColor: 'rgba(255,255,255,.07)', borderRadius: 18, paddingVertical: 8, paddingHorizontal: 10, gap: 4 }}>
          {item.map((t) => <TrackRow key={t.id} t={t} glass onPress={() => openItem(t, items)} />)}
        </View>
      )} />
  );
}

const mixHex = (a: string, b: string, k: number) => {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((x >> s) & 255) * k + ((y >> s) & 255) * (1 - k));
  return '#' + [ch(16), ch(8), ch(0)].map((v) => v.toString(16).padStart(2, '0')).join('');
};

const greeting = () => { const h = new Date().getHours(); return h < 5 ? 'Nocna zmiana' : h < 12 ? 'Dzień dobry' : h < 18 ? 'Siema' : 'Dobry wieczór'; };

export function Home({ ready }: { ready: boolean }) {
  const [sections, setSections] = useState<Section[] | null>(null);
  const [err, setErr] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    setErr('');
    try { setSections(await YouTubeSource.home()); } catch (e: any) { setErr(e?.message || String(e)); }
  }, []);
  useEffect(() => { if (ready) void load(); }, [ready, load]);
  const p = usePlayer();
  const pal = usePalette(p.queue[p.index]?.artworkUrl);

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 160 }} refreshControl={<RefreshControl tintColor={C.accent} refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
      <LinearGradient colors={[mixHex(pal?.c2 || '#3a1450', '#0d0820', .28), 'rgba(13,8,32,0)']}
        style={{ paddingTop: 18, paddingHorizontal: 20, paddingBottom: 22, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, marginBottom: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <View style={{ flexShrink: 1, gap: 6 }}>
            <Text style={{ color: 'rgba(255,255,255,.75)', fontSize: 15, fontWeight: '700', letterSpacing: .3 }}>{greeting()}</Text>
            <Wordmark size={36} />
          </View>
          <View style={{ marginRight: -6 }}><Emblem size={112} c1={pal?.c1} c2={pal?.c2} c3={pal?.c3} /></View>
        </View>
        {!!p.queue[p.index] && (
          <View style={{ marginTop: 14, alignSelf: 'flex-start', maxWidth: '86%', flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 999, backgroundColor: 'rgba(255,255,255,.07)', borderWidth: .5, borderColor: 'rgba(255,255,255,.12)' }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 12 }}>
              {[.6, 1, .4].map((h, i) => <View key={i} style={{ width: 3, height: 12 * (p.playing ? h : .3), borderRadius: 1, backgroundColor: pal?.accent || C.accent }} />)}
            </View>
            <Text style={{ color: 'rgba(255,255,255,.75)', fontSize: 13, fontWeight: '600', flexShrink: 1 }} numberOfLines={1}>
              {p.queue[p.index].title} · {p.queue[p.index].artist}
            </Text>
          </View>
        )}
      </LinearGradient>
      {!sections && !err && <Loading />}
      {!!err && <ErrorNote msg={err} onRetry={load} />}
      {sections?.map((s, si) => {
        const songs = s.items.every((x) => !x.kind || x.kind === 'song' || x.kind === 'video');
        return (
          <View key={s.title + si}>
            <SectionTitle c1={pal?.c1} c2={pal?.c2}>{s.title}</SectionTitle>
            {songs && si === 0
              ? <QuickPicks items={s.items} />
              : <FlatList horizontal data={s.items} keyExtractor={(t, i) => t.id + i} showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 14, paddingHorizontal: 16 }} renderItem={({ item }) => <Card t={item} list={s.items} />} />}
          </View>
        );
      })}
    </ScrollView>
  );
}
