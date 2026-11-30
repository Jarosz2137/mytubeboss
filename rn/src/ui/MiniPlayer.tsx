import { Pressable, Text, View } from 'react-native';

import * as player from '../player/player';
import { Cover } from './bits';
import { C } from './theme';
import { usePlayer } from './usePlayer';

export function MiniPlayer({ onOpen }: { onOpen: () => void }) {
  const s = usePlayer();
  const t = s.queue[s.index];
  if (!t) return null;
  const pct = s.duration ? Math.min(1, s.position / s.duration) : 0;
  return (
    <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Teraz gra ${t.title}`}
      style={{ marginHorizontal: 8, marginBottom: 6, borderRadius: 14, backgroundColor: C.card, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8 }}>
        <Cover uri={t.artworkUrl} size={44} radius={8} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: C.text, fontWeight: '700' }} numberOfLines={1}>{t.title}</Text>
          <Text style={{ color: s.error ? C.accent : C.sub, fontSize: 13 }} numberOfLines={1}>
            {s.error || (s.loading ? `Ładuję… ${(s.progress / 1048576).toFixed(1)} MB` : t.artist)}
          </Text>
        </View>
        <Pressable onPress={() => void player.toggle()} hitSlop={8} accessibilityLabel={s.playing ? 'Pauza' : 'Graj'} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: C.text, fontSize: 24 }}>{s.playing ? '❚❚' : '▶'}</Text>
        </Pressable>
        <Pressable onPress={() => void player.next()} hitSlop={8} accessibilityLabel="Następny" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: C.text, fontSize: 20 }}>⏭</Text>
        </Pressable>
      </View>
      <View style={{ height: 2, backgroundColor: C.line }}><View style={{ height: 2, width: `${pct * 100}%`, backgroundColor: C.accent }} /></View>
    </Pressable>
  );
}
