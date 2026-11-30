// Now playing, laid out like Boss: blurred cover backdrop tinted by the cover colors, console keys
// (lyrics, queue), cover strip with the neighbours peeking (swipe the cover to change track),
// previous/next labels, title + artist link, menu / tools / like, drag scrubber, Boss transport,
// Dripcovery. Closes with a swipe up or down.
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, FlatList, Modal, PanResponder, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import * as player from '../player/player';
import { motionAt, useBeat } from '../store/beat';
import { toggleLike, useLiked } from '../store/likes';
import { Cover } from './bits';
import { shiftHex, usePalette } from './colors';
import { tap } from './haptics';
import { RouteButton } from './RouteButton';
import { Scene } from './Scene';
import { VideoPanel, videoTime } from './VideoPanel';
import { kick, useKick } from './kick';
import { DiscoveryLink } from './Discovery';
import { SwipeDown, useSlideClose } from './gestures';
import { ChevronDown, NextIcon, PauseIcon, PlayIcon, PrevIcon, RepeatIcon, ShuffleIcon } from './icons';
import { Lyrics } from './Lyrics';
import { nav } from './nav';
import { SheetHost, openDiscovery, openTrackMenu } from './sheets';
import { C, fmt } from './theme';
import { usePlayer } from './usePlayer';

const mix = (hex: string, toward: string, k: number) => {
  const a = parseInt(hex.slice(1), 16), b = parseInt(toward.slice(1), 16);
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
  return '#' + [ch(16), ch(8), ch(0)].map((x) => x.toString(16).padStart(2, '0')).join('');
};
const I = ({ d, color = '#fff', size = 20, fill }: { d: string; color?: string; size?: number; fill?: boolean }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? color : 'none'} stroke={fill ? 'none' : color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"><Path d={d} /></Svg>
);
const HEART = 'M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.8 3.6 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.4 0 5.6 3.3 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2Z';

function Key({ label, d, on, onPress, accent }: { label: string; d: string; on?: boolean; onPress: () => void; accent: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!on }} accessibilityLabel={label}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, borderWidth: .5,
        borderColor: on ? accent : 'rgba(255,255,255,.16)', backgroundColor: on ? `${accent}33` : pressed ? 'rgba(255,255,255,.14)' : 'rgba(255,255,255,.07)' })}>
      <I d={d} color={on ? '#fff' : 'rgba(255,255,255,.85)'} size={16} />
      <Text style={{ color: '#fff', fontSize: 12.5, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}

function Scrubber({ position, duration, accent, drop }: { position: number; duration: number; accent: string; drop?: number | null }) {
  const [w, setW] = useState(1);
  const [drag, setDrag] = useState<number | null>(null);
  const g = useRef({ start: 0, x0: 0 });
  const max = duration || 1;
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => { g.current = { start: e.nativeEvent.locationX, x0: e.nativeEvent.locationX }; },
    onPanResponderMove: (_, s) => { if (Math.abs(s.dx) > 3) setDrag(Math.max(0, Math.min(max, ((g.current.start + s.dx) / w) * max))); },
    onPanResponderRelease: (_, s) => { const v = Math.max(0, Math.min(max, ((g.current.start + s.dx) / w) * max)); void player.seek(v); setDrag(null); },
  }), [w, max]);
  const val = drag ?? position;
  return (
    <View {...pan.panHandlers} onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ paddingVertical: 12 }} accessibilityRole="adjustable" accessibilityLabel={`Pozycja ${fmt(val)} z ${fmt(duration)}`}>
      <View style={{ height: drag != null ? 8 : 5, borderRadius: 4, backgroundColor: 'rgba(255,255,255,.2)', overflow: 'hidden' }}>
        <View style={{ height: '100%', width: `${(val / max) * 100}%`, backgroundColor: drag != null ? accent : '#fff' }} />
      </View>
      {!!drop && duration > 0 && <View style={{ position: 'absolute', top: 8, left: `${(drop / max) * 100}%`, width: 3, height: drag != null ? 16 : 13, marginLeft: -1.5, borderRadius: 2, backgroundColor: '#ffcb83' }} />}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
        <Text style={{ color: 'rgba(255,255,255,.65)', fontSize: 12.5, fontVariant: ['tabular-nums'] }}>{fmt(val)}</Text>
        <Text style={{ color: 'rgba(255,255,255,.65)', fontSize: 12.5, fontVariant: ['tabular-nums'] }}>-{fmt(Math.max(0, duration - val))}</Text>
      </View>
    </View>
  );
}

function ArtStrip({ size }: { size: number }) {
  const s = usePlayer();
  const t = s.queue[s.index], prev = s.queue[s.index - 1], nxt = s.queue[s.index + 1];
  const x = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.3,
    onPanResponderMove: (_, g) => x.setValue(g.dx),
    onPanResponderRelease: (_, g) => {
      const goNext = g.dx < 0 && !!nxt, goPrev = g.dx > 0;
      if ((Math.abs(g.dx) > 70 || Math.abs(g.vx) > .6) && (goNext || goPrev)) {
        Animated.timing(x, { toValue: (g.dx < 0 ? -1 : 1) * size * .9, duration: 200, useNativeDriver: true }).start(() => {
          x.setValue(0); void (g.dx < 0 ? player.next() : player.previous());
        });
      } else Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 9 }).start();
    },
    onPanResponderTerminate: () => Animated.spring(x, { toValue: 0, useNativeDriver: true }).start(),
  }), [nxt, size, x]);
  useEffect(() => { Animated.spring(scale, { toValue: s.playing ? 1 : .88, useNativeDriver: true, bounciness: 6 }).start(); }, [s.playing, scale]);
  const k = useKick();
  useEffect(() => { k.start(); return k.stop; }, []);
  if (!t) return null;
  const side = size * .62;
  return (
    <View {...pan.panHandlers} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      {prev && <Pressable onPress={() => void player.previous()} style={{ position: 'absolute', left: -side * .72, opacity: .45 }}><Cover uri={prev.artworkUrl} size={side} radius={14} /></Pressable>}
      {nxt && <Pressable onPress={() => void player.next()} style={{ position: 'absolute', right: -side * .72, opacity: .45 }}><Cover uri={nxt.artworkUrl} size={side} radius={14} /></Pressable>}
      <Animated.View style={{ transform: [{ translateX: x }, { scale }, { scale: kick.interpolate({ inputRange: [0, 1], outputRange: [1, 1.07] }) }, { rotate: x.interpolate({ inputRange: [-size, size], outputRange: ['-6deg', '6deg'] }) }],
        shadowColor: '#000', shadowOpacity: .55, shadowRadius: 28, shadowOffset: { width: 0, height: 18 } }}>
        <Cover uri={t.artworkUrl} size={size} radius={18} />
      </Animated.View>
    </View>
  );
}

function ChevronClose() {
  const close = useSlideClose();
  return (
    <Pressable onPress={close} hitSlop={10} accessibilityRole="button" accessibilityLabel="Zwiń odtwarzacz" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -8 }}>
      <ChevronDown color="#fff" />
    </Pressable>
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
  const liked = useLiked(t?.id);
  const beatInfo = useBeat(t?.id);
  const drop = beatInfo?.drop ?? null;
  const c1 = pal?.c1 || '#3a2a4a', c2 = pal?.c2 || '#1a1030', accent = pal?.accent || C.accent;
  const label = { color: 'rgba(255,255,255,.55)', fontSize: 11, fontWeight: '800' as const, letterSpacing: 2.2 };
  const sleepLabel = s.sleep === 'track' ? 'Do końca' : s.sleep ? `${Math.max(1, Math.round((s.sleep - Date.now()) / 60000))} min` : 'Timer';
  const toArtist = () => { if (t?.artistId) { onClose(); nav.open({ type: 'artist', id: t.artistId, title: t.artist }); } };
  return (
    <Modal visible={visible && !!t} animationType="none" onRequestClose={onClose} presentationStyle="overFullScreen" transparent>
     <SwipeDown onClose={onClose} both slide capture={panel === 'art' && s.mode !== 'video'}>
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        {t && <Image source={{ uri: t.artworkUrl }} blurRadius={60} style={{ position: 'absolute', inset: 0, opacity: .85 }} contentFit="cover" transition={300} />}
        <LinearGradient colors={[`${mix(c1, '#000', .35)}cc`, `${mix(c2, '#000', .6)}e6`, '#000000f2']} locations={[0, .55, 1]} style={{ position: 'absolute', inset: 0 }} />
        {t && <Scene key={t.id} id={t.id} playing={s.playing} beat={s.beat} motion={s.beat ? motionAt(beatInfo, s.position) : 1} color={accent} color2={shiftHex(accent, -20, -6)} width={width} height={height} />}
        <View style={{ flex: 1, paddingTop: ins.top + 4, paddingBottom: ins.bottom + 10, paddingHorizontal: 22 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <ChevronClose />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 1, marginLeft: 6 }} contentContainerStyle={{ gap: 8, alignItems: 'center' }}>
              <RouteButton size={34} />
              <Key label="Wideo" d="M3 5h18v14H3zM10 9l5 3-5 3z" on={s.mode === 'video'} accent={accent} onPress={() => {
                tap();
                if (s.mode === 'video') { player.setMode('audio'); setTimeout(() => { void player.seek(videoTime()); void player.toggle(); }, 300); }
                else { setPanel('art'); player.setMode('video'); }
              }} />
              <Key label="Beat" d="M3 12h3l3-7 4 14 3-10 2 3h3" on={s.beat} accent={accent} onPress={() => { tap(); player.toggleBeat(); }} />
              <Key label="Tekst" d="M4 5h16M4 10h16M4 15h10M4 20h7" on={panel === 'lyrics'} accent={accent} onPress={() => setPanel(panel === 'lyrics' ? 'art' : 'lyrics')} />
              <Key label="Kolejka" d="M4 5h16M4 10h16M4 15h9M17 14v7l5-3.5z" on={panel === 'queue'} accent={accent} onPress={() => setPanel(panel === 'queue' ? 'art' : 'queue')} />
            </ScrollView>
          </View>
          {t && (
            <>
              <View style={{ flex: 1, marginVertical: 10, marginHorizontal: -22, overflow: 'hidden' }}>
                {panel === 'art' && (s.mode === 'video' ? <VideoPanel id={t.id} startAt={s.position} /> : <ArtStrip size={Math.min(width - 64, 340)} />)}
                {panel === 'lyrics' && <View style={{ flex: 1, paddingHorizontal: 22 }}><Lyrics t={t} position={s.position} accent={accent} /></View>}
                {panel === 'queue' && (
                  <FlatList data={s.queue} keyExtractor={(q, i) => q.id + i} initialScrollIndex={Math.max(0, s.index - 1)} getItemLayout={(_, i) => ({ length: 64, offset: 64 * i, index: i })}
                    ListHeaderComponent={<Text style={{ color: '#fff', fontSize: 20, fontWeight: '800', paddingHorizontal: 22, marginBottom: 6 }}>Kolejka</Text>}
                    renderItem={({ item, index }) => (
                      <Pressable onPress={() => void player.jump(index)} style={({ pressed }) => ({ height: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 22, opacity: index < s.index ? .45 : 1, backgroundColor: pressed ? 'rgba(255,255,255,.08)' : index === s.index ? 'rgba(255,255,255,.07)' : 'transparent' })}>
                        <Cover uri={item.artworkUrl} size={46} radius={6} />
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: index === s.index ? accent : '#fff', fontSize: 15 }} numberOfLines={1}>{item.title}</Text>
                          <Text style={{ color: 'rgba(255,255,255,.6)', fontSize: 13 }} numberOfLines={1}>{item.artist}</Text>
                        </View>
                      </Pressable>
                    )}
                    ListFooterComponent={s.radio ? <ActivityIndicator color="#fff" style={{ margin: 16 }} /> : undefined} />
                )}
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 16 }}>
                <Pressable style={{ flex: 1 }} onPress={() => void player.previous()} disabled={!prev}>
                  <Text style={label}>‹ POPRZEDNIO</Text>
                  <Text style={{ color: C.text, fontSize: 14, marginTop: 4 }} numberOfLines={1}>{prev?.title || '—'}</Text>
                </Pressable>
                <Pressable style={{ flex: 1, alignItems: 'flex-end' }} onPress={() => void player.next()}>
                  <Text style={label}>NASTĘPNIE ›</Text>
                  <Text style={{ color: C.text, fontSize: 14, marginTop: 4 }} numberOfLines={1}>{nxt?.title || 'Radio z tego utworu'}</Text>
                </Pressable>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 16 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: '#fff', fontSize: 26, fontWeight: '900', letterSpacing: -.6 }} numberOfLines={1}>{t.title}</Text>
                  <Text onPress={t.artistId ? toArtist : undefined} style={{ color: 'rgba(255,255,255,.72)', fontSize: 18, marginTop: 2, textDecorationLine: t.artistId ? 'underline' : 'none', textDecorationColor: 'rgba(255,255,255,.25)' }} numberOfLines={1}>{t.artist}</Text>
                </View>
                <Pressable onPress={() => openTrackMenu(t, { fromPlayer: true })} hitSlop={6} accessibilityLabel="Więcej opcji" style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Svg width={22} height={22} viewBox="0 0 24 24"><Circle cx={5} cy={12} r={2} fill="#fff" /><Circle cx={12} cy={12} r={2} fill="#fff" /><Circle cx={19} cy={12} r={2} fill="#fff" /></Svg>
                </Pressable>
                <Pressable onPress={() => setTools(!tools)} hitSlop={6} accessibilityLabel="Narzędzia odtwarzacza" accessibilityState={{ expanded: tools }} style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <I d="M4 7h10M18 7h2M4 17h4M12 17h8M14 5v4M8 15v4" color={tools || s.sleep ? accent : '#fff'} size={22} />
                </Pressable>
                <Pressable onPress={() => { tap(true); toggleLike(t.id); }} hitSlop={6} accessibilityLabel={liked ? 'Usuń z polubionych' : 'Polub'} style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <I d={HEART} fill={liked} color={liked ? accent : '#fff'} size={24} />
                </Pressable>
              </View>
              {tools && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                  <Key label={drop ? `Drop · ${fmt(drop)}` : 'Drop · …'} d="m13 3-8 11h7l-1 7 8-11h-7z" on={!!drop} accent={accent} onPress={() => { if (drop) { tap(true); void player.seek(Math.max(0, drop - 1.5)); } }} />
                  <Key label={`${s.rate}×`} d="M4.2 18a9 9 0 1 1 15.6 0H4.2zM12 14l4-5M6 13h1M12 6v1M17 13h1" on={s.rate !== 1} accent={accent} onPress={() => { tap(); player.cycleRate(); }} />
                  <Key label={sleepLabel} d="M20 15.5A8.8 8.8 0 0 1 8.5 4 8.8 8.8 0 1 0 20 15.5z" on={!!s.sleep} accent={accent} onPress={player.cycleSleep} />
                  {onCar && <Key label="WRUUM" d="m5 10 2-5h10l2 5M4 10h16l1 3v5H3v-5l1-3zM6 18v2M18 18v2M6 14h2M16 14h2" accent={accent} onPress={onCar} />}
                </View>
              )}
              {!!s.error && <Text style={{ color: '#ff8a9c', fontSize: 13, marginTop: 8 }} numberOfLines={2}>{s.error}</Text>}
              <View style={{ marginTop: 6 }}><Scrubber position={s.position} duration={s.duration} accent={accent} drop={drop} /></View>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                <Pressable onPress={player.toggleShuffle} accessibilityLabel="Losowo" accessibilityState={{ selected: s.shuffle }} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
                  <ShuffleIcon color={s.shuffle ? accent : 'rgba(255,255,255,.75)'} />
                  {s.shuffle && <View style={{ position: 'absolute', bottom: 4, width: 4, height: 4, borderRadius: 2, backgroundColor: accent }} />}
                </Pressable>
                <Pressable onPress={() => { tap(); void player.previous(); }} accessibilityLabel="Poprzedni utwór" style={{ width: 64, height: 64, alignItems: 'center', justifyContent: 'center' }}>
                  <PrevIcon color="#fff" size={40} />
                </Pressable>
                <Pressable onPress={() => { tap(true); void player.toggle(); }} accessibilityLabel={s.playing ? 'Pauza' : 'Odtwórz'} style={({ pressed }) => ({ width: 80, height: 80, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? .9 : 1 }] })}>
                  {s.loading ? <ActivityIndicator color="#fff" size="large" /> : s.playing ? <PauseIcon color="#fff" size={46} /> : <PlayIcon color="#fff" size={46} />}
                </Pressable>
                <Pressable onPress={() => { tap(); void player.next(); }} accessibilityLabel="Następny utwór" style={{ width: 64, height: 64, alignItems: 'center', justifyContent: 'center' }}>
                  <NextIcon color="#fff" size={40} />
                </Pressable>
                <Pressable onPress={player.toggleRepeat} accessibilityLabel={s.repeat === 'one' ? 'Powtarzaj utwór' : s.repeat === 'all' ? 'Powtarzaj kolejkę' : 'Powtarzanie wyłączone'}
                  style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
                  <RepeatIcon color={s.repeat !== 'off' ? accent : 'rgba(255,255,255,.75)'} />
                  {s.repeat === 'one' && <Text style={{ position: 'absolute', top: 6, right: 6, color: accent, fontSize: 10, fontWeight: '900' }}>1</Text>}
                  {s.repeat !== 'off' && <View style={{ position: 'absolute', bottom: 4, width: 4, height: 4, borderRadius: 2, backgroundColor: accent }} />}
                </Pressable>
              </View>
              <View style={{ marginTop: 6 }}><DiscoveryLink accent={accent} onPress={() => openDiscovery(t, true)} /></View>
            </>
          )}
        </View>
      </View>
     </SwipeDown>
     <SheetHost inPlayer c1={c1} />
    </Modal>
  );
}
