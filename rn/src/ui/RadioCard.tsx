// Radio Dripring on Home: one tap and you are in the middle of what is on. Your own station on top, genres in a row.
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';

import { MINE, STATIONS } from '../lib/genres';
import * as player from '../player/player';
import { useHistory } from '../store/history';
import { RADIO_NEEDS, onNow, radioReady, tuneIn, useRadioStatus } from '../store/radio';
import { Cover, SectionTitle } from './bits';
import { Eq } from './Eq';
import { tap } from './haptics';
import { PlayIcon } from './icons';
import { STATION_ART } from './stationArt';
import { C } from './theme';
import { useActive } from './useActive';
import { usePlayer } from './usePlayer';
import { Grid } from './ShelfGrid';
import { useArea } from './wide';

const Dot = () => <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: '#ff3b4e' }} />;
export function RadioCard({ c1, c2 }: { c1?: string; c2?: string }) {
  const p = usePlayer((s) => ({ station: s.station, playing: s.playing, loading: s.loading, error: s.error, t: s.queue[s.index] }));
  const { wide } = useArea();
  const st = useRadioStatus(), have = radioReady(useHistory()), active = useActive();
  const [, tick] = useState(0);
  // What is on changes by itself: looked up twice a minute while Home is on the screen.
  useEffect(() => { if (!active) return; const t = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(t); }, [active]);
  const press = (id: string, name: string) => { tap(true); if (p.station === name && !p.error) void player.toggle(); else void tuneIn(id); };
  const button = (id: string, name: string, size: number) => {
    const on = p.station === name;
    return (st.busy && st.id === id) || (on && p.loading) ? <ActivityIndicator color="#000" size="small" /> : on && p.playing ? <Eq on color="#000" size={size * .8} /> : <PlayIcon color="#000" size={size} />;
  };
  const mine = STATIONS[0], on = p.station === mine.name, t = on ? p.t : onNow(), ready = have >= RADIO_NEEDS;
  const err = st.id === MINE ? st.error : '';
  const line = err || (!ready ? `Rusza po ${RADIO_NEEDS} posłuchanych numerach, masz ${have}.` : st.busy && st.id === MINE ? 'Układam program…' : t ? [t.title, t.artist].filter(Boolean).join(' · ') : mine.about);
  const station = (s: (typeof STATIONS)[number], W: number) => {
          const here = p.station === s.name, song = here ? p.t : onNow(s.id), bad = st.id === s.id && st.error;
          return (
            <Pressable key={s.id} accessibilityRole="button" accessibilityLabel={`${here && p.playing ? 'Pauza' : 'Włącz'}, ${s.name}`} onPress={() => press(s.id, s.name)}
              style={({ pressed }) => ({ width: W, opacity: pressed ? .8 : 1 })}>
              <View style={{ width: W, height: W }}>
                <Image source={STATION_ART[s.id]} style={{ width: W, height: W, borderRadius: 16 }} contentFit="cover" transition={120} />
                {here && <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 16, borderWidth: 2.5, borderColor: '#fff' }} />}
                <View style={{ position: 'absolute', right: 9, bottom: 9, width: 36, height: 36, borderRadius: 18, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>{button(s.id, s.name, 16)}</View>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>{here && <Dot />}<Text numberOfLines={1} style={{ color: '#fff', fontSize: 15.5, fontWeight: '700', flexShrink: 1 }}>{s.name}</Text></View>
              <Text numberOfLines={2} style={{ color: bad ? '#ffb0b8' : C.sub, fontSize: 12.5, lineHeight: 16, minHeight: 32, marginTop: 2 }}>{bad || (st.busy && st.id === s.id ? 'Zbieram numery…' : song ? [song.title, song.artist].filter(Boolean).join(' · ') : s.about)}</Text>
            </Pressable>
          );
  };
  return (
    <View>
      <SectionTitle c1={c1} c2={c2}>Radio Dripring</SectionTitle>
      <Pressable disabled={!ready} accessibilityRole="button" accessibilityLabel={on && p.playing ? 'Pauza, Moje radio' : 'Włącz Moje radio'} onPress={() => press(MINE, mine.name)}
        style={({ pressed }) => ({ marginHorizontal: 16, borderRadius: 18, overflow: 'hidden', opacity: pressed ? .8 : ready ? 1 : .6 })}>
        <LinearGradient colors={['rgba(255,255,255,.13)', 'rgba(255,255,255,.04)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12 }}>
          {on && t ? <Cover uri={t.artworkUrl} size={72} radius={12} /> : <Image source={STATION_ART[MINE]} style={{ width: 72, height: 72, borderRadius: 12 }} contentFit="cover" />}
          <View style={{ flex: 1, gap: 3 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
              {ready && <Dot />}
              <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800' }}>{mine.name}</Text>
            </View>
            <Text numberOfLines={2} style={{ color: err ? '#ffb0b8' : C.sub, fontSize: 13.5, lineHeight: 18 }}>{line}</Text>
          </View>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: ready ? '#fff' : 'rgba(255,255,255,.2)', alignItems: 'center', justifyContent: 'center' }}>{button(MINE, mine.name, 20)}</View>
        </LinearGradient>
      </Pressable>
      {wide ? <View style={{ paddingTop: 16 }}><Grid items={STATIONS.slice(1)} min={138} keyOf={(x) => x.id} render={station} /></View>
        : <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingTop: 14, paddingBottom: 6 }}>{STATIONS.slice(1).map((x) => station(x, 148))}</ScrollView>}
    </View>
  );
}
