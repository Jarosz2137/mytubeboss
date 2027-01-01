// Now playing, matched to Boss's CSS: black base with the blurred cover (55%) and three slow colour
// blobs (c1/c2/c3), console row of icon keys with labels (output, Utwór/Teledysk, Beat, lyrics,
// queue), cover strip (70% / 82% while playing, sway, reflection, 3D side covers, bass pulse),
// previous/next in the cover tint, title + artist, menu/tools/like, the wave, scrubber with the drop
// mark, transport, Dripcovery. Drag up or down anywhere on the card to close.
import { useEffect, useMemo, useRef, useState } from 'react';
import { record } from '../store/log';
import { ActivityIndicator, Animated, Easing, Modal, Pressable, Text, View, useWindowDimensions, StatusBar } from 'react-native';
import { Marquee, MarqueeGroup, OnTop, setCovered } from './Marquee';
import { AppState } from 'react-native';
import { GestureDetector, useCompetingGestures, useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import { Easing as REasing, runOnJS, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';

import * as player from '../player/player';
import { motionAt, useBeat } from '../store/beat';
import { getFx, hasFx, setSlow, slowLabel, speedOf, toggleSpanko, useFx } from '../store/fx';
import { countRender, isOff, isQuiet, loopOn, useProf } from '../store/prof';
import { toggleLike, useLiked } from '../store/likes';
import { Cover } from './bits';
import { shiftHex, usePalette } from './colors';
import { DiscoveryLink } from './Discovery';
import { FX_ICON, FxPanel } from './FxPanel';
import { CardSheet, useCardClose } from './CardSheet';
import { SHAPES, cancelSet, makeSet, useSetNote, useSetWork } from '../store/set';
import { choose } from './dialogs';
import { tap } from './haptics';
import { NightDim } from './NightDim';
import { ChevronDown, NextIcon, PrevIcon, RepeatIcon, ShuffleIcon } from './icons';
import { dropFlash, pulse, useKick } from './kick';
import { Lyrics } from './Lyrics';
import { Grain, NpBackdrop } from './NpBackdrop';
import { CoverTile } from './CoverTile';
import { covers, place, type Slots } from './coverSlots';
import { QueueList } from './QueueList';
import { RouteButton } from './RouteButton';
import { Scene, weatherFits } from './Scene';
import { LinearGradient } from 'expo-linear-gradient';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { BinaryTime } from './BinaryTime';
import { Riding } from './Afloat';
import { jsonFile } from '../store/jsonFile';
import { MIDDLE, TRIO, useArea } from './wide';
import { ResidentTitle } from './ResidentTitle';
import { ChromeScene, chromeWorks } from './ChromeScene';
import { ArtistLine, CoverOver, useAtDrop } from './Resident';
import { toggleBare, useBare, useResident } from '../store/residents';
import { SheetHost, openDiscovery, openTrackMenu } from './sheets';
import { C, fmt, sh } from './theme';
import { openArtistOf } from './open';
import { PlayPause } from './PlayPause';
import { useActive } from './useActive';
import { usePlayer } from './usePlayer';
import { VideoPanel } from './VideoPanel';
import { progress } from './progress';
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
  zzz: 'M3 9h7l-7 8h7M13 4h5l-5 6h5M15 14h5l-5 6h5',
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
  const active = useActive();
  const animOff = isOff('anim') || !active; // also with the app off the screen
  useEffect(() => {
    if (animOff) return;
    const a = Animated.loop(Animated.timing(t, { toValue: 1, duration: dur, easing: Easing.inOut(Easing.sin), useNativeDriver: true }));
    const timer = setTimeout(() => a.start(), delay);
    const off = loopOn('blob');
    return () => { clearTimeout(timer); a.stop(); off(); };
  }, [animOff]);
  return (
    <Animated.View pointerEvents="none" renderToHardwareTextureAndroid style={[{ position: 'absolute', width: size, height: size, opacity: .55, transform: [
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

// Subscribes to the position itself (whole seconds for the labels); the bar moves on the native driver
// from progress.ts, so playback causes one tiny render per second here and none in the rest of the player.
/** `thin`: the clean screen's: the time in zeros and ones over a line; with a finger on it, in plain digits. */
export function Scrubber({ drop, thin = false, desk = false }: { drop?: number | null; thin?: boolean; /** In the bar of the big window: closer together. */ desk?: boolean }) {
  const position = usePlayer((st) => Math.floor(st.position));
  const duration = usePlayer((st) => st.duration);
  const [w, setW] = useState(1);
  const [drag, setDrag] = useState<number | null>(null);
  const g = useRef({ start: 0, val: 0, moved: false, on: false });
  const max = duration || 1;
  const clamp = (v: number) => Math.max(0, Math.min(max, v));
  const release = (dx: number) => {
    if (!g.current.on) return;
    g.current.on = false;
    const v = g.current.moved ? clamp(g.current.val + (dx / w) * max) : clamp((g.current.start / w) * max);
    tap(g.current.moved); void player.seek(v); setDrag(null);
  };
  // A native gesture that takes the touch from the first point of movement. As a JS responder it lost to the
  // card's swipe-down (8 pt of vertical drift), which moved the card and left the bar stuck mid-drag.
  const live = usePlayer((st) => !!st.station);
  const pan = usePanGesture({
    enabled: !live, disableReanimated: true, minDistance: 1, hitSlop: { top: 8 },
    onBegin: (e) => { g.current = { start: e.x, val: player.getState().position, moved: false, on: duration > 0 }; },
    onUpdate: (e) => {
      if (!g.current.on || (!g.current.moved && Math.abs(e.translationX) < 4)) return;
      if (!g.current.moved) { g.current.moved = true; tap(); }
      setDrag(clamp(g.current.val + (e.translationX / w) * max)); // relative drag: no jump on touch
    },
    // Interrupted by the system (a call, the app switcher): back to the playing position, no seek.
    onDeactivate: (e) => { if (e.canceled) { g.current.on = false; setDrag(null); } else release(e.translationX); },
    onFinalize: () => release(0), // a tap never activates the pan: go to where the finger was
  });
  const val = drag ?? position;
  const active = drag != null;
  return (
    <GestureDetector gesture={pan}>
    <View collapsable={false} onLayout={(e) => setW(e.nativeEvent.layout.width)} style={thin ? { paddingTop: 8, paddingBottom: 12 } : desk ? { paddingTop: 4 } : { marginTop: 14, paddingTop: 12 }} accessibilityRole="adjustable" accessibilityLabel={`Pozycja ${fmt(val)} z ${fmt(duration)}`}>
      {thin && (
        <View style={{ height: 34, marginBottom: 18, alignItems: 'center', justifyContent: 'flex-end' }}>
          {active ? <Text style={{ color: '#fff', fontSize: 26, lineHeight: 32, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{fmt(val)}<Text style={{ color: 'rgba(255,255,255,.5)' }}> / {fmt(duration)}</Text></Text> : <BinaryTime drop={drop ?? null} />}
        </View>
      )}
      <View style={{ height: thin ? (active ? 8 : 2) : desk ? (active ? 8 : 4) : active ? 12 : 6, borderRadius: active ? 6 : 3, backgroundColor: 'rgba(255,255,255,.22)', overflow: 'hidden', marginTop: active ? (desk ? -2 : -3) : 0, marginBottom: active && thin ? -3 : active && desk ? -2 : 0 }}>
        {active
          ? <View style={{ height: '100%', width: `${(val / max) * 100}%`, backgroundColor: '#fff' }} />
          : <Animated.View style={{ height: '100%', width: w, backgroundColor: 'rgba(255,255,255,.85)', transform: [
              { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-w / 2, 0] }) }, { scaleX: progress }] }} />}
      </View>
      {!thin && !!drop && duration > 0 && <View style={{ position: 'absolute', top: 9, left: `${(drop / max) * 100}%`, width: 4, height: 12, marginLeft: -2, borderRadius: 2, backgroundColor: '#ffe08a', ...sh('#ffe08a', 1, 4) }} />}
      {!thin && <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: desk ? 3 : 6 }}>
        <Text style={{ color: active ? '#fff' : 'rgba(255,255,255,.55)', fontSize: 12, fontVariant: ['tabular-nums'] }}>{fmt(val)}</Text>
        <Text style={{ color: active ? '#fff' : 'rgba(255,255,255,.55)', fontSize: 12, fontVariant: ['tabular-nums'] }}>-{fmt(Math.max(0, duration - val))}</Text>
      </View>}
    </View>
    </GestureDetector>
  );
}

// Boss .np-strip: centre cover with reflection, neighbours tilted in 3D, sway while playing. The sideways
// swipe runs on the native UI thread (gesture handler + Reanimated) like the card drag.
function ArtStrip({ width, height, c1, resident = false, drop = null, onClean }: { width: number; height: number; c1: string; resident?: boolean; drop?: number | null; onClean?: () => void }) {
  countRender('ArtStrip');
  const s = usePlayer((st) => ({ queue: st.queue, index: st.index, playing: st.playing, sliding: st.sliding, wraps: st.repeat === 'all', live: !!st.station }));
  const t = s.queue[s.index];
  const slots = useRef<Slots | null>(null);
  slots.current = place(slots.current, s.queue, s.index, s.wraps);
  const slot = slots.current?.slot ?? 0;
  const [, redraw] = useState(0);
  // `at`: which slot is in the middle now (in between while moving); `goal`: where it is heading.
  const at = useSharedValue(slot), goal = useSharedValue(slot), from = useSharedValue(0);
  const big = useRef(new Animated.Value(s.playing ? 1 : 0)).current;
  const sway = useRef(new Animated.Value(0)).current;
  const bob = useRef(new Animated.Value(0)).current;
  const k = useKick();
  useEffect(() => { k.start(); return k.stop; }, []);
  useEffect(() => { Animated.spring(big, { toValue: s.playing ? 1 : 0, useNativeDriver: true, damping: 14, stiffness: 120 }).start(); }, [s.playing]);
  // Sway back and forth without end (Boss @keyframes sway); on pause it freezes where it is.
  const animOff = isOff('anim'), active = useActive();
  const pace = useFx((f) => Math.round(speedOf(f.slow) * 5) / 5); // in steps: the loops restart only when it really changed
  useEffect(() => {
    if (animOff) { // off for good (Spanko, profiler): the cover settles straight instead of freezing tilted
      Animated.timing(sway, { toValue: 0, duration: 600, useNativeDriver: true }).start();
      Animated.timing(bob, { toValue: 0, duration: 600, useNativeDriver: true }).start();
      return;
    }
    if (!s.playing || !active) return;
    const ease = Easing.inOut(Easing.sin), slowT = 1 / (pace * pace); // slowed: the cover floats
    const a = Animated.loop(Animated.sequence([
      Animated.timing(sway, { toValue: 1, duration: 3000 * slowT, easing: ease, useNativeDriver: true }),
      Animated.timing(sway, { toValue: -1, duration: 6000 * slowT, easing: ease, useNativeDriver: true }),
      Animated.timing(sway, { toValue: 0, duration: 3000 * slowT, easing: ease, useNativeDriver: true })]));
    const b = Animated.loop(Animated.sequence([Animated.timing(bob, { toValue: 1, duration: 3750 * slowT, easing: ease, useNativeDriver: true }), Animated.timing(bob, { toValue: 0, duration: 3750 * slowT, easing: ease, useNativeDriver: true })]));
    a.start(); b.start();
    return () => { a.stop(); b.stop(); };
  }, [s.playing, active, animOff, pace]);
  // Boss .np-strip .np-cover: 82% of the strip width (70% paused); height only caps it on short screens.
  const base = Math.min(width * .82, height * .86);
  const step = width * .51;
  // The strip has weight: it brakes past the middle, and the cover there slides left, right, left, right (sideways, not
  // turning), each time less, until only its slow sway is left. Also when the music is started. In Spanko it just glides.
  const calm = isQuiet(), swing = useSharedValue(0), swungAt = useSharedValue(0);
  const swingOut = (px: number, ms: number) => {
    'worklet';
    swungAt.value = Date.now();
    swing.value = withSequence(withTiming(px, { duration: ms, easing: REasing.out(REasing.quad) }), withSpring(0, { damping: 2.1, stiffness: 49, mass: 1 }));
  };
  const roll = (to: number, velocity = 0) => {
    'worklet';
    const dir = Math.sign(to - at.value);
    goal.value = to;
    if (calm) { at.value = withTiming(to, { duration: 480, easing: REasing.inOut(REasing.cubic) }); return; }
    at.value = withSpring(to, { damping: 19, stiffness: 125, mass: 1, velocity });
    swingOut(-dir * width * .065, 420);
  };
  useEffect(() => { if (s.playing && !calm && Date.now() - swungAt.value > 2500) swingOut(width * .04, 220); }, [s.playing]); // eslint-disable-line react-hooks/exhaustive-deps
  // After a swipe the strip is already on its way when the player changes the song. If the song did not change
  // after all (nothing to play next), the strip goes back to the one that plays.
  const swiped = useRef(0), settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settleSoon = () => {
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(() => { const now = slots.current?.slot ?? 0; if (goal.value !== now) roll(now); }, 600);
  };
  useEffect(() => () => { if (settle.current) clearTimeout(settle.current); }, []);
  const drawn = useRef(slot);
  useEffect(() => {
    if (drawn.current === slot) return;
    drawn.current = slot;
    if (Date.now() - swiped.current < 400) settleSoon(); else if (goal.value !== slot) roll(slot);
    if (!slots.current?.ghost) return;
    const id = setTimeout(() => { if (slots.current?.ghost) { slots.current = { ...slots.current, ghost: null }; redraw((n) => n + 1); } }, 500);
    return () => clearTimeout(id);
  }, [slot]); // eslint-disable-line react-hooks/exhaustive-deps
  // A transition hands over: the same slide as a swipe, on its own.
  useEffect(() => { if (s.sliding) roll(slot + 1); else settleSoon(); }, [s.sliding]); // eslint-disable-line react-hooks/exhaustive-deps
  // A swipe shows the previous cover, so it plays that song (the button first goes back to the start of this one).
  const go = (dir: number) => { swiped.current = Date.now(); tap(); settleSoon(); void (dir > 0 ? player.next() : player.jump(player.getState().index - 1)); };
  const press = (dir: number) => { roll(slot + dir); go(dir); };
  const hasNext = s.index + 1 < s.queue.length || (s.wraps && s.queue.length > 1), hasPrev = s.index > 0;
  const pan = usePanGesture({
    enabled: !s.live, activeOffsetX: [-8, 8],
    failOffsetY: [-8, 8],
    onActivate: () => { 'worklet'; from.value = at.value; },
    onUpdate: (e) => {
      'worklet';
      const v = from.value - e.translationX / step, over = v - goal.value;
      // Past the first or the last song the strip gives way only a little.
      at.value = (over > 0 && !hasNext) || (over < 0 && !hasPrev) ? goal.value + over * .25 : v;
    },
    onDeactivate: (e) => {
      'worklet';
      const dx = e.translationX, dir = dx < 0 ? 1 : -1;
      const ok = !e.canceled && (Math.abs(dx) > 70 || Math.abs(e.velocityX) > 600) && (dir > 0 ? hasNext : hasPrev);
      if (ok) { roll(goal.value + dir, Math.max(-6, Math.min(6, -e.velocityX / step))); runOnJS(go)(dir); }
      else {
        // Only nudged: back to the middle, past it and swinging, more the further it was pulled.
        const off = (goal.value - at.value) * step;
        at.value = withSpring(goal.value, { damping: 19, stiffness: 125, mass: 1 });
        if (!calm && Math.abs(off) > 3) swingOut(-Math.sign(off) * Math.min(width * .065, 6 + Math.abs(off) * .3), 380);
      }
    },
  });
  // Slowed / nightcore: hold the cover, then drag it down (slower) or up (faster). The hold comes first, so a
  // plain vertical drag still closes the card and a sideways one still changes the track. Double tap: back to 1x.
  const held = useRef(new Animated.Value(0)).current, pull = useRef(new Animated.Value(0)).current;
  const g = useRef({ from: 0, step: 0 });
  const [grabbed, setGrabbed] = useState(false);
  const grabMove = (dy: number) => {
    const v = Math.max(-1, Math.min(1, g.current.from - dy / 150));
    setSlow(v);
    pull.setValue(-getFx().slow);
    const step = Math.round(getFx().slow * 8);
    if (step !== g.current.step) { tap(step === 0); g.current.step = step; }
  };
  const grab = usePanGesture({
    disableReanimated: true, enabled: hasFx, activateAfterLongPress: 220,
    onActivate: () => {
      g.current = { from: getFx().slow, step: Math.round(getFx().slow * 8) };
      tap(true); setGrabbed(true); pull.setValue(-getFx().slow);
      Animated.spring(held, { toValue: 1, useNativeDriver: true, damping: 16, stiffness: 220 }).start();
    },
    onUpdate: (e) => grabMove(e.translationY),
    onDeactivate: () => {
      setSlow(getFx().slow, true); setGrabbed(false);
      Animated.spring(held, { toValue: 0, useNativeDriver: true, damping: 12, stiffness: 160 }).start();
    },
  });
  const twice = useTapGesture({
    disableReanimated: true, enabled: hasFx, numberOfTaps: 2, maxDelay: 260,
    onActivate: () => { if (getFx().slow) { tap(true); setSlow(0, true, .9); } },
  });
  // A resident's song: a tap on the cover puts it away, the next one leaves only the figure on the screen (CleanScreen).
  const bare = useBare(t?.id || '') && resident;
  const once = useTapGesture({
    disableReanimated: true, enabled: resident, numberOfTaps: 1, maxDuration: 200,
    onActivate: (e) => { if (t && (bare || Math.abs(e.x - width / 2) < base * .5)) { tap(); toggleBare(t.id); if (bare) onClean?.(); } },
  });
  const gestures = useCompetingGestures(grab, pan, useExclusiveGestures(twice, once));
  if (!t || !slots.current) return null;
  const motion = { sway, bob, big, held, pull, pulse: isOff('art') ? null : pulse };
  return (
    <GestureDetector gesture={gestures}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <CoverOver id={t.id} resident={resident} drop={drop}>
        <View collapsable={false} style={{ width, height: base, alignItems: 'center', justifyContent: 'center', zIndex: 0 }}>{/* the covers go up to 100 among themselves */}
          {covers(slots.current, s.wraps).map((c) => {
            const d = c.slot - slot;
            return <CoverTile key={c.key} uri={c.track.artworkUrl} slot={c.slot} at={at} swing={swing} main={!d} motion={motion} size={base} step={step} near={Math.abs(d) < 2} dark={isQuiet()}
              glow={!d && !isQuiet() && !isOff('anim') ? c1 : undefined} onPress={Math.abs(d) === 1 && !s.live && !bare ? () => press(d) : undefined} />;
          })}
        </View>
        </CoverOver>
        <SlowTag grabbed={grabbed} />
      </View>
    </GestureDetector>
  );
}

function QueueHeader() {
  const w = useSetWork(), note = useSetNote();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, minHeight: 48, gap: 12 }}>
      <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}>Kolejka</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={w ? 'Przerwij układanie seta' : 'Ułóż mi seta'} hitSlop={6}
        onPress={() => { tap(true); if (w) cancelSet(); else choose('Ułóż mi seta', SHAPES.map(([, label]) => ({ label })), (i) => void makeSet(SHAPES[i][0]), 'Najpierw pobiorę i przesłucham do 40 numerów z kolejki. Muzyka gra dalej.'); }}
        style={({ pressed }) => ({ flexShrink: 1, minHeight: 36, borderRadius: 18, paddingHorizontal: 14, justifyContent: 'center', backgroundColor: w ? 'rgba(255,255,255,.14)' : '#fff', opacity: pressed ? .7 : 1 })}>
        <Text numberOfLines={1} style={{ color: w ? '#fff' : '#000', fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{w ? (w.total ? `Słucham ${w.done}/${w.total} · przerwij` : 'Szukam numerów…') : note || 'Ułóż mi seta'}</Text>
      </Pressable>
    </View>
  );
}
/** What the cover drag set: big while the finger holds it, a small tag afterwards, nothing at normal speed. */
function SlowTag({ grabbed }: { grabbed: boolean }) {
  const label = useFx((f) => (f.slow || grabbed ? slowLabel(f.slow) : ''));
  if (!label) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', zIndex: 200, bottom: 10, alignSelf: 'center', backgroundColor: 'rgba(0,0,0,.62)', borderRadius: 20, paddingHorizontal: grabbed ? 18 : 11, paddingVertical: grabbed ? 9 : 5 }}>
      <Text style={{ color: '#fff', fontSize: grabbed ? 19 : 11, fontWeight: '800', letterSpacing: .6, fontVariant: ['tabular-nums'] }}>{label}</Text>
      {grabbed && <Text style={{ color: 'rgba(255,255,255,.6)', fontSize: 11, textAlign: 'center', marginTop: 2 }}>dół wolniej · góra szybciej</Text>}
    </View>
  );
}

/** The whole player gets darker and denser when slowed, brighter in nightcore. */
function Mood({ color }: { color: string }) {
  const slow = useFx((f) => f.slow), wall = useFx((f) => f.wall && !f.inside);
  if (!slow && !wall) return null;
  return <>
    {(slow < 0 || wall) && <View pointerEvents="none" style={{ position: 'absolute', inset: 0, backgroundColor: '#000', opacity: Math.max(-slow * .3, wall ? .5 : 0) }} />}
    {!!slow && <View pointerEvents="none" style={{ position: 'absolute', inset: 0, backgroundColor: color, opacity: Math.abs(slow) * .14 }} />}
  </>;
}

/** Which of the two sides of the big player are open; kept. */
const sidesStore = jsonFile<{ lyrics: boolean; queue: boolean }>('desk.json', { lyrics: true, queue: true });
export type Panel = 'art' | 'lyrics' | 'queue' | 'fx';
export function NowPlaying(props: { visible: boolean; start?: Panel; onClose: () => void; onCar?: () => void }) {
  // Closed player = nothing mounted, nothing re-rendering.
  const has = usePlayer((s) => !!s.queue[s.index]);
  return props.visible && has ? <OpenPlayer {...props} /> : null;
}

// Track change: the new blurred backdrop fades in over the old one (450 ms), then the old one goes.
function FadingBackdrop({ uri, width, height }: { uri?: string; width: number; height: number }) {
  const [layers, setLayers] = useState<{ prev?: string; cur?: string }>({ cur: uri });
  const a = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (uri === layers.cur) return;
    setLayers({ prev: layers.cur, cur: uri });
    a.setValue(0);
    Animated.timing(a, { toValue: 1, duration: 450, useNativeDriver: true }).start(({ finished }) => { if (finished) setLayers((l) => ({ cur: l.cur })); });
  }, [uri]);
  return (
    <>
      {!!layers.prev && <View style={{ position: 'absolute', inset: 0 }}><NpBackdrop uri={layers.prev} width={width} height={height} /></View>}
      <Animated.View renderToHardwareTextureAndroid style={{ position: 'absolute', inset: 0, opacity: a }}><NpBackdrop uri={layers.cur} width={width} height={height} /></Animated.View>
    </>
  );
}

// WORKAROUND(skia-bg-delay) — docs/WORKAROUNDS.md
// False once the app has been in the background for a while. Full-screen Skia layers (backdrop, grain,
// scene) are unmounted then, so their GPU textures can go. Each remount builds new surfaces and Skia
// keeps the old ones cached (+~25 MB per trip in the logs), so short trips (lock/unlock, Control
// Center, a quick app switch, the 'inactive' flicker) keep the layers: nothing draws in the background.
function useForeground() {
  const [fg, setFg] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const sub = AppState.addEventListener('change', (st) => {
      if (t) { clearTimeout(t); t = null; }
      if (st === 'background') t = setTimeout(() => setFg(false), 30000);
      else if (st === 'active') setFg(true);
    });
    return () => { sub.remove(); if (t) clearTimeout(t); };
  }, []);
  return fg;
}

function OpenPlayer({ visible, start = 'art', onClose, onCar }: { visible: boolean; start?: Panel; onClose: () => void; onCar?: () => void }) {
  countRender('NowPlaying');
  // Everything but the position and download progress: those tick twice a second and would re-render
  // the whole player (on Android each such commit is a layout pass on the UI thread = dropped frames).
  // Scrubber, lyrics and the scene's motion subscribe to the position themselves.
  const s = usePlayer(({ position: _p, progress: _g, ...rest }) => rest);
  const fg = useForeground();
  // In the black box, so graphics memory samples can be read against the player being open or not.
  useEffect(() => { record('[view] player open'); setCovered(true); return () => { setCovered(false); record('[view] player close'); }; }, []);
  const t = s.queue[s.index];
  const prev = s.queue[s.index - 1], nxt = s.queue[s.index + 1];
  const calm = useFx((f) => f.spanko); // Spanko: a black, still player
  const pal = usePalette(t?.artworkUrl);
  const ins = useSafeAreaInsets();
  const { width, height, wide } = useArea();
  const [panel, setPanel] = useState<Panel>(width >= TRIO ? 'art' : start);
  // In a big window the panels stand beside the cover, which stays where it is; `front` is what fills the cover's place.
  const beside = wide && panel !== 'art', front = beside ? 'art' : panel;
  const trio = width >= TRIO;
  const sideW = trio ? Math.min(460, (width - MIDDLE) / 2 - 40) : Math.min(480, width - 560 - 72), blobW = Math.min(width, 1000);
  const [sides, setSides] = useState(() => (start === 'lyrics' || start === 'queue' ? { ...sidesStore.get(), [start]: true } : sidesStore.get()));
  const side = (k: 'lyrics' | 'queue') => { const n = { ...sides, [k]: !sides[k] }; setSides(n); sidesStore.set(n, true); };
  const lit = (k: 'lyrics' | 'queue') => (trio ? sides[k] : panel === k); // whether that key is lit
  const [mute, setMute] = useState(''); // the song that turned out to have no lyrics: an empty column does not stand there
  const left = !trio ? null : panel === 'fx' && s.mode !== 'video' ? 'fx' as const : sides.lyrics && mute !== t?.id ? 'lyrics' as const : null;
  // The strip of covers runs up to the open sides, or to the window's edge where there is none.
  const free = (width - MIDDLE) / 2, reach = (open: boolean) => (trio ? 24 + (open ? Math.max(0, free - sideW - 20) : free) : 24);
  const padL = reach(!!left), padR = reach(sides.queue), pads = { marginLeft: padL, marginRight: padR };
  const [tools, setTools] = useState(false);
  const [art, setArt] = useState({ w: width - 48, h: 360 });
  const liked = useLiked(t?.id);
  useProf();
  const beatInfo = useBeat(t?.id);
  const drop = beatInfo?.drop ?? null;
  const c1 = pal?.c1 || '#ff5e8a', c2 = pal?.c2 || '#b44dff', c3 = pal?.c3 || '#3a2a6a', accent = calm ? '#8d93a3' : pal?.accent || C.accent;
  // Decided once per song from what is known when it starts (the analysis of a first play comes later):
  // the scene does not switch to rain halfway through.
  const sceneWeather = useMemo(() => weatherFits(beatInfo?.bpm, [c1, c2, c3, accent]), [t?.id, !!pal]); // eslint-disable-line react-hooks/exhaustive-deps
  const toArtist = () => { if (t) openArtistOf(t, onClose); };
  const live = !!s.station;
  // A resident's song has a background of its own instead of everything below.
  const who = useResident(t?.artist), chrome = !!who && s.mode !== 'video' && !calm && !isOff('scene') && chromeWorks();
  const [clean, setClean] = useState(false);
  const only = clean && chrome && panel === 'art' && visible;
  useEffect(() => { if (clean && !only) setClean(false); }, [clean, only]);
  const navLabel = { color: mixHex(c1, '#ffffff', .55), fontSize: 10.5, fontWeight: '800' as const, letterSpacing: 1.3 };
  const W = Math.min(width, 560) - 48;
  return (
    <Modal visible={visible && !!t} animationType="none" onRequestClose={onClose} presentationStyle="overFullScreen" transparent>
     <CardSheet onClose={onClose} enabled={panel === 'art'}>
     <OnTop>
      <View style={{ flex: 1, backgroundColor: '#000', overflow: 'hidden' }}>
        {isOff('blur') || !fg || chrome ? <View style={{ position: 'absolute', inset: 0, backgroundColor: '#000' }} /> : <FadingBackdrop uri={t?.artworkUrl} width={width} height={height} />}
        {!isOff('ambient') && !chrome && <>
        <Blob color={c1} size={blobW * 1.3} style={{ top: height * .02, left: -width * .3 }} dur={18000} delay={0} />
        <Blob color={c2} size={blobW * 1.3} style={{ top: height * .3, right: -width * .45 }} dur={23000} delay={600} />
        <Blob color={c3} size={blobW * 1.3} style={{ bottom: -height * .08, left: -width * .05 }} dur={27000} delay={1200} />
        </>}
        {!calm && !chrome && <Mood color={c1} />}
        {fg && !calm && !chrome && <Grain width={width} height={height} />}
        {t && fg && chrome && <LiveChrome title={t.title} beatInfo={beatInfo} who={who!} playing={s.playing} beat={s.beat} color={accent} dim={only ? 2 : front === 'lyrics' || front === 'queue' ? .42 : 1} width={width} height={height} />}
        {t && fg && !chrome && !isOff('scene') && s.mode !== 'video' && <LiveScene key={t.id} beatInfo={beatInfo} id={t.id} weather={sceneWeather} playing={s.playing} beat={s.beat} color={accent} color2={shiftHex(accent, -20, -6)} width={width} height={height} />}
        {front === 'fx' && !calm && <View pointerEvents="none" style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,.6)' }} />}
        {s.beat && <Animated.View pointerEvents="none" style={{ position: 'absolute', inset: 0, backgroundColor: accent, opacity: dropFlash.interpolate({ inputRange: [0, 1], outputRange: [0, .16] }) }} />}
        <Away on={only} style={{ flex: 1, paddingTop: ins.top + 6, paddingBottom: ins.bottom + 18, paddingHorizontal: 24, width: Math.min(width, 560), alignSelf: 'center', left: beside && !trio ? -(sideW + 24) / 2 : 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: .7, height: 46, justifyContent: 'center', paddingBottom: 5 }}><RouteButton size={30} tint="rgba(255,255,255,.62)" /></View>
            <ConsoleKey d={D.song} label="Utwór" on={s.mode === 'audio'} onPress={() => {
              if (s.mode === 'video') { tap(); player.setMode('audio'); }
            }} />
            <ConsoleKey d={D.video} label="Teledysk" on={s.mode === 'video'} onPress={() => { if (s.mode !== 'video') { tap(); setPanel('art'); player.setMode('video'); } }} />
            <ConsoleKey d={D.beat} label="Beat" on={s.beat} onPress={() => { tap(); player.toggleBeat(); }} />
            {hasFx && <ConsoleKey d={FX_ICON} a11y="Overstimulated: efekty" on={panel === 'fx'} disabled={s.mode === 'video'} onPress={() => { tap(); setPanel(panel === 'fx' ? 'art' : 'fx'); }} />}
            <ConsoleKey d={D.lyrics} a11y="Tekst" on={lit('lyrics')} onPress={() => { tap(); if (trio) side('lyrics'); else setPanel(panel === 'lyrics' ? 'art' : 'lyrics'); }} />
            <ConsoleKey d={D.queue} a11y="Kolejka" on={lit('queue')} onPress={() => { tap(); if (trio) side('queue'); else setPanel(panel === 'queue' ? 'art' : 'queue'); }} />
          </View>
          {t && (
            <>
              <View pointerEvents="box-none" style={[{ flex: 1, minHeight: 0, marginLeft: -padL, marginRight: -padR }, trio && { overflow: 'hidden', marginTop: -36, paddingTop: 36 }]} onLayout={(e) => setArt({ w: e.nativeEvent.layout.width - padL - padR, h: e.nativeEvent.layout.height - (trio ? 36 : 0) })}>
                {/* The clip stays mounted (hidden, paused) under the queue and lyrics: unmounting would swap the clip's audio back to the song's. */}
                {s.mode === 'video' && <View style={{ flex: 1, display: front === 'art' ? 'flex' : 'none' }}><VideoPanel id={t.id} isVideo={t.kind === 'video'} isSong={t.kind === 'song'} artwork={t.artworkUrl} visible={front === 'art'} art={<View style={[{ flex: 1 }, pads]}><ArtStrip width={art.w} height={art.h} c1={c1} /></View>} /></View>}
                {front === 'art' && s.mode !== 'video' && <FadeIn style={[{ flex: 1 }, pads]}><ArtStrip width={art.w} height={art.h} c1={c1} resident={chrome} drop={drop} onClean={() => setClean(true)} /></FadeIn>}
                {front === 'fx' && s.mode !== 'video' && <FadeIn style={{ flex: 1, paddingHorizontal: 24 }}><FxPanel accent={accent} /></FadeIn>}
                {front === 'lyrics' && <FadeIn style={{ flex: 1, paddingHorizontal: 24 }}><LiveLyrics t={t} accent={accent} /></FadeIn>}
                {front === 'queue' && (
                  <FadeIn style={{ flex: 1 }}><QueueList queue={s.queue} index={s.index} radio={s.radio} width={width} fixed={live} header={live ? <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800', paddingHorizontal: 24, minHeight: 48, textAlignVertical: 'center', paddingTop: 10 }}>Zaraz w radiu</Text> : <QueueHeader />} /></FadeIn>
                )}
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 16, marginTop: 14 }}>
                {/* A set width, not one that follows the title: the scrolling title is wider than the still one, so a box that
                    grew with it said "fits", went back, shrank, said "too long"… and the title kept jumping. */}
                <Pressable style={{ width: '46%', gap: 2, opacity: prev ? 1 : .3 }} onPress={() => { tap(); void player.previous(); }} disabled={!prev || live}>
                  <Text style={navLabel}>‹ POPRZEDNIO</Text>
                  <Marquee style={{ color: 'rgba(255,255,255,.7)', fontSize: 13 }}>{prev?.title || '—'}</Marquee>
                </Pressable>
                <Pressable style={{ width: '46%', gap: 2, alignItems: 'flex-end' }} disabled={live} onPress={() => { tap(); void player.next(); }}>
                  <Text style={navLabel}>NASTĘPNIE ›</Text>
                  <Marquee style={{ color: 'rgba(255,255,255,.7)', fontSize: 13, textAlign: 'right' }}>{nxt?.title || 'Radio z tego utworu'}</Marquee>
                </Pressable>
                {/* The station sits between the two labels, a line that is there anyway: a row of its own cut the effects panel. */}
                {!!s.station && (
                  <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 104, right: 104, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
                    <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#ff3b4e' }} />
                    <Text numberOfLines={1} style={{ ...navLabel, color: '#fff', flexShrink: 1 }}>{s.station.toUpperCase()}</Text>
                  </View>
                )}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8, minHeight: 54 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <MarqueeGroup>
                  <Marquee style={{ color: '#fff', fontSize: 23, fontWeight: '800', letterSpacing: -.2 }}>{t.title}</Marquee>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                    <ArtistLine artist={t.artist} size={16} word gap={7} onPress={t.artist ? toArtist : undefined} style={{ color: 'rgba(255,255,255,.65)', fontSize: 19 }} />
                  </View>
                  </MarqueeGroup>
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
                  <ConsoleKey d={D.drop} label={drop ? `Drop · ${fmt(drop)}` : 'Drop · …'} on={!!drop} disabled={!drop || live} onPress={() => { if (drop) { tap(true); void player.seek(Math.max(0, drop - 1.5)); } }} />
                  <ConsoleKey d={D.rate} label={`${s.rate}×`} on={s.rate !== 1} onPress={() => { tap(); player.cycleRate(); }} />
                  <SleepKey />
                  {hasFx && <ConsoleKey d={D.zzz} label="Spanko" on={calm} onPress={() => { tap(); toggleSpanko(); }} />}
                  {onCar && <ConsoleKey d={D.car} label="WRUUM" onPress={() => { tap(); onCar(); }} />}
                </View>
              ) : s.mode === 'audio' && !isOff('wave') && <Wave width={W} playing={s.playing && !only} c1={accent} c2={shiftHex(accent, -20, -6)} />}
              <View>
                <Scrubber drop={drop} />
                {!!s.station && s.joined === t.id && (
                  <Pressable hitSlop={{ left: 20, right: 20, bottom: 12 }} accessibilityRole="button" onPress={() => { tap(); void player.fromStart(); }} style={{ position: 'absolute', bottom: 0, alignSelf: 'center' }}>
                    <Text style={{ color: 'rgba(255,255,255,.8)', fontSize: 12, fontWeight: '700' }}>Od początku</Text>
                  </Pressable>
                )}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12 }}>
                <Pressable disabled={live} onPress={() => { tap(); player.toggleShuffle(); }} accessibilityLabel="Losowo" accessibilityState={{ selected: s.shuffle }} style={{ opacity: live ? .18 : 1, flex: 1, height: 56, alignItems: 'center', justifyContent: 'center' }}>
                  <ShuffleIcon color={s.shuffle ? '#fff' : 'rgba(255,255,255,.55)'} size={23} />
                  {s.shuffle && <View style={{ position: 'absolute', bottom: 4, width: 13, height: 2, borderRadius: 1, backgroundColor: '#fff' }} />}
                </Pressable>
                <Pressable disabled={live} onPress={() => { tap(); void player.previous(); }} accessibilityLabel="Poprzedni utwór" style={{ opacity: live ? .18 : 1, flex: 1.15, height: 56, alignItems: 'center', justifyContent: 'center' }}>
                  <PrevIcon color="#fff" size={40} />
                </Pressable>
                <Pressable onPress={() => { tap(true); void player.toggle(); }} accessibilityLabel={s.playing ? 'Pauza' : 'Odtwórz'} style={({ pressed }) => ({ flex: 1.65, height: 68, alignItems: 'center', justifyContent: 'center', opacity: pressed ? .7 : 1 })}>
                  {s.loading ? <ActivityIndicator color="#fff" size="large" /> : <PlayPause playing={s.playing} color="#fff" size={46} />}
                </Pressable>
                <Pressable disabled={live} onPress={() => { tap(); void player.next(); }} accessibilityLabel="Następny utwór" style={{ opacity: live ? .18 : 1, flex: 1.15, height: 56, alignItems: 'center', justifyContent: 'center' }}>
                  <NextIcon color="#fff" size={40} />
                </Pressable>
                <Pressable disabled={live} onPress={() => { tap(); player.toggleRepeat(); }} accessibilityLabel={s.repeat === 'one' ? 'Powtarzaj utwór' : s.repeat === 'all' ? 'Powtarzaj kolejkę' : 'Powtarzanie wyłączone'}
                  style={{ opacity: live ? .18 : 1, flex: 1, height: 56, alignItems: 'center', justifyContent: 'center' }}>
                  <RepeatIcon color={s.repeat !== 'off' ? '#fff' : 'rgba(255,255,255,.55)'} size={23} />
                  {s.repeat === 'one' && <Text style={{ position: 'absolute', top: 12, color: '#fff', fontSize: 9, fontWeight: '800' }}>1</Text>}
                  {s.repeat !== 'off' && <View style={{ position: 'absolute', bottom: 4, width: 13, height: 2, borderRadius: 1, backgroundColor: '#fff' }} />}
                </Pressable>
              </View>
              {s.mode === 'audio' && !live && <View style={{ marginTop: 6 }}><DiscoveryLink accent={accent} onPress={() => { tap(); openDiscovery(t, true); }} /></View>}
            </>
          )}
        </Away>
        {wide && t && !only && (trio ? ([['left', left], ['right', sides.queue ? 'queue' : null]] as const) : ([['right', beside ? panel : null]] as const)).map(([at, what]) => what && (
          <View key={at + what} style={{ position: 'absolute', top: ins.top + (at === 'left' ? 62 : 16), bottom: 24, width: sideW, left: !trio ? (width + 560 - sideW - 24) / 2 + 24 : at === 'left' ? 20 : width - sideW - 20, borderRadius: 22, overflow: 'hidden', backgroundColor: chrome ? 'rgba(10,10,14,.55)' : 'rgba(12,12,16,.72)', borderWidth: .5, borderColor: 'rgba(255,255,255,.1)', paddingVertical: 8 }}>
            {what === 'fx' && s.mode !== 'video' && <FadeIn style={{ flex: 1, paddingHorizontal: 20 }}><FxPanel accent={accent} /></FadeIn>}
            {what === 'lyrics' && <FadeIn style={{ flex: 1, paddingHorizontal: 22 }}><LiveLyrics t={t} accent={accent} onNone={trio ? setMute : undefined} /></FadeIn>}
            {what === 'queue' && <FadeIn style={{ flex: 1 }}><QueueList queue={s.queue} index={s.index} radio={s.radio} width={sideW} fixed={live} header={live ? <View /> : <QueueHeader />} /></FadeIn>}
          </View>
        ))}
        {wide && !only && <CloseKey top={ins.top + 12} />}
        {only && <CleanScreen title={t!.title} drop={drop} bottom={ins.bottom} live={live} onLeave={() => setClean(false)} />}
      </View>
     </OnTop>
     </CardSheet>
     <SheetHost inPlayer c1={c1} />
     <NightDim />
    </Modal>
  );
}

// Position-driven leaves: each re-renders on its own, only when what it shows changes.
function LiveScene({ beatInfo, ...p }: Omit<React.ComponentProps<typeof Scene>, 'motion'> & { beatInfo: ReturnType<typeof useBeat> }) {
  const motion = usePlayer((st) => (st.beat ? motionAt(beatInfo, st.position) : 1));
  const speed = useFx((f) => speedOf(f.slow)); // the scene goes with the music: slowed rain, slowed rings
  return <Scene {...p} motion={motion * speed * speed} />;
}
/** In a big window there is no finger to swipe the player away with. */
function CloseKey({ top }: { top: number }) {
  const close = useCardClose();
  return (
    <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Zamknij odtwarzacz" style={({ pressed }) => ({ position: 'absolute', top: Math.max(top, 40), left: 20, width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,.1)', opacity: pressed ? .6 : 1 })}>
      <ChevronDown color="#fff" size={24} />
    </Pressable>
  );
}
/** Everything but the background, faded out and untouchable while the screen is clean. */
function Away({ on, style, children }: { on: boolean; style: React.ComponentProps<typeof View>['style']; children: React.ReactNode }) {
  const o = useRef(new Animated.Value(1)).current;
  useEffect(() => { Animated.timing(o, { toValue: on ? 0 : 1, duration: on ? 260 : 200, useNativeDriver: true }).start(); }, [on, o]);
  return <Animated.View pointerEvents={on ? 'none' : 'auto'} accessibilityElementsHidden={on} importantForAccessibility={on ? 'no-hide-descendants' : 'auto'} style={[style as any, { opacity: o }]}>{children}</Animated.View>;
}
/** Only the figure, the title and the time, for watching and for recording the screen. A tap brings the player back, a swipe
 *  sideways changes the song. The phone does not go to sleep here. */
function CleanScreen({ title, drop, bottom, live, onLeave }: { title: string; drop: number | null; bottom: number; live: boolean; onLeave: () => void }) {
  useEffect(() => {
    StatusBar.setHidden(true, 'fade');
    activateKeepAwakeAsync('clean').catch(() => {});
    return () => { StatusBar.setHidden(false, 'fade'); deactivateKeepAwake('clean').catch(() => {}); };
  }, []);
  const swipe = usePanGesture({
    disableReanimated: true, enabled: !live, activeOffsetX: [-20, 20], failOffsetY: [-14, 14],
    onDeactivate: (e) => { if (!e.canceled && (Math.abs(e.translationX) > 70 || Math.abs(e.velocityX) > 600)) { const i = player.getState().index; tap(); if (e.translationX < 0) void player.next(); else if (i > 0) void player.jump(i - 1); } },
  });
  const leave = useTapGesture({ disableReanimated: true, numberOfTaps: 1, maxDuration: 250, onActivate: () => { tap(); onLeave(); } });
  const both = useCompetingGestures(swipe, leave);
  // From its place over the clock up to the figure's chin at the hardest hit (.66 of a phone's screen; the figure's size follows
  // the shorter side, see MAIN in chromeShader.ts).
  const [way, setWay] = useState(0), pad = Math.max(bottom, 10), { width, height: tall } = useWindowDimensions();
  const edge = Math.max(24, (width - 560) / 2), chin = tall * .46 + Math.min(width, tall * .72) * .445;
  return (
    <FadeIn style={{ position: 'absolute', inset: 0 }}>
      <GestureDetector gesture={both}>
        <View collapsable={false} accessibilityRole="button" accessibilityLabel="Wróć do odtwarzacza" style={{ flex: 1 }} />
      </GestureDetector>
      <View pointerEvents="box-none" onLayout={(e) => { setWay(Math.max(0, e.nativeEvent.layout.y - chin - 4)); }} style={{ position: 'absolute', left: edge, right: edge, bottom: pad }}>
        <LinearGradient pointerEvents="none" colors={['transparent', 'rgba(0,0,0,.72)']} style={{ position: 'absolute', left: -edge, right: -edge, top: -70, bottom: -pad }} />
        <View pointerEvents="none"><Riding way={way}><ResidentTitle title={title} drop={drop} /></Riding></View>
        <Scrubber thin drop={drop} />
      </View>
    </FadeIn>
  );
}
function LiveChrome({ beatInfo, ...p }: Omit<React.ComponentProps<typeof ChromeScene>, 'motion' | 'drop'> & { beatInfo: ReturnType<typeof useBeat> }) {
  const motion = usePlayer((st) => (st.beat ? motionAt(beatInfo, st.position) : 1));
  const speed = useFx((f) => speedOf(f.slow));
  const drop = useAtDrop(beatInfo?.drop ?? null);
  return <ChromeScene {...p} drop={drop} motion={motion * speed * speed} />;
}
function LiveLyrics(p: Omit<React.ComponentProps<typeof Lyrics>, 'position'>) {
  const position = usePlayer((st) => Math.round(st.position * 4) / 4);
  return <Lyrics {...p} position={position} />;
}
function SleepKey() {
  const sleep = usePlayer((st) => st.sleep);
  const label = usePlayer((st) => (st.sleep === 'track' ? 'Do końca' : st.sleep ? `${Math.max(1, Math.round(((st.sleep as number) - Date.now()) / 60000))} min` : 'Timer'));
  return <ConsoleKey d={D.sleep} label={label} on={!!sleep} onPress={() => { tap(); player.cycleSleep(); }} />;
}

/** Player panels (cover, lyrics, queue) fade in when switched instead of popping in (native driver, once). */
function FadeIn({ style, children }: { style?: any; children: React.ReactNode }) {
  const o = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(o, { toValue: 1, duration: 180, useNativeDriver: true }).start(); }, []);
  return <Animated.View style={[style, { opacity: o }]}>{children}</Animated.View>;
}
