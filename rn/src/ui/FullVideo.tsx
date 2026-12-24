// The clip on the whole screen, lying on its side (the app itself stays upright, so it works with the rotation lock
// on). A tap shows the controls for a moment. Stays open from song to song.
import { useKeepAwake } from 'expo-keep-awake';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, Modal, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import * as player from '../player/player';
import { QUALITIES, setClipPrefs, useClipPrefs } from '../store/clipPrefs';
import { tap } from './haptics';
import { NextIcon, PrevIcon } from './icons';
import { PlayPause } from './PlayPause';
import { progress } from './progress';
import { fmt } from './theme';
import { usePlayer } from './usePlayer';

export function FullIcon({ size = 20, color, out }: { size?: number; color: string; out?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d={out ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} />
    </Svg>
  );
}

export function FullVideo({ onClose, height, children }: { onClose: () => void; /** of the picture now, 0 = none */ height: number; children: ReactNode }) {
  const { width: w, height: h } = useWindowDimensions();
  const long = Math.max(w, h), short = Math.min(w, h), turn = h > w;
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} presentationStyle="overFullScreen" supportedOrientations={['portrait']} statusBarTranslucent>
      <StatusBar hidden />
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <View style={{ position: 'absolute', width: long, height: short, left: (w - long) / 2, top: (h - short) / 2, overflow: 'hidden', transform: turn ? [{ rotate: '90deg' }] : [] }}>
          {children}
          <Controls onClose={onClose} height={height} />
        </View>
      </View>
    </Modal>
  );
}

function Controls({ onClose, height }: { onClose: () => void; height: number }) {
  useKeepAwake('full-video');
  const s = usePlayer((st) => ({ t: st.queue[st.index], playing: st.playing, loading: st.loading }));
  const ins = useSafeAreaInsets();
  const side = Math.max(24, ins.top, ins.bottom); // on its side, the notch is on the left
  const { q, fill } = useClipPrefs();
  const [menu, setMenu] = useState(false);
  const [on, setOn] = useState(true);
  const [touched, setTouched] = useState(0); // every use of a button keeps them up a little longer
  useEffect(() => { if (!on || !s.playing || menu) return; const t = setTimeout(() => setOn(false), 3200); return () => clearTimeout(t); }, [on, touched, menu, s.playing]);
  const act = (f: () => void) => () => { tap(); setTouched((n) => n + 1); f(); };
  const shadow = { textShadowColor: 'rgba(0,0,0,.6)', textShadowRadius: 6 };
  if (!on) return <Pressable onPress={() => setOn(true)} accessibilityLabel="Pokaż sterowanie" style={{ position: 'absolute', inset: 0 }} />;
  return (
    <Pressable onPress={() => { if (menu) setMenu(false); else setOn(false); }} accessibilityLabel="Ukryj sterowanie" style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,.42)', paddingHorizontal: side, paddingVertical: 18, justifyContent: 'space-between' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ color: '#fff', fontSize: 18, fontWeight: '800', ...shadow }}>{s.t?.title}</Text>
          <Text numberOfLines={1} style={{ color: 'rgba(255,255,255,.75)', fontSize: 14, marginTop: 2, ...shadow }}>{s.t?.artist}</Text>
        </View>
        {menu
          ? QUALITIES.map(([v, name]) => <Chip key={String(v)} text={name} on={v === q} onPress={act(() => { setMenu(false); if (v !== q) setClipPrefs({ q: v }); })} />)
          : <>
              <Chip text={`${q === 'auto' ? 'Auto' : 'Jakość'}${height ? ` · ${height}p` : ''}`} onPress={act(() => setMenu(true))} />
              <Chip text={fill ? 'Cały kadr' : 'Rozciągnij'} onPress={act(() => setClipPrefs({ fill: !fill }))} />
            </>}
        <Pressable hitSlop={14} onPress={() => { tap(); onClose(); }} accessibilityLabel="Zamknij pełny ekran" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><FullIcon out size={24} color="#fff" /></Pressable>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 56 }}>
        <Pressable hitSlop={16} onPress={act(() => void player.previous())} accessibilityLabel="Poprzedni"><PrevIcon size={38} color="#fff" /></Pressable>
        <Pressable hitSlop={16} onPress={act(() => void player.toggle())} accessibilityLabel={s.playing ? 'Pauza' : 'Graj'} style={{ width: 54, height: 54, alignItems: 'center', justifyContent: 'center' }}>
          {s.loading ? <ActivityIndicator color="#fff" size="large" /> : <PlayPause playing={s.playing} color="#fff" size={52} />}
        </Pressable>
        <Pressable hitSlop={16} onPress={act(() => void player.next())} accessibilityLabel="Następny"><NextIcon size={38} color="#fff" /></Pressable>
      </View>
      <Bar onSeek={() => setTouched((n) => n + 1)} />
    </Pressable>
  );
}

function Chip({ text, on, onPress }: { text: string; on?: boolean; onPress: () => void }) {
  return (
    <Pressable hitSlop={8} onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ minHeight: 36, paddingHorizontal: 13, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? '#fff' : pressed ? 'rgba(255,255,255,.34)' : 'rgba(255,255,255,.2)' })}>
      <Text style={{ color: on ? '#000' : '#fff', fontSize: 13, fontWeight: '700' }}>{text}</Text>
    </Pressable>
  );
}

function Bar({ onSeek }: { onSeek: () => void }) {
  const position = usePlayer((st) => Math.floor(st.position)), duration = usePlayer((st) => st.duration);
  const [w, setW] = useState(1);
  const time = { color: 'rgba(255,255,255,.8)', fontSize: 13, fontVariant: ['tabular-nums' as const] };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <Text style={time}>{fmt(position)}</Text>
      <Pressable onLayout={(e) => setW(e.nativeEvent.layout.width)} accessibilityLabel={`Pozycja ${fmt(position)} z ${fmt(duration)}`} style={{ flex: 1, height: 36, justifyContent: 'center' }}
        onPress={(e) => { if (!duration) return; tap(); onSeek(); void player.seek(Math.max(0, Math.min(1, e.nativeEvent.locationX / w)) * duration); }}>
        <View pointerEvents="none" style={{ height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,.28)', overflow: 'hidden' }}>
          <Animated.View style={{ height: '100%', width: w, backgroundColor: '#fff', transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-w / 2, 0] }) }, { scaleX: progress }] }} />
        </View>
      </Pressable>
      <Text style={time}>{fmt(duration)}</Text>
    </View>
  );
}
