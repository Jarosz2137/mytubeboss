// The clip on the whole screen, lying on its side (the app itself stays upright, so it works with the rotation lock
// on). A tap shows the controls for a moment. Stays open from song to song.
import { useKeepAwake } from 'expo-keep-awake';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, Modal, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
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

export function FullVideo({ onClose, height, best, children }: { onClose: () => void; /** of the picture now, 0 = none */ height: number; /** the most this clip has, 0 = not known */ best: number; children: ReactNode }) {
  const { width: w, height: h } = useWindowDimensions();
  const long = Math.max(w, h), short = Math.min(w, h), turn = h > w;
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} presentationStyle="overFullScreen" supportedOrientations={['portrait']} statusBarTranslucent>
      <StatusBar hidden />
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#000' }}>
        <View style={{ position: 'absolute', width: long, height: short, left: (w - long) / 2, top: (h - short) / 2, overflow: 'hidden', transform: turn ? [{ rotate: '90deg' }] : [] }}>
          {children}
          <Controls onClose={onClose} height={height} best={best} />
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

function Controls({ onClose, height, best: known }: { onClose: () => void; height: number; best: number }) {
  useKeepAwake('full-video');
  const s = usePlayer((st) => ({ t: st.queue[st.index], playing: st.playing, loading: st.loading }));
  const ins = useSafeAreaInsets();
  const side = Math.max(24, ins.top, ins.bottom); // on its side, the notch is on the left
  const { q, fill } = useClipPrefs();
  // Asked for more than it got: this is all the clip has. Qualities above it are not offered.
  const best = known || (q !== 'auto' && height && q > height + 8 ? height : 0);
  const [menu, setMenu] = useState(false);
  const [hold, setHold] = useState(false); // the bar is under the finger
  const [on, setOn] = useState(true);
  const [touched, setTouched] = useState(0); // every use of a button keeps them up a little longer
  useEffect(() => { if (!on || !s.playing || menu || hold) return; const t = setTimeout(() => setOn(false), 3200); return () => clearTimeout(t); }, [on, touched, menu, hold, s.playing]);
  const act = (f: () => void) => () => { tap(); setTouched((n) => n + 1); f(); };
  const shadow = { textShadowColor: 'rgba(0,0,0,.6)', textShadowRadius: 6 };
  const toggle = () => { if (!on) setOn(true); else if (menu) setMenu(false); else setOn(false); };
  return (
    <>
    {on && <View pointerEvents="none" style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,.42)' }} />}
    <Taps onTap={toggle} label={on ? 'Ukryj sterowanie' : 'Pokaż sterowanie'} />
    {on && <View pointerEvents="box-none" style={{ position: 'absolute', inset: 0, paddingHorizontal: side, paddingVertical: 18, justifyContent: 'space-between' }}>
      <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <View pointerEvents="none" style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ color: '#fff', fontSize: 18, fontWeight: '800', ...shadow }}>{s.t?.title}</Text>
          <Text numberOfLines={1} style={{ color: 'rgba(255,255,255,.75)', fontSize: 14, marginTop: 2, ...shadow }}>{s.t?.artist}</Text>
        </View>
        {menu
          ? QUALITIES.filter(([v], i) => v === 'auto' || !best || v <= best + 8 || (i > 0 && Number(QUALITIES[i - 1][0]) < best - 8)).map(([v, name], _, list) => <Chip key={String(v)} text={name} on={v === q || (q !== 'auto' && q > Number(list[list.length - 1][0]) && v === list[list.length - 1][0])} onPress={act(() => { setMenu(false); if (v !== q) setClipPrefs({ q: v }); })} />)
          : <>
              <Chip text={`${q === 'auto' ? 'Auto' : 'Jakość'}${height ? ` · ${height}p` : ''}`} onPress={act(() => setMenu(true))} />
              <Chip text={fill ? 'Cały kadr' : 'Rozciągnij'} onPress={act(() => setClipPrefs({ fill: !fill }))} />
            </>}
        <Pressable hitSlop={14} onPress={() => { tap(); onClose(); }} accessibilityLabel="Zamknij pełny ekran" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><FullIcon out size={24} color="#fff" /></Pressable>
      </View>
      <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 56 }}>
        <Pressable hitSlop={16} onPress={act(() => void player.previous())} accessibilityLabel="Poprzedni" disabled={player.live()} style={{ opacity: player.live() ? .2 : 1 }}><PrevIcon size={38} color="#fff" /></Pressable>
        <Pressable hitSlop={16} onPress={act(() => void player.toggle())} accessibilityLabel={s.playing ? 'Pauza' : 'Graj'} style={{ width: 54, height: 54, alignItems: 'center', justifyContent: 'center' }}>
          {s.loading ? <ActivityIndicator color="#fff" size="large" /> : <PlayPause playing={s.playing} color="#fff" size={52} />}
        </Pressable>
        <Pressable hitSlop={16} onPress={act(() => void player.next())} accessibilityLabel="Następny" disabled={player.live()} style={{ opacity: player.live() ? .2 : 1 }}><NextIcon size={38} color="#fff" /></Pressable>
      </View>
      <Bar onHold={setHold} />
    </View>}
    </>
  );
}

const STEP = 5;
/** The picture itself: one tap shows or hides the controls; two on a side jump 5 s that way, and every further one 5 s
 *  more. The song moves once, after the last tap. */
function Taps({ onTap, label }: { onTap: () => void; label: string }) {
  const [jump, setJump] = useState(0); // seconds so far, for the bubble
  const g = useRef({ dir: 0, at: 0, sum: 0, from: 0 }).current;
  const single = useRef<ReturnType<typeof setTimeout> | null>(null), go = useRef<ReturnType<typeof setTimeout> | null>(null), hide = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tapNow = useRef(onTap);
  tapNow.current = onTap;
  useEffect(() => () => { for (const t of [single, go, hide]) if (t.current) clearTimeout(t.current); }, []);
  const hit = (dir: number) => () => {
    const now = Date.now(), again = g.dir === dir && now - g.at < (g.sum ? 700 : 320);
    if (single.current) { clearTimeout(single.current); single.current = null; }
    if (!again) {
      g.dir = dir; g.at = now; g.sum = 0;
      single.current = setTimeout(() => { single.current = null; tapNow.current(); }, 320); // unless a second one comes
      return;
    }
    const st = player.getState();
    if (!st.duration) return;
    g.at = now;
    if (!g.sum) g.from = st.position;
    const to = Math.max(0, Math.min(st.duration - 1, g.from + g.sum + dir * STEP));
    g.sum += dir * STEP;
    tap(); setJump(g.sum);
    if (go.current) clearTimeout(go.current);
    go.current = setTimeout(() => { go.current = null; void player.seek(to); }, 260);
    if (hide.current) clearTimeout(hide.current);
    hide.current = setTimeout(() => { g.sum = 0; setJump(0); }, 750);
  };
  const zone = { position: 'absolute' as const, top: 0, bottom: 0 };
  return (
    <>
      <Pressable onPress={hit(-1)} accessibilityLabel={`${label}. Dwa stuknięcia: ${STEP} sekund wstecz`} style={{ ...zone, left: 0, width: '36%' }} />
      <Pressable onPress={() => { if (single.current) { clearTimeout(single.current); single.current = null; } onTap(); }} accessibilityLabel={label} style={{ ...zone, left: '36%', width: '28%' }} />
      <Pressable onPress={hit(1)} accessibilityLabel={`${label}. Dwa stuknięcia: ${STEP} sekund do przodu`} style={{ ...zone, right: 0, width: '36%' }} />
      {!!jump && (
        <View pointerEvents="none" style={{ ...zone, width: '36%', alignItems: 'center', justifyContent: 'center', ...(jump > 0 ? { right: 0 } : { left: 0 }) }}>
          <View style={{ paddingVertical: 10, paddingHorizontal: 18, borderRadius: 16, backgroundColor: 'rgba(0,0,0,.65)' }}>
            <Text style={{ color: '#fff', fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{jump > 0 ? `+${jump} s  »` : `«  −${-jump} s`}</Text>
          </View>
        </View>
      )}
    </>
  );
}

function Chip({ text, on, onPress }: { text: string; on?: boolean; onPress: () => void }) {
  return (
    <Pressable hitSlop={8} onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ minHeight: 36, paddingHorizontal: 13, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? '#fff' : pressed ? 'rgba(255,255,255,.34)' : 'rgba(255,255,255,.2)' })}>
      <Text style={{ color: on ? '#000' : '#fff', fontSize: 13, fontWeight: '700' }}>{text}</Text>
    </Pressable>
  );
}

// Drag it from anywhere (it moves by as much as the finger, no jump), or tap a spot to go there. Wide touch area,
// and while it is held the time under the finger is shown big.
function Bar({ onHold }: { onHold: (on: boolean) => void }) {
  const position = usePlayer((st) => Math.floor(st.position)), duration = usePlayer((st) => st.duration);
  const [w, setW] = useState(1);
  const [drag, setDrag] = useState<number | null>(null);
  const g = useRef({ x: 0, val: 0, now: 0, moved: false, on: false });
  const max = duration || 1, clamp = (v: number) => Math.max(0, Math.min(max, v));
  const end = (seek: boolean) => {
    const c = g.current;
    if (!c.on) return;
    c.on = false;
    onHold(false);
    if (seek) { tap(c.moved); void player.seek(c.moved ? c.now : clamp((c.x / w) * max)); }
    setDrag(null);
  };
  // `x` is measured along the bar itself. The translation is not: it is in the phone's upright axes, and the bar lies on its side.
  const pan = usePanGesture({
    disableReanimated: true, minDistance: 1,
    onBegin: (e) => { const val = player.getState().position; g.current = { x: e.x, val, now: val, moved: false, on: duration > 0 }; if (duration > 0) onHold(true); },
    onUpdate: (e) => {
      const c = g.current, dx = e.x - c.x;
      if (!c.on || (!c.moved && Math.abs(dx) < 4)) return;
      if (!c.moved) { c.moved = true; tap(); }
      c.now = clamp(c.val + (dx / w) * max);
      setDrag(c.now);
    },
    onDeactivate: (e) => end(!e.canceled),
    onFinalize: () => end(true), // a tap never activates the pan
  });
  const held = drag != null, val = drag ?? position, x = (val / max) * w;
  const time = { color: held ? '#fff' : 'rgba(255,255,255,.8)', fontSize: 13, fontVariant: ['tabular-nums' as const], minWidth: 38 };
  return (
    // Takes the touch, so that a tap here doesn't also hide the controls.
    <View onStartShouldSetResponder={() => true} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Text style={time}>{fmt(val)}</Text>
      <GestureDetector gesture={pan}>
        <View collapsable={false} onLayout={(e) => setW(e.nativeEvent.layout.width)} accessibilityRole="adjustable" accessibilityLabel={`Pozycja ${fmt(val)} z ${fmt(duration)}`} style={{ flex: 1, height: 52, justifyContent: 'center' }}>
          <View pointerEvents="none" style={{ height: held ? 10 : 5, borderRadius: 5, backgroundColor: 'rgba(255,255,255,.28)', overflow: 'hidden' }}>
            {held
              ? <View style={{ height: '100%', width: x, backgroundColor: '#fff' }} />
              : <Animated.View style={{ height: '100%', width: w, backgroundColor: '#fff', transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-w / 2, 0] }) }, { scaleX: progress }] }} />}
          </View>
          {held
            ? <>
                <View pointerEvents="none" style={{ position: 'absolute', left: x - 11, width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff' }} />
                <View pointerEvents="none" style={{ position: 'absolute', bottom: 50, left: Math.max(0, Math.min(w - 84, x - 42)), width: 84, alignItems: 'center', paddingVertical: 5, borderRadius: 11, backgroundColor: 'rgba(0,0,0,.7)' }}>
                  <Text style={{ color: '#fff', fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{fmt(val)}</Text>
                </View>
              </>
            : <Animated.View pointerEvents="none" style={{ position: 'absolute', left: -7, width: 14, height: 14, borderRadius: 7, backgroundColor: '#fff', transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, w] }) }] }} />}
        </View>
      </GestureDetector>
      <Text style={[time, { textAlign: 'right' }]}>{fmt(duration)}</Text>
    </View>
  );
}
