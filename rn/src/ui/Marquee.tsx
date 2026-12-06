// Long text scrolls like a car-radio display instead of ending in "…" (Boss Marquee: ~32 px/s, at
// least 8 s a loop, a 48 px gap before the repeat, held still for the first 12% of each loop, first
// start after 1.8 s). Lines in one <MarqueeGroup> (title + artist) share one clock: they start
// together, the shorter one stops and waits until the longest has finished, then all go again.
// Only text that really overflows animates (transform only, native driver); text that fits is a
// plain <Text>.
import React, { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, AppState, Dimensions, Easing, Platform, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import MaskedViewRaw from '@react-native-masked-view/masked-view';
import { LinearGradient } from 'expo-linear-gradient';

import { counters, isOff, useProf } from '../store/prof';

// The package's class types predate React 19's JSX types.
const MaskedView = MaskedViewRaw as unknown as React.ComponentType<{ maskElement: React.ReactElement; children?: React.ReactNode }>;

const GAP = 48, SPEED = 32, MIN_LOOP = 8, HOLD = .12, FIRST_DELAY = 1800, PAUSE = 2500;

// Driven by the native animation driver (a loop sent to the UI side once, no JS and no per-frame
// shadow-tree commits like the Reanimated version, which burned ~50% CPU with a few dozen rows).
// Everything stops while the app isn't in the foreground or when Animacje is off in the profiler.
type Group = { clock: Animated.Value; hold: number; v: number; report: (key: number, run: number) => void };
const Ctx = createContext<Group | null>(null);
let nextKey = 1;

function useForeground() {
  const [fg, setFg] = useState(AppState.currentState === 'active');
  useEffect(() => { const s = AppState.addEventListener('change', (st) => setFg(st === 'active')); return () => s.remove(); }, []);
  return fg;
}

// Only the layer on top scrolls: tabs (level 0) stop under an opened screen, opened screens (1, 2, …)
// under the next one, everything under the full player (level 1000). Groups take their level from <Layer>.
let playerOpen = false, depth = 0;
const coverLevel = () => (playerOpen ? 1000 : depth);
const coverSubs = new Set<(c: number) => void>();
const emitCover = () => { const c = coverLevel(); coverSubs.forEach((f) => f(c)); };
export function setCovered(c: boolean) { playerOpen = c; emitCover(); }
export function setStackDepth(d: number) { depth = d; emitCover(); }
const LevelCtx = createContext(0);
export const Layer = ({ level, children }: { level: number; children: ReactNode }) => <LevelCtx.Provider value={level}>{children}</LevelCtx.Provider>;
export const OnTop = ({ children }: { children: ReactNode }) => <Layer level={1000}>{children}</Layer>;
function useVisible() {
  const level = useContext(LevelCtx);
  const [c, setC] = useState(coverLevel());
  useEffect(() => { coverSubs.add(setC); setC(coverLevel()); return () => { coverSubs.delete(setC); }; }, []);
  return level >= c;
}

export function MarqueeGroup({ children }: { children: ReactNode }) {
  const [runs, setRuns] = useState<Record<number, number>>({});
  const clock = useRef(new Animated.Value(0)).current;
  const report = useMemo(() => (key: number, run: number) => setRuns((r) => {
    if ((r[key] || 0) === run) return r;
    const n = { ...r };
    if (run) n[key] = run; else delete n[key];
    return n;
  }), []);
  const front = useForeground();
  const seen = useVisible();
  const fg = front && seen;
  useProf();
  const anim = !isOff('anim');
  const maxRun = Math.max(0, ...Object.values(runs));
  const d = maxRun + GAP;
  const loop = Math.max(MIN_LOOP, d / SPEED); // seconds, as Boss
  const hold = loop * HOLD, v = d / (loop * (1 - HOLD));
  useEffect(() => {
    clock.stopAnimation();
    clock.setValue(0);
    if (!maxRun || !fg || !anim) return;
    counters.marquee++;
    const a = Animated.sequence([
      Animated.delay(FIRST_DELAY),
      // The still part of each pass is a plain delay, not a running clock: while text stands still no
      // frames are produced (a running native clock made Android redraw the window at 120 Hz anyway).
      Animated.loop(Animated.sequence([
        Animated.timing(clock, { toValue: hold, duration: 0, useNativeDriver: true }),
        Animated.timing(clock, { toValue: loop, duration: (loop - hold) * 1000, easing: Easing.linear, useNativeDriver: true }),
        Animated.delay(PAUSE),
      ])),
    ]);
    a.start();
    return () => { counters.marquee--; a.stop(); };
  }, [maxRun, fg, anim, hold, loop]);
  const g = useMemo(() => ({ clock, hold, v, report }), [clock, hold, v, report]);
  return <Ctx.Provider value={g}>{children}</Ctx.Provider>;
}

type Props = { children: string; style?: StyleProp<TextStyle>; containerStyle?: StyleProp<ViewStyle>; onPress?: () => void };

/** One line of text; scrolls when it doesn't fit. Outside a MarqueeGroup it has its own clock. */
export function Marquee(props: Props) {
  const g = useContext(Ctx);
  if (!g) return <MarqueeGroup><Line {...props} /></MarqueeGroup>;
  return <Line {...props} />;
}

// Only rows that are on screen scroll. A long home page or a hidden tab can hold 60+ long titles; each
// scrolling one costs a transform update per frame (on a 120 Hz Android that was ~90% of a core).
// One shared check every 1.5 s measures the rows that would scroll; off-screen ones (scrolled away,
// other tab, under a layer) report nothing, so their group's clock stops when none of its rows show.
type Measurable = { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void };
type Probe = { view: Measurable | null; set: (v: boolean) => void };
const probes = new Set<Probe>();
let probeTimer: ReturnType<typeof setInterval> | null = null;
function probeAll() {
  if (AppState.currentState !== 'active') return;
  const { width: W, height: H } = Dimensions.get('window');
  probes.forEach((p) => {
    try { p.view?.measureInWindow((x: number, y: number, w: number, h: number) => p.set(w > 0 && h > 0 && x < W && x + w > 0 && y < H && y + h > 0)); } catch { /* */ }
  });
}
function addProbe(p: Probe) {
  probes.add(p);
  if (!probeTimer) probeTimer = setInterval(probeAll, 1500);
  setTimeout(probeAll, 300);
  return () => { probes.delete(p); if (!probes.size && probeTimer) { clearInterval(probeTimer); probeTimer = null; } };
}

function Line({ children, style, containerStyle, onPress }: Props) {
  const g = useContext(Ctx)!;
  const key = useRef(0);
  if (!key.current) key.current = nextKey++;
  const [box, setBox] = useState(0);
  const [w, setW] = useState(0);
  const fits = box && w - box > 2 ? Math.ceil(w) : 0;
  const ref = useRef<any>(null);
  const [onScreen, setOnScreen] = useState(false);
  useEffect(() => { if (!fits) { setOnScreen(false); return; } return addProbe({ get view() { return ref.current; }, set: setOnScreen }); }, [fits]);
  const run = onScreen ? fits : 0;
  useEffect(() => { g.report(key.current, run); }, [run]);
  useEffect(() => () => g.report(key.current, 0), []);
  return (
    <View ref={ref} style={[{ overflow: 'hidden', alignSelf: 'stretch' }, containerStyle]} onLayout={(e) => setBox(e.nativeEvent.layout.width)}>
      {/* natural width of the text, measured off screen */}
      <View style={{ position: 'absolute', left: 0, top: 0, width: 5000, opacity: 0 }} pointerEvents="none">
        <Text style={[style, { alignSelf: 'flex-start' }]} onLayout={(e) => setW(e.nativeEvent.layout.width)}>{children}</Text>
      </View>
      {run && Platform.OS === 'android' ? (
        // Android's masked view re-renders its content into a bitmap on every frame (software path), so with
        // dozens of scrolling rows the home screen stuttered. No edge fade there; the text clips at the edge.
        <Run text={children} style={style} run={run} g={g} onPress={onPress} />
      ) : run ? (
        // Boss .mq.run: solid, fading out over the last 24 px on the right.
        <MaskedView maskElement={<View style={{ flex: 1, flexDirection: 'row' }}><View style={{ flex: 1, backgroundColor: '#000' }} /><LinearGradient colors={['#000', 'transparent']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ width: 24 }} /></View>}>
          <Run text={children} style={style} run={run} g={g} onPress={onPress} />
        </MaskedView>
      )
        : <Text style={style} numberOfLines={1} onPress={onPress}>{children}</Text>}
    </View>
  );
}

function Run({ text, style, run, g, onPress }: { text: string; style?: StyleProp<TextStyle>; run: number; g: Group; onPress?: () => void }) {
  const d = run + GAP;
  // Same curve as Boss: still for `hold`, then left at v px/s until the copy lines up, then wait.
  const tx = useMemo(() => g.clock.interpolate({ inputRange: [0, g.hold, g.hold + d / g.v], outputRange: [0, 0, -d], extrapolate: 'clamp' }), [g, d]);
  return (
    <Animated.View renderToHardwareTextureAndroid style={{ flexDirection: 'row', width: d * 2, transform: [{ translateX: tx }] }}>
      <Text style={[style, { width: d, paddingRight: GAP }]} numberOfLines={1} onPress={onPress}>{text}</Text>
      <Text style={[style, { width: d, paddingRight: GAP }]} numberOfLines={1} onPress={onPress} accessibilityElementsHidden importantForAccessibility="no">{text}</Text>
    </Animated.View>
  );
}
