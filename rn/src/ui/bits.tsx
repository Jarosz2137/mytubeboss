import { Image } from 'expo-image';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Track } from '../sources/MusicSource';
import { C } from './theme';

export function Cover({ uri, size, radius = 8 }: { uri?: string; size: number; radius?: number }) {
  return (
    <Image source={uri ? { uri } : undefined} style={{ width: size, height: size, borderRadius: radius, backgroundColor: C.card }}
      contentFit="cover" transition={150} cachePolicy="memory-disk" recyclingKey={uri} />
  );
}

export function TrackRow({ t, onPress, active }: { t: Track; onPress: () => void; active?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.row, pressed && { opacity: .6 }]} accessibilityRole="button" accessibilityLabel={`${t.title}, ${t.artist}`}>
      <Cover uri={t.artworkUrl} size={52} radius={t.kind === 'artist' ? 26 : 8} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[st.title, active && { color: C.accent }]} numberOfLines={1}>{t.title}</Text>
        <Text style={st.sub} numberOfLines={1}>{t.artist}</Text>
      </View>
    </Pressable>
  );
}

export function SectionTitle({ children }: { children: string }) {
  return <Text style={st.section}>{children}</Text>;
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
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 6, minHeight: 64 },
  title: { color: C.text, fontSize: 16, fontWeight: '600' },
  sub: { color: C.sub, fontSize: 14, marginTop: 2 },
  section: { color: C.text, fontSize: 21, fontWeight: '800', letterSpacing: -.3, marginTop: 24, marginBottom: 10, paddingHorizontal: 16 },
  btn: { minHeight: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: C.accent, justifyContent: 'center', alignItems: 'center' },
  btnT: { color: '#140a12', fontWeight: '800', fontSize: 15 },
});
