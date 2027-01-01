// The title on a resident's clean screen: a thin line of light, its letters afloat, red at the drop like the eyes and the clock.
import { useMemo } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { coded, pieces } from '../lib/letters';
import { Afloat, Beating } from './Afloat';
import { useAtDrop } from './Resident';

const H = 62, TALL = 27, PAD = 6; // of the row, of a letter, around a letter

export function ResidentTitle({ title, drop }: { title: string; drop: number | null }) {
  const room = Math.min(useWindowDimensions().width, 620) - 72, color = useAtDrop(drop) ? '#ff2530' : '#f1f4f9';
  const t = useMemo(() => pieces(coded(title)), [title]);
  if (!t) return <View style={{ height: H, justifyContent: 'center' }}><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.5} style={{ color, fontSize: 28, fontWeight: '300', letterSpacing: 3, textAlign: 'center' }}>{title}</Text></View>;
  const k = Math.min(TALL / 100, room / t.width), line = Math.max(1.5, TALL * .07) / k;
  return (
    <View accessible accessibilityLabel={title} style={{ height: H, alignItems: 'center' }}>
      <Beating by={.15} style={{ width: t.width * k, height: H }}>
        {t.list.map((p, i) => (
          <Afloat key={i} i={i} by={3.4} style={{ position: 'absolute', left: p.x * k - PAD, top: 0 }}>
            <Svg width={p.w * k + 2 * PAD} height={H}>
              <Path d={p.d} fill="none" stroke={color} strokeWidth={line} strokeLinejoin="round" transform={`translate(${PAD} ${H / 2 - 50 * k}) scale(${k})`} />
            </Svg>
          </Afloat>
        ))}
      </Beating>
    </View>
  );
}
