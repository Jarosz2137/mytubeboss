import { Pressable, Text, View } from 'react-native';
import { Marquee, MarqueeGroup } from './Marquee';

import type { Track } from '../sources/MusicSource';
import { Cover, st } from './bits';
import { openItem } from './open';

export function Card({ t, list }: { t: Track; list: Track[] }) {
  return (
    <Pressable onPress={() => openItem(t, list)} style={({ pressed }) => [{ width: 150 }, pressed && { transform: [{ scale: .94 }] }]} accessibilityRole="button" accessibilityLabel={t.title}>
      <View style={{ shadowColor: '#000', shadowOpacity: .55, shadowRadius: 12, shadowOffset: { width: 0, height: 10 } }}>
        <Cover uri={t.artworkUrl} size={150} radius={t.kind === 'artist' ? 75 : 16} />
      </View>
      <MarqueeGroup>
      <Marquee style={[st.title, { fontSize: 14, fontWeight: '600' }]} containerStyle={{ marginTop: 10 }}>{t.title}</Marquee>
      <Marquee style={[st.sub, { fontSize: 13 }]}>{t.kind === 'artist' ? 'Wykonawca' : t.artist}</Marquee>
      </MarqueeGroup>
    </Pressable>
  );
}
