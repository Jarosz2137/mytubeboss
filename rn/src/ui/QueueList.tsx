// The queue in the player: songs still ahead can be dragged by the handle on the right and thrown out to the left.
// The rows are moved on the UI thread while the finger is down; the queue itself changes once, at the end. Offsets
// belong to one version of the queue (`ver`): the list drawn from the new queue ignores them, so nothing jumps back
// for a frame when it takes over.
import { createContext, useContext, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, View, type ViewProps } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import * as player from '../player/player';
import type { Track } from '../sources/MusicSource';
import { Cover } from './bits';
import { tap } from './haptics';
import { Marquee, MarqueeGroup } from './Marquee';

const ROW = 64;
type Move = { ver: SharedValue<number>; from: SharedValue<number>; over: SharedValue<number>; x: SharedValue<number>; y: SharedValue<number>; gone: SharedValue<number> };
const Ctx = createContext<Move | null>(null);

/** The row in the hand is drawn above its neighbours. */
function Cell({ index, style, children, onLayout, onFocusCapture }: ViewProps & { index: number; onFocusCapture?: ViewProps['onFocus'] }) {
  const m = useContext(Ctx)!;
  const top = useAnimatedStyle(() => ({ zIndex: m.from.value === index ? 2 : 0 }));
  return <Animated.View onLayout={onLayout} {...{ onFocusCapture }} style={[style, top]}>{children}</Animated.View>;
}

function Row({ t, i, now, last, ver, m, width, hold, fixed }: { t: Track; i: number; now: number; last: number; ver: number; m: Move; width: number; hold: (on: boolean) => void; fixed: boolean }) {
  const ahead = i > now && !fixed;
  const reset = () => { m.from.value = -1; };
  const drop = (to: number) => { hold(false); if (!player.moveInQueue(i, to, t.id)) reset(); };
  const out = () => { tap(true); if (!player.removeFromQueue(i, t.id)) reset(); };
  const grab = () => { tap(true); hold(true); };
  const step = () => tap();
  const take = () => { 'worklet'; m.ver.value = ver; m.over.value = i; m.x.value = 0; m.y.value = 0; m.gone.value = 0; m.from.value = i; };
  const free = () => { 'worklet'; return m.from.value < 0 || m.ver.value !== ver; }; // one row at a time
  const drag = usePanGesture({
    enabled: ahead, minDistance: 1, hitSlop: { left: 6, right: 24 },
    onActivate: () => { 'worklet'; if (free()) { take(); runOnJS(grab)(); } },
    onUpdate: (e) => {
      'worklet';
      if (m.from.value !== i || m.ver.value !== ver) return;
      m.y.value = Math.max((now + 1 - i) * ROW, Math.min((last - i) * ROW, e.translationY));
      const over = i + Math.round(m.y.value / ROW);
      if (over !== m.over.value) { m.over.value = over; runOnJS(step)(); }
    },
    onDeactivate: (e) => {
      'worklet';
      if (m.from.value !== i || m.ver.value !== ver) { runOnJS(hold)(false); return; }
      const to = e.canceled ? i : m.over.value;
      m.over.value = to;
      m.y.value = withTiming((to - i) * ROW, { duration: 140 }, () => { runOnJS(drop)(to); });
    },
  });
  const swipe = usePanGesture({
    enabled: ahead, activeOffsetX: [-14, 10000], failOffsetY: [-10, 10],
    onActivate: () => { 'worklet'; if (free()) take(); },
    onUpdate: (e) => { 'worklet'; if (m.from.value === i && m.ver.value === ver) m.x.value = Math.min(0, e.translationX); },
    onDeactivate: (e) => {
      'worklet';
      if (m.from.value !== i || m.ver.value !== ver) return;
      if (!e.canceled && (e.translationX < -width * .35 || (e.translationX < -40 && e.velocityX < -700))) {
        m.x.value = withTiming(-width, { duration: 160 });
        m.gone.value = withTiming(1, { duration: 220 }, () => { runOnJS(out)(); });
      } else m.x.value = withSpring(0, { damping: 20, stiffness: 240 }, () => { if (m.from.value === i) m.from.value = -1; });
    },
  });
  const place = useAnimatedStyle(() => {
    const f = m.from.value;
    if (f < 0 || m.ver.value !== ver) return { transform: [{ translateX: 0 }, { translateY: 0 }], backgroundColor: 'transparent' };
    if (f === i) return { transform: [{ translateX: m.x.value }, { translateY: m.y.value }], backgroundColor: m.x.value ? 'rgba(200,40,60,.35)' : '#26232f' };
    const o = m.over.value, by = i > f && i <= o ? -ROW : i < f && i >= o ? ROW : 0;
    return { transform: [{ translateX: 0 }, { translateY: i > f && m.gone.value ? -ROW * m.gone.value : withTiming(by, { duration: 160 }) }], backgroundColor: 'transparent' };
  });
  return (
    <GestureDetector gesture={swipe}>
      <Animated.View collapsable={false} style={[{ height: ROW, flexDirection: 'row', alignItems: 'center' }, place]}>
        <Pressable disabled={fixed} onPress={() => { tap(); void player.jump(i); }} accessibilityRole="button" accessibilityLabel={`${t.title}, ${t.artist}`}
          accessibilityActions={ahead ? [{ name: 'delete', label: 'Usuń z kolejki' }, { name: 'up', label: 'Wyżej' }, { name: 'down', label: 'Niżej' }] : undefined}
          onAccessibilityAction={(e) => { const a = e.nativeEvent.actionName; if (a === 'delete') player.removeFromQueue(i, t.id); else player.moveInQueue(i, i + (a === 'up' ? -1 : 1), t.id); }}
          style={({ pressed }) => ({ flex: 1, height: ROW, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 24, paddingRight: ahead ? 4 : 24, opacity: i < now ? .45 : 1, backgroundColor: pressed ? 'rgba(255,255,255,.08)' : i === now ? 'rgba(255,255,255,.07)' : 'transparent' })}>
          <Cover uri={t.artworkUrl} size={46} radius={6} />
          <View style={{ flex: 1 }}>
            <MarqueeGroup>
              <Marquee style={{ color: i === now ? '#fff' : 'rgba(255,255,255,.9)', fontSize: 15, fontWeight: i === now ? '700' : '400' }}>{t.title}</Marquee>
              <Marquee style={{ color: 'rgba(255,255,255,.6)', fontSize: 13 }}>{t.artist}</Marquee>
            </MarqueeGroup>
          </View>
        </Pressable>
        {ahead && (
          <GestureDetector gesture={drag}>
            <View collapsable={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ width: 56, height: ROW, alignItems: 'center', justifyContent: 'center', paddingRight: 12 }}>
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,.45)" strokeWidth={2} strokeLinecap="round"><Path d="M5 9h14M5 15h14" /></Svg>
            </View>
          </GestureDetector>
        )}
      </Animated.View>
    </GestureDetector>
  );
}

export function QueueList({ queue, index, radio, width, header, fixed }: { queue: Track[]; index: number; radio: boolean; width: number; header: React.ReactElement; fixed: boolean }) {
  const m: Move = { ver: useSharedValue(0), from: useSharedValue(-1), over: useSharedValue(-1), x: useSharedValue(0), y: useSharedValue(0), gone: useSharedValue(0) };
  const [held, setHeld] = useState(false); // the list does not scroll under a row in the hand
  const seen = useRef({ queue, ver: 1 });
  if (seen.current.queue !== queue) seen.current = { queue, ver: seen.current.ver + 1 };
  const ver = seen.current.ver;
  return (
    <Ctx.Provider value={m}>
      <FlatList data={queue} extraData={`${ver}|${index}|${width}|${fixed}`} keyExtractor={(q, i) => q.id + i} scrollEnabled={!held} CellRendererComponent={Cell}
        initialScrollIndex={Math.max(0, index - 1)} getItemLayout={(_, i) => ({ length: ROW, offset: ROW * i, index: i })}
        ListHeaderComponent={header}
        renderItem={({ item, index: i }) => <Row t={item} i={i} now={index} last={queue.length - 1} ver={ver} m={m} width={width} hold={setHeld} fixed={fixed} />}
        ListFooterComponent={radio ? <ActivityIndicator color="#fff" style={{ margin: 16 }} /> : undefined} />
    </Ctx.Provider>
  );
}
