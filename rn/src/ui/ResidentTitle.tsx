// The title on a resident's clean screen: spiked letters in chrome, red at the drop like the eyes and the clock.
import { useMemo } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { CAP, coded, outline } from '../lib/spiked';
import { useAtDrop } from './Resident';

const CHROME = ['#ffffff', '#c6cedb', '#6f7889', '#eef2f8', '#9aa4b5'], BLOOD = ['#ff8a8f', '#ff2530', '#8d0a12', '#ff3b45', '#c3121c'];
const AT = [0, .36, .54, .66, 1], H = 74, SIZE = 60 / 512;

export function ResidentTitle({ title, drop }: { title: string; drop: number | null }) {
  const room = useWindowDimensions().width - 56, hot = useAtDrop(drop);
  const t = useMemo(() => outline(coded(title)), [title]);
  if (!t) return <View style={{ height: H, justifyContent: 'center' }}><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.5} style={{ color: hot ? '#ff2530' : '#e6eaf2', fontSize: 36, fontWeight: '900', textAlign: 'center' }}>{title}</Text></View>;
  const k = Math.min(SIZE, room / t.width), colors = hot ? BLOOD : CHROME;
  return (
    <View accessible accessibilityLabel={title} style={{ height: H, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={t.width * k + 4} height={H}>
        <Defs>
          <LinearGradient id="rt" x1="0" y1="0" x2="0" y2="1">
            {AT.map((o, i) => <Stop key={o} offset={o} stopColor={colors[i]} />)}
          </LinearGradient>
        </Defs>
        <Path d={t.d} fill="url(#rt)" transform={`translate(2 ${H / 2 + CAP * k * .44}) scale(${k})`} />
      </Svg>
    </View>
  );
}
