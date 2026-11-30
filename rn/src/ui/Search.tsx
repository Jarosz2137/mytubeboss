import { useState } from 'react';
import { FlatList, TextInput, View } from 'react-native';

import type { Track } from '../sources/MusicSource';
import { YouTubeSource } from '../sources/YouTubeSource';
import { ErrorNote, Loading, SectionTitle, TrackRow } from './bits';
import { openItem } from './open';
import { C } from './theme';

type Row = { kind: 'title'; title: string } | { kind: 'item'; t: Track; list: Track[] };

export function Search() {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = async () => {
    if (!q.trim()) return;
    setBusy(true); setErr('');
    try {
      const sections = await YouTubeSource.search(q.trim());
      setRows(sections.flatMap((s) => [{ kind: 'title' as const, title: s.title }, ...s.items.map((t) => ({ kind: 'item' as const, t, list: s.items }))]));
    } catch (e: any) { setErr(e?.message || String(e)); }
    setBusy(false);
  };
  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: 16, paddingBottom: 4 }}>
        <TextInput value={q} onChangeText={setQ} onSubmitEditing={run} returnKeyType="search" placeholder="Wykonawcy, utwory, albumy"
          placeholderTextColor={C.sub} autoCorrect={false} accessibilityLabel="Szukaj"
          style={{ minHeight: 48, borderRadius: 14, backgroundColor: C.card, color: C.text, paddingHorizontal: 16, fontSize: 16 }} />
      </View>
      {busy && <Loading />}
      {!!err && <ErrorNote msg={err} onRetry={run} />}
      <FlatList data={rows} keyExtractor={(r, i) => (r.kind === 'title' ? 'h' + r.title : r.t.id) + i} keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: 160 }}
        renderItem={({ item }) => item.kind === 'title' ? <SectionTitle>{item.title}</SectionTitle> : <TrackRow t={item.t} onPress={() => openItem(item.t, item.list)} />} />
    </View>
  );
}
