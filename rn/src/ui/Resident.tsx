// The sign of a resident: a chrome ring with a drip, next to the name; in the player and on the artist's page with the word.
import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Platform, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop, Text } from 'react-native-svg';

import { useResident } from '../store/residents';
import { usePlayer } from './usePlayer';

const FONT = Platform.OS === 'ios' ? 'Unbounded-ExtraBold' : 'Unbounded_800ExtraBold';
const WORD = 6.436 + 8 * .06; // RESIDENT in ems, with its spacing
const Chrome = ({ id }: { id: string }) => (
  <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
    <Stop offset={0} stopColor="#ffffff" /><Stop offset={0.42} stopColor="#b9c1cf" /><Stop offset={0.52} stopColor="#59616f" /><Stop offset={0.68} stopColor="#dfe5ee" /><Stop offset={1} stopColor="#8b94a4" />
  </LinearGradient>
);
// ring (24 x 28 box) that lets one drop go
const RING = 'M12 1a10 10 0 1 1 0 20a10 10 0 1 1 0-20zM12 5.4a5.6 5.6 0 1 0 0 11.2a5.6 5.6 0 1 0 0-11.2z';
const DROP = 'M12 19.5c1.2 2.6 2.6 3.7 2.6 5.4a2.6 2.6 0 0 1-5.2 0c0-1.7 1.4-2.8 2.6-5.4z';

/** Shown only when one of the song's artists is a resident. */
export function ResidentMark({ artist, size = 13 }: { artist?: string; size?: number }) {
  if (!useResident(artist)) return null;
  return (
    <Svg width={size * 24 / 28} height={size} viewBox="0 0 24 28" accessibilityLabel="Resident">
      <Defs><Chrome id="rm" /></Defs>
      <Path d={RING} fill="url(#rm)" fillRule="evenodd" /><Path d={DROP} fill="url(#rm)" />
    </Svg>
  );
}
export function ResidentBadge({ artist, size = 9 }: { artist?: string; size?: number }) {
  if (!useResident(artist)) return null;
  const h = size * 2.2, k = size * 1.5 / 28, x = size * .85, tx = x + 24 * k + size * .5, w = tx + WORD * size + size * .75;
  return (
    <Svg width={w} height={h} accessibilityLabel="Resident Dripringa">
      <Defs><Chrome id="rb" /></Defs>
      <Rect x={.6} y={.6} width={w - 1.2} height={h - 1.2} rx={h / 2 - .6} fill="rgba(0,0,0,.55)" stroke="url(#rb)" strokeWidth={1.2} />
      <Path d={RING} fill="url(#rb)" fillRule="evenodd" transform={`translate(${x} ${(h - 28 * k) / 2}) scale(${k})`} />
      <Path d={DROP} fill="url(#rb)" transform={`translate(${x} ${(h - 28 * k) / 2}) scale(${k})`} />
      <Text x={tx} y={h / 2 + size * .375} fill="url(#rb)" fontFamily={FONT} fontSize={size} letterSpacing={size * .06}>RESIDENT</Text>
    </Svg>
  );
}

/** The drop is on now: the first seconds after it. */
export const useAtDrop = (drop: number | null) => usePlayer((s) => !!drop && s.playing && s.position >= drop - .1 && s.position < drop + 5);

/** The cover steps aside for the mask when a resident's song starts, and at its drop. */
export function Reveal({ id, on, drop, style, children }: { id: string; on: boolean; drop: number | null; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const o = useRef(new Animated.Value(1)).current;
  const playing = usePlayer((s) => s.playing);
  const atDrop = useAtDrop(drop);
  const seen = useRef('');
  const show = (to: number, duration: number) => Animated.timing(o, { toValue: to, duration, useNativeDriver: true });
  useEffect(() => {
    if (!on) { seen.current = ''; o.stopAnimation(); o.setValue(1); return; }
    if (!playing || seen.current === id) return;
    seen.current = id;
    const a = Animated.sequence([show(0, 350), Animated.delay(2400), show(1, 700)]);
    a.start();
    return () => { a.stop(); o.setValue(1); };
  }, [on, id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!on || !atDrop) return; show(0, 120).start(); return () => { show(1, 700).start(); }; }, [on, atDrop]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Animated.View style={[style, { opacity: o }]}>{children}</Animated.View>;
}
