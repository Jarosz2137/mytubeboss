// The sign of a resident: a chrome seal of spikes with a drop cut out of it.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import * as player from '../player/player';
import { getFx, speedOf } from '../store/fx';
import { useBare, useResident } from '../store/residents';
import { Marquee } from './Marquee';

const SEAL = 'M12.00 0.40L14.20 3.79L17.80 1.95L18.01 5.99L22.05 6.20L20.21 9.80L23.60 12.00L20.21 14.20L22.05 17.80L18.01 18.01L17.80 22.05L14.20 20.21L12.00 23.60L9.80 20.21L6.20 22.05L5.99 18.01L1.95 17.80L3.79 14.20L0.40 12.00L3.79 9.80L1.95 6.20L5.99 5.99L6.20 1.95L9.80 3.79z';
const DROP = 'M12 6.4c1.7 2.7 3.5 4.4 3.5 6.7a3.5 3.5 0 0 1-7 0c0-2.3 1.8-4 3.5-6.7z';

function Seal({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Defs>
        <LinearGradient id="rs" x1="0" y1="0" x2="1" y2="1">
          <Stop offset={0} stopColor="#ffffff" /><Stop offset={0.38} stopColor="#c3cad6" /><Stop offset={0.56} stopColor="#8790a0" /><Stop offset={0.74} stopColor="#eef1f6" /><Stop offset={1} stopColor="#a3acbb" />
        </LinearGradient>
      </Defs>
      <Path d={SEAL} fill="url(#rs)" /><Path d={DROP} fill="#0b0b0e" />
    </Svg>
  );
}
/** Right behind the name, the way a verified account is marked. Shown only when one of the artists is a resident;
 *  with `word` it also says what it stands for. */
export function ResidentMark({ artist, size = 13, word = false }: { artist?: string; size?: number; word?: boolean }) {
  if (!useResident(artist)) return null;
  return (
    <View accessible accessibilityLabel="Resident Dripringa" style={{ flexDirection: 'row', alignItems: 'center', gap: size * .32 }}>
      <Seal size={size} />
      {word && <Text style={{ color: '#d3d9e4', fontSize: size * .64, lineHeight: size, fontWeight: '800', letterSpacing: size * .08, includeFontPadding: false }}>RESIDENT</Text>}
    </View>
  );
}

/** The line with the artist and, behind the name, the sign. Everybody else's line is laid out as it always was. */
export function ArtistLine({ artist, who = artist, size, word, gap = 6, style, onPress }: { artist: string; who?: string; size: number; word?: boolean; gap?: number; style: StyleProp<TextStyle>; onPress?: () => void }) {
  const resident = !!useResident(who);
  if (!resident) return <Marquee containerStyle={{ flex: 1 }} style={style} onPress={onPress}>{artist}</Marquee>;
  return <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap }}><Marquee hug style={style} onPress={onPress}>{artist}</Marquee><ResidentMark artist={who} size={size} word={word} /></View>;
}

/** The drop is on now: the first seconds after it. The player tells its position twice a second, so the last stretch is a
 *  timer; waiting for the next report the eyes lit up to half a second late. */
export function useAtDrop(drop: number | null) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!drop) { setOn(false); return; }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = () => {
      clearTimeout(timer);
      const s = player.getState();
      if (!s.playing || Math.abs(s.position - drop) > 8) { setOn(false); return; }
      const p = player.position(), inside = p >= drop - .02 && p < drop + 5, left = (inside ? drop + 5 : drop) - p;
      setOn(inside);
      if (left > 0 && left < 1.5) timer = setTimeout(look, Math.max(10, left * 1000 / (speedOf(getFx().slow) * s.rate)));
    };
    look();
    const off = player.subscribe(look);
    return () => { clearTimeout(timer); off(); };
  }, [drop]);
  return on;
}

/** The cover over a resident's background: away after a tap on it (until the next tap or the next song), and for the
 *  drop. Goes inside whatever takes the taps: iOS gives none to a view that is fully transparent. */
export function CoverOver({ id, resident, drop, style, children }: { id: string; resident: boolean; drop: number | null; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const bare = useBare(id), atDrop = useAtDrop(drop), hidden = resident && (bare || atDrop);
  const o = useRef(new Animated.Value(hidden ? 0 : 1)).current;
  useEffect(() => { Animated.timing(o, { toValue: hidden ? 0 : 1, duration: atDrop ? 120 : 350, useNativeDriver: true }).start(); }, [hidden, o]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Animated.View style={[style, { opacity: o }]}>{children}</Animated.View>;
}
