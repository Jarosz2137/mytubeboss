// Now playing, matched to Boss's CSS: black base with the blurred cover (55%) and three slow colour
// blobs (c1/c2/c3), console row of icon keys with labels (output, Utwór/Teledysk, Beat, lyrics,
// queue), cover strip (70% / 82% while playing, sway, reflection, 3D side covers, bass pulse),
// previous/next in the cover tint, title + artist, menu/tools/like, the wave, scrubber with the drop
// mark, transport, Dripcovery. Drag up or down anywhere on the card to close.
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, FlatList, Modal, PanResponder, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';

import * as player from '../player/player';
import { motionAt, useBeat } from '../store/beat';
import { toggleLike, useLiked } from '../store/likes';
import { Cover } from './bits';
import { shiftHex, usePalette } from './colors';
import { DiscoveryLink } from './Discovery';
import { SwipeDown } from './gestures';
import { tap } from './haptics';
import { NextIcon, PauseIcon, PlayIcon, PrevIcon, RepeatIcon, ShuffleIcon } from './icons';
import { pulse, useKick } from './kick';
import { Lyrics } from './Lyrics';
import { nav } from './nav';
import { RouteButton } from './RouteButton';
import { Scene } from './Scene';
import { SheetHost, openDiscovery, openTrackMenu } from './sheets';
import { C, fmt } from './theme';
import { usePlayer } from './usePlayer';
import { VideoPanel, videoTime } from './VideoPanel';
import { Wave } from './Wave';

const mixHex = (a: string, b: string, k: number) => {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((x >> s) & 255) * k + ((y >> s) & 255) * (1 - k));
  return '#' + [ch(16), ch(8), ch(0)].map((v) => v.toString(16).padStart(2, '0')).join('');
};
const I = ({ d, color = '#fff', size = 21, fill, sw = 1.65 }: { d: string; color?: string; size?: number; fill?: boolean; sw?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? color : 'none'} stroke={fill ? 'none' : color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round"><Path d={d} /></Svg>
);
const HEART = 'M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.8 3.6 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.4 0 5.6 3.3 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2Z';
const D = {
  song: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM5.5 9.5a7 7 0 0 1 4-4M14.5 18.5a7 7 0 0 0 4-4',
  video: 'M6 5h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zM10 9l5 3-5 3z',
  beat: 'M3 12h3l3-7 4 14 3-10 2 3h3',
  lyrics: 'M4 5h16M4 10h16M4 15h10M4 20h7',
  queue: 'M4 5h16M4 10h16M4 15h9M4 20h9m4-6 4 3-4 3z',
  tools: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  drop: 'm13 3-8 11h7l-1 7 8-11h-7z',
  rate: 'M4.2 18a9 9 0 1 1 15.6 0H4.2zM12 14l4-5M6 13h1M12 6v1M17 13h1',
  sleep: 'M20 15.5A8.8 8.8 0 0 1 8.5 4 8.8 8.8 0 1 0 20 15.5z',
  car: 'm5 10 2-5h10l2 5M4 10h16l1 3v5H3v-5l1-3zM6 18v2M18 18v2M6 14h2M16 14h2',
};

// Boss .np-console > .np-key: icon over an optional label, white + small underline when on.
function ConsoleKey({ d, label, on, onPress, a11y, disabled }: { d: string; label?: string; on?: boolean; onPress: () => void; a11y?: string; disabled?: boolean }) {
  const col = on ? '#fff' : 'rgba(255,255,255,.62)';
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={a11y || label} accessibilityState={{ selected: !!on }}
      style={({ pressed }) => ({ flex: label ? 1.3 : .55, height: 46, alignItems: 'center', justifyContent: 'center', gap: 4, paddingBottom: 5, opacity: disabled ? .45 : pressed ? .7 : 1 })}>
      <I d={d} color={col} />
      {!!label && <Text style={{ color: col, fontSize: 10.5, fontWeight: on ? '700' : '600', fontVariant: ['tabular-nums'] }} numberOfLines={1}>{label}</Text>}
      {on && <View style={{ position: 'absolute', bottom: 0, width: 14, height: 2, borderRadius: 1, backgroundColor: '#fff' }} />}
    </Pressable>
  );
}

// Slow drifting colour blob (Boss .np-blobs i, @keyframes float).
function Blob({ color, size, style, dur, delay }: { color: string; size: number; style: object; dur: number; delay: number }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.loop(Animated.timing(t, { toValue: 1, duration: dur, easing: Easing.inOut(Easing.sin), useNativeDriver: true }));
    const timer = setTimeout(() => a.start(), delay);
    return () => { clearTimeout(timer); a.stop(); };
  }, []);
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size, opacity: .55, transform: [
      { translateX: t.interpolate({ inputRange: [0, .33, .66, 1], outputRange: [0, size * .12, -size * .1, 0] }) },
      { translateY: t.interpolate({ inputRange: [0, .33, .66, 1], outputRange: [0, -size * .08, size * .1, 0] }) },
      { scale: t.interpolate({ inputRange: [0, .33, .66, 1], outputRange: [1, 1.15, .9, 1] }) }] }, style]}>
      <Svg width={size} height={size}>
        <Defs><RadialGradient id={'b' + color} cx="50%" cy="50%" r="50%"><Stop offset="0" stopColor={color} stopOpacity={1} /><Stop offset="1" stopColor={color} stopOpacity={0} /></RadialGradient></Defs>
        <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#b${color})`} />
      </Svg>
    </Animated.View>
  );
}

function Scrubber({ position, duration, drop }: { position: number; duration: number; drop?: number | null }) {
  const [w, setW] = useState(1);
  const [drag, setDrag] = useState<number | null>(null);
  const g = useRef({ start: 0, val: 0, moved: false });
  const max = duration || 1;
  const clamp = (v: number) => Math.max(0, Math.min(max, v));
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => { g.current = { start: e.nativeEvent.locationX, val: position, moved: false }; },
    onPanResponderMove: (_, s) => {
      if (!g.current.moved && Math.abs(s.dx) < 4) return;
      if (!g.current.moved) { g.current.moved = true; tap(); }
      setDrag(clamp(g.current.val + (s.dx / w) * max)); // relative drag: no jump on touch
    },
    onPanResponderRelease: (_, s) => {
      const v = g.current.moved ? clamp(g.current.val + (s.dx / w) * max) : clamp((g.current.start / w) * max);
      tap(g.current.moved); void player.seek(v); setDrag(null);
    },
  }), [w, max, position]);
  const val = drag ?? position;
  const active = drag != null;
  return (
    <View {...pan.panHandlers} onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ marginTop: 14, paddingTop: 12 }} accessibilityRole="adjustable" accessibilityLabel={`Pozycja ${fmt(val)} z ${fmt(duration)}`}>
      <View style={{ height: active ? 12 : 6, borderRadius: active ? 6 : 3, backgroundColor: 'rgba(255,255,255,.22)', overflow: 'hidden', marginTop: active ? -3 : 0 }}>
        <View style={{ height: '100%', width: `${(val / max) * 100}%`, backgroundColor: active ? '#fff' : 'rgba(255,255,255,.85)' }} />
      </View>
      {!!drop && duration > 0 && <View style={{ position: 'absolute', top: 9, left: `${(drop / max) * 100}%`, width: 4, height: 12, marginLeft: -2, borderRadius: 2, backgroundColor: '#ffe08a', shadowColor: '#ffe08a', shadowOpacity: 1, shadowRadius: 4 }} />}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
        <Text style={{ color: active ? '#fff' : 'rgba(255,255,255,.55)', fontSize: 12, fontVariant: ['tabular-nums'] }}>{fmt(val)}</Text>
        <Text style={{ color: active ? '#fff' : 'rgba(255,255,255,.55)', fontSize: 12, fontVariant: ['tabular-nums'] }}>-{fmt(Math.max(0, duration - val))}</Text>
      </View>
    </View>
  );
}

// Boss .np-strip: centre cover with reflection, neighbours tilted in 3D, sway while playing, swipe to skip.
function ArtStrip({ width, height, c1, c3 }: { width: number; height: number; c1: string; c3: string }) {
  const s = usePlayer();
  const t = s.queue[s.index], prev = s.queue[s.index - 1], nxt = s.queue[s.index + 1];
  const x = useRef(new Animated.Value(0)).current;
  const big = useRef(new Animated.Value(s.playing ? 1 : 0)).current;
  const sway = useRef(new Animated.Value(0)).current;
  const bob = useRef(new Animated.Value(0)).current;
  const k = useKick();
  useEffect(() => { k.start(); return k.stop; }, []);
  useEffect(() => { Animated.spring(big, { toValue: s.playing ? 1 : 0, useNativeDriver: true, damping: 14, stiffness: 120 }).start(); }, [s.playing]);
  // Sway back and forth without end (Boss @keyframes sway); on pause it freezes where it is.
  useEffect(() => {
    if (!s.playing) return;
    const ease = Easing.inOut(Easing.sin);
    const a = Animated.loop(Animated.sequence([
      Animated.timing(sway, { toValue: 1, duration: 3000, easing: ease, useNativeDriver: true }),
      Animated.timing(sway, { toValue: -1, duration: 6000, easing: ease, useNativeDriver: true }),
      Animated.timing(sway, { toValue: 0, duration: 3000, easing: ease, useNativeDriver: true })]));
    const b = Animated.loop(Animated.sequence([Animated.timing(bob, { toValue: 1, duration: 3750, easing: ease, useNativeDriver: true }), Animated.timing(bob, { toValue: 0, duration: 3750, easing: ease, useNativeDriver: true })]));
    a.start(); b.start();
    return () => { a.stop(); b.stop(); };
  }, [s.playing]);
  const base = Math.min(width * .82, height * .82);           // cover size while playing
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderTerminationRequest: () => true,
    onPanResponderMove: (_, g) => x.setValue(g.dx),
    onPanResponderRelease: (_, g) => {
      const goNext = g.dx < 0 && !!nxt, goPrev = g.dx > 0;
      if ((Math.abs(g.dx) > 70 || Math.abs(g.vx) > .6) && (goNext || goPrev)) {
        tap();
        Animated.timing(x, { toValue: (g.dx < 0 ? -1 : 1) * width * .51, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(() => {
          x.setValue(0); void (g.dx < 0 ? player.next() : player.previous());
        });
      } else Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 9 }).start();
    },
    onPanResponderTerminate: () => Animated.spring(x, { toValue: 0, useNativeDriver: true }).start(),
  }), [nxt, width, x]);
  if (!t) return null;
  const side = width * .54;
  const sp = x.interpolate({ inputRange: [-width * .51, 0, width * .51], outputRange: [1, 0, 1], extrapolate: 'clamp' });
  const pl = x.interpolate({ inputRange: [0, width * .51], outputRange: [0, 1], extrapolate: 'clamp' });
  const pr = x.interpolate({ inputRange: [-width * .51, 0], outputRange: [1, 0], extrapolate: 'clamp' });
  const sideCover = (tr: typeof t, left: boolean, p: Animated.AnimatedInterpolation<number>) => tr && (
    <Animated.View style={{ position: 'absolute', left: left ? -width * .32 : width * .74, width: side, opacity: p.interpolate({ inputRange: [0, 1], outputRange: [.55, 1] }),
      transform: [{ translateY: bob.interpolate({ inputRange: [0, 1], outputRange: [0, -8] }) }, { perspective: 700 },
        { rotateY: p.interpolate({ inputRange: [0, 1], outputRange: [left ? '28deg' : '-28deg', '0deg'] }) }, { scale: p.interpolate({ inputRange: [0, 1], outputRange: [.82, 1.52] }) }],
      shadowColor: '#000', shadowOpacity: .5, shadowRadius: 20, shadowOffset: { width: 0, height: 18 } }}>
      <Pressable onPress={() => { tap(); void (left ? player.previous() : player.next()); }}><Cover uri={tr.artworkUrl} size={side} radius={10} /></Pressable>
    </Animated.View>
  );
  return (
    <View {...pan.panHandlers} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      {sideCover(prev, true, pl)}
      {sideCover(nxt, false, pr)}
      <Animated.View style={{ alignItems: 'center', transform: [
        { translateX: x },
        { translateY: sway.interpolate({ inputRange: [-1, 0, 1], outputRange: [-6, -10, -6] }) },
        { rotate: sway.interpolate({ inputRange: [-1, 1], outputRange: ['-2.5deg', '2.5deg'] }) },
        { scale: big.interpolate({ inputRange: [0, 1], outputRange: [70 / 82, 1] }) },
        { scale: pulse },
        { scale: sp.interpolate({ inputRange: [0, 1], outputRange: [1, .66] }) }] }}>
        <View style={{ shadowColor: c1, shadowOpacity: .55, shadowRadius: 40, shadowOffset: { width: 0, height: 0 } }}>
          <View style={{ shadowColor: '#000', shadowOpacity: .7, shadowRadius: 30, shadowOffset: { width: 0, height: 30 }, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,.12)', overflow: 'hidden' }}>
            <Cover uri={t.artworkUrl} size={base} radius={12} />
          </View>
        </View>
        {/* -webkit-box-reflect: below 10px, last 28% visible at up to .28 */}
        <View style={{ width: base, height: base * .28, marginTop: 10, overflow: 'hidden', opacity: .28, borderRadius: 12 }}>
          <View style={{ transform: [{ scaleY: -1 }], position: 'absolute', top: -(base - base * .28), left: 0 }}>
            <Cover uri={t.artworkUrl} size={base} radius={12} />
          </View>
          <LinearGradient colors={['rgba(0,0,0,0)', mixHex(c3, '#000000', .25)]} style={{ position: 'absolute', inset: 0 }} />
        </View>
      </Animated.View>
    </View>
  );
}

export function NowPlaying({ visible, onClose, onCar }: { visible: boolean; onClose: () => void; onCar?: () => void }) {
  const s = usePlayer();
  const t = s.queue[s.index];
  const prev = s.queue[s.index - 1], nxt = s.queue[s.index + 1];
  const pal = usePalette(t?.artworkUrl);
  const ins = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [panel, setPanel] = useState<'art' | 'lyrics' | 'queue'>('art');
  const [tools, setTools] = useState(false);
  const [art, setArt] = useState({ w: width - 48, h: 360 });
  const liked = useLiked(t?.id);
  const beatInfo = useBeat(t?.id);
  const drop = beatInfo?.drop ?? null;
  const c1 = pal?.c1 || '#ff5e8a', c2 = pal?.c2 || '#b44dff', c3 = pal?.c3 || '#3a2a6a', accent = pal?.accent || C.accent;
  const sleepLabel = s.sleep === 'track' ? 'Do końca' : s.sleep ? `${Math.max(1, Math.round((s.sleep - Date.now()) / 60000))} min` : 'Timer';
  const toArtist = () => { if (t?.artistId) { onClose(); nav.open({ type: 'artist', id: t.artistId, title: t.artist }); } };
  const navLabel = { color: mixHex(c1, '#ffffff', .55), fontSize: 10.5, fontWeight: '800' as const, letterSpacing: 1.3 };
  const W = Math.min(width, 560) - 48;
  return (
    <Modal visible={visible && !!t} animationType="none" onRequestClose={onClose} presentationStyle="overFullScreen" transparent>
     <SwipeDown onClose={onClose} both slide capture={panel === 'art' && s.mode !== 'video'}>
      <View style={{ flex: 1, backgroundColor: '#000', overflow: 'hidden' }}>
        {t && <Image source={{ uri: t.artworkUrl }} blurRadius={70} style={{ position: 'absolute', top: -height * .2, left: -width * .2, width: width * 1.4, height: height * 1.4, opacity: .55 }} contentFit="cover" transition={600} />}
        <Blob color={c1} size={width * 1.3} style={{ top: height * .02, left: -width * .3 }} dur={18000} delay={0} />
        <Blob color={c2} size={width * 1.3} style={{ top: height * .3, right: -width * .45 }} dur={23000} delay={600} />
        <Blob color={c3} size={width * 1.3} style={{ bottom: -height * .08, left: -width * .05 }} dur={27000} delay={1200} />
        {t && <Scene key={t.id} id={t.id} playing={s.playing} beat={s.beat} motion={s.beat ? motionAt(beatInfo, s.position) : 1} color={accent} color2={shiftHex(accent, -20, -6)} width={width} height={height} />}
        <View style={{ flex: 1, paddingTop: ins.top + 6, paddingBottom: ins.bottom + 18, paddingHorizontal: 24, width: Math.min(width, 560), alignSelf: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: .7, height: 46, justifyContent: 'center', paddingBottom: 5 }}><RouteButton size={30} tint="rgba(255,255,255,.62)" /></View>
            <ConsoleKey d={D.song} label="Utwór" on={s.mode === 'audio'} onPress={() => {
              if (s.mode === 'video') { tap(); player.setMode('audio'); setTimeout(() => { void player.seek(videoTime()); void player.toggle(); }, 300); }
            }} />
            <ConsoleKey d={D.video} label="Teledysk" on={s.mode === 'video'} onPress={() => { if (s.mode !== 'video') { tap(); setPanel('art'); player.setMode('video'); } }} />
            <ConsoleKey d={D.beat} label="Beat" on={s.beat} onPress={() => { tap(); player.toggleBeat(); }} />
            <ConsoleKey d={D.lyrics} a11y="Tekst" on={panel === 'lyrics'} onPress={() => { tap(); setPanel(panel === 'lyrics' ? 'art' : 'lyrics'); }} />
            <ConsoleKey d={D.queue} a11y="Kolejka" on={panel === 'queue'} onPress={() => { tap(); setPanel(panel === 'queue' ? 'art' : 'queue'); }} />
          </View>
          {t && (
            <>
              <View style={{ flex: 1, minHeight: 0, marginHorizontal: -24 }} onLayout={(e) => setArt({ w: e.nativeEvent.layout.width - 48, h: e.nativeEvent.layout.height })}>
                {panel === 'art' && (s.mode === 'video'
                  ? <VideoPanel id={t.id} startAt={s.position} />
                  : <View style={{ flex: 1, marginHorizontal: 24 }}><ArtStrip width={art.w} height={art.h * .78} c1={c1} c3={c3} /></View>)}
                {panel === 'lyrics' && <View style={{ flex: 1, paddingHorizontal: 24 }}><Lyrics t={t} position={s.position} accent={accent} /></View>}
                {panel === 'queue' && (
                  <FlatList data={s.queue} keyExtractor={(q, i) => q.id + i} initialScrollIndex={Math.max(0, s.index - 1)} getItemLayout={(_, i) => ({ length: 64, offset: 64 * i, index: i })}
                    ListHeaderComponent={<Text style={{ color: '#fff', fontSize: 20, fontWeight: '800', paddingHorizontal: 24, marginVertical: 8 }}>Kolejka</Text>}
                    renderItem={({ item, index }) => (
                      <Pressable onPress={() => { tap(); void player.jump(index); }} style={({ pressed }) => ({ height: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 24, opacity: index < s.index ? .45 : 1, backgroundColor: pressed ? 'rgba(255,255,255,.08)' : index === s.index ? 'rgba(255,255,255,.07)' : 'transparent' })}>
                        <Cover uri={item.artworkUrl} size={46} radius={6} />
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: index === s.index ? '#fff' : 'rgba(255,255,255,.9)', fontSize: 15, fontWeight: index === s.index ? '700' : '400' }} numberOfLines={1}>{item.title}</Text>
                          <Text style={{ color: 'rgba(255,255,255,.6)', fontSize: 13 }} numberOfLines={1}>{item.artist}</Text>
                        </View>
                      </Pressable>
                    )}
                    ListFooterComponent={s.radio ? <ActivityIndicator color="#fff" style={{ margin: 16 }} /> : undefined} />
                )}
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 16, marginTop: 14 }}>
                <Pressable style={{ maxWidth: '46%', gap: 2, opacity: prev ? 1 : .3 }} onPress={() => { tap(); void player.previous(); }} disabled={!prev}>
                  <Text style={navLabel}>‹ POPRZEDNIO</Text>
                  <Text style={{ color: 'rgba(255,255,255,.7)', fontSize: 13 }} numberOfLines={1}>{prev?.title || '—'}</Text>
                </Pressable>
                <Pressable style={{ maxWidth: '46%', gap: 2, alignItems: 'flex-end' }} onPress={() => { tap(); void player.next(); }}>
                  <Text style={navLabel}>NASTĘPNIE ›</Text>
                  <Text style={{ color: 'rgba(255,255,255,.7)', fontSize: 13 }} numberOfLines={1}>{nxt?.title || 'Radio z tego utworu'}</Text>
                </Pressable>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8, minHeight: 54 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: '#fff', fontSize: 23, fontWeight: '800', letterSpacing: -.2 }} numberOfLines={1}>{t.title}</Text>
                  <Text onPress={t.artistId ? toArtist : undefined} style={{ color: 'rgba(255,255,255,.65)', fontSize: 19 }} numberOfLines={1}>{t.artist}</Text>
                </View>
                <Pressable onPress={() => { tap(); openTrackMenu(t, { fromPlayer: true }); }} hitSlop={6} accessibilityLabel="Więcej opcji" style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Svg width={22} height={22} viewBox="0 0 24 24"><Circle cx={5} cy={12} r={2} fill="#fff" /><Circle cx={12} cy={12} r={2} fill="#fff" /><Circle cx={19} cy={12} r={2} fill="#fff" /></Svg>
                </Pressable>
                <Pressable onPress={() => { tap(); setTools(!tools); }} disabled={s.mode === 'video'} hitSlop={6} accessibilityLabel="Narzędzia odtwarzacza" accessibilityState={{ expanded: tools }}
                  style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center', opacity: s.mode === 'video' ? .35 : 1 }}>
                  <I d={D.tools} color="#fff" size={23} sw={2} />
                  {(s.rate !== 1 || !!s.sleep) && <View style={{ position: 'absolute', top: 9, right: 7, width: 5, height: 5, borderRadius: 3, backgroundColor: '#fff' }} />}
                </Pressable>
                <Pressable onPress={() => { tap(true); toggleLike(t.id); }} hitSlop={6} accessibilityLabel={liked ? 'Usuń z polubionych' : 'Polub'} style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <I d={HEART} fill={liked} color="#fff" size={24} sw={2} />
                </Pressable>
              </View>
              {!!s.error && <Text style={{ color: '#ff8a9c', fontSize: 13, marginTop: 6 }} numberOfLines={2}>{s.error}</Text>}
              {tools && s.mode === 'audio' ? (
                <View style={{ flexDirection: 'row', marginTop: 8 }}>
                  <ConsoleKey d={D.drop} label={drop ? `Drop · ${fmt(drop)}` : 'Drop · …'} on={!!drop} disabled={!drop} onPress={() => { if (drop) { tap(true); void player.seek(Math.max(0, drop - 1.5)); } }} />
                  <ConsoleKey d={D.rate} label={`${s.rate}×`} on={s.rate !== 1} onPress={() => { tap(); player.cycleRate(); }} />
                  <ConsoleKey d={D.sleep} label={sleepLabel} on={!!s.sleep} onPress={() => { tap(); player.cycleSleep(); }} />
                  {onCar && <ConsoleKey d={D.car} label="WRUUM" onPress={() => { tap(); onCar(); }} />}
                </View>
              ) : s.mode === 'audio' && <Wave width={W} playing={s.playing} c1={mixHex(c1, '#ffffff', .7)} c2={mixHex(c2, '#ffffff', .8)} />}
              <Scrubber position={s.position} duration={s.duration} drop={drop} />
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12 }}>
                <Pressable onPress={() => { tap(); player.toggleShuffle(); }} accessibilityLabel="Losowo" accessibilityState={{ selected: s.shuffle }} style={{ flex: 1, height: 56, alignItems: 'center', justifyContent: 'center' }}>
                  <ShuffleIcon color={s.shuffle ? '#fff' : 'rgba(255,255,255,.55)'} size={23} />
                  {s.shuffle && <View style={{ position: 'absolute', bottom: 4, width: 13, height: 2, borderRadius: 1, backgroundColor: '#fff' }} />}
                </Pressable>
                <Pressable onPress={() => { tap(); void player.previous(); }} accessibilityLabel="Poprzedni utwór" style={{ flex: 1.15, height: 56, alignItems: 'center', justifyContent: 'center' }}>
                  <PrevIcon color="#fff" size={40} />
                </Pressable>
                <Pressable onPress={() => { tap(true); void player.toggle(); }} accessibilityLabel={s.playing ? 'Pauza' : 'Odtwórz'} style={({ pressed }) => ({ flex: 1.65, height: 68, alignItems: 'center', justifyContent: 'center', opacity: pressed ? .7 : 1 })}>
                  {s.loading ? <ActivityIndicator color="#fff" size="large" /> : s.playing ? <PauseIcon color="#fff" size={46} /> : <PlayIcon color="#fff" size={46} />}
                </Pressable>
                <Pressable onPress={() => { tap(); void player.next(); }} accessibilityLabel="Następny utwór" style={{ flex: 1.15, height: 56, alignItems: 'center', justifyContent: 'center' }}>
                  <NextIcon color="#fff" size={40} />
                </Pressable>
                <Pressable onPress={() => { tap(); player.toggleRepeat(); }} accessibilityLabel={s.repeat === 'one' ? 'Powtarzaj utwór' : s.repeat === 'all' ? 'Powtarzaj kolejkę' : 'Powtarzanie wyłączone'}
                  style={{ flex: 1, height: 56, alignItems: 'center', justifyContent: 'center' }}>
                  <RepeatIcon color={s.repeat !== 'off' ? '#fff' : 'rgba(255,255,255,.55)'} size={23} />
                  {s.repeat === 'one' && <Text style={{ position: 'absolute', top: 12, color: '#fff', fontSize: 9, fontWeight: '800' }}>1</Text>}
                  {s.repeat !== 'off' && <View style={{ position: 'absolute', bottom: 4, width: 13, height: 2, borderRadius: 1, backgroundColor: '#fff' }} />}
                </Pressable>
              </View>
              {s.mode === 'audio' && <View style={{ marginTop: 6 }}><DiscoveryLink accent={accent} onPress={() => { tap(); openDiscovery(t, true); }} /></View>}
            </>
          )}
        </View>
      </View>
     </SwipeDown>
     <SheetHost inPlayer c1={c1} />
    </Modal>
  );
}
