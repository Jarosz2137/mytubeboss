// Boss mini player: cover glow behind glass, prev / play / next, thin accent progress,
// swipe up (or tap) opens the player.
import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, PanResponder, Pressable, Text, View } from 'react-native';
import { Marquee, MarqueeGroup } from './Marquee';

import { countRender } from '../store/prof';
import * as player from '../player/player';
import { Cover } from './bits';
import { usePalette } from './colors';
import { NextIcon, PrevIcon } from './icons';
import { pulse, useKick } from './kick';
import { PlayPause } from './PlayPause';
import { C, sh } from './theme';
import { usePlayer } from './usePlayer';
import { ResidentMark } from './Resident';
import { progress } from './progress';

export function MiniPlayer({ onOpen }: { onOpen: () => void }) {
  countRender('MiniPlayer');
  // No position here: the progress line runs on the native driver (progress.ts), so playback does not
  // re-render the mini player; the download size while loading is rounded to 0.1 MB.
  const s = usePlayer((st) => ({ queue: st.queue, index: st.index, playing: st.playing, loading: st.loading, error: st.error, station: st.station, beat: st.beat,
    mb: st.loading ? Math.round(st.progress / 104857.6) / 10 : 0 }));
  const t = s.queue[s.index];
  const [barW, setBarW] = useState(0);
  const pal = usePalette(t?.artworkUrl);
  const y = useRef(new Animated.Value(0)).current;
  // Cover pulses on the beat like the player's, only with Beat on (kick.ts runs only while playing on screen).
  const k = useKick();
  useEffect(() => { if (!s.beat) return; k.start(); return () => k.stop(); }, [s.beat]);
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dy < -6 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderMove: (_, g) => y.setValue(Math.min(0, g.dy) * .5),
    onPanResponderRelease: (_, g) => {
      Animated.spring(y, { toValue: 0, useNativeDriver: true }).start();
      if (g.dy < -40 || g.vy < -.5) onOpen();
    },
    onPanResponderTerminate: () => Animated.spring(y, { toValue: 0, useNativeDriver: true }).start(),
  }), [onOpen, y]);
  if (!t) return null;
  const btn = { width: 40, height: 44, alignItems: 'center' as const, justifyContent: 'center' as const };
  return (
    <Animated.View {...pan.panHandlers} style={{ transform: [{ translateY: y }] }}>
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Teraz gra ${t.title}`}
        style={{ marginHorizontal: 8, marginBottom: 6, height: 64, borderRadius: 14, backgroundColor: 'rgba(36,36,42,.92)', overflow: 'hidden', ...sh('#000', .45, 15, 8) }}>
        <Image source={{ uri: t.artworkUrl }} blurRadius={40} style={{ position: 'absolute', inset: 0, opacity: .35 }} contentFit="cover" />
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8 }}>
          <Animated.View renderToHardwareTextureAndroid style={{ transform: [{ scale: pulse.interpolate({ inputRange: [1, 1.11], outputRange: [1, 1.07], extrapolate: 'clamp' }) }] }}>
            <Cover uri={t.artworkUrl} size={46} radius={7} />
          </Animated.View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <MarqueeGroup>
            <Marquee style={{ color: C.text, fontSize: 15, fontWeight: '600' }}>{t.title}</Marquee>
            {s.error || s.loading
              ? <Text style={{ color: s.error ? '#ff8a9c' : C.sub, fontSize: 13 }} numberOfLines={1}>{s.error || `Ładuję… ${s.mb.toFixed(1)} MB`}</Text>
              : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><ResidentMark artist={t.artist} /><Marquee containerStyle={{ flex: 1 }} style={{ color: C.sub, fontSize: 13 }}>{t.artist}</Marquee></View>}
            </MarqueeGroup>
          </View>
          <Pressable onPress={() => void player.previous()} hitSlop={4} accessibilityLabel="Poprzedni utwór" disabled={player.live()} style={[btn, player.live() && { opacity: .2 }]}><PrevIcon color={C.text} size={26} /></Pressable>
          <Pressable onPress={() => void player.toggle()} hitSlop={4} accessibilityLabel={s.playing ? 'Pauza' : 'Odtwórz'} style={btn}>
            {s.loading ? <ActivityIndicator color={C.text} /> : <PlayPause playing={s.playing} color={C.text} size={26} />}
          </Pressable>
          <Pressable onPress={() => void player.next()} hitSlop={4} accessibilityLabel="Następny utwór" disabled={player.live()} style={[btn, player.live() && { opacity: .2 }]}><NextIcon color={C.text} size={26} /></Pressable>
        </View>
        <View onLayout={(e) => setBarW(e.nativeEvent.layout.width)} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 2 }}>
          <Animated.View style={{ height: 2, width: barW, backgroundColor: pal?.accent || C.accent, transform: [
            { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-barW / 2, 0] }) }, { scaleX: progress }] }} />
        </View>
      </Pressable>
    </Animated.View>
  );
}
