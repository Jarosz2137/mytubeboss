import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';

import type { Section, Track } from '../sources/MusicSource';
import { YouTubeSource } from '../sources/YouTubeSource';
import { Cover, ErrorNote, Loading, SectionTitle, TrackRow, st } from './bits';
import { Emblem } from './Emblem';
import { openItem } from './open';
import { Wordmark } from './Wordmark';
import { C } from './theme';

function Card({ t, list }: { t: Track; list: Track[] }) {
  return (
    <Pressable onPress={() => openItem(t, list)} style={({ pressed }) => [{ width: 150 }, pressed && { opacity: .6 }]} accessibilityRole="button" accessibilityLabel={t.title}>
      <Cover uri={t.artworkUrl} size={150} radius={t.kind === 'artist' ? 75 : 10} />
      <Text style={[st.title, { fontSize: 14, marginTop: 8 }]} numberOfLines={1}>{t.title}</Text>
      <Text style={[st.sub, { fontSize: 13 }]} numberOfLines={1}>{t.artist}</Text>
    </Pressable>
  );
}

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

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 160 }} refreshControl={<RefreshControl tintColor={C.accent} refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
      <View style={{ paddingHorizontal: 16, paddingTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View>
          <Text style={{ color: C.sub, fontSize: 15, fontWeight: '700' }}>{greeting()}</Text>
          <Wordmark size={38} />
        </View>
        <Emblem size={104} />
      </View>
      {!sections && !err && <Loading />}
      {!!err && <ErrorNote msg={err} onRetry={load} />}
      {sections?.map((s, si) => {
        const songs = s.items.every((x) => !x.kind || x.kind === 'song' || x.kind === 'video');
        return (
          <View key={s.title + si}>
            <SectionTitle>{s.title}</SectionTitle>
            {songs && si === 0
              ? s.items.slice(0, 8).map((t) => <TrackRow key={t.id} t={t} onPress={() => openItem(t, s.items)} />)
              : <FlatList horizontal data={s.items} keyExtractor={(t, i) => t.id + i} showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 14, paddingHorizontal: 16 }} renderItem={({ item }) => <Card t={item} list={s.items} />} />}
          </View>
        );
      })}
    </ScrollView>
  );
}
