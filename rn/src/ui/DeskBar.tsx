// The player bar of the big window: the song on the left, the buttons and the time line in the middle, the player's
// panels on the right. A click on the song opens the whole player.
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import * as player from '../player/player';
import { toggleLike, useLiked } from '../store/likes';
import { Cover } from './bits';
import { usePalette } from './colors';
import { NextIcon, PrevIcon, RepeatIcon, ShuffleIcon } from './icons';
import { Marquee, MarqueeGroup } from './Marquee';
import { type Panel, Scrubber } from './NowPlaying';
import { PlayPause } from './PlayPause';
import { ArtistLine } from './Resident';
import { C } from './theme';
import { usePlayer } from './usePlayer';
import { BAR } from './wide';

const Key = ({ label, onPress, on, off, size = 38, children }: { label: string; onPress: () => void; on?: boolean; off?: boolean; size?: number; children: React.ReactNode }) => (
  <Pressable onPress={onPress} disabled={off} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on }}
    style={({ pressed, hovered }: any) => ({ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', opacity: off ? .25 : pressed ? .6 : 1, backgroundColor: hovered ? 'rgba(255,255,255,.07)' : 'transparent' })}>
    {children}
  </Pressable>
);
const Line = ({ d, color, fill }: { d: string; color: string; fill?: boolean }) => (
  <Svg width={21} height={21} viewBox="0 0 24 24" fill={fill ? color : 'none'} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><Path d={d} /></Svg>
);

export function DeskBar({ onOpen }: { onOpen: (panel?: Panel) => void }) {
  const s = usePlayer((st) => ({ t: st.queue[st.index], playing: st.playing, loading: st.loading, error: st.error, shuffle: st.shuffle, repeat: st.repeat, live: !!st.station }));
  const t = s.t, pal = usePalette(t?.artworkUrl), liked = useLiked(t?.id);
  const lit = pal?.accent || C.accent, grey = 'rgba(255,255,255,.6)';
  if (!t) return null;
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: BAR, flexDirection: 'row', alignItems: 'center', gap: 20, paddingHorizontal: 18, backgroundColor: '#121216', borderTopWidth: .5, borderTopColor: C.line }}>
      <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable onPress={() => onOpen()} accessibilityRole="button" accessibilityLabel={`Teraz gra ${t.title}`} style={({ pressed }) => ({ flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? .7 : 1 })}>
          <Cover uri={t.artworkUrl} size={58} radius={9} />
          <View style={{ width: 190, flexShrink: 1, minWidth: 0 }}>
            <MarqueeGroup>
              <Marquee style={{ color: C.text, fontSize: 15, fontWeight: '700' }}>{t.title}</Marquee>
              {s.error ? <Text numberOfLines={1} style={{ color: '#ff8a9c', fontSize: 13 }}>{s.error}</Text>
                : <View style={{ flexDirection: 'row' }}><ArtistLine style={{ color: C.sub, fontSize: 13 }} artist={t.artist} size={13} /></View>}
            </MarqueeGroup>
          </View>
        </Pressable>
        <Key label={liked ? 'Usuń z polubionych' : 'Polub'} on={liked} onPress={() => toggleLike(t.id)}><Line fill={liked} color={liked ? lit : grey} d="M12 20.500C5 15.800 3 12.600 3 9.200A4.700 4.700 0 0 1 12 7a4.700 4.700 0 0 1 9 2.200c0 3.400-2 6.600-9 11.300z" /></Key>
      </View>
      <View style={{ flex: 1.4, maxWidth: 640 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
          <Key label="Losowo" on={s.shuffle} off={s.live} onPress={() => player.toggleShuffle()}><ShuffleIcon size={19} color={s.shuffle ? lit : grey} /></Key>
          <Key label="Poprzedni utwór" off={s.live} onPress={() => void player.previous()}><PrevIcon size={25} color="#fff" /></Key>
          <Key label={s.playing ? 'Pauza' : 'Odtwórz'} size={44} onPress={() => void player.toggle()}>{s.loading ? <ActivityIndicator color="#fff" /> : <PlayPause playing={s.playing} color="#fff" size={29} />}</Key>
          <Key label="Następny utwór" off={s.live} onPress={() => void player.next()}><NextIcon size={25} color="#fff" /></Key>
          <Key label="Powtarzanie" on={s.repeat !== 'off'} off={s.live} onPress={() => player.toggleRepeat()}>
            <RepeatIcon size={19} color={s.repeat !== 'off' ? lit : grey} />
            {s.repeat === 'one' && <Text style={{ position: 'absolute', color: '#fff', fontSize: 8, fontWeight: '800' }}>1</Text>}
          </Key>
        </View>
        <Scrubber desk />
      </View>
      <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-end', gap: 4 }}>
        <Key label="Tekst" onPress={() => onOpen('lyrics')}><Line color={grey} d="M4 6h16M4 11h11M4 16h14M4 21h7" /></Key>
        <Key label="Kolejka" onPress={() => onOpen('queue')}><Line color={grey} d="M4 6h16M4 12h10M4 18h10M17 13v7l4-3.500z" /></Key>
        <Key label="Otwórz odtwarzacz" onPress={() => onOpen()}><Line color={grey} d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" /></Key>
      </View>
    </View>
  );
}
