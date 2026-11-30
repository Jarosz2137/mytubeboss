// Now playing, laid out like Boss: cover-colored backdrop, glowing cover, previous/next labels,
// big title, scrubber with times, Boss transport icons. Colors come only from the cover.
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import * as player from '../player/player';
import { Cover } from './bits';
import { DiscoveryLink } from './Discovery';
import { SheetHost, openDiscovery, openTrackMenu } from './sheets';
import { SwipeDown } from './gestures';
import { usePalette } from './colors';
import { ChevronDown, NextIcon, PauseIcon, PlayIcon, PrevIcon, RepeatIcon, ShuffleIcon } from './icons';
import { C, fmt } from './theme';
import { usePlayer } from './usePlayer';

const mix = (hex: string, toward: string, k: number) => {
  const a = parseInt(hex.slice(1), 16), b = parseInt(toward.slice(1), 16);
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
  return '#' + [ch(16), ch(8), ch(0)].map((x) => x.toString(16).padStart(2, '0')).join('');
};

export function NowPlaying({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const s = usePlayer();
  const t = s.queue[s.index];
  const prev = s.queue[s.index - 1], nxt = s.queue[s.index + 1];
  const pal = usePalette(t?.artworkUrl);
  const ins = useSafeAreaInsets();
  const [barW, setBarW] = useState(1);
  const pct = s.duration ? Math.min(1, s.position / s.duration) : 0;
  const c1 = pal?.c1 || '#3a2a4a', accent = pal?.accent || C.accent;
  const label = { color: 'rgba(255,255,255,.55)', fontSize: 11, fontWeight: '800' as const, letterSpacing: 2.2 };
  return (
    <Modal visible={visible && !!t} animationType="slide" onRequestClose={onClose} presentationStyle="overFullScreen" transparent>
     <SwipeDown onClose={onClose} both>
      <LinearGradient colors={[mix(c1, '#0b0a10', .35), mix(c1, '#0b0a10', .78), '#0b0a10']} locations={[0, .55, 1]}
        style={{ flex: 1, paddingTop: ins.top + 6, paddingBottom: ins.bottom + 12, paddingHorizontal: 24 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Zwiń odtwarzacz"
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -8 }}>
            <ChevronDown color="#fff" />
          </Pressable>
          <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,.3)' }} />
          <Pressable onPress={() => t && openTrackMenu(t, { fromPlayer: true })} hitSlop={10} accessibilityRole="button" accessibilityLabel="Opcje utworu"
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -8 }}>
            <Text style={{ color: '#fff', fontSize: 20, letterSpacing: 1 }}>•••</Text>
          </Pressable>
        </View>
        {t && (
          <>
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ shadowColor: accent, shadowOpacity: .55, shadowRadius: 46, shadowOffset: { width: 0, height: 0 }, borderRadius: 18 }}>
                <Cover uri={t.artworkUrl} size={318} radius={18} />
              </View>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 16 }}>
              <Pressable style={{ flex: 1 }} onPress={() => void player.previous()} disabled={!prev}>
                <Text style={label}>‹ POPRZEDNIO</Text>
                <Text style={{ color: C.text, fontSize: 15, marginTop: 4 }} numberOfLines={1}>{prev?.title || '—'}</Text>
              </Pressable>
              <Pressable style={{ flex: 1, alignItems: 'flex-end' }} onPress={() => void player.next()} disabled={!nxt}>
                <Text style={label}>NASTĘPNIE ›</Text>
                <Text style={{ color: C.text, fontSize: 15, marginTop: 4 }} numberOfLines={1}>{nxt?.title || '—'}</Text>
              </Pressable>
            </View>
            <Text style={{ color: '#fff', fontSize: 30, fontWeight: '900', letterSpacing: -.6, marginTop: 18 }} numberOfLines={1}>{t.title}</Text>
            <Text style={{ color: 'rgba(255,255,255,.7)', fontSize: 20, marginTop: 2 }} numberOfLines={1}>{t.artist}</Text>
            <Pressable onLayout={(e) => setBarW(e.nativeEvent.layout.width)} accessibilityLabel="Pozycja w utworze"
              onPress={(e) => { if (s.duration) void player.seek((e.nativeEvent.locationX / barW) * s.duration); }}
              style={{ paddingVertical: 14, marginTop: 14 }}>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,.18)' }}>
                <View style={{ height: 6, borderRadius: 3, width: `${pct * 100}%`, backgroundColor: '#fff' }} />
              </View>
            </Pressable>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: 'rgba(255,255,255,.6)', fontSize: 13 }}>{fmt(s.position)}</Text>
              <Text style={{ color: s.error ? accent : 'rgba(255,255,255,.6)', fontSize: 13 }} numberOfLines={1}>
                {s.loading ? `Ładuję ${(s.progress / 1048576).toFixed(1)} MB` : s.error || `-${fmt(Math.max(0, s.duration - s.position))}`}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16 }}>
              <Pressable onPress={player.shuffleRest} accessibilityLabel="Losowo" style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
                <ShuffleIcon color="rgba(255,255,255,.75)" />
              </Pressable>
              <Pressable onPress={() => void player.previous()} accessibilityLabel="Poprzedni utwór" style={{ width: 64, height: 64, alignItems: 'center', justifyContent: 'center' }}>
                <PrevIcon color="#fff" size={40} />
              </Pressable>
              <Pressable onPress={() => void player.toggle()} accessibilityLabel={s.playing ? 'Pauza' : 'Odtwórz'} style={{ width: 80, height: 80, alignItems: 'center', justifyContent: 'center' }}>
                {s.playing ? <PauseIcon color="#fff" size={46} /> : <PlayIcon color="#fff" size={46} />}
              </Pressable>
              <Pressable onPress={() => void player.next()} accessibilityLabel="Następny utwór" style={{ width: 64, height: 64, alignItems: 'center', justifyContent: 'center' }}>
                <NextIcon color="#fff" size={40} />
              </Pressable>
              <Pressable onPress={player.toggleRepeat} accessibilityLabel={s.repeat === 'one' ? 'Powtarzanie utworu włączone' : 'Powtarzaj utwór'}
                style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
                <RepeatIcon color={s.repeat === 'one' ? accent : 'rgba(255,255,255,.75)'} />
                {s.repeat === 'one' && <View style={{ position: 'absolute', bottom: 4, width: 16, height: 2, borderRadius: 1, backgroundColor: accent }} />}
              </Pressable>
            </View>
            <View style={{ marginTop: 10 }}><DiscoveryLink accent={accent} onPress={() => t && openDiscovery(t, true)} /></View>
          </>
        )}
      </LinearGradient>
     </SwipeDown>
     <SheetHost inPlayer c1={c1} />
    </Modal>
  );
}
