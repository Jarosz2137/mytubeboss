// OVERSTIMULATED: the player tab with every sound effect in one place. Speed bar (slowed .. nightcore, per track,
// the same thing as dragging the cover), the two "everything / nothing" modes, a tile per effect.
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Svg, { Path } from 'react-native-svg';

import { getFx, setSlow, slowLabel, toggleMode, toggleSaved, toggleSpin, toggleWall, useFx } from '../store/fx';
import { tap } from './haptics';
import { pulse, useKick } from './kick';

export const FX_ICON = 'M13 2.5 5.5 13h5L9.5 21.5 18.5 10h-5.5zM3 6l2 1M2 11h2M21 18l-2-1M22 13h-2';
const WALL = 'M3 5h18v14H3zM3 9.7h18M3 14.3h18M9 5v4.7M15 9.7v4.6M9 14.3V19';
const SPIN = 'M12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6zM20.5 9.5c1.6 3.2-2.2 6.5-8.5 6.5s-10.1-3.3-8.5-6.5M18 7.5l2.7 1.8 1.3-3';
const VINYL = 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM6.5 12A5.5 5.5 0 0 1 12 6.5';
const HAND = 'M8 4h8a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 16 20H8a1.5 1.5 0 0 1-1.5-1.5v-13A1.5 1.5 0 0 1 8 4zM3.5 9v6M20.5 9v6M1.3 11v2M22.7 11v2';
const MIX = 'M3 17c7 0 11-10 18-10M3 7c7 0 11 10 18 10';

function SpeedBar({ accent }: { accent: string }) {
  const slow = useFx((f) => f.slow), label = useFx((f) => slowLabel(f.slow));
  const [w, setW] = useState(1);
  const from = useRef(0), step = useRef(0);
  const to = (v: number) => {
    setSlow(Math.abs(v) < .06 ? 0 : v);
    const s = Math.round(getFx().slow * 8);
    if (s !== step.current) { tap(s === 0); step.current = s; }
  };
  const pan = usePanGesture({
    disableReanimated: true, minDistance: 2, hitSlop: { top: 10, bottom: 10 },
    onActivate: () => { from.current = getFx().slow; step.current = Math.round(getFx().slow * 8); },
    onUpdate: (e) => to(from.current + e.translationX / (w / 2)),
    onDeactivate: () => setSlow(getFx().slow, true),
  });
  const x = (slow + 1) / 2 * w, mid = w / 2;
  return (
    <View style={{ marginTop: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ color: 'rgba(255,255,255,.55)', fontSize: 11, fontWeight: '700' }}>Slowed</Text>
        <Pressable hitSlop={10} onPress={() => { if (getFx().slow) { tap(true); setSlow(0, true, .9); } }} accessibilityLabel={`Tempo ${label}, stuknij, żeby wrócić do normalnego`}>
          <Text style={{ color: '#fff', fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{label}</Text>
        </Pressable>
        <Text style={{ color: 'rgba(255,255,255,.55)', fontSize: 11, fontWeight: '700' }}>Nightcore</Text>
      </View>
      <GestureDetector gesture={pan}>
        <View collapsable={false} onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: 38, justifyContent: 'center' }} accessibilityRole="adjustable" accessibilityLabel={`Tempo ${label}`}>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,.18)' }} />
          <View style={{ position: 'absolute', height: 6, borderRadius: 3, backgroundColor: accent, left: Math.min(x, mid), width: Math.abs(x - mid) }} />
          <View style={{ position: 'absolute', left: mid - 1, width: 2, height: 14, borderRadius: 1, backgroundColor: 'rgba(255,255,255,.5)' }} />
          <View style={{ position: 'absolute', left: Math.max(0, Math.min(w - 24, x - 12)), width: 24, height: 24, borderRadius: 12, backgroundColor: '#fff' }} />
        </View>
      </GestureDetector>
    </View>
  );
}

function Tile({ d, name, about, on, accent, wide, onPress }: { d: string; name: string; about: string; on: boolean; accent: string; wide?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={() => { tap(true); onPress(); }} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={`${name}, ${about}`}
      style={({ pressed }) => ({ flexGrow: 1, flexBasis: wide ? '100%' : '46%', minHeight: 58, borderRadius: 16, borderWidth: 1, borderColor: on ? '#fff' : 'rgba(255,255,255,.1)', backgroundColor: on ? 'rgba(255,255,255,.2)' : 'rgba(0,0,0,.35)', flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8, opacity: pressed ? .7 : 1 })}>
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={on ? accent : 'rgba(255,255,255,.6)'} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"><Path d={d} /></Svg>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ color: '#fff', fontSize: 14, fontWeight: '800' }}>{name}</Text>
        <Text numberOfLines={2} style={{ color: 'rgba(255,255,255,.55)', fontSize: 11, marginTop: 1 }}>{about}</Text>
      </View>
    </Pressable>
  );
}

export function FxPanel({ accent }: { accent: string }) {
  const f = useFx((x) => x);
  const k = useKick();
  // Keeps the kick loop going while the cover is not on screen: the title pulses and the hand still gets its bass.
  useEffect(() => { k.start(); return k.stop; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const mode = (m: 'over' | 'anti', label: string) => {
    const on = f.mode === m;
    return (
      <Pressable onPress={() => { tap(true); toggleMode(m); }} accessibilityRole="button" accessibilityState={{ selected: on }}
        style={({ pressed }) => ({ flex: 1, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: on ? '#fff' : 'rgba(255,255,255,.28)', backgroundColor: on ? '#fff' : 'rgba(0,0,0,.35)', opacity: pressed ? .7 : 1 })}>
        <Text numberOfLines={1} style={{ color: on ? '#000' : '#fff', fontSize: 13, fontWeight: '900' }}>{label}</Text>
      </Pressable>
    );
  };
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: 10, paddingBottom: 12 }}>
      <Animated.Text numberOfLines={1} adjustsFontSizeToFit style={{ color: '#fff', fontSize: f.mode === 'anti' ? 24 : 28, fontWeight: '900', textAlign: 'center', transform: [{ scale: f.mode === 'anti' ? 1 : pulse }] }}>
        {f.mode === 'anti' ? 'ANTYOVERSTIMULATED' : 'OVERSTIMULATED'}
      </Animated.Text>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
        {mode('over', 'Wszystko naraz')}
        {mode('anti', 'Bez psychozy')}
      </View>
      <SpeedBar accent={accent} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
        <Tile d={WALL} name="Zza ściany" about={f.wall && f.inside ? 'jesteś w środku' : 'na dropie wjazd z drzwiami'} on={f.wall} accent={accent} onPress={toggleWall} />
        <Tile d={SPIN} name="8D" about="krąży wokół głowy, na słuchawki" on={f.spin} accent={accent} onPress={toggleSpin} />
        <Tile d={VINYL} name="Winyl" about="pauza zwalnia jak płyta" on={f.vinyl} accent={accent} onPress={() => toggleSaved('vinyl')} />
        <Tile d={HAND} name="Bas w łapie" about="telefon wali do stopy" on={f.hand} accent={accent} onPress={() => toggleSaved('hand')} />
        <Tile d={MIX} name="Przejścia" about="numer wpływa w numer, bez ciszy" on={f.cross} accent={accent} wide onPress={() => toggleSaved('cross')} />
      </View>
    </ScrollView>
  );
}
