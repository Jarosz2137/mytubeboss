// Boss mini player: cover glow behind glass, prev / play / next, thin accent progress,
// swipe up (or tap) opens the player.
import { Image } from 'expo-image';
import { useEffect, useMemo, useRef } from 'react';
import { ActivityIndicator, Animated, PanResponder, Platform, Pressable, Text, View } from 'react-native';
import { Marquee, MarqueeGroup } from './Marquee';

import { countRender } from '../store/prof';
import * as player from '../player/player';
import { Cover } from './bits';
import { usePalette } from './colors';
import { NextIcon, PrevIcon } from './icons';
import { useKick } from './kick';
import Reanimated, { interpolate, Extrapolation, useAnimatedStyle } from 'react-native-reanimated';
import { beatPulse } from './beatClock';
import { pulse } from './kick';
import { PlayPause } from './PlayPause';
import { C, sh } from './theme';
import { usePlayer } from './usePlayer';

export function MiniPlayer({ onOpen }: { onOpen: () => void }) {
  countRender('MiniPlayer');
  const s = usePlayer();
  const t = s.queue[s.index];
  const pct = s.duration ? Math.min(1, s.position / s.duration) : 0;
  const pal = usePalette(t?.artworkUrl);
  const y = useRef(new Animated.Value(0)).current;
  // Cover pulses on the beat like the player's, only with Beat on (kick.ts runs only while playing on screen).
  const k = useKick();
  const pulseStyle = useAnimatedStyle(() => (ANDROID ? {} : { transform: [{ scale: interpolate(beatPulse.value, [1, 1.11], [1, 1.07], Extrapolation.CLAMP) }] }));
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
          {/* WORKAROUND(android-pulse-js): Android pulses from JS (src/ui/kick.ts) */}
          <PulseBox style={pulseStyle}>
            <Cover uri={t.artworkUrl} size={46} radius={7} />
          </PulseBox>
          <View style={{ flex: 1, minWidth: 0 }}>
            <MarqueeGroup>
            <Marquee style={{ color: C.text, fontSize: 15, fontWeight: '600' }}>{t.title}</Marquee>
            {s.error || s.loading
              ? <Text style={{ color: s.error ? '#ff8a9c' : C.sub, fontSize: 13 }} numberOfLines={1}>{s.error || `Ładuję… ${(s.progress / 1048576).toFixed(1)} MB`}</Text>
              : <Marquee style={{ color: C.sub, fontSize: 13 }}>{t.artist}</Marquee>}
            </MarqueeGroup>
          </View>
          <Pressable onPress={() => void player.previous()} hitSlop={4} accessibilityLabel="Poprzedni utwór" style={btn}><PrevIcon color={C.text} size={26} /></Pressable>
          <Pressable onPress={() => void player.toggle()} hitSlop={4} accessibilityLabel={s.playing ? 'Pauza' : 'Odtwórz'} style={btn}>
            {s.loading ? <ActivityIndicator color={C.text} /> : <PlayPause playing={s.playing} color={C.text} size={26} />}
          </Pressable>
          <Pressable onPress={() => void player.next()} hitSlop={4} accessibilityLabel="Następny utwór" style={btn}><NextIcon color={C.text} size={26} /></Pressable>
        </View>
        <View style={{ position: 'absolute', left: 0, bottom: 0, height: 2, width: `${pct * 100}%`, backgroundColor: pal?.accent || C.accent }} />
      </Pressable>
    </Animated.View>
  );
}

const ANDROID = Platform.OS === 'android';
function PulseBox({ style, children }: { style: object; children: React.ReactNode }) {
  if (ANDROID) return <Animated.View renderToHardwareTextureAndroid style={{ transform: [{ scale: pulse.interpolate({ inputRange: [1, 1.11], outputRange: [1, 1.07], extrapolate: 'clamp' }) }] }}>{children}</Animated.View>;
  return <Reanimated.View style={style}>{children}</Reanimated.View>;
}
