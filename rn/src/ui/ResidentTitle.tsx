// The title on a resident's clean screen: a thin line of light, red at the drop like the eyes and the clock.
import { useMemo } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { coded, outline } from '../lib/letters';
import { useAtDrop } from './Resident';

const H = 62, TALL = 27; // of the row, of a letter

export function ResidentTitle({ title, drop }: { title: string; drop: number | null }) {
  const room = useWindowDimensions().width - 72, color = useAtDrop(drop) ? '#ff2530' : '#f1f4f9';
  const t = useMemo(() => outline(coded(title)), [title]);
  if (!t) return <View style={{ height: H, justifyContent: 'center' }}><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.5} style={{ color, fontSize: 28, fontWeight: '300', letterSpacing: 3, textAlign: 'center' }}>{title}</Text></View>;
  const k = Math.min(TALL / 100, room / t.width), w = t.width * k + 16;
  return (
    <View accessible accessibilityLabel={title} style={{ height: H, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={w} height={H}>
        <Path d={t.d} fill="none" stroke={color} strokeWidth={Math.max(1.5, TALL * .07) / k} strokeLinejoin="round" transform={`translate(8 ${H / 2 - 50 * k}) scale(${k})`} />
      </Svg>
    </View>
  );
}
