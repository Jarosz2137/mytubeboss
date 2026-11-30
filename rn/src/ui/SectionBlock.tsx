// Boss Section: mostly tracks -> up to 12 rows, otherwise a shelf of cover cards.
import { FlatList, View } from 'react-native';

import type { Section } from '../sources/MusicSource';
import { SectionTitle, TrackRow } from './bits';
import { Card } from './Card';
import { openItem } from './open';

const playable = (k?: string) => !k || k === 'song' || k === 'video';

export function SectionBlock({ s, c1, c2 }: { s: Section; c1?: string; c2?: string }) {
  const tracks = s.items.filter((t) => playable(t.kind));
  const rows = tracks.length >= s.items.length * .7;
  return (
    <View>
      {!!s.title && <SectionTitle c1={c1} c2={c2}>{s.title}</SectionTitle>}
      {rows
        ? tracks.slice(0, 12).map((t, i) => <TrackRow key={t.id + i} t={t} onPress={() => openItem(t, tracks)} />)
        : <FlatList horizontal data={s.items} keyExtractor={(t, i) => t.id + i} showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 14, paddingHorizontal: 16 }} renderItem={({ item }) => <Card t={item} list={s.items} />} />}
    </View>
  );
}
