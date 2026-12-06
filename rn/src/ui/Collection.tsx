import { useEffect, useState } from 'react';
import { ActionSheetIOS, Alert, FlatList, Pressable, Text, View } from 'react-native';

import * as player from '../player/player';
import type { Track } from '../sources/MusicSource';
import { YouTubeSource } from '../sources/YouTubeSource';
import { cancelDownloadAll, downloadAll, isDownloaded, useDownloadQueue, useDownloads } from '../store/downloads';
import { deleteLocal, getLocal, isLocalId, renameLocal, useLocalLists } from '../store/local';
import { BackBar } from './BackBar';
import { Cover, ErrorNote, Loading, TrackRow, st } from './bits';
import { openTrackMenu } from './sheets';
import { nav } from './nav';
import { C } from './theme';
import { usePlayer } from './usePlayer';

export function Collection({ id, title }: { id: string; title: string }) {
  const [data, setData] = useState<{ title: string; subtitle?: string; artworkUrl?: string; tracks: Track[] } | null>(null);
  const [err, setErr] = useState('');
  const nowId = usePlayer((s) => s.queue[s.index]?.id);
  const local = isLocalId(id);
  const lists = useLocalLists();
  const dq = useDownloadQueue(id);
  useDownloads(); // re-render when a track finishes downloading
  const playable = (data?.tracks || []).filter((t) => !t.kind || t.kind === 'song' || t.kind === 'video');
  const have = playable.filter((t) => isDownloaded(t.id)).length;
  const allHere = playable.length > 0 && have === playable.length;
  const dlLabel = dq.progress ? `${dq.progress.done}/${dq.progress.total}` : dq.queued ? 'W kolejce' : allHere ? 'Pobrane' : 'Pobierz';
  const onDl = () => {
    if (dq.progress || dq.queued) { Alert.alert('Przerwać pobieranie?', undefined, [{ text: 'Nie', style: 'cancel' }, { text: 'Przerwij', style: 'destructive', onPress: () => cancelDownloadAll(id) }]); return; }
    if (allHere) return;
    downloadAll(id, playable);
  };
  const load = async () => {
    setErr('');
    if (local) { const l = getLocal(id); setData(l ? { title: l.title, subtitle: `${l.tracks.length} utw. · w telefonie`, artworkUrl: l.tracks[0]?.artworkUrl, tracks: l.tracks } : null); return; }
    try { setData(await YouTubeSource.playlist(id)); } catch (e: any) { setErr(e?.message || String(e)); }
  };
  useEffect(() => { void load(); }, [id, local ? lists : null]);
  const menu = () => ActionSheetIOS.showActionSheetWithOptions({ options: ['Zmień nazwę', 'Usuń playlistę', 'Anuluj'], destructiveButtonIndex: 1, cancelButtonIndex: 2 }, (i) => {
    if (i === 0) Alert.prompt('Nazwa playlisty', undefined, (t) => renameLocal(id, t), 'plain-text', data?.title);
    if (i === 1) Alert.alert('Usunąć playlistę?', data?.title, [{ text: 'Anuluj', style: 'cancel' }, { text: 'Usuń', style: 'destructive', onPress: () => { deleteLocal(id); nav.back(); } }]);
  });
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <BackBar right={local ? <Pressable onPress={menu} hitSlop={8} accessibilityLabel="Opcje playlisty" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontSize: 22 }}>•••</Text></Pressable> : undefined} />
      {!data && !err && <Loading />}
      {!!err && <ErrorNote msg={err} onRetry={load} />}
      {data && (
        <FlatList data={data.tracks} keyExtractor={(t, i) => t.id + i} contentContainerStyle={{ paddingBottom: 160 }}
          ListHeaderComponent={
            <View style={{ alignItems: 'center', padding: 16, gap: 10 }}>
              <View style={{ shadowColor: '#000', shadowOpacity: .55, shadowRadius: 18, shadowOffset: { width: 0, height: 12 } }}><Cover uri={data.artworkUrl} size={230} radius={16} /></View>
              <Text style={{ color: C.text, fontSize: 24, fontWeight: '800', textAlign: 'center' }}>{data.title || title}</Text>
              {!!data.subtitle && <Text style={{ color: C.sub, textAlign: 'center' }}>{data.subtitle}</Text>}
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Pressable style={st.btn} onPress={() => void player.playQueue(data.tracks, 0)} disabled={!data.tracks.length}><Text style={st.btnT}>Odtwórz</Text></Pressable>
                <Pressable style={[st.btn, { backgroundColor: C.card }]} disabled={!data.tracks.length}
                  onPress={() => { const q = [...data.tracks].sort(() => Math.random() - .5); void player.playQueue(q, 0); }}>
                  <Text style={[st.btnT, { color: C.text }]}>Losowo</Text>
                </Pressable>
                <Pressable style={[st.btn, { backgroundColor: C.card }]} disabled={!playable.length} onPress={onDl}
                  accessibilityLabel={allHere ? 'Wszystkie utwory są pobrane' : 'Pobierz całą playlistę na telefon'}>
                  <Text style={[st.btnT, { color: allHere ? '#7ee2a8' : C.text }]}>{dlLabel}</Text>
                </Pressable>
              </View>
            </View>}
          ListEmptyComponent={local ? <Text style={{ color: C.sub, textAlign: 'center', padding: 24 }}>Pusta playlista. Przytrzymaj dowolny utwór i wybierz „Dodaj do”.</Text> : undefined}
          renderItem={({ item, index }) => <TrackRow t={item} active={nowId === item.id} onPress={() => void player.playQueue(data.tracks, index)} onLongPress={local ? () => openTrackMenu(item, { inList: { id, index } }) : undefined} />} />
      )}
    </View>
  );
}
