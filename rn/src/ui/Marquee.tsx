// Long text scrolls like a car-radio display instead of ending in "…" (Boss Marquee: ~32 px/s, at
// least 8 s a loop, a 48 px gap before the repeat, held still for the first 12% of each loop, first
// start after 1.8 s). Lines in one <MarqueeGroup> (title + artist) share one clock: they start
// together, the shorter one stops and waits until the longest has finished, then all go again.
// Only text that really overflows animates (transform only, on the UI thread); text that fits is a
// plain <Text>.
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';

const GAP = 48, SPEED = 32, MIN_LOOP = 8, HOLD = .12, FIRST_DELAY = 1800;

type Group = { clock: SharedValue<number>; params: SharedValue<{ hold: number; v: number }>; report: (key: number, run: number) => void };
const Ctx = createContext<Group | null>(null);
let nextKey = 1;

export function MarqueeGroup({ children }: { children: ReactNode }) {
  const [runs, setRuns] = useState<Record<number, number>>({});
  const clock = useSharedValue(0);
  const params = useSharedValue({ hold: 0, v: SPEED });
  const report = useMemo(() => (key: number, run: number) => setRuns((r) => {
    if ((r[key] || 0) === run) return r;
    const n = { ...r };
    if (run) n[key] = run; else delete n[key];
    return n;
  }), []);
  const maxRun = Math.max(0, ...Object.values(runs));
  useEffect(() => {
    cancelAnimation(clock);
    clock.value = 0;
    if (!maxRun) return;
    const d = maxRun + GAP;
    const loop = Math.max(MIN_LOOP, d / SPEED); // seconds, as Boss
    params.value = { hold: loop * HOLD, v: d / (loop * (1 - HOLD)) };
    clock.value = withDelay(FIRST_DELAY, withRepeat(withTiming(loop, { duration: loop * 1000, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(clock);
  }, [maxRun]);
  const g = useMemo(() => ({ clock, params, report }), [clock, params, report]);
  return <Ctx.Provider value={g}>{children}</Ctx.Provider>;
}

type Props = { children: string; style?: StyleProp<TextStyle>; containerStyle?: StyleProp<ViewStyle>; onPress?: () => void };

/** One line of text; scrolls when it doesn't fit. Outside a MarqueeGroup it has its own clock. */
export function Marquee(props: Props) {
  const g = useContext(Ctx);
  if (!g) return <MarqueeGroup><Line {...props} /></MarqueeGroup>;
  return <Line {...props} />;
}

function Line({ children, style, containerStyle, onPress }: Props) {
  const g = useContext(Ctx)!;
  const key = useRef(0);
  if (!key.current) key.current = nextKey++;
  const [box, setBox] = useState(0);
  const [w, setW] = useState(0);
  const run = box && w - box > 2 ? Math.ceil(w) : 0;
  useEffect(() => { g.report(key.current, run); }, [run]);
  useEffect(() => () => g.report(key.current, 0), []);
  return (
    <View style={[{ overflow: 'hidden', alignSelf: 'stretch' }, containerStyle]} onLayout={(e) => setBox(e.nativeEvent.layout.width)}>
      {/* natural width of the text, measured off screen */}
      <View style={{ position: 'absolute', left: 0, top: 0, width: 5000, opacity: 0 }} pointerEvents="none">
        <Text style={[style, { alignSelf: 'flex-start' }]} onLayout={(e) => setW(e.nativeEvent.layout.width)}>{children}</Text>
      </View>
      {run ? <Run text={children} style={style} run={run} clock={g.clock} params={g.params} onPress={onPress} />
        : <Text style={style} numberOfLines={1} onPress={onPress}>{children}</Text>}
    </View>
  );
}

function Run({ text, style, run, clock, params, onPress }: { text: string; style?: StyleProp<TextStyle>; run: number; clock: SharedValue<number>; params: SharedValue<{ hold: number; v: number }>; onPress?: () => void }) {
  const d = run + GAP;
  const a = useAnimatedStyle(() => {
    const p = params.value;
    return { transform: [{ translateX: -Math.min(Math.max(0, clock.value - p.hold) * p.v, d) }] };
  }, [d]);
  return (
    <Animated.View style={[{ flexDirection: 'row', width: d * 2 }, a]}>
      <Text style={[style, { width: d, paddingRight: GAP }]} numberOfLines={1} onPress={onPress}>{text}</Text>
      <Text style={[style, { width: d, paddingRight: GAP }]} numberOfLines={1} onPress={onPress} accessibilityElementsHidden importantForAccessibility="no">{text}</Text>
    </Animated.View>
  );
}
