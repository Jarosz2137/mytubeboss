import type React from 'react';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Track } from '../sources/MusicSource';
import { openTrackMenu } from './sheets';
import { C } from './theme';

export function Cover({ uri, size, radius = 8 }: { uri?: string; size: number; radius?: number }) {
  return (
    <Image source={uri ? { uri } : undefined} style={{ width: size, height: size, borderRadius: radius, backgroundColor: C.card }}
      contentFit="cover" transition={150} cachePolicy="memory-disk" recyclingKey={uri} />
  );
}

export function TrackRow({ t, onPress, active, glass, onLongPress, right }: { t: Track; onPress: () => void; active?: boolean; glass?: boolean; onLongPress?: () => void; right?: React.ReactNode }) {
  const playable = !t.kind || t.kind === 'song' || t.kind === 'video';
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress || (playable ? () => openTrackMenu(t) : undefined)} delayLongPress={350} style={({ pressed }) => [glass ? st.qpRow : st.row, pressed && { backgroundColor: 'rgba(255,255,255,.06)' }]} accessibilityRole="button" accessibilityLabel={`${t.title}, ${t.artist}`}>
      <View style={glass ? st.coverShadow : undefined}>
        <Cover uri={t.artworkUrl} size={glass ? 50 : 48} radius={t.kind === 'artist' ? 25 : glass ? 9 : 6} />
      </View>
      <View style={[{ flex: 1, minWidth: 0 }, !glass && st.rowText]}>
        <Text style={[st.title, active && { color: C.accent }]} numberOfLines={1}>{t.title}</Text>
        <Text style={st.sub} numberOfLines={1}>{t.artist}</Text>
      </View>
      {right}
    </Pressable>
  );
}

// Boss section title: neon tick on the left, gradient cream -> cover colors with a soft glow.
export function SectionTitle({ children, c1 = C.c1, c2 = C.c2 }: { children: string; c1?: string; c2?: string }) {
  return (
    <View style={st.secHead}>
      <View style={{ shadowColor: c1, shadowOpacity: .9, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } }}>
        <LinearGradient colors={['#ffe08a', c1, c2]} style={{ width: 4, height: 18, borderRadius: 2 }} />
      </View>
      <Text style={st.section} numberOfLines={1}>{children}</Text>
    </View>
  );
}

export function Loading() { return <ActivityIndicator color={C.accent} style={{ marginTop: 40 }} />; }

export function ErrorNote({ msg, onRetry }: { msg: string; onRetry?: () => void }) {
  return (
    <View style={{ padding: 24, alignItems: 'center', gap: 12 }}>
      <Text style={{ color: C.sub, textAlign: 'center' }}>{msg}</Text>
      {onRetry && <Pressable onPress={onRetry} style={st.btn}><Text style={st.btnT}>Spróbuj ponownie</Text></Pressable>}
    </View>
  );
}

export const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 9, minHeight: 64 },
  rowText: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line, paddingBottom: 9, marginBottom: -9 },
  qpRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6, paddingHorizontal: 4, borderRadius: 12, minHeight: 60 },
  coverShadow: { shadowColor: '#000', shadowOpacity: .4, shadowRadius: 8, shadowOffset: { width: 0, height: 6 } },
  title: { color: C.text, fontSize: 15.5 },
  sub: { color: C.sub, fontSize: 13, marginTop: 2 },
  secHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 30, marginBottom: 12, paddingHorizontal: 16 },
  section: { color: C.text, fontSize: 22, fontWeight: '700', letterSpacing: -.2, flexShrink: 1 },
  btn: { minHeight: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: C.accent, justifyContent: 'center', alignItems: 'center' },
  btnT: { color: '#fff', fontWeight: '800', fontSize: 15 },
});
