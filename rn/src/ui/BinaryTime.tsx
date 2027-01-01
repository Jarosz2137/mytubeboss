// The time of the song in zeros and ones, for the clean screen: minutes and seconds, each as a binary number, the
// biggest place first. A one is a spike, a zero an empty ring. Turns red at the drop, like the eyes.
import { memo } from 'react';
import { View } from 'react-native';
import Svg, { Ellipse, Path } from 'react-native-svg';

import { Afloat, Beating } from './Afloat';
import { fmt } from './theme';
import { useAtDrop } from './Resident';
import { usePlayer } from './usePlayer';

const Bit = memo(function Bit({ one, color, h }: { one: boolean; color: string; h: number }) {
  return (
    <Svg width={h * .5} height={h} viewBox="0 0 12 24">
      {one ? <Path d="M6 0C6.7 9 8.2 17 10.6 24H1.4C3.8 17 5.3 9 6 0z" fill={color} />
        : <Ellipse cx={6} cy={17} rx={4.1} ry={5.9} fill="none" stroke={color} strokeWidth={1.7} opacity={.62} />}
    </Svg>
  );
});
export const bits = (n: number, places: number) => Math.max(0, Math.floor(n)).toString(2).padStart(places, '0').split('').map((c) => c === '1');

export function BinaryTime({ drop, h = 22 }: { drop: number | null; h?: number }) {
  const s = usePlayer((st) => Math.floor(st.position));
  const long = usePlayer((st) => st.duration >= 16 * 60);
  const color = useAtDrop(drop) ? '#ff2530' : '#e6eaf2';
  const part = (n: number, places: number, from: number) => bits(n, places).map((one, i) => <Afloat key={`${places}-${i}`} i={from + i} by={2}><Bit one={one} color={color} h={h} /></Afloat>);
  return (
    <View pointerEvents="none" accessible accessibilityLabel={fmt(s)}>
     <Beating by={.1} style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: h * .3 }}>
      {part(s / 60, long ? 8 : 4, 0)}
      <View style={{ width: h * .45 }} />
      {part(s % 60, 6, long ? 9 : 5)}
     </Beating>
    </View>
  );
}
