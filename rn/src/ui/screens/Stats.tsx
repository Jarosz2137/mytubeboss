// Shared bits for Dripped and Music DNA (Boss .chips / .wr-* look).
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, Text, View } from 'react-native';
import { Marquee, MarqueeGroup } from '../Marquee';

import type { Track } from '../../sources/MusicSource';
import { Cover } from '../bits';
import { C } from '../theme';

export const rowTrack = (x: { id: string; title: string; subtitle: string; thumb: string }): Track =>
  ({ id: x.id, title: x.title, artist: x.subtitle, artworkUrl: x.thumb || undefined, source: 'youtube', kind: 'song' });

export function Chips<T>({ items, value, onChange }: { items: [T, string][]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginVertical: 6 }}>
      {items.map(([v, l]) => {
        const on = v === value;
        return (
          <Pressable key={l} onPress={() => onChange(v)} accessibilityRole="button" accessibilityState={{ selected: on }}
            style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, overflow: 'hidden', borderWidth: .5, borderColor: on ? 'transparent' : 'rgba(255,255,255,.1)', backgroundColor: on ? '#fff' : 'rgba(255,255,255,.07)' }}>
            <Text style={{ color: on ? '#0a0a0c' : C.text, fontSize: 14, fontWeight: '600' }}>{l}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function RankRow({ rank, title, sub, thumb, n, round, onPress, rankColor = '#ffe08a' }: { rank: string; title: string; sub: string; thumb?: string; n: string; round?: boolean; onPress?: () => void; rankColor?: string }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 14, backgroundColor: pressed ? 'rgba(255,255,255,.08)' : 'rgba(255,255,255,.04)' })}>
      <Text style={{ width: 26, fontSize: 18, fontWeight: '800', color: rankColor, textAlign: 'center' }}>{rank}</Text>
      <Cover uri={thumb} size={48} radius={round ? 24 : 6} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <MarqueeGroup>
        <Marquee style={{ color: '#fff', fontSize: 15, fontWeight: '700' }}>{title}</Marquee>
        <Marquee style={{ color: 'rgba(255,255,255,.65)', fontSize: 12.5 }}>{sub}</Marquee>
        </MarqueeGroup>
      </View>
      <Text style={{ color: 'rgba(255,255,255,.75)', fontSize: 13, fontWeight: '700' }}>{n}</Text>
    </Pressable>
  );
}

export function HourBars({ hours, peak, c1 = C.c1, labels = ['0', '6', '12', '18', '23'] }: { hours: number[]; peak: number; c1?: string; labels?: string[] }) {
  const max = Math.max(...hours) || 1;
  // Bars grow up once when the chart appears (native driver, staggered left to right).
  const grow = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(grow, { toValue: 1, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(); }, []);
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 70 }}>
        {hours.map((v, i) => (
          <View key={i} style={{ flex: 1, height: '100%', justifyContent: 'flex-end' }}>
            <Animated.View style={{ height: `${Math.max(4, (100 * v) / max)}%`, borderRadius: 3, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,.18)', transformOrigin: 'bottom',
              transform: [{ scaleY: grow.interpolate({ inputRange: [0, .001 + i * .015, .401 + i * .015], outputRange: [0, 0, 1], extrapolate: 'clamp' }) }] }}>
              {i === peak && <LinearGradient colors={['#ffe08a', c1]} style={{ flex: 1 }} />}
            </Animated.View>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
        {labels.map((l) => <Text key={l} style={{ fontSize: 11, color: 'rgba(255,255,255,.5)' }}>{l}</Text>)}
      </View>
    </View>
  );
}

export const Kicker = ({ children, color = '#ffe08a' }: { children: string; color?: string }) =>
  <Text style={{ fontSize: 12, fontWeight: '800', letterSpacing: 3.6, color, marginTop: 6, paddingHorizontal: 16 }}>{children}</Text>;
export const H2 = ({ children }: { children: string }) =>
  <Text style={{ color: '#fff', fontSize: 21, fontWeight: '700', letterSpacing: -.3, marginTop: 26, marginBottom: 12 }}>{children}</Text>;
