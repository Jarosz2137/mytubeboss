import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import * as player from '../player/player';
import { Cover } from './bits';
import { C, fmt } from './theme';
import { usePlayer } from './usePlayer';

export function NowPlaying({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const s = usePlayer();
  const t = s.queue[s.index];
  const ins = useSafeAreaInsets();
  const [barW, setBarW] = useState(1);
  const pct = s.duration ? Math.min(1, s.position / s.duration) : 0;
  return (
    <Modal visible={visible && !!t} animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen">
      <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: ins.top + 8, paddingBottom: ins.bottom + 16, paddingHorizontal: 24 }}>
        <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Zwiń" style={{ alignSelf: 'center', padding: 8 }}>
          <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: C.line }} />
        </Pressable>
        {t && (
          <>
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ shadowColor: C.accent, shadowOpacity: .45, shadowRadius: 40, shadowOffset: { width: 0, height: 0 } }}>
                <Cover uri={t.artworkUrl} size={320} radius={18} />
              </View>
            </View>
            <Text style={{ color: C.text, fontSize: 26, fontWeight: '800' }} numberOfLines={1}>{t.title}</Text>
            <Text style={{ color: C.sub, fontSize: 17, marginTop: 4 }} numberOfLines={1}>{t.artist}</Text>
            <Pressable onLayout={(e) => setBarW(e.nativeEvent.layout.width)} accessibilityLabel="Pozycja w utworze"
              onPress={(e) => s.duration && void player.seek((e.nativeEvent.locationX / barW) * s.duration)}
              style={{ paddingVertical: 14, marginTop: 18 }}>
              <View style={{ height: 4, borderRadius: 2, backgroundColor: C.line }}>
                <View style={{ height: 4, borderRadius: 2, width: `${pct * 100}%`, backgroundColor: C.text }} />
              </View>
            </Pressable>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: C.sub, fontSize: 12 }}>{fmt(s.position)}</Text>
              <Text style={{ color: C.sub, fontSize: 12 }}>{s.loading ? `Ładuję ${(s.progress / 1048576).toFixed(1)} MB` : s.error ? s.error : `-${fmt(Math.max(0, s.duration - s.position))}`}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', marginTop: 18 }}>
              <Pressable onPress={() => void player.previous()} accessibilityLabel="Poprzedni" style={{ width: 64, height: 64, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: C.text, fontSize: 30 }}>⏮</Text></Pressable>
              <Pressable onPress={() => void player.toggle()} accessibilityLabel={s.playing ? 'Pauza' : 'Graj'}
                style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: C.text, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: C.bg, fontSize: 30 }}>{s.playing ? '❚❚' : '▶'}</Text>
              </Pressable>
              <Pressable onPress={() => void player.next()} accessibilityLabel="Następny" style={{ width: 64, height: 64, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: C.text, fontSize: 30 }}>⏭</Text></Pressable>
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}
