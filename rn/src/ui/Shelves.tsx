// Boss home shelves: quick picks (glass pages of 4 + "Odtwórz"), listen again (2-row tile grid)
// and the cover-flow shelf (cards tilt and fade toward the edges while scrolling).
import { useMemo, useRef } from 'react';
import { Animated, FlatList, Pressable, Text, View } from 'react-native';
import { Marquee, MarqueeGroup } from './Marquee';

import * as player from '../player/player';
import type { Section, Track } from '../sources/MusicSource';
import { recentTracks } from '../store/history';
import { Cover, SectionTitle, TrackRow, st } from './bits';
import { PlayIcon } from './icons';
import { openItem } from './open';
import { C, sh } from './theme';
import { useArea } from './wide';
import { Grid, GridCard } from './ShelfGrid';

const playable = (t: Track) => !t.kind || t.kind === 'song' || t.kind === 'video';

export function PlayChip({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 999, backgroundColor: 'rgba(255,255,255,.08)', borderWidth: .5, borderColor: 'rgba(255,255,255,.12)', transform: [{ scale: pressed ? .95 : 1 }] })}>
      <PlayIcon color="#fff" size={14} /><Text style={{ color: '#fff', fontSize: 13, fontWeight: '700' }}>Odtwórz</Text>
    </Pressable>
  );
}

export function QuickPicks({ s, c1, c2 }: { s: Section; c1?: string; c2?: string }) {
  const tracks = s.items.filter(playable);
  const { area, wide } = useArea(), PAGE_W = Math.round(area * .86);
  const pages: Track[][] = [];
  for (let i = 0; i < tracks.length; i += 4) pages.push(tracks.slice(i, i + 4));
  return (
    <View>
      <SectionTitle c1={c1} c2={c2} right={<PlayChip onPress={() => void player.playQueue(tracks, 0)} />}>{s.title || 'Szybki wybór'}</SectionTitle>
      {wide ? <Grid items={tracks} min={330} rows={4} gap={6} keyOf={(t, i) => t.id + i} render={(t) => <TrackRow t={t} glass onPress={() => openItem(t, tracks)} />} /> : <FlatList horizontal data={pages} keyExtractor={(_, i) => String(i)} showsHorizontalScrollIndicator={false}
        snapToInterval={PAGE_W + 16} decelerationRate="fast" contentContainerStyle={{ gap: 16, paddingHorizontal: 16 }}
        renderItem={({ item }) => (
          <View style={{ width: PAGE_W, backgroundColor: 'rgba(255,255,255,.04)', borderWidth: .5, borderColor: 'rgba(255,255,255,.07)', borderRadius: 18, paddingVertical: 8, paddingHorizontal: 10, gap: 4 }}>
            {item.map((t) => <TrackRow key={t.id} t={t} glass onPress={() => openItem(t, tracks)} />)}
          </View>
        )} />}
    </View>
  );
}

const AGAIN = 20; // cards on the listen again shelf
export function ListenAgain({ s, c1, c2 }: { s: Section; c1?: string; c2?: string }) {
  // YouTube fills this shelf from its own watch history, and plays in the app aren't reported to it, so the
  // shelf shrank to a few cards. Topped up with what was really played here.
  const items = useMemo(() => [...s.items, ...recentTracks(AGAIN - s.items.length, s.items.map((t) => t.id))], [s]);
  const cols: Track[][] = [];
  for (let i = 0; i < items.length; i += 2) cols.push(items.slice(i, i + 2));
  const tracks = items.filter(playable), { wide } = useArea();
  return (
    <View>
      {!!s.strapline && <Text style={{ fontSize: 12, color: C.dim, letterSpacing: 1, fontWeight: '700', marginTop: 26, marginBottom: -20, paddingHorizontal: 16 }}>{s.strapline.toUpperCase()}</Text>}
      <SectionTitle c1={c1} c2={c2}>{s.title || 'Posłuchaj jeszcze raz'}</SectionTitle>
      {wide ? <Grid items={items} min={150} keyOf={(t, i) => t.id + i} render={(t, w) => <GridCard t={t} w={w} onPress={() => openItem(t, tracks)} />} /> : <FlatList horizontal data={cols} keyExtractor={(_, i) => String(i)} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingHorizontal: 16 }}
        renderItem={({ item }) => (
          <View style={{ gap: 14 }}>
            {item.map((it, j) => (
              <Pressable key={it.id + j} onPress={() => openItem(it, tracks)} style={({ pressed }) => ({ width: 132, transform: [{ scale: pressed ? .94 : 1 }] })}>
                <View style={{ ...sh('#000', .55, 12, 10) }}>
                  <Cover uri={it.artworkUrl} size={132} radius={it.kind === 'artist' ? 66 : 16} />
                </View>
                <Marquee style={{ color: C.text, fontSize: 13 }} containerStyle={{ marginTop: 8 }}>{it.title}</Marquee>
              </Pressable>
            ))}
          </View>
        )} />}
    </View>
  );
}

const CARD = 150, GAP = 14;
export function CoverFlow({ s, c1, c2 }: { s: Section; c1?: string; c2?: string }) {
  const x = useRef(new Animated.Value(0)).current, { area: W, wide } = useArea();
  if (wide) return (
    <View>
      {!!s.title && <SectionTitle c1={c1} c2={c2}>{s.title}</SectionTitle>}
      <Grid items={s.items} min={165} keyOf={(t, i) => t.id + i} render={(t, w) => <GridCard t={t} w={w} onPress={() => openItem(t, playable(t) ? [t] : s.items)} />} />
    </View>
  );
  return (
    <View>
      {!!s.title && <SectionTitle c1={c1} c2={c2}>{s.title}</SectionTitle>}
      <Animated.FlatList horizontal data={s.items} keyExtractor={(t, i) => t.id + i} showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: GAP, paddingHorizontal: 16 }} scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: true })}
        renderItem={({ item, index }) => {
          const center = 16 + index * (CARD + GAP) + CARD / 2 - W / 2;
          const d = x.interpolate({ inputRange: [center - W * 1.6, center, center + W * 1.6], outputRange: [1.6, 0, -1.6], extrapolate: 'clamp' });
          return (
            <Pressable onPress={() => openItem(item, playable(item) ? [item] : s.items)} style={{ width: CARD }} accessibilityRole="button" accessibilityLabel={item.title}>
              {/* Android: drawn once into a GPU texture, then only moved/rotated/faded while scrolling
                  (without it every card with its shadow was redrawn in every frame). */}
              <Animated.View renderToHardwareTextureAndroid style={{ ...sh('#000', .55, 12, 10),
                opacity: d.interpolate({ inputRange: [-1.6, 0, 1.6], outputRange: [.52, 1, .52] }),
                transform: [{ perspective: 600 }, { rotateY: d.interpolate({ inputRange: [-1.6, 1.6], outputRange: ['22.4deg', '-22.4deg'] }) },
                  { scale: d.interpolate({ inputRange: [-1.6, 0, 1.6], outputRange: [.84, 1, .84] }) }] }}>
                <Cover uri={item.artworkUrl} size={CARD} radius={item.kind === 'artist' ? CARD / 2 : 16} />
              </Animated.View>
              <MarqueeGroup>
              <Marquee style={[st.title, { fontSize: 14, fontWeight: '600' }]} containerStyle={{ marginTop: 10 }}>{item.title}</Marquee>
              <Marquee style={[st.sub, { fontSize: 13 }]}>{item.kind === 'artist' ? 'Wykonawca' : item.artist}</Marquee>
              </MarqueeGroup>
            </Pressable>
          );
        }} />
    </View>
  );
}

/** Boss FeedSection: picks the shelf style for a section. */
export function FeedSection({ s, c1, c2 }: { s: Section; c1?: string; c2?: string }) {
  if (s.kind === 'quick') return <QuickPicks s={s} c1={c1} c2={c2} />;
  if (s.kind === 'again') return <ListenAgain s={s} c1={c1} c2={c2} />;
  const tracks = s.items.filter(playable);
  if (tracks.length >= s.items.length * .7) {
    return (
      <View>
        {!!s.title && <SectionTitle c1={c1} c2={c2}>{s.title}</SectionTitle>}
        {tracks.slice(0, 12).map((t, i) => <TrackRow key={t.id + i} t={t} onPress={() => openItem(t, tracks)} />)}
      </View>
    );
  }
  return <CoverFlow s={s} c1={c1} c2={c2} />;
}
