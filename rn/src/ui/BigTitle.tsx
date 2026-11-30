// Boss page title (h1.big): 36/800, white fading into the cover color.
import { useWindowDimensions } from 'react-native';
import Svg, { Defs, LinearGradient, Stop, Text } from 'react-native-svg';

import { C } from './theme';

export function BigTitle({ children, c1 = C.c1 }: { children: string; c1?: string }) {
  const { width } = useWindowDimensions();
  return (
    <Svg width={width} height={52} accessibilityRole="header" accessibilityLabel={children} style={{ marginTop: 14, marginBottom: 10 }}>
      <Defs>
        <LinearGradient id="bt" x1="0" y1="0" x2="1" y2="0">
          <Stop offset={0} stopColor="#fff" /><Stop offset={0.4} stopColor="#fff" /><Stop offset={1} stopColor={c1} stopOpacity={0.9} />
        </LinearGradient>
      </Defs>
      <Text x={16} y={40} fill="url(#bt)" fontSize={36} fontWeight="800" letterSpacing={-.7}>{children}</Text>
    </Svg>
  );
}
