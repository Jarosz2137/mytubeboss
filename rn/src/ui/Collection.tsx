import { useEffect, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';

import * as player from '../player/player';
import type { Track } from '../sources/MusicSource';
import { YouTubeSource } from '../sources/YouTubeSource';
import { Cover, ErrorNote, Loading, TrackRow, st } from './bits';
import { nav } from './nav';
import { C } from './theme';
import { usePlayer } from './usePlayer';

export function Collection({ id, title }: { id: string; title: string }) {
  const [data, setData] = useState<{ title: string; subtitle?: string; artworkUrl?: string; tracks: Track[] } | null>(null);
  const [err, setErr] = useState('');
  const ps = usePlayer();
  const now = ps.queue[ps.index];
  const load = async () => { setErr(''); try { setData(await YouTubeSource.playlist(id)); } catch (e: any) { setErr(e?.message || String(e)); } };
  useEffect(() => { void load(); }, [id]);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Pressable onPress={nav.back} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 }} accessibilityRole="button" accessibilityLabel="Wstecz">
        <Text style={{ color: C.accent, fontSize: 16, fontWeight: '700' }}>‹ Wstecz</Text>
      </Pressable>
      {!data && !err && <Loading />}
      {!!err && <ErrorNote msg={err} onRetry={load} />}
      {data && (
        <FlatList data={data.tracks} keyExtractor={(t, i) => t.id + i} contentContainerStyle={{ paddingBottom: 160 }}
          ListHeaderComponent={
            <View style={{ alignItems: 'center', padding: 16, gap: 10 }}>
              <Cover uri={data.artworkUrl} size={220} radius={14} />
              <Text style={{ color: C.text, fontSize: 24, fontWeight: '800', textAlign: 'center' }}>{data.title || title}</Text>
              {!!data.subtitle && <Text style={{ color: C.sub, textAlign: 'center' }}>{data.subtitle}</Text>}
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Pressable style={st.btn} onPress={() => void player.playQueue(data.tracks, 0)} disabled={!data.tracks.length}><Text style={st.btnT}>Odtwórz</Text></Pressable>
                <Pressable style={[st.btn, { backgroundColor: C.card }]} disabled={!data.tracks.length}
                  onPress={() => { const q = [...data.tracks].sort(() => Math.random() - .5); void player.playQueue(q, 0); }}>
                  <Text style={[st.btnT, { color: C.text }]}>Losowo</Text>
                </Pressable>
              </View>
            </View>}
          renderItem={({ item, index }) => <TrackRow t={item} active={now?.id === item.id} onPress={() => void player.playQueue(data.tracks, index)} />} />
      )}
    </View>
  );
}
