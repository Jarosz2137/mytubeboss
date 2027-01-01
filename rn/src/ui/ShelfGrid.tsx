// A shelf in a big window: as many cards in a row as fit, filling the width, the first rows at once and the rest on a
// button. On the phone the same shelves are strips to swipe (Shelves.tsx); with a mouse a strip is a chore.
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import type { Track } from '../sources/MusicSource';
import { Cover, st } from './bits';
import { Marquee, MarqueeGroup } from './Marquee';
import { C, sh } from './theme';
import { useArea } from './wide';

const PAD = 16, GAP = 18;
/** How many cards at least `min` points wide fit beside the menu, and how wide each one gets. */
export function useColumns(min: number, gap = GAP) {
  const room = useArea().area - 2 * PAD, n = Math.max(1, Math.floor((room + gap) / (min + gap)));
  return { n, w: Math.floor((room - gap * (n - 1)) / n) };
}

export function Grid<T>({ items, min, rows = 2, gap = GAP, keyOf, render }: { items: T[]; min: number; rows?: number; gap?: number; keyOf: (t: T, i: number) => string; render: (t: T, w: number) => React.ReactNode }) {
  const { n, w } = useColumns(min, gap), [all, setAll] = useState(false), most = n * rows;
  return (
    <View style={{ paddingHorizontal: PAD }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
        {(all ? items : items.slice(0, most)).map((t, i) => <View key={keyOf(t, i)} style={{ width: w }}>{render(t, w)}</View>)}
      </View>
      {items.length > most && (
        <Pressable onPress={() => setAll(!all)} accessibilityRole="button" style={({ pressed, hovered }: any) => ({ alignSelf: 'flex-start', marginTop: 12, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, backgroundColor: hovered ? 'rgba(255,255,255,.12)' : 'rgba(255,255,255,.06)', opacity: pressed ? .6 : 1 })}>
          <Text style={{ color: C.text, fontSize: 13, fontWeight: '700' }}>{all ? 'Zwiń' : `Pokaż wszystko (${items.length})`}</Text>
        </Pressable>
      )}
    </View>
  );
}

export function GridCard({ t, w, onPress }: { t: Track; w: number; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={t.title} style={({ pressed, hovered }: any) => ({ opacity: pressed ? .7 : 1, transform: [{ scale: hovered && !pressed ? 1.025 : 1 }] })}>
      <View style={sh('#000', .5, 12, 8)}><Cover uri={t.artworkUrl} size={w} radius={t.kind === 'artist' ? w / 2 : 14} /></View>
      <MarqueeGroup>
        <Marquee style={[st.title, { fontSize: 14, fontWeight: '600' }]} containerStyle={{ marginTop: 9 }}>{t.title}</Marquee>
        <Marquee style={[st.sub, { fontSize: 13 }]}>{t.kind === 'artist' ? 'Wykonawca' : t.artist || ' '}</Marquee>
      </MarqueeGroup>
    </Pressable>
  );
}
